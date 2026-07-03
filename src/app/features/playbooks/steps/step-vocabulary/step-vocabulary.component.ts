/**
 * StepVocabularyComponent — Step 3: Words & Terms in the playbook wizard.
 *
 * Manages three vocabulary categories:
 * 1. Key Vocabulary (recommended phrases) — grouped by theme, each group has terms
 * 2. Forbidden Terms — words/phrases to avoid with reasons
 * 3. Keep in Original (Do Not Translate) — brand terms that stay untranslated
 *
 * When the user adds a new word theme or forbidden term, the
 * EnrichmentOrchestratorService fires a background LLM call to
 * auto-fill terms (for themes) or reasons (for forbidden terms).
 *
 * All mutations are immutable (spread + map) to work with Angular's
 * OnPush change detection and zoneless signals.
 */

import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlaybookFormStateService } from '../../playbook-form-state.service';
import { EnrichmentOrchestratorService } from '../../enrichment-orchestrator.service';
import { extractInputValue } from '../../../../shared/utils/dom.utils';
import { isGarbageValue } from '../../playbook-validation.utils';

@Component({
    selector: 'app-step-vocabulary',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule],
    templateUrl: './step-vocabulary.component.html',
    styleUrl: './step-vocabulary.component.css',
})
export class StepVocabularyComponent {
    /** Central form state — provides vocabulary data as signals */
    readonly state = inject(PlaybookFormStateService);

    /** Enrichment orchestrator — fires LLM calls to pre-fill terms and reasons */
    readonly enricher = inject(EnrichmentOrchestratorService);

    // ============================================================
    // Immutable Field Update Helpers
    // ============================================================

    /**
     * Update the category name of a recommended phrase group.
     * @param groupIndex — the array index of the phrase group
     * @param value — the new category name
     */
    updateGroupCategory(groupIndex: number, value: string): void {
        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                recommendedPhrases: f.vocabulary.recommendedPhrases.map((g, i) =>
                    i === groupIndex ? { ...g, category: value, origin: 'user' as const } : g
                )
            }
        }));
    }

    /**
     * Update a field on a forbidden term entry.
     * @param index — the array index of the forbidden term
     * @param field — the field key ('term' or 'reason')
     * @param value — the new string value
     */
    updateForbiddenField(index: number, field: 'term' | 'reason', value: string): void {
        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                forbiddenTerms: f.vocabulary.forbiddenTerms.map((t, i) =>
                    i === index ? { ...t, [field]: value, origin: 'user' as const } : t
                )
            }
        }));
    }

    // ============================================================
    // Key Vocabulary (Recommended Phrases)
    // ============================================================

    /**
     * Add a new word theme (recommended phrase group) from input or ghost card.
     * Triggers LLM enrichment to auto-fill terms for the new theme.
     * @param eventOrValue — either a DOM Event (from keydown.enter) or a string (from ghost card)
     */
    addCustomWordTheme(eventOrValue: Event | string): void {
        const category = extractInputValue(eventOrValue);
        if (!category || isGarbageValue(category)) return;

        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                recommendedPhrases: [...f.vocabulary.recommendedPhrases, { category, terms: [], language: undefined, origin: 'user' as const }],
            }
        }));

        if (this.state.llmAvailable() && this.state.form().manifesto) {
            this.enricher.enrich('wordTheme', category);
        }
    }

    /**
     * Remove a recommended phrase group by index.
     * @param i — the array index of the group to remove
     */
    removeRecommendedGroup(i: number): void {
        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                recommendedPhrases: f.vocabulary.recommendedPhrases.filter((_, idx) => idx !== i)
            }
        }));
    }

    /**
     * Add a term to a recommended phrase group on Enter.
     * Performs duplicate check within the group (B11).
     * @param groupIndex — the array index of the target group
     * @param event — the keyboard event from the input field
     */
    addRecommendedTerm(groupIndex: number, event: Event): void {
        const input = event.target as HTMLInputElement;
        const term = input.value.trim();
        if (term) {
            // B11: Duplicate check within the group
            const group = this.state.form().vocabulary.recommendedPhrases[groupIndex];
            if (group?.terms.some(t => t.toLowerCase() === term.toLowerCase())) {
                event.preventDefault();
                return;
            }
            this.state.form.update(f => ({
                ...f,
                vocabulary: {
                    ...f.vocabulary,
                    recommendedPhrases: f.vocabulary.recommendedPhrases.map((g, idx) =>
                        idx === groupIndex ? { ...g, terms: [...g.terms, term], origin: 'user' as const } : g
                    )
                }
            }));
            input.value = '';
        }
        event.preventDefault();
    }

    /**
     * Remove a term from a recommended phrase group.
     * @param groupIndex — the array index of the phrase group
     * @param termIndex — the index of the term to remove within the group
     */
    removeRecommendedTerm(groupIndex: number, termIndex: number): void {
        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                recommendedPhrases: f.vocabulary.recommendedPhrases.map((g, idx) =>
                    idx === groupIndex ? { ...g, terms: g.terms.filter((_, ti) => ti !== termIndex), origin: 'user' as const } : g
                )
            }
        }));
    }

    // ============================================================
    // Forbidden Terms
    // ============================================================

    /**
     * Add a new forbidden term from input or ghost card.
     * Performs duplicate check (B11) and triggers LLM enrichment for the reason.
     * @param eventOrValue — either a DOM Event (from keydown.enter) or a string (from ghost card)
     */
    addCustomForbidden(eventOrValue: Event | string): void {
        const term = extractInputValue(eventOrValue);
        if (!term || isGarbageValue(term)) return;
        // B11: Duplicate check
        if (this.state.form().vocabulary.forbiddenTerms.some(t => t.term.toLowerCase() === term.toLowerCase())) return;

        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                forbiddenTerms: [...f.vocabulary.forbiddenTerms, { term, reason: '', origin: 'user' as const }],
            }
        }));

        if (this.state.llmAvailable() && this.state.form().manifesto) {
            this.enricher.enrich('forbidden', term);
        }
    }

    /**
     * Remove a forbidden term by index.
     * @param i — the array index of the term to remove
     */
    removeForbidden(i: number): void {
        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                forbiddenTerms: f.vocabulary.forbiddenTerms.filter((_, idx) => idx !== i)
            }
        }));
    }

    // ============================================================
    // Keep in Original (Do Not Translate)
    // ============================================================

    /**
     * Add a "do not translate" term from input or ghost card.
     * Performs duplicate check (B11).
     * @param eventOrValue — either a DOM Event (from keydown.enter) or a string (from ghost card)
     */
    addDNT(eventOrValue: Event | string): void {
        const term = extractInputValue(eventOrValue);
        if (!term) return;
        // B11: Duplicate check
        if (this.state.form().vocabulary.doNotTranslate.some(t => t.toLowerCase() === term.toLowerCase())) return;

        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                doNotTranslate: [...f.vocabulary.doNotTranslate, term]
            }
        }));
    }

    /**
     * Remove a "do not translate" term by index.
     * @param i — the array index of the term to remove
     */
    removeDNT(i: number): void {
        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                doNotTranslate: f.vocabulary.doNotTranslate.filter((_, idx) => idx !== i)
            }
        }));
    }
}
