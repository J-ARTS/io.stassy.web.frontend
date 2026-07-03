import { Injectable, WritableSignal, OnDestroy, inject, signal } from '@angular/core';
import { PlaybookFormStateService } from './playbook-form-state.service';
import { LlmPlaybookService } from './llm/llm-playbook.service';
import { EnrichmentContext } from './llm/llm.models';
import { logger } from '../../shared/utils/logger.util';

export type EnrichmentType = 'trait' | 'guideline' | 'wordTheme' | 'forbidden' | 'example' | 'pronoun';

/**
 * EnrichmentOrchestratorService — Generic fire-and-forget LLM enrichment.
 *
 * Component-scoped: provided alongside PlaybookFormStateService.
 * Replaces 6 individual trigger*Enrichment() methods (~250 lines) with
 * one generic `enrich(type, identity)` method.
 *
 * Key design decisions:
 * - All form reads happen INSIDE the `form.update()` callback to avoid stale data (B3)
 * - AbortController cancels in-flight enrichments when the same item is re-enriched (S7)
 * - Simple `hasUserContent()` helper replaces non-obvious index-based checks (B15)
 */
@Injectable()
export class EnrichmentOrchestratorService implements OnDestroy {
    private state = inject(PlaybookFormStateService);
    private llmService = inject(LlmPlaybookService);

    // ========================================================================
    // Enrichment Loading State — tracks by identity string
    // ========================================================================

    /** Set of trait names currently being enriched (for loading indicators) */
    readonly enrichingTraitNames = signal<Set<string>>(new Set());
    /** Set of guideline categories currently being enriched */
    readonly enrichingGuidelineCategories = signal<Set<string>>(new Set());
    /** Set of word theme categories currently being enriched */
    readonly enrichingWordThemeCategories = signal<Set<string>>(new Set());
    /** Set of forbidden terms currently being enriched */
    readonly enrichingForbiddenTerms = signal<Set<string>>(new Set());
    /** Set of example categories currently being enriched */
    readonly enrichingExampleCategories = signal<Set<string>>(new Set());
    /** Set of pronoun languages currently being enriched */
    readonly enrichingPronounLanguages = signal<Set<string>>(new Set());

    /**
     * AbortController map for cancelling in-flight enrichments.
     * Key format: `${type}:${identity}` (e.g., `trait:Bold`, `pronoun:German`)
     */
    private abortControllers = new Map<string, AbortController>();

    /**
     * B6: Sequence numbers to prevent stale responses from overwriting newer state.
     * Each enrichment key gets an incrementing counter; only the latest request may apply results.
     */
    private enrichmentSeq = new Map<string, number>();

    /** Abort all in-flight enrichments and clean up state when component is destroyed. */
    ngOnDestroy(): void {
        for (const controller of this.abortControllers.values()) {
            controller.abort();
        }
        this.abortControllers.clear();
        this.enrichmentSeq.clear();
        // B2(R4): Reset all enriching state signals to prevent stale loading indicators
        this.enrichingTraitNames.set(new Set());
        this.enrichingGuidelineCategories.set(new Set());
        this.enrichingWordThemeCategories.set(new Set());
        this.enrichingForbiddenTerms.set(new Set());
        this.enrichingExampleCategories.set(new Set());
        this.enrichingPronounLanguages.set(new Set());
    }

    /**
     * Fire-and-forget LLM enrichment for any enrichment type.
     * Updates the form in-place when the response arrives,
     * but only fills fields the user has NOT already edited.
     */
    async enrich(type: EnrichmentType, identity: string): Promise<void> {
        if (!this.state.llmAvailable() || !this.state.form().manifesto) return;

        // Cancel any in-flight enrichment for the same type:identity
        const abortKey = `${type}:${identity}`;
        this.abortControllers.get(abortKey)?.abort();
        const controller = new AbortController();
        this.abortControllers.set(abortKey, controller);

        // B6: Increment sequence number — only the latest request may write results
        const seq = (this.enrichmentSeq.get(abortKey) ?? 0) + 1;
        this.enrichmentSeq.set(abortKey, seq);

        this.setEnriching(type, identity, true);

        try {
            const context = this.state.buildEnrichmentContext();

            switch (type) {
                case 'trait':
                    await this.enrichTrait(identity, context, controller.signal);
                    break;
                case 'guideline':
                    await this.enrichGuideline(identity, context, controller.signal);
                    break;
                case 'wordTheme':
                    await this.enrichWordTheme(identity, context, controller.signal);
                    break;
                case 'forbidden':
                    await this.enrichForbidden(identity, context, controller.signal);
                    break;
                case 'example':
                    await this.enrichExample(identity, context, controller.signal);
                    break;
                case 'pronoun':
                    await this.enrichPronoun(identity, context, controller.signal);
                    break;
            }
        } catch (error) {
            if ((error as Error)?.name !== 'AbortError') {
                logger.debug(`[Enrichment] ${type} failed for:`, identity);
            }
        } finally {
            // B6: Only clear enriching state if this is still the latest request
            if (this.enrichmentSeq.get(abortKey) === seq) {
                this.setEnriching(type, identity, false);
            }
            this.abortControllers.delete(abortKey);
        }
    }

    // ========================================================================
    // Tracking Signal Management
    // ========================================================================

    /**
     * Update the loading state signal for a given enrichment type and identity.
     * @param type — the enrichment type (trait, guideline, wordTheme, etc.)
     * @param identity — the item identity string (e.g. trait name, category)
     * @param active — true to mark as enriching, false to clear
     */
    private setEnriching(type: EnrichmentType, identity: string, active: boolean): void {
        const signalMap: Record<EnrichmentType, WritableSignal<Set<string>>> = {
            trait: this.enrichingTraitNames,
            guideline: this.enrichingGuidelineCategories,
            wordTheme: this.enrichingWordThemeCategories,
            forbidden: this.enrichingForbiddenTerms,
            example: this.enrichingExampleCategories,
            pronoun: this.enrichingPronounLanguages,
        };

        const sig = signalMap[type];
        sig.update(set => {
            const next = new Set(set);
            if (active) {
                next.add(identity);
            } else {
                next.delete(identity);
            }
            return next;
        });
    }

    // ========================================================================
    // Type-Specific Enrichment Logic
    // ========================================================================

    /**
     * Enrich a tone pillar: fills description, intensity, and example phrases if empty.
     * B3 fix: all form reads/mutations happen inside form.update() callback.
     * @param traitName — the name of the trait to enrich
     * @param context — the enrichment context built from the current form state
     * @param signal — AbortSignal for cancellation
     */
    private async enrichTrait(traitName: string, context: EnrichmentContext, signal: AbortSignal): Promise<void> {
        const enrichment = await this.llmService.enrichCustomTrait(traitName, context);
        if (!enrichment || signal.aborted) return;

        // B3 fix: All form reads and mutations happen inside form.update() callback
        this.state.form.update(form => {
            const pillars = form.tone.pillars;
            const actualIndex = pillars.findIndex(p => p.name === traitName);
            if (actualIndex === -1) return form;

            const pillar = pillars[actualIndex];
            const updatedPillar = {
                ...pillar,
                description: !pillar.description ? enrichment.description : pillar.description,
                intensity: pillar.intensity === 'moderate' ? enrichment.intensity : pillar.intensity,
                examplePhrases: (!pillar.examplePhrases || pillar.examplePhrases.length === 0)
                    ? enrichment.examplePhrases : pillar.examplePhrases,
            };

            return {
                ...form,
                tone: { ...form.tone, pillars: pillars.map((p, idx) => idx === actualIndex ? updatedPillar : p) }
            };
        });
    }

    /**
     * Enrich a communication guideline: fills guideline text and priority if empty.
     * @param category — the guideline category to enrich
     * @param context — the enrichment context
     * @param signal — AbortSignal for cancellation
     */
    private async enrichGuideline(category: string, context: EnrichmentContext, signal: AbortSignal): Promise<void> {
        const enrichment = await this.llmService.enrichCustomGuideline(category, context);
        if (!enrichment || signal.aborted) return;

        this.state.form.update(form => {
            const rules = form.rules;
            const actualIndex = rules.findIndex(r => r.category === category);
            if (actualIndex === -1) return form;

            const rule = rules[actualIndex];
            const updatedRule = {
                ...rule,
                guideline: !rule.guideline ? enrichment.guideline : rule.guideline,
                priority: rule.priority === 'should' ? enrichment.priority : rule.priority,
            };

            return {
                ...form,
                rules: rules.map((r, idx) => idx === actualIndex ? updatedRule : r)
            };
        });
    }

    /**
     * Enrich a word theme (recommended phrase group): fills terms if the group is empty.
     * @param category — the word theme category to enrich
     * @param context — the enrichment context
     * @param signal — AbortSignal for cancellation
     */
    private async enrichWordTheme(category: string, context: EnrichmentContext, signal: AbortSignal): Promise<void> {
        const enrichment = await this.llmService.enrichWordTheme(category, context);
        if (!enrichment || signal.aborted) return;

        this.state.form.update(form => {
            const groups = form.vocabulary.recommendedPhrases;
            const idx = groups.findIndex(g => g.category === category);
            if (idx === -1) return form;

            if (groups[idx].terms.length === 0) {
                return {
                    ...form,
                    vocabulary: {
                        ...form.vocabulary,
                        recommendedPhrases: groups.map((g, i) =>
                            i === idx ? { ...g, terms: enrichment.terms } : g
                        )
                    }
                };
            }
            return form;
        });
    }

    /**
     * Enrich a forbidden term: fills the reason if empty.
     * @param term — the forbidden term to enrich
     * @param context — the enrichment context
     * @param signal — AbortSignal for cancellation
     */
    private async enrichForbidden(term: string, context: EnrichmentContext, signal: AbortSignal): Promise<void> {
        const enrichment = await this.llmService.enrichForbiddenReason(term, context);
        if (!enrichment || signal.aborted) return;

        this.state.form.update(form => {
            const terms = form.vocabulary.forbiddenTerms;
            const idx = terms.findIndex(t => t.term === term);
            if (idx === -1) return form;

            if (!terms[idx].reason) {
                return {
                    ...form,
                    vocabulary: {
                        ...form.vocabulary,
                        forbiddenTerms: terms.map((t, i) =>
                            i === idx ? { ...t, reason: enrichment.reason } : t
                        )
                    }
                };
            }
            return form;
        });
    }

    /**
     * Enrich an example category: fills source/translated/note rows if the user hasn't entered any.
     * B15 fix: simplified empty-check — only fills if no user source text exists.
     * @param category — the example category to enrich
     * @param context — the enrichment context
     * @param signal — AbortSignal for cancellation
     */
    private async enrichExample(category: string, context: EnrichmentContext, signal: AbortSignal): Promise<void> {
        const enrichment = await this.llmService.enrichPhraseTheme(category, 'examples', context);
        if (!enrichment || !enrichment.examples.length || signal.aborted) return;

        this.state.form.update(form => {
            const cats = form.examples;
            const idx = cats.findIndex(c => c.category === category);
            if (idx === -1) return form;

            // B15 fix: Simplified empty-check — only fill if user hasn't entered any source text
            const hasUserContent = cats[idx].examples.some(e => !!e.source);
            if (!hasUserContent) {
                return {
                    ...form,
                    examples: cats.map((c, i) =>
                        i === idx ? {
                            ...c,
                            examples: enrichment.examples.map((e: { source: string; translated?: string; note?: string }) => ({
                                source: e.source,
                                translated: e.translated || '',
                                note: e.note || ''
                            }))
                        } : c
                    )
                };
            }
            return form;
        });
    }

    /**
     * Enrich a pronoun policy: fills formality, gender approach, and notes
     * if they still match the defaults (user hasn't changed them).
     * @param language — the language of the pronoun policy to enrich
     * @param context — the enrichment context
     * @param signal — AbortSignal for cancellation
     */
    private async enrichPronoun(language: string, context: EnrichmentContext, signal: AbortSignal): Promise<void> {
        const enrichment = await this.llmService.enrichPronounPolicy(language, context);
        if (!enrichment || signal.aborted) return;

        this.state.form.update(form => {
            const policies = form.vocabulary.pronounPolicies;
            const idx = policies.findIndex(p => p.language === language);
            if (idx === -1) return form;

            const policy = policies[idx];

            // Only overwrite if value matches the default (user hasn't changed it)
            const defaultFormality = 'informal';
            const defaultGender = 'neutral';

            const updatedPolicy = {
                ...policy,
                formality: policy.formality === defaultFormality ? enrichment.formality : policy.formality,
                genderApproach: policy.genderApproach === defaultGender ? enrichment.genderApproach : policy.genderApproach,
                notes: !policy.notes ? enrichment.notes : policy.notes,
            };

            return {
                ...form,
                vocabulary: {
                    ...form.vocabulary,
                    pronounPolicies: policies.map((p, i) => i === idx ? updatedPolicy : p)
                }
            };
        });
    }
}
