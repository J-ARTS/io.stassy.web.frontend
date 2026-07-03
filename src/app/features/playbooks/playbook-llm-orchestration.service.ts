/**
 * PlaybookLlmOrchestrationService — LLM draft generation orchestrator (M1).
 *
 * Manages the full lifecycle of LLM-assisted content generation across
 * the 7-step playbook wizard. Responsibilities:
 *
 * - Context fingerprinting: detects when identity/voice data changed between
 *   step navigations to decide whether to regenerate LLM drafts.
 * - Step 2 generation (Create mode): identity context -> voice suggestions
 * - Step 2 cascade (Edit mode): identity delta -> review existing voice items
 *   via Suggestion Wizard (keep/update/remove/add).
 * - Step 3 generation (Create mode): voice context -> vocabulary suggestions
 * - Step 3 vocabulary review (Edit mode): voice delta -> review existing
 *   vocabulary via Suggestion Wizard.
 * - Pre-filling: populates empty form fields from LLM drafts (never overwrites
 *   user data).
 * - Suggestion builders: converts LLM review responses into SuggestionGroup[]
 *   for the Suggestion Wizard component.
 * - Apply accepted suggestions: merges wizard decisions back into the form.
 *
 * Component-scoped — instantiated per PlaybookFormComponent.
 *
 * See the EDIT-MODE META-RULES block below for the architectural contract
 * governing origin tracking, cascade behavior, and data safety.
 */

import { Injectable, inject, ApplicationRef } from '@angular/core';
import { logger } from '../../shared/utils/logger.util';
import { sanitizeLlmError } from '../../shared/utils/llm-sanitize.util';
import { ToastService } from '../../shared/toast/toast.service';
import { PlaybookFormStateService } from './playbook-form-state.service';
import { LlmPlaybookService, IdentityContext, VoiceContext, DeltaVocabularyContext, EditReviewContext, VocabularyReviewContext } from './llm/llm-playbook.service';
import { EditReviewResponse, VocabularyReviewResponse } from './llm/llm.models';
import { PlaybookFormStep, Step2Suggestions, Step3Suggestions, TonePillar, CommunicationRule, VoiceCharacteristic, RecommendedPhraseGroup, ForbiddenTerm, getContentOrigin } from './playbook.models';
import { SuggestionGroup, EditSuggestion } from './playbook-suggestion.models';

// ========================================================================
// Voice Delta — tracks what changed in Step 2 between navigations
// ========================================================================

export interface VoiceDelta {
    /** Tone pillars present in the current state but not in the previous snapshot */
    addedTraits: TonePillar[];
    /** Tone pillars present in the previous snapshot but removed from the current state */
    removedTraits: TonePillar[];
    /** Communication rules present in the current state but not in the previous snapshot */
    addedGuidelines: CommunicationRule[];
    /** Communication rules present in the previous snapshot but removed from the current state */
    removedGuidelines: CommunicationRule[];
    /** Whether the voice statement text changed between snapshots */
    voiceStatementChanged: boolean;
    /** True when there are any changes at all */
    hasAnyDelta: boolean;
    /** True only for additions (traits/guidelines) — the only actionable delta for Step 3 */
    hasActionableDelta: boolean;
}

/**
 * Compare two Voice & Tone states to produce a delta.
 *
 * Compares traits by name (case-insensitive) and guidelines by category
 * (case-insensitive). The resulting delta drives two decisions:
 * - hasAnyDelta: whether anything changed at all (used for vocabulary review trigger)
 * - hasActionableDelta: whether there are additions only (used for delta vocabulary fallback)
 *
 * @param previous — the snapshot captured when entering Step 2
 * @param current — the current form state when leaving Step 2
 * @returns VoiceDelta describing all additions, removals, and statement changes
 */
function computeVoiceDelta(
    previous: { pillars: readonly TonePillar[]; rules: readonly CommunicationRule[]; voiceStatement: string },
    current: { pillars: readonly TonePillar[]; rules: readonly CommunicationRule[]; voiceStatement: string },
): VoiceDelta {
    const prevTraitNames = new Set(previous.pillars.map(p => p.name.toLowerCase()));
    const currTraitNames = new Set(current.pillars.map(p => p.name.toLowerCase()));

    const addedTraits = current.pillars.filter(p => !prevTraitNames.has(p.name.toLowerCase()));
    const removedTraits = previous.pillars.filter(p => !currTraitNames.has(p.name.toLowerCase()));

    const prevGuideCats = new Set(previous.rules.map(r => r.category.toLowerCase()));
    const currGuideCats = new Set(current.rules.map(r => r.category.toLowerCase()));

    const addedGuidelines = current.rules.filter(r => !prevGuideCats.has(r.category.toLowerCase()));
    const removedGuidelines = previous.rules.filter(r => !currGuideCats.has(r.category.toLowerCase()));

    const voiceStatementChanged = previous.voiceStatement.trim() !== current.voiceStatement.trim();

    const hasAnyDelta = addedTraits.length > 0 || removedTraits.length > 0
        || addedGuidelines.length > 0 || removedGuidelines.length > 0
        || voiceStatementChanged;

    const hasActionableDelta = addedTraits.length > 0 || addedGuidelines.length > 0;

    return { addedTraits, removedTraits, addedGuidelines, removedGuidelines, voiceStatementChanged, hasAnyDelta, hasActionableDelta };
}

/**
 * EDIT-MODE META-RULES (Architecture Contract)
 *
 * 1. USER DATA IS SACRED
 *    origin:'user' → NEVER replaced. origin:'llm' → CAN be replaced.
 *    Missing origin → 'user' (conservative). Voice statement → never replaced.
 *
 * 2. EDIT IMPACT IS PROPORTIONAL
 *    Cascade triggers: headline, manifesto, contentType, audience, surface, language
 *    No cascade: name (just rename), translationMode
 *    Voice additions → delta vocabulary. Voice removals → no auto-cascade.
 *
 * 3. ORIGIN TRACKING IS THE GATEKEEPER
 *    LLM items tagged origin:'llm'. User items tagged origin:'user'.
 *    The Suggestion Wizard enforces this boundary — user reviews all changes.
 *
 * 4. NO BLIND CASCADE
 *    origin:'user' survives every cascade. Max one step at a time.
 *    Step 1→2 cascade naturally feeds Step 2→3 delta via snapshot comparison.
 *
 * Method routing (enforced by PlaybookFormComponent):
 *   Create mode: triggerLlmStep2() → triggerLlmStep3()
 *   Edit Step 1→2: triggerEditStep2() → buildStep2SuggestionsFromReview() → Wizard → applyAcceptedSuggestions()
 *   Edit Step 2→3: triggerVocabularyReview() → buildVocabularyReviewSuggestions() → Wizard → applyAcceptedSuggestions()
 */
@Injectable()
export class PlaybookLlmOrchestrationService {
    /** Central form state — all playbook fields as signals */
    private readonly state = inject(PlaybookFormStateService);
    /** LLM service — makes the actual API calls to the LLM proxy */
    private readonly llmService = inject(LlmPlaybookService);
    /** Toast service — shows transient status messages to the user */
    private readonly toast = inject(ToastService);
    /** ApplicationRef — used to force zoneless change detection after async wizard operations */
    private readonly appRef = inject(ApplicationRef);

    /** Context fingerprints for detecting identity/voice changes between step navigations. */
    private lastStep2ContextKey = '';
    private lastStep3ContextKey = '';
    private stepFingerprints: Record<string, string> = {};

    /** Generation counters to discard stale orchestration results from concurrent calls */
    private step2OrchGenId = 0;
    private step3OrchGenId = 0;

    /** Snapshot of Step 2 voice data for delta detection (captured when entering Step 2). */
    private step2Snapshot: { pillars: TonePillar[]; rules: CommunicationRule[]; voiceStatement: string } | null = null;

    /** Snapshot of Step 1 cascade-relevant fields (captured when entering edit mode). */
    private step1Snapshot: Record<string, string> | null = null;

    /** Flag: Step 1→2 cascade was triggered — vocabulary review should fire even if V&T didn't change. */
    private editCascadeTriggered = false;

    // ========================================================================
    // Step Fingerprinting (Change Detection)
    // ========================================================================

    /**
     * Build a fingerprint string from a context object for change detection.
     * Uses JSON.stringify for deterministic comparison.
     * @param context — any object to fingerprint (IdentityContext, VoiceContext, etc.)
     * @returns JSON string suitable for equality comparison
     */
    buildContextFingerprint(context: object): string {
        return JSON.stringify(context);
    }

    /**
     * Build a fingerprint for the relevant form data of a given step.
     * Used to detect whether the user actually changed anything during a back-navigation.
     * @param step — the wizard step to fingerprint
     * @param customContentType — optional custom content type label (for brand-identity step)
     * @returns JSON string of the step's relevant form fields
     */
    buildStepFingerprint(step: PlaybookFormStep, customContentType?: string): string {
        const f = this.state.form();
        switch (step) {
            case 'brand-identity':
                return JSON.stringify({
                    name: f.name, headline: f.headline, manifesto: f.manifesto,
                    contentType: f.content.type, surface: f.content.surface,
                    audience: f.content.audience,
                    language: f.language ?? '',
                    translationMode: f.translationIntent?.mode,
                    customContentType: customContentType ?? '',
                });
            case 'voice-dna':
                return JSON.stringify({
                    voiceStatement: f.tone.voiceStatement,
                    pillars: f.tone.pillars,
                    rules: f.rules,
                });
            case 'vocabulary':
                return JSON.stringify({
                    vocabulary: f.vocabulary,
                    messaging: f.messaging,
                });
            case 'address-gender':
                return JSON.stringify({
                    pronounPolicies: f.vocabulary.pronounPolicies,
                });
            default:
                return '';
        }
    }

    /**
     * Capture the current Step 2 voice data so we can compute a delta when the user leaves.
     * Call this when the user enters Step 2 (voice-dna).
     */
    snapshotStep2ForDelta(): void {
        const f = this.state.form();
        this.step2Snapshot = {
            pillars: [...f.tone.pillars],
            rules: [...f.rules],
            voiceStatement: f.tone.voiceStatement ?? '',
        };
    }

    /**
     * Compute delta between the Step 2 snapshot and the current form state.
     * @returns VoiceDelta if a snapshot exists, null if snapshotStep2ForDelta() was never called
     */
    computeStep2Delta(): VoiceDelta | null {
        if (!this.step2Snapshot) return null;
        const f = this.state.form();
        return computeVoiceDelta(this.step2Snapshot, {
            pillars: f.tone.pillars,
            rules: f.rules,
            voiceStatement: f.tone.voiceStatement ?? '',
        });
    }

    /**
     * Capture Step 1 baseline when entering edit mode.
     * Only cascade-relevant fields are tracked — 'name' is deliberately excluded
     * because name changes never trigger cascade (rename ≠ rebrand).
     */
    snapshotStep1ForEdit(): void {
        const f = this.state.form();
        this.step1Snapshot = {
            headline: f.headline ?? '',
            manifesto: f.manifesto ?? '',
            contentType: f.content.type,
            surface: f.content.surface ?? '',
            audience: f.content.audience ?? '',
            language: f.language ?? '',
            translationMode: f.translationIntent.mode ?? '',
        };
    }

    /**
     * Determines whether Step 1 changes require Step 2 cascade.
     * Cascade fields: headline, manifesto, contentType, audience, surface, language.
     * No-cascade fields: name (just rename), translationMode.
     * @param customContentType — optional custom content type label for comparison
     * @returns true if any cascade-triggering field changed since snapshotStep1ForEdit()
     */
    shouldCascadeStep2(customContentType?: string): boolean {
        if (!this.step1Snapshot) return false; // No baseline → no cascade

        const f = this.state.form();
        const cascadeFields: Record<string, string> = {
            headline: f.headline ?? '',
            manifesto: f.manifesto ?? '',
            contentType: f.content.type === 'custom' ? (customContentType || 'custom') : f.content.type,
            surface: f.content.surface ?? '',
            audience: f.content.audience ?? '',
            language: f.language ?? '',
        };

        for (const [key, current] of Object.entries(cascadeFields)) {
            if (current !== (this.step1Snapshot[key] ?? '')) return true;
        }
        return false;
    }

    /**
     * Snapshot the current step fingerprint so we can detect changes later.
     * @param step — the wizard step to snapshot
     * @param customContentType — optional custom content type label
     */
    snapshotStepFingerprint(step: PlaybookFormStep, customContentType?: string): void {
        const fp = this.buildStepFingerprint(step, customContentType);
        if (fp) this.stepFingerprints[step] = fp;
    }

    /**
     * Check if a step's form data changed since the last snapshot.
     * @param step — the wizard step to check
     * @param customContentType — optional custom content type label
     * @returns true if the fingerprint differs from the stored snapshot (or was never snapshotted)
     */
    hasStepChanged(step: PlaybookFormStep, customContentType?: string): boolean {
        const previous = this.stepFingerprints[step];
        if (!previous) return true; // Never snapshotted → treat as changed
        return this.buildStepFingerprint(step, customContentType) !== previous;
    }

    // ========================================================================
    // LLM AI-Draft — Trigger & Pre-Fill
    // ========================================================================

    /**
     * Trigger LLM generation for Step 2 (Voice & Tone) when leaving Step 1.
     * Runs async in the background — navigates immediately, pre-fills when done.
     * Auto-invalidates the draft if identity fields changed since last generation.
     * @param customContentType — optional custom content type label to include in the context
     */
    async triggerLlmStep2(customContentType?: string): Promise<void> {
        if (!this.state.llmAvailable()) return;

        const f = this.state.form();
        // Need at least a name and manifesto for meaningful generation
        if (!f.name?.trim() || !f.manifesto?.trim()) return;

        // Build context BEFORE the guard so we can compare fingerprints
        const context: IdentityContext = {
            name: f.name,
            headline: f.headline || undefined,
            manifesto: f.manifesto,
            contentType: f.content.type === 'custom' ? (customContentType || 'custom') : f.content.type,
            customContentType: f.content.type === 'custom' ? customContentType || undefined : undefined,
            surface: f.content.surface || undefined,
            audience: f.content.audience || undefined,
            language: f.language || 'English',
            translationMode: f.translationIntent.mode || undefined,
        };

        const contextKey = this.buildContextFingerprint(context);

        // If autogen produced a full playbook, skip UNLESS user changed identity data
        if (this.state.autogenFullPlaybookApplied()) {
            if (contextKey === this.lastStep2ContextKey || !this.lastStep2ContextKey) return;
            // User modified Step 1 after autogen → clear the flag so LLM regenerates
            this.state.autogenFullPlaybookApplied.set(false);
        }

        // If we have a draft, check if the context changed since last generation
        if (this.state.llmDraft()?.step2 && this.state.llmState() === 'done') {
            if (contextKey === this.lastStep2ContextKey) return; // Same context → keep existing draft
            // Context changed → invalidate old drafts and regenerate
            this.llmService.clearCache();
            this.state.llmDraft.set({ ...this.state.llmDraft(), step2: undefined, step3: undefined });
            this.lastStep3ContextKey = ''; // Cascade: Step 3 depends on Step 2 output
        }

        this.state.llmStep2State.set('generating');
        this.state.llmError.set('');
        const genId = ++this.step2OrchGenId;

        try {
            const result = await this.llmService.generateFromIdentity(context);
            // Discard if a newer call has started (user navigated back and forth quickly)
            if (genId !== this.step2OrchGenId) return;
            if (result.step2) {
                this.state.llmDraft.set({ ...this.state.llmDraft(), step2: result.step2 });
                this.preFillStep2FromDraft(result.step2);
                this.lastStep2ContextKey = contextKey; // Store fingerprint after successful generation
                this.state.llmStep2State.set('done');
            } else {
                this.state.llmStep2State.set('idle');
            }
        } catch (error) {
            if (genId !== this.step2OrchGenId) return; // Stale error — ignore
            logger.warn('[LLM] Step 2 generation failed:', error);
            this.state.llmError.set(sanitizeLlmError(error));
            this.state.llmStep2State.set('error');
        }
    }

    /**
     * Edit-mode Step 1->2 cascade: Regenerates voice suggestions and replaces
     * only origin:'llm' items. User items (origin:'user') are preserved.
     *
     * Fires when cascade-triggering fields changed (headline, manifesto,
     * contentType, audience, surface, language).
     * Does NOT fire for: name (just rename), translationMode.
     * @param customContentType — optional custom content type label
     */
    async triggerEditStep2(customContentType?: string): Promise<void> {
        if (!this.state.llmAvailable()) return;

        // Check if any cascade-triggering field actually changed
        if (!this.shouldCascadeStep2(customContentType)) {
            logger.debug('[LLM-Edit] No cascade-triggering Step 1 changes — skipping');
            return;
        }

        const f = this.state.form();
        if (!f.name?.trim() || !f.manifesto?.trim()) return;

        // Build IdentityContext — same as triggerLlmStep2 + cascade-awareness
        const context: IdentityContext = {
            name: f.name,
            headline: f.headline || undefined,
            manifesto: f.manifesto,
            contentType: f.content.type === 'custom' ? (customContentType || 'custom') : f.content.type,
            customContentType: f.content.type === 'custom' ? customContentType || undefined : undefined,
            surface: f.content.surface || undefined,
            audience: f.content.audience || undefined,
            language: f.language || 'English',
            translationMode: f.translationIntent.mode || undefined,
            // Cascade-awareness: pass existing user content so LLM generates complementary suggestions
            existingUserTraits: f.tone.pillars
                .filter(p => getContentOrigin(p) === 'user')
                .map(p => ({ name: p.name, description: p.description })),
            existingUserGuidelines: f.rules
                .filter(r => getContentOrigin(r) === 'user')
                .map(r => ({ category: r.category, guideline: r.guideline })),
        };

        this.state.llmStep2State.set('generating');
        this.state.llmError.set('');
        const genId = ++this.step2OrchGenId;

        try {
            logger.debug('[LLM-Edit] Step 1→2 cascade: reviewing voice items');
            this.toast.info('Reviewing your voice profile…');

            // Mark that a cascade was triggered — vocabulary review will fire
            this.editCascadeTriggered = true;

            // Phase C: Try the full Edit Review prompt first — reviews ALL existing items
            const reviewContext: EditReviewContext = {
                name: f.name,
                headline: f.headline || undefined,
                manifesto: f.manifesto,
                contentType: context.contentType,
                customContentType: context.customContentType,
                surface: f.content.surface || undefined,
                audience: f.content.audience || undefined,
                language: f.language || 'English',
                translationMode: f.translationIntent.mode || undefined,
                voiceStatement: f.tone.voiceStatement || undefined,
                existingCharacteristics: (f.tone.voiceCharacteristics ?? []).map(c => ({
                    statement: c.statement,
                    origin: getContentOrigin(c) as 'user' | 'llm',
                })),
                existingTraits: f.tone.pillars.map(p => ({
                    name: p.name, description: p.description, intensity: p.intensity || 'moderate',
                    examplePhrases: p.examplePhrases, origin: getContentOrigin(p) as 'user' | 'llm',
                })),
                existingGuidelines: f.rules.map(r => ({
                    category: r.category, guideline: r.guideline, priority: r.priority,
                    origin: getContentOrigin(r) as 'user' | 'llm',
                })),
                // Identity delta — so the LLM knows WHAT changed
                previousIdentity: this.step1Snapshot ? {
                    headline: this.step1Snapshot['headline'] || undefined,
                    manifesto: this.step1Snapshot['manifesto'] || undefined,
                    contentType: this.step1Snapshot['contentType'] || undefined,
                    surface: this.step1Snapshot['surface'] || undefined,
                    audience: this.step1Snapshot['audience'] || undefined,
                    language: this.step1Snapshot['language'] || undefined,
                } : undefined,
            };

            const review = await this.llmService.reviewForEdit(reviewContext);
            if (genId !== this.step2OrchGenId) return;

            if (review) {
                // Full review — build rich suggestions with keep/update/remove + reasons
                logger.debug('[LLM-Edit] Review response: chars=%d, newChars=%d, traits=%d, newTraits=%d, rules=%d, newRules=%d',
                    review.voiceCharacteristicReview.length, review.newVoiceCharacteristics.length,
                    review.traitReview.length, review.newTraits.length,
                    review.guidelineReview.length, review.newGuidelines.length);
                const suggestions = this.buildStep2SuggestionsFromReview(review);
                if (suggestions.length > 0) {
                    this.state.pendingSuggestions.set(suggestions);
                    this.state.suggestionWizardOpen.set(true);
                    this.ensureWizardChangeDetection();
                    this.snapshotStep1ForEdit();
                    this.toast.info('Review the suggestions for your voice profile');
                } else {
                    // Review produced 0 actionable groups — show keep-only wizard if items exist
                    const keepGroups = this.buildKeepOnlyGroups();
                    if (keepGroups.length > 0) {
                        this.state.pendingSuggestions.set(keepGroups);
                        this.state.suggestionWizardOpen.set(true);
                        this.ensureWizardChangeDetection();
                        this.snapshotStep1ForEdit();
                        this.toast.info('We reviewed your voice profile — everything still fits');
                    } else {
                        this.snapshotStep1ForEdit();
                        this.toast.info('We reviewed your voice profile — no changes needed');
                    }
                }
            } else {
                // Fallback: reviewForEdit returned null → use standard generation
                logger.debug('[LLM-Edit] Edit Review unavailable — falling back to standard generation');
                const result = await this.llmService.generateFromIdentity(context);
                if (genId !== this.step2OrchGenId) return;

                if (result.step2) {
                    const suggestions = this.buildStep2Suggestions(result.step2);
                    if (suggestions.length > 0) {
                        this.state.pendingSuggestions.set(suggestions);
                        this.state.suggestionWizardOpen.set(true);
                        this.ensureWizardChangeDetection();
                        this.snapshotStep1ForEdit();
                        this.toast.info('Review the suggestions for your voice profile');
                    } else {
                        // Fallback produced 0 groups — show keep-only wizard if items exist
                        const keepGroups = this.buildKeepOnlyGroups();
                        if (keepGroups.length > 0) {
                            this.state.pendingSuggestions.set(keepGroups);
                            this.state.suggestionWizardOpen.set(true);
                            this.ensureWizardChangeDetection();
                            this.snapshotStep1ForEdit();
                            this.toast.info('We reviewed your voice profile — everything still fits');
                        } else {
                            this.snapshotStep1ForEdit();
                            this.toast.info('We reviewed your voice profile — no changes needed');
                        }
                    }
                } else {
                    // Still try keep-only wizard as last resort
                    const keepGroups = this.buildKeepOnlyGroups();
                    if (keepGroups.length > 0) {
                        this.state.pendingSuggestions.set(keepGroups);
                        this.state.suggestionWizardOpen.set(true);
                        this.ensureWizardChangeDetection();
                        this.snapshotStep1ForEdit();
                        this.toast.info('We reviewed your voice profile — everything still fits');
                    }
                }
            }
            this.state.llmStep2State.set('done');
        } catch (error) {
            if (genId !== this.step2OrchGenId) return;
            logger.warn('[LLM-Edit] Step 2 cascade failed:', error);
            this.state.llmError.set(sanitizeLlmError(error));
            this.state.llmStep2State.set('error');
            this.toast.warning('Voice update failed — your data is unchanged');
        }
    }

    /**
     * Trigger FULL LLM generation for Step 3 (Words & Examples) when leaving Step 2.
     * Standard flow — used for NEW playbook creation.
     * Generates vocabulary from scratch based on the full voice context.
     * Only pre-fills empty fields (never overwrites existing user data).
     * @param customContentType — optional custom content type label
     */
    async triggerLlmStep3(customContentType?: string): Promise<void> {
        if (!this.state.llmAvailable()) return;
        // Skip if autogen produced a full playbook AND user didn't change voice data
        if (this.state.autogenFullPlaybookApplied()) return;

        const f = this.state.form();
        // B10: Need some voice data to generate meaningful vocabulary
        const hasVoiceData = f.tone.pillars.length > 0
            || !!f.tone.voiceStatement?.trim()
            || (f.tone.voiceCharacteristics && f.tone.voiceCharacteristics.length > 0);
        if (!hasVoiceData) return;

        const context: VoiceContext = {
            name: f.name,
            contentType: f.content.type === 'custom' ? (customContentType || 'custom') : f.content.type,
            customContentType: f.content.type === 'custom' ? customContentType || undefined : undefined,
            surface: f.content.surface || undefined,
            audience: f.content.audience || undefined,
            language: f.language || 'English',
            voiceStatement: f.tone.voiceStatement || undefined,
            manifesto: f.manifesto || undefined,
            headline: f.headline || undefined,
            traits: f.tone.pillars.map(p => ({
                name: p.name,
                intensity: p.intensity || 'moderate',
                description: p.description || undefined,
            })),
            guidelines: f.rules.map(r => ({
                category: r.category,
                guideline: r.guideline,
            })),
            translationMode: f.translationIntent.mode || undefined,
        };

        const contextKey = this.buildContextFingerprint(context);

        // Same context as last generation → nothing to do
        if (this.state.llmDraft()?.step3 && contextKey === this.lastStep3ContextKey) return;

        // Context changed → clear cache + draft, then regenerate
        if (this.state.llmDraft()?.step3) {
            this.llmService.clearCache();
            this.state.llmDraft.set({ ...this.state.llmDraft(), step3: undefined });
        }

        this.state.llmStep3State.set('generating');
        this.state.llmError.set('');
        const genId = ++this.step3OrchGenId;

        try {
            const result = await this.llmService.generateFromVoice(context);
            if (genId !== this.step3OrchGenId) return;
            if (result.step3) {
                this.state.llmDraft.set({ ...this.state.llmDraft(), step3: result.step3 });
                this.preFillStep3FromDraft(result.step3);
                this.lastStep3ContextKey = contextKey;
                this.state.llmStep3State.set('done');
            } else {
                this.state.llmStep3State.set('idle');
            }
        } catch (error) {
            if (genId !== this.step3OrchGenId) return;
            logger.warn('[LLM] Step 3 generation failed:', error);
            this.state.llmError.set(sanitizeLlmError(error));
            this.state.llmStep3State.set('error');
        }
    }

    // ========================================================================
    // Delta LLM Flow — Edit Mode Only
    // ========================================================================

    /**
     * Trigger vocabulary review for Step 3 — used ONLY when editing an existing playbook.
     * Reviews ALL existing vocabulary items against the updated voice profile.
     * Replaces the old additions-only delta flow with a full review (keep/update/remove/add).
     *
     * Triggers when:
     * - Voice & Tone changed (hasStepChanged) OR
     * - Identity cascade was triggered (editCascadeTriggered) — e.g. language/audience changed
     *
     * This is a completely separate flow from triggerLlmStep3() — no fallback to full generation.
     * @param customContentType — optional custom content type label
     */
    async triggerVocabularyReview(customContentType?: string): Promise<void> {
        if (!this.state.llmAvailable()) return;

        // Check triggers: voice changed OR identity cascade happened
        const voiceChanged = this.computeStep2Delta()?.hasAnyDelta ?? false;
        const cascadeTriggered = this.editCascadeTriggered;

        if (!voiceChanged && !cascadeTriggered) {
            logger.debug('[LLM-VocabReview] No voice changes and no identity cascade — skipping');
            return;
        }

        // Reset cascade flag (consumed)
        this.editCascadeTriggered = false;

        const f = this.state.form();

        // Skip if no vocabulary to review and no voice context for new suggestions
        const hasVocab = f.vocabulary.recommendedPhrases.length > 0
            || f.vocabulary.forbiddenTerms.length > 0
            || f.vocabulary.doNotTranslate.length > 0;
        const hasVoice = f.tone.pillars.length > 0 || f.rules.length > 0;

        if (!hasVocab && !hasVoice) {
            logger.debug('[LLM-VocabReview] No vocabulary and no voice profile — skipping');
            return;
        }

        logger.debug('[LLM-VocabReview] Reviewing vocabulary: voiceChanged=%s, cascadeTriggered=%s',
            voiceChanged, cascadeTriggered);

        // Build review context with full voice profile + identity delta
        const resolvedContentType = f.content.type === 'custom'
            ? (customContentType || 'custom') : f.content.type;

        const reviewContext: VocabularyReviewContext = {
            name: f.name,
            headline: f.headline || undefined,
            manifesto: f.manifesto || undefined,
            contentType: resolvedContentType,
            customContentType: f.content.type === 'custom' ? customContentType || undefined : undefined,
            surface: f.content.surface || undefined,
            audience: f.content.audience || undefined,
            language: f.language || 'English',
            // Identity delta
            previousIdentity: this.step1Snapshot ? {
                headline: this.step1Snapshot['headline'] || undefined,
                manifesto: this.step1Snapshot['manifesto'] || undefined,
                contentType: this.step1Snapshot['contentType'] || undefined,
                surface: this.step1Snapshot['surface'] || undefined,
                audience: this.step1Snapshot['audience'] || undefined,
                language: this.step1Snapshot['language'] || undefined,
            } : undefined,
            // Current voice profile
            voiceStatement: f.tone.voiceStatement || undefined,
            characteristics: (f.tone.voiceCharacteristics ?? []).map(c => ({
                statement: c.statement,
                origin: (getContentOrigin(c) || 'unknown') as 'user' | 'llm' | 'unknown',
            })),
            traits: f.tone.pillars.map(p => ({
                name: p.name, intensity: p.intensity || 'moderate',
                description: p.description || undefined,
                origin: (getContentOrigin(p) || 'unknown') as 'user' | 'llm' | 'unknown',
            })),
            guidelines: f.rules.map(r => ({
                category: r.category, guideline: r.guideline,
                origin: (getContentOrigin(r) || 'unknown') as 'user' | 'llm' | 'unknown',
            })),
            // Existing vocabulary to review
            existingRecommendedPhrases: f.vocabulary.recommendedPhrases.map(p => ({
                category: p.category, terms: p.terms,
                origin: (getContentOrigin(p) || 'unknown') as 'user' | 'llm' | 'unknown',
            })),
            existingForbiddenTerms: f.vocabulary.forbiddenTerms.map(t => ({
                term: t.term, reason: t.reason,
                origin: (getContentOrigin(t) || 'unknown') as 'user' | 'llm' | 'unknown',
            })),
            existingDoNotTranslate: f.vocabulary.doNotTranslate,
        };

        // LLM call
        this.state.llmStep3State.set('generating');
        this.state.llmError.set('');
        this.toast.info('Reviewing your vocabulary…');
        const genId = ++this.step3OrchGenId;

        try {
            const review = await this.llmService.reviewVocabulary(reviewContext);
            if (genId !== this.step3OrchGenId) return;

            if (review) {
                const suggestions = this.buildVocabularyReviewSuggestions(review);
                if (suggestions.length > 0) {
                    const existing = this.state.pendingSuggestions();
                    this.state.pendingSuggestions.set([...existing, ...suggestions]);
                    this.state.suggestionWizardOpen.set(true);
                    this.ensureWizardChangeDetection();
                    this.toast.info('Review the vocabulary suggestions');
                } else {
                    this.toast.info('We reviewed your vocabulary — no changes needed');
                }
                this.state.llmStep3State.set('done');
                logger.debug('[LLM-VocabReview] Vocabulary review suggestions built for wizard');
            } else {
                // reviewVocabulary returned null (no vocab to review or LLM unavailable)
                // Fall back to additions-only delta flow if voice changed with additions
                const delta = this.computeStep2Delta();
                if (delta?.hasActionableDelta) {
                    await this.triggerDeltaVocabularyFallback(customContentType, delta, genId);
                } else {
                    this.state.llmStep3State.set('idle');
                    logger.debug('[LLM-VocabReview] No vocabulary to review and no delta');
                }
            }
        } catch (error) {
            if (genId !== this.step3OrchGenId) return;
            logger.warn('[LLM-VocabReview] Vocabulary review failed:', error);
            this.state.llmError.set(sanitizeLlmError(error));
            this.state.llmStep3State.set('error');
        }
    }

    /**
     * Fallback: additions-only delta vocabulary when full review is unavailable.
     * Uses the old PROMPT_VOICE_DELTA_TO_VOCABULARY for backward compatibility.
     * @param customContentType — optional custom content type label
     * @param delta — the computed VoiceDelta from Step 2
     * @param genId — generation counter for stale-check (shared with step3OrchGenId)
     */
    private async triggerDeltaVocabularyFallback(
        customContentType: string | undefined,
        delta: VoiceDelta,
        genId: number,
    ): Promise<void> {
        const f = this.state.form();
        const deltaContext: DeltaVocabularyContext = {
            name: f.name,
            contentType: f.content.type === 'custom' ? (customContentType || 'custom') : f.content.type,
            language: f.language || 'English',
            manifesto: f.manifesto || undefined,
            headline: f.headline || undefined,
            voiceStatement: f.tone.voiceStatement || undefined,
            existingTraits: f.tone.pillars.map(p => ({
                name: p.name, intensity: p.intensity || 'moderate', description: p.description || undefined,
            })),
            existingGuidelines: f.rules.map(r => ({
                category: r.category, guideline: r.guideline,
            })),
            addedTraits: delta.addedTraits.map(t => ({
                name: t.name, intensity: t.intensity, description: t.description,
            })),
            addedGuidelines: delta.addedGuidelines.map(g => ({
                category: g.category, guideline: g.guideline,
            })),
            existingWordsToUse: f.vocabulary.recommendedPhrases.map(g => ({
                category: g.category, terms: g.terms,
            })),
            existingWordsToAvoid: f.vocabulary.forbiddenTerms.map(t => ({ term: t.term })),
            existingDoNotTranslate: f.vocabulary.doNotTranslate,
        };

        try {
            const result = await this.llmService.generateDeltaVocabulary(deltaContext);
            if (genId !== this.step3OrchGenId) return;

            if (result) {
                const suggestions = this.buildDeltaStep3Suggestions(result);
                if (suggestions.length > 0) {
                    const existing = this.state.pendingSuggestions();
                    this.state.pendingSuggestions.set([...existing, ...suggestions]);
                    this.state.suggestionWizardOpen.set(true);
                    this.ensureWizardChangeDetection();
                    this.toast.info('Review the vocabulary suggestions');
                } else {
                    this.toast.info('We reviewed your vocabulary — no changes needed');
                }
                this.state.llmStep3State.set('done');
                logger.debug('[LLM-VocabReview] Fallback delta vocabulary processed');
            } else {
                this.state.llmStep3State.set('idle');
            }
        } catch (error) {
            if (genId !== this.step3OrchGenId) return;
            logger.warn('[LLM-VocabReview] Fallback delta failed:', error);
            this.state.llmError.set(sanitizeLlmError(error));
            this.state.llmStep3State.set('error');
        }
    }

    // ========================================================================
    // Delta Merge — additive merge of delta suggestions into existing vocabulary
    // ========================================================================

    // [REMOVED] mergeDeltaStep3() — was dead code, never called.
    // Vocabulary changes now go through the Suggestion Wizard via triggerVocabularyReview().

    // ========================================================================
    // Suggestion Builders — build wizard groups instead of auto-merging
    // ========================================================================

    /**
     * Build SuggestionGroup[] from Step 2 LLM draft (Voice DNA).
     * Groups: Voice Characteristics, Tone Pillars, Communication Rules.
     * Old LLM items -> 'remove' (informational). New items -> 'add' (user picks).
     * User items -> 'keep' (informational, Phase C: with LLM reasoning).
     * @param draft — the Step2Suggestions from the LLM generation
     * @returns array of SuggestionGroup for the Suggestion Wizard
     */
    private buildStep2Suggestions(draft: Step2Suggestions): SuggestionGroup[] {
        const f = this.state.form();
        const groups: SuggestionGroup[] = [];

        // === Voice Characteristics ===
        const userChars = (f.tone.voiceCharacteristics ?? []).filter(c => getContentOrigin(c) === 'user');
        const llmChars = (f.tone.voiceCharacteristics ?? []).filter(c => getContentOrigin(c) === 'llm');
        if (draft.voiceCharacteristics?.length || llmChars.length > 0) {
            const suggestions: EditSuggestion[] = [];
            // User items — protected
            userChars.forEach((c, i) => suggestions.push({
                id: `char-keep-${i}`, action: 'keep', label: c.statement,
                reason: 'Your item — protected', existingItem: c,
                isUserItem: true, accepted: false,
            }));
            // Old LLM items — will be replaced
            llmChars.forEach((c, i) => suggestions.push({
                id: `char-remove-${i}`, action: 'remove', label: c.statement,
                reason: 'Will be replaced by new suggestions', existingItem: c,
                isUserItem: false, accepted: true,
            }));
            // New suggestions
            (draft.voiceCharacteristics ?? []).forEach((c, i) => suggestions.push({
                id: `char-add-${i}`, action: 'add', label: c.statement,
                reason: 'Generated based on your updated identity',
                suggestedItem: { statement: c.statement, origin: 'llm' as const },
                isUserItem: false, accepted: true,
            }));
            if (suggestions.length > 0) {
                groups.push({ category: 'voice-characteristic', title: 'Voice Characteristics', icon: '🗣️', suggestions, reviewMode: false });
            }
        }

        // === Tone Pillars ===
        const userPillars = f.tone.pillars.filter(p => getContentOrigin(p) === 'user');
        const llmPillars = f.tone.pillars.filter(p => getContentOrigin(p) === 'llm');
        if (draft.suggestedTraits?.length || llmPillars.length > 0) {
            const suggestions: EditSuggestion[] = [];
            userPillars.forEach((p, i) => suggestions.push({
                id: `pillar-keep-${i}`, action: 'keep', label: p.name,
                description: p.description, reason: 'Your item — protected', existingItem: p,
                isUserItem: true, accepted: false,
            }));
            llmPillars.forEach((p, i) => suggestions.push({
                id: `pillar-remove-${i}`, action: 'remove', label: p.name,
                description: p.description, reason: 'Will be replaced by new suggestions', existingItem: p,
                isUserItem: false, accepted: true,
            }));
            (draft.suggestedTraits ?? []).forEach((t, i) => suggestions.push({
                id: `pillar-add-${i}`, action: 'add', label: t.name,
                description: t.description || '', reason: 'Generated based on your updated identity',
                suggestedItem: {
                    name: t.name, description: t.description || '',
                    intensity: (t.intensity as TonePillar['intensity']) || 'moderate',
                    examplePhrases: t.examplePhrases || [],
                    origin: 'llm' as const,
                } satisfies TonePillar,
                isUserItem: false, accepted: true,
            }));
            if (suggestions.length > 0) {
                groups.push({ category: 'pillar', title: 'Tone Pillars', icon: '🎯', suggestions, reviewMode: false });
            }
        }

        // === Communication Rules ===
        const userRules = f.rules.filter(r => getContentOrigin(r) === 'user');
        const llmRules = f.rules.filter(r => getContentOrigin(r) === 'llm');
        if (draft.guidelines?.length || llmRules.length > 0) {
            const suggestions: EditSuggestion[] = [];
            userRules.forEach((r, i) => suggestions.push({
                id: `rule-keep-${i}`, action: 'keep', label: r.category,
                description: r.guideline, reason: 'Your item — protected', existingItem: r,
                isUserItem: true, accepted: false,
            }));
            llmRules.forEach((r, i) => suggestions.push({
                id: `rule-remove-${i}`, action: 'remove', label: r.category,
                description: r.guideline, reason: 'Will be replaced by new suggestions', existingItem: r,
                isUserItem: false, accepted: true,
            }));
            (draft.guidelines ?? []).forEach((g, i) => suggestions.push({
                id: `rule-add-${i}`, action: 'add', label: g.category,
                description: g.guideline, reason: 'Generated based on your updated identity',
                suggestedItem: {
                    category: g.category, guideline: g.guideline,
                    priority: (g.priority as CommunicationRule['priority']) || 'should',
                    origin: 'llm' as const,
                } satisfies CommunicationRule,
                isUserItem: false, accepted: true,
            }));
            if (suggestions.length > 0) {
                groups.push({ category: 'rule', title: 'Communication Rules', icon: '📋', suggestions, reviewMode: false });
            }
        }

        return groups;
    }

    /**
     * Build SuggestionGroup[] containing only 'keep' items for ALL existing items.
     * Used as a guaranteed fallback when the LLM review produces 0 actionable suggestions
     * but existing items are present. This ensures the wizard ALWAYS opens so the user
     * can see their data was reviewed and is safe.
     * @returns array of SuggestionGroup with only 'keep' actions (reviewMode: true)
     */
    private buildKeepOnlyGroups(): SuggestionGroup[] {
        const f = this.state.form();
        const groups: SuggestionGroup[] = [];

        // Voice Characteristics
        const chars = f.tone.voiceCharacteristics ?? [];
        if (chars.length > 0) {
            groups.push({
                category: 'voice-characteristic', title: 'Voice Characteristics', icon: '🗣️',
                reviewMode: true,
                suggestions: chars.map((c, i) => ({
                    id: `char-keep-only-${i}`, action: 'keep' as const, label: c.statement,
                    reason: 'Still fits your updated identity', existingItem: c,
                    isUserItem: getContentOrigin(c) === 'user', accepted: false,
                })),
            });
        }

        // Tone Pillars
        if (f.tone.pillars.length > 0) {
            groups.push({
                category: 'pillar', title: 'Tone Pillars', icon: '🎯',
                reviewMode: true,
                suggestions: f.tone.pillars.map((p, i) => ({
                    id: `pillar-keep-only-${i}`, action: 'keep' as const, label: p.name,
                    description: p.description, reason: 'Still fits your updated identity',
                    existingItem: p, isUserItem: getContentOrigin(p) === 'user', accepted: false,
                })),
            });
        }

        // Communication Rules
        if (f.rules.length > 0) {
            groups.push({
                category: 'rule', title: 'Communication Rules', icon: '📋',
                reviewMode: true,
                suggestions: f.rules.map((r, i) => ({
                    id: `rule-keep-only-${i}`, action: 'keep' as const, label: r.category,
                    description: r.guideline, reason: 'Still fits your updated identity',
                    existingItem: r, isUserItem: getContentOrigin(r) === 'user', accepted: false,
                })),
            });
        }

        return groups;
    }

    /**
     * Build SuggestionGroup[] from a full Edit Review response (Phase C).
     * Uses the richer keep/update/remove actions with LLM reasoning for EVERY item.
     * User items get concrete update suggestions instead of just "protected".
     * Includes a safety net: any existing items not covered by the LLM review
     * are kept as 'keep' actions to prevent accidental data loss.
     * @param review — the EditReviewResponse from LlmPlaybookService.reviewForEdit()
     * @returns array of SuggestionGroup for the Suggestion Wizard (reviewMode: true)
     */
    private buildStep2SuggestionsFromReview(review: EditReviewResponse): SuggestionGroup[] {
        const f = this.state.form();
        const groups: SuggestionGroup[] = [];

        // === Voice Statement (Your Voice) ===
        if (review.voiceStatementReview?.action === 'update' && review.voiceStatementReview.suggestedStatement) {
            const currentStatement = f.tone.voiceStatement ?? '';
            const suggestions: EditSuggestion[] = [{
                id: 'voice-statement-update',
                action: 'update',
                label: currentStatement,
                description: review.voiceStatementReview.suggestedStatement,
                reason: review.voiceStatementReview.reason || 'Suggested to better align with your updated identity',
                existingItem: { statement: currentStatement },
                suggestedItem: { statement: review.voiceStatementReview.suggestedStatement },
                isUserItem: true,
                accepted: false, // User must actively opt-in — this is THEIR narrative
            }];
            groups.push({
                category: 'voice-statement',
                title: 'Your Voice',
                icon: '✍️',
                suggestions,
                reviewMode: true,
            });
        }

        // === Voice Characteristics ===
        const existingChars = f.tone.voiceCharacteristics ?? [];
        if (existingChars.length > 0 || review.voiceCharacteristicReview.length > 0 || review.newVoiceCharacteristics.length > 0) {
            const suggestions: EditSuggestion[] = [];

            // Map review items to existing items by statement
            for (const item of review.voiceCharacteristicReview) {
                const existing = existingChars.find(c => c.statement.trim() === item.existingStatement.trim());
                if (!existing) continue;
                const isUser = getContentOrigin(existing) === 'user';

                if (item.action === 'keep') {
                    suggestions.push({
                        id: `char-keep-${suggestions.length}`, action: 'keep', label: item.existingStatement,
                        reason: item.reason || 'Still fits your identity', existingItem: existing,
                        isUserItem: isUser, accepted: false,
                    });
                } else if (item.action === 'update' && item.updated) {
                    suggestions.push({
                        id: `char-update-${suggestions.length}`, action: 'update', label: item.existingStatement,
                        description: item.updated.statement,
                        reason: item.reason || 'Suggested update to better align',
                        existingItem: existing,
                        suggestedItem: { statement: item.updated.statement, origin: existing.origin ?? 'user' as const } satisfies VoiceCharacteristic,
                        isUserItem: isUser, accepted: isUser ? false : true,
                    });
                } else if (item.action === 'remove') {
                    suggestions.push({
                        id: `char-remove-${suggestions.length}`, action: 'remove', label: item.existingStatement,
                        reason: item.reason || 'No longer fits the updated identity', existingItem: existing,
                        isUserItem: isUser, accepted: isUser ? false : true,
                    });
                }
            }

            // Any existing chars not covered by review → keep (safety net)
            for (const c of existingChars) {
                const covered = review.voiceCharacteristicReview.some(r => r.existingStatement.trim() === c.statement.trim());
                if (!covered) {
                    suggestions.push({
                        id: `char-keep-fallback-${suggestions.length}`, action: 'keep', label: c.statement,
                        reason: 'Not reviewed — keeping as-is', existingItem: c,
                        isUserItem: getContentOrigin(c) === 'user', accepted: false,
                    });
                }
            }

            // New suggestions
            for (const nc of review.newVoiceCharacteristics) {
                suggestions.push({
                    id: `char-add-${suggestions.length}`, action: 'add', label: nc.statement,
                    reason: nc.reason || 'Suggested to complement your voice',
                    suggestedItem: { statement: nc.statement, origin: 'llm' as const } satisfies VoiceCharacteristic,
                    isUserItem: false, accepted: true,
                });
            }

            if (suggestions.length > 0) {
                groups.push({ category: 'voice-characteristic', title: 'Voice Characteristics', icon: '🗣️', suggestions, reviewMode: true });
            }
        }

        // === Tone Pillars ===
        const existingPillars = f.tone.pillars;
        if (existingPillars.length > 0 || review.traitReview.length > 0 || review.newTraits.length > 0) {
            const suggestions: EditSuggestion[] = [];

            for (const item of review.traitReview) {
                const existing = existingPillars.find(p => p.name.toLowerCase() === item.existingName.toLowerCase());
                if (!existing) continue;
                const isUser = getContentOrigin(existing) === 'user';

                if (item.action === 'keep') {
                    suggestions.push({
                        id: `pillar-keep-${suggestions.length}`, action: 'keep', label: existing.name,
                        description: existing.description, reason: item.reason || 'Still fits your identity',
                        existingItem: existing, isUserItem: isUser, accepted: false,
                    });
                } else if (item.action === 'update' && item.updated) {
                    const updatedPillar: TonePillar = {
                        name: item.updated.name || existing.name,
                        description: item.updated.description || existing.description,
                        intensity: (item.updated.intensity as TonePillar['intensity']) || existing.intensity || 'moderate',
                        examplePhrases: item.updated.examplePhrases?.length ? item.updated.examplePhrases : existing.examplePhrases,
                        origin: existing.origin ?? 'user' as const,
                    };
                    suggestions.push({
                        id: `pillar-update-${suggestions.length}`, action: 'update', label: existing.name,
                        description: updatedPillar.description,
                        reason: item.reason || 'Suggested update to better align',
                        existingItem: existing, suggestedItem: updatedPillar,
                        isUserItem: isUser, accepted: isUser ? false : true,
                    });
                } else if (item.action === 'remove') {
                    suggestions.push({
                        id: `pillar-remove-${suggestions.length}`, action: 'remove', label: existing.name,
                        description: existing.description,
                        reason: item.reason || 'No longer fits the updated identity',
                        existingItem: existing, isUserItem: isUser, accepted: isUser ? false : true,
                    });
                }
            }

            // Safety net: any pillars not covered by review → keep
            for (const p of existingPillars) {
                const covered = review.traitReview.some(r => r.existingName.toLowerCase() === p.name.toLowerCase());
                if (!covered) {
                    suggestions.push({
                        id: `pillar-keep-fallback-${suggestions.length}`, action: 'keep', label: p.name,
                        description: p.description, reason: 'Not reviewed — keeping as-is',
                        existingItem: p, isUserItem: getContentOrigin(p) === 'user', accepted: false,
                    });
                }
            }

            // New traits
            for (const nt of review.newTraits) {
                const newPillar: TonePillar = {
                    name: nt.name, description: nt.description,
                    intensity: (nt.intensity as TonePillar['intensity']) || 'moderate',
                    examplePhrases: nt.examplePhrases || [],
                    origin: 'llm' as const,
                };
                suggestions.push({
                    id: `pillar-add-${suggestions.length}`, action: 'add', label: nt.name,
                    description: nt.description, reason: nt.reason || 'Fills a gap in your voice profile',
                    suggestedItem: newPillar, isUserItem: false, accepted: true,
                });
            }

            if (suggestions.length > 0) {
                groups.push({ category: 'pillar', title: 'Tone Pillars', icon: '🎯', suggestions, reviewMode: true });
            }
        }

        // === Communication Rules ===
        const existingRules = f.rules;
        if (existingRules.length > 0 || review.guidelineReview.length > 0 || review.newGuidelines.length > 0) {
            const suggestions: EditSuggestion[] = [];

            for (const item of review.guidelineReview) {
                const existing = existingRules.find(r => r.category.toLowerCase() === item.existingCategory.toLowerCase());
                if (!existing) continue;
                const isUser = getContentOrigin(existing) === 'user';

                if (item.action === 'keep') {
                    suggestions.push({
                        id: `rule-keep-${suggestions.length}`, action: 'keep', label: existing.category,
                        description: existing.guideline, reason: item.reason || 'Still fits your identity',
                        existingItem: existing, isUserItem: isUser, accepted: false,
                    });
                } else if (item.action === 'update' && item.updated) {
                    const updatedRule: CommunicationRule = {
                        category: item.updated.category || existing.category,
                        guideline: item.updated.guideline || existing.guideline,
                        priority: (item.updated.priority as CommunicationRule['priority']) || existing.priority,
                        origin: existing.origin ?? 'user' as const,
                    };
                    suggestions.push({
                        id: `rule-update-${suggestions.length}`, action: 'update', label: existing.category,
                        description: updatedRule.guideline,
                        reason: item.reason || 'Suggested update to better align',
                        existingItem: existing, suggestedItem: updatedRule,
                        isUserItem: isUser, accepted: isUser ? false : true,
                    });
                } else if (item.action === 'remove') {
                    suggestions.push({
                        id: `rule-remove-${suggestions.length}`, action: 'remove', label: existing.category,
                        description: existing.guideline,
                        reason: item.reason || 'No longer fits the updated identity',
                        existingItem: existing, isUserItem: isUser, accepted: isUser ? false : true,
                    });
                }
            }

            // Safety net
            for (const r of existingRules) {
                const covered = review.guidelineReview.some(g => g.existingCategory.toLowerCase() === r.category.toLowerCase());
                if (!covered) {
                    suggestions.push({
                        id: `rule-keep-fallback-${suggestions.length}`, action: 'keep', label: r.category,
                        description: r.guideline, reason: 'Not reviewed — keeping as-is',
                        existingItem: r, isUserItem: getContentOrigin(r) === 'user', accepted: false,
                    });
                }
            }

            // New guidelines
            for (const ng of review.newGuidelines) {
                const newRule: CommunicationRule = {
                    category: ng.category, guideline: ng.guideline,
                    priority: (ng.priority as CommunicationRule['priority']) || 'should',
                    origin: 'llm' as const,
                };
                suggestions.push({
                    id: `rule-add-${suggestions.length}`, action: 'add', label: ng.category,
                    description: ng.guideline, reason: ng.reason || 'Complements your updated guidelines',
                    suggestedItem: newRule, isUserItem: false, accepted: true,
                });
            }

            if (suggestions.length > 0) {
                groups.push({ category: 'rule', title: 'Communication Rules', icon: '📋', suggestions, reviewMode: true });
            }
        }

        return groups;
    }

    /**
     * Build SuggestionGroup[] from Vocabulary Review response.
     * Full review: keep/update/remove for existing items + add for new items.
     * Safety-net: items not mentioned by LLM are kept as 'keep'.
     * Covers recommended phrases, forbidden terms, and do-not-translate terms.
     * @param review — the VocabularyReviewResponse from LlmPlaybookService.reviewVocabulary()
     * @returns array of SuggestionGroup for the Suggestion Wizard (reviewMode: true)
     */
    private buildVocabularyReviewSuggestions(review: VocabularyReviewResponse): SuggestionGroup[] {
        const f = this.state.form();
        const groups: SuggestionGroup[] = [];

        // === Recommended Phrases ===
        const existingPhrases = f.vocabulary.recommendedPhrases;
        if (existingPhrases.length > 0 || review.newRecommendedPhrases.length > 0) {
            const suggestions: EditSuggestion[] = [];
            const reviewedCats = new Set<string>();

            // Process LLM review of existing items
            for (const item of review.recommendedPhraseReview) {
                const existing = existingPhrases.find(
                    p => p.category.toLowerCase().trim() === item.existingCategory.toLowerCase().trim()
                );
                if (!existing) continue;
                reviewedCats.add(existing.category.toLowerCase().trim());

                const isUser = getContentOrigin(existing) === 'user';

                if (item.action === 'keep') {
                    suggestions.push({
                        id: `phrase-keep-${suggestions.length}`, action: 'keep',
                        label: existing.category, description: existing.terms.join(', '),
                        reason: item.reason, existingItem: existing,
                        isUserItem: isUser, accepted: false,
                    });
                } else if (item.action === 'update') {
                    if (item.updatedTerms?.length) {
                        const updatedGroup: RecommendedPhraseGroup = {
                            category: existing.category, terms: item.updatedTerms,
                            language: existing.language, origin: existing.origin,
                        };
                        suggestions.push({
                            id: `phrase-update-${suggestions.length}`, action: 'update',
                            label: existing.category,
                            description: `${existing.terms.join(', ')} → ${item.updatedTerms.join(', ')}`,
                            reason: item.reason, existingItem: existing, suggestedItem: updatedGroup,
                            isUserItem: isUser, accepted: true,
                        });
                    } else {
                        // LLM said "update" but gave no terms → fallback to keep
                        suggestions.push({
                            id: `phrase-keep-${suggestions.length}`, action: 'keep',
                            label: existing.category, description: existing.terms.join(', '),
                            reason: item.reason || 'Review suggested update but provided no changes',
                            existingItem: existing, isUserItem: isUser, accepted: false,
                        });
                    }
                } else if (item.action === 'remove') {
                    suggestions.push({
                        id: `phrase-remove-${suggestions.length}`, action: 'remove',
                        label: existing.category, description: existing.terms.join(', '),
                        reason: item.reason, existingItem: existing,
                        isUserItem: isUser, accepted: !isUser, // User items: default to skip
                    });
                }
            }

            // Safety-net: items not reviewed by LLM → keep
            for (const p of existingPhrases) {
                if (!reviewedCats.has(p.category.toLowerCase().trim())) {
                    suggestions.push({
                        id: `phrase-keep-${suggestions.length}`, action: 'keep',
                        label: p.category, description: p.terms.join(', '),
                        reason: 'Not affected by voice changes', existingItem: p,
                        isUserItem: getContentOrigin(p) === 'user', accepted: false,
                    });
                }
            }

            // New suggestions
            for (const item of review.newRecommendedPhrases) {
                const newGroup: RecommendedPhraseGroup = {
                    category: item.category, terms: item.terms, origin: 'llm' as const,
                };
                suggestions.push({
                    id: `phrase-add-${suggestions.length}`, action: 'add',
                    label: item.category, description: item.terms.join(', '),
                    reason: item.reason, suggestedItem: newGroup,
                    isUserItem: false, accepted: true,
                });
            }

            if (suggestions.length > 0) {
                groups.push({ category: 'recommended-phrase', title: 'Words to Use', icon: '✅', suggestions, reviewMode: true });
            }
        }

        // === Forbidden Terms ===
        const existingForbidden = f.vocabulary.forbiddenTerms;
        if (existingForbidden.length > 0 || review.newForbiddenTerms.length > 0) {
            const suggestions: EditSuggestion[] = [];
            const reviewedTerms = new Set<string>();

            for (const item of review.forbiddenTermReview) {
                const existing = existingForbidden.find(
                    t => t.term.toLowerCase().trim() === item.existingTerm.toLowerCase().trim()
                );
                if (!existing) continue;
                reviewedTerms.add(existing.term.toLowerCase().trim());

                const isUser = getContentOrigin(existing) === 'user';

                if (item.action === 'keep') {
                    suggestions.push({
                        id: `forbidden-keep-${suggestions.length}`, action: 'keep',
                        label: existing.term, description: existing.reason,
                        reason: item.reason, existingItem: existing,
                        isUserItem: isUser, accepted: false,
                    });
                } else if (item.action === 'update') {
                    const hasChanges = (item.updatedTerm && item.updatedTerm !== existing.term)
                        || (item.updatedReason && item.updatedReason !== existing.reason);
                    if (hasChanges) {
                        const updatedForbidden: ForbiddenTerm = {
                            term: item.updatedTerm || existing.term,
                            reason: item.updatedReason || existing.reason,
                            category: existing.category, origin: existing.origin,
                        };
                        suggestions.push({
                            id: `forbidden-update-${suggestions.length}`, action: 'update',
                            label: existing.term,
                            description: `${existing.term} → ${updatedForbidden.term}`,
                            reason: item.reason, existingItem: existing, suggestedItem: updatedForbidden,
                            isUserItem: isUser, accepted: true,
                        });
                    } else {
                        // LLM said "update" but provided no actual changes → fallback to keep
                        suggestions.push({
                            id: `forbidden-keep-${suggestions.length}`, action: 'keep',
                            label: existing.term, description: existing.reason,
                            reason: item.reason || 'Review suggested update but provided no changes',
                            existingItem: existing, isUserItem: isUser, accepted: false,
                        });
                    }
                } else if (item.action === 'remove') {
                    suggestions.push({
                        id: `forbidden-remove-${suggestions.length}`, action: 'remove',
                        label: existing.term, description: existing.reason,
                        reason: item.reason, existingItem: existing,
                        isUserItem: isUser, accepted: !isUser,
                    });
                }
            }

            // Safety-net
            for (const t of existingForbidden) {
                if (!reviewedTerms.has(t.term.toLowerCase().trim())) {
                    suggestions.push({
                        id: `forbidden-keep-${suggestions.length}`, action: 'keep',
                        label: t.term, description: t.reason,
                        reason: 'Not affected by voice changes', existingItem: t,
                        isUserItem: getContentOrigin(t) === 'user', accepted: false,
                    });
                }
            }

            for (const item of review.newForbiddenTerms) {
                const newTerm: ForbiddenTerm = { term: item.term, reason: item.reason, origin: 'llm' as const };
                suggestions.push({
                    id: `forbidden-add-${suggestions.length}`, action: 'add',
                    label: item.term, description: item.reason,
                    reason: item.reason, suggestedItem: newTerm,
                    isUserItem: false, accepted: true,
                });
            }

            if (suggestions.length > 0) {
                groups.push({ category: 'forbidden-term', title: 'Words to Avoid', icon: '🚫', suggestions, reviewMode: true });
            }
        }

        // === Do Not Translate ===
        const existingDnt = f.vocabulary.doNotTranslate;
        if (existingDnt.length > 0 || review.newDoNotTranslate.length > 0) {
            const suggestions: EditSuggestion[] = [];
            const reviewedDnt = new Set<string>();

            for (const item of review.doNotTranslateReview) {
                const existing = existingDnt.find(
                    t => t.toLowerCase().trim() === item.existingTerm.toLowerCase().trim()
                );
                if (!existing) continue;
                reviewedDnt.add(existing.toLowerCase().trim());

                if (item.action === 'keep') {
                    suggestions.push({
                        id: `dnt-keep-${suggestions.length}`, action: 'keep',
                        label: existing, reason: item.reason, existingItem: existing,
                        isUserItem: true, accepted: false, // DNT has no origin → treat as user
                    });
                } else if (item.action === 'remove') {
                    suggestions.push({
                        id: `dnt-remove-${suggestions.length}`, action: 'remove',
                        label: existing, reason: item.reason, existingItem: existing,
                        isUserItem: true, accepted: false, // Default: don't remove user items
                    });
                }
            }

            // Safety-net
            for (const t of existingDnt) {
                if (!reviewedDnt.has(t.toLowerCase().trim())) {
                    suggestions.push({
                        id: `dnt-keep-${suggestions.length}`, action: 'keep',
                        label: t, reason: 'Not affected by voice changes', existingItem: t,
                        isUserItem: true, accepted: false,
                    });
                }
            }

            for (const term of review.newDoNotTranslate) {
                suggestions.push({
                    id: `dnt-add-${suggestions.length}`, action: 'add',
                    label: term, reason: 'Brand term — should not be translated',
                    suggestedItem: term, isUserItem: false, accepted: true,
                });
            }

            if (suggestions.length > 0) {
                groups.push({ category: 'do-not-translate', title: 'Keep in Original', icon: '🔒', suggestions, reviewMode: true });
            }
        }

        return groups;
    }

    /**
     * Build SuggestionGroup[] from Step 3 delta LLM results (Vocabulary).
     * Only 'add' suggestions — delta flow never removes existing items.
     * Used as fallback when full vocabulary review is unavailable.
     * @param delta — the Step3Suggestions from the delta vocabulary LLM call
     * @returns array of SuggestionGroup with only 'add' actions
     */
    private buildDeltaStep3Suggestions(delta: Step3Suggestions): SuggestionGroup[] {
        const f = this.state.form();
        const groups: SuggestionGroup[] = [];

        // === Recommended Phrases ===
        if (delta.wordsToUse?.length) {
            const existingCats = new Set(f.vocabulary.recommendedPhrases.map(g => g.category.toLowerCase()));
            const newItems = delta.wordsToUse.filter(g => !existingCats.has(g.category.toLowerCase()));
            if (newItems.length > 0) {
                groups.push({
                    category: 'recommended-phrase', title: 'Words to Use', icon: '✅',
                    suggestions: newItems.map((g, i) => ({
                        id: `recommended-add-${i}`, action: 'add' as const, label: g.category,
                        description: g.terms.join(', '),
                        reason: g.reason || 'Vocabulary for your updated voice profile',
                        suggestedItem: { category: g.category, terms: [...g.terms], language: undefined, origin: 'llm' as const },
                        isUserItem: false, accepted: true,
                    })),
                });
            }
        }

        // === Forbidden Terms ===
        if (delta.wordsToAvoid?.length) {
            const existingTerms = new Set(f.vocabulary.forbiddenTerms.map(t => t.term.toLowerCase()));
            const newItems = delta.wordsToAvoid.filter(t => !existingTerms.has(t.term.toLowerCase()));
            if (newItems.length > 0) {
                groups.push({
                    category: 'forbidden-term', title: 'Words to Avoid', icon: '🚫',
                    suggestions: newItems.map((t, i) => ({
                        id: `forbidden-add-${i}`, action: 'add' as const, label: t.term,
                        description: t.reason, reason: 'Term conflicts with your updated voice',
                        suggestedItem: { term: t.term, reason: t.reason, origin: 'llm' as const },
                        isUserItem: false, accepted: true,
                    })),
                });
            }
        }

        // === Do Not Translate ===
        if (delta.keepInOriginal?.length) {
            const existing = new Set(f.vocabulary.doNotTranslate.map(t => t.toLowerCase()));
            const newItems = delta.keepInOriginal.filter(t => !existing.has(t.toLowerCase()));
            if (newItems.length > 0) {
                groups.push({
                    category: 'do-not-translate', title: 'Keep in Original', icon: '🔒',
                    suggestions: newItems.map((t, i) => ({
                        id: `dnt-add-${i}`, action: 'add' as const, label: t,
                        reason: 'Brand term — should not be translated',
                        suggestedItem: t,
                        isUserItem: false, accepted: true,
                    })),
                });
            }
        }

        return groups;
    }

    /**
     * Apply accepted suggestions from the wizard to the form.
     * Called by the wizard component when the user finishes reviewing.
     *
     * Phase C logic per group:
     * - 'add' + accepted -> add the new item
     * - 'update' + accepted -> replace the existing item with the suggested version
     * - 'remove' + accepted -> remove the existing item
     * - 'keep' -> no action (item stays as-is)
     * - Not accepted -> no action (skip this suggestion)
     *
     * For old-style groups (Phase B fallback): if ANY 'add' accepted -> remove old LLM items + add new.
     * After applying, clears wizard state and shows a toast with the count of accepted changes.
     * @param groups — the SuggestionGroup[] from the wizard with user accept/reject decisions
     */
    applyAcceptedSuggestions(groups: SuggestionGroup[]): void {
        this.state.form.update(f => {
            let tone = { ...f.tone };
            let rules = [...f.rules];
            let vocabulary = { ...f.vocabulary };
            const cascadeKeys = new Set<string>();

            for (const group of groups) {
                // Review groups have reviewMode=true (set by buildStep2SuggestionsFromReview / buildVocabularyReviewSuggestions)
                const hasReviewActions = group.reviewMode === true;
                const acceptedAdds = group.suggestions.filter(s => s.action === 'add' && s.accepted);
                const acceptedUpdates = group.suggestions.filter(s => s.action === 'update' && s.accepted);
                const acceptedRemoves = group.suggestions.filter(s => s.action === 'remove' && s.accepted);
                const hasAnyAccepted = acceptedAdds.length > 0 || acceptedUpdates.length > 0 || acceptedRemoves.length > 0;

                if (!hasAnyAccepted) continue; // Skip group — no accepted suggestions

                switch (group.category) {
                    case 'voice-statement': {
                        // Voice statement is a single string — apply accepted update
                        if (acceptedUpdates.length > 0 && acceptedUpdates[0].suggestedItem) {
                            const suggested = acceptedUpdates[0].suggestedItem as { statement: string };
                            tone = { ...tone, voiceStatement: suggested.statement };
                        }
                        break;
                    }
                    case 'voice-characteristic': {
                        if (hasReviewActions) {
                            // Phase C: granular update/remove/add
                            let chars = [...(tone.voiceCharacteristics ?? [])];
                            // Apply accepted removes
                            for (const s of acceptedRemoves) {
                                const existing = s.existingItem as VoiceCharacteristic;
                                chars = chars.filter(c => c.statement !== existing.statement);
                            }
                            // Apply accepted updates (replace existing with suggested)
                            for (const s of acceptedUpdates) {
                                const existing = s.existingItem as VoiceCharacteristic;
                                const updated = s.suggestedItem as VoiceCharacteristic;
                                chars = chars.map(c => c.statement === existing.statement ? updated : c);
                            }
                            // Apply accepted adds
                            for (const s of acceptedAdds) {
                                chars.push(s.suggestedItem as VoiceCharacteristic);
                            }
                            tone = { ...tone, voiceCharacteristics: chars };
                        } else {
                            // Phase B fallback: replace all LLM items with accepted adds
                            const userChars = (tone.voiceCharacteristics ?? [])
                                .filter(c => getContentOrigin(c) === 'user');
                            const newChars = acceptedAdds.map(s => s.suggestedItem as VoiceCharacteristic);
                            tone = { ...tone, voiceCharacteristics: [...userChars, ...newChars] };
                        }
                        break;
                    }
                    case 'pillar': {
                        if (hasReviewActions) {
                            // Phase C: granular update/remove/add
                            let pillars = [...tone.pillars];
                            for (const s of acceptedRemoves) {
                                const existing = s.existingItem as TonePillar;
                                pillars = pillars.filter(p => p.name !== existing.name);
                            }
                            for (const s of acceptedUpdates) {
                                const existing = s.existingItem as TonePillar;
                                const updated = s.suggestedItem as TonePillar;
                                pillars = pillars.map(p => p.name === existing.name ? updated : p);
                                cascadeKeys.add(`trait:${updated.name}`);
                            }
                            for (const s of acceptedAdds) {
                                const newPillar = s.suggestedItem as TonePillar;
                                pillars.push(newPillar);
                                cascadeKeys.add(`trait:${newPillar.name}`);
                            }
                            tone = { ...tone, pillars };
                            // Vocabulary is now reviewed separately by triggerVocabularyReview()
                            // No silent vocabulary clearing here
                        } else {
                            // Phase B fallback
                            const userPillars = tone.pillars.filter(p => getContentOrigin(p) === 'user');
                            const newPillars = acceptedAdds.map(s => s.suggestedItem as TonePillar);
                            tone = { ...tone, pillars: [...userPillars, ...newPillars] };
                            newPillars.forEach(t => cascadeKeys.add(`trait:${t.name}`));
                        }
                        break;
                    }
                    case 'rule': {
                        if (hasReviewActions) {
                            // Phase C: granular update/remove/add
                            let ruleList = [...rules];
                            for (const s of acceptedRemoves) {
                                const existing = s.existingItem as CommunicationRule;
                                ruleList = ruleList.filter(r => r.category !== existing.category);
                            }
                            for (const s of acceptedUpdates) {
                                const existing = s.existingItem as CommunicationRule;
                                const updated = s.suggestedItem as CommunicationRule;
                                ruleList = ruleList.map(r => r.category === existing.category ? updated : r);
                                cascadeKeys.add(`rule:${updated.category}`);
                            }
                            for (const s of acceptedAdds) {
                                const newRule = s.suggestedItem as CommunicationRule;
                                ruleList.push(newRule);
                                cascadeKeys.add(`rule:${newRule.category}`);
                            }
                            rules = ruleList;
                        } else {
                            // Phase B fallback
                            const userRules = rules.filter(r => getContentOrigin(r) === 'user');
                            const newRules = acceptedAdds.map(s => s.suggestedItem as CommunicationRule);
                            rules = [...userRules, ...newRules];
                            newRules.forEach(r => cascadeKeys.add(`rule:${r.category}`));
                        }
                        break;
                    }
                    case 'recommended-phrase': {
                        if (hasReviewActions) {
                            // Vocabulary Review: granular update/remove/add per phrase group
                            let phrases = [...vocabulary.recommendedPhrases];
                            for (const s of acceptedRemoves) {
                                const existing = s.existingItem as RecommendedPhraseGroup;
                                phrases = phrases.filter(p => p.category.toLowerCase() !== existing.category.toLowerCase());
                            }
                            for (const s of acceptedUpdates) {
                                const existing = s.existingItem as RecommendedPhraseGroup;
                                const updated = s.suggestedItem as RecommendedPhraseGroup;
                                phrases = phrases.map(p => p.category.toLowerCase() === existing.category.toLowerCase() ? updated : p);
                                cascadeKeys.add(`recommended:${updated.category}`);
                            }
                            for (const s of acceptedAdds) {
                                const newGroup = s.suggestedItem as RecommendedPhraseGroup;
                                phrases.push(newGroup);
                                cascadeKeys.add(`recommended:${newGroup.category}`);
                            }
                            vocabulary = { ...vocabulary, recommendedPhrases: phrases };
                        } else {
                            // Fallback: add-only (delta flow)
                            const newPhrases = acceptedAdds.map(s => s.suggestedItem as RecommendedPhraseGroup);
                            vocabulary = { ...vocabulary, recommendedPhrases: [...vocabulary.recommendedPhrases, ...newPhrases] };
                            newPhrases.forEach((g: RecommendedPhraseGroup) => cascadeKeys.add(`recommended:${g.category}`));
                        }
                        break;
                    }
                    case 'forbidden-term': {
                        if (hasReviewActions) {
                            // Vocabulary Review: granular update/remove/add per term
                            let terms = [...vocabulary.forbiddenTerms];
                            for (const s of acceptedRemoves) {
                                const existing = s.existingItem as ForbiddenTerm;
                                terms = terms.filter(t => t.term.toLowerCase() !== existing.term.toLowerCase());
                            }
                            for (const s of acceptedUpdates) {
                                const existing = s.existingItem as ForbiddenTerm;
                                const updated = s.suggestedItem as ForbiddenTerm;
                                terms = terms.map(t => t.term.toLowerCase() === existing.term.toLowerCase() ? updated : t);
                                cascadeKeys.add(`forbidden:${updated.term}`);
                            }
                            for (const s of acceptedAdds) {
                                const newTerm = s.suggestedItem as ForbiddenTerm;
                                terms.push(newTerm);
                                cascadeKeys.add(`forbidden:${newTerm.term}`);
                            }
                            vocabulary = { ...vocabulary, forbiddenTerms: terms };
                        } else {
                            // Fallback: add-only (delta flow)
                            const newTerms = acceptedAdds.map(s => s.suggestedItem as ForbiddenTerm);
                            vocabulary = { ...vocabulary, forbiddenTerms: [...vocabulary.forbiddenTerms, ...newTerms] };
                            newTerms.forEach((t: ForbiddenTerm) => cascadeKeys.add(`forbidden:${t.term}`));
                        }
                        break;
                    }
                    case 'do-not-translate': {
                        if (hasReviewActions) {
                            // Vocabulary Review: granular remove/add
                            let dntTerms = [...vocabulary.doNotTranslate];
                            for (const s of acceptedRemoves) {
                                const existing = s.existingItem as string;
                                dntTerms = dntTerms.filter(t => t.toLowerCase() !== existing.toLowerCase());
                            }
                            for (const s of acceptedAdds) {
                                const newTerm = s.suggestedItem as string;
                                dntTerms.push(newTerm);
                                cascadeKeys.add(`dnt:${newTerm}`);
                            }
                            vocabulary = { ...vocabulary, doNotTranslate: dntTerms };
                        } else {
                            // Fallback: add-only (delta flow)
                            const newDnt = acceptedAdds.map(s => s.suggestedItem as string);
                            vocabulary = { ...vocabulary, doNotTranslate: [...vocabulary.doNotTranslate, ...newDnt] };
                            newDnt.forEach((t: string) => cascadeKeys.add(`dnt:${t}`));
                        }
                        break;
                    }
                }
            }

            // Track new suggestion keys for UI badges
            if (cascadeKeys.size > 0) {
                this.state.newSuggestionKeys.set(cascadeKeys);
            }

            return { ...f, tone, rules, vocabulary };
        });

        // Cleanup wizard state
        this.state.pendingSuggestions.set([]);
        this.state.suggestionWizardOpen.set(false);

        const totalAccepted = groups.reduce((sum, g) =>
            sum + g.suggestions.filter(s => s.accepted && s.action !== 'keep').length, 0);
        if (totalAccepted > 0) {
            this.toast.success(`Applied ${totalAccepted} suggestion${totalAccepted > 1 ? 's' : ''}`);
        }

        // Zoneless CD: force Angular to pick up wizard-close signal changes immediately.
        // Without this, the @if(wizardShouldRender()) block may not re-evaluate.
        this.appRef.tick();
    }

    /**
     * Belt-and-suspenders: force Angular's zoneless CD scheduler to pick up
     * the wizard signal changes. In edge cases with OnPush + async/await,
     * signal writes may not immediately schedule a CD cycle.
     *
     * Uses ApplicationRef.tick() to force a full CD cycle, ensuring the
     * template's @if(wizardShouldRender()) block re-evaluates.
     */
    private ensureWizardChangeDetection(): void {
        // Zoneless CD: force Angular to pick up wizard-open signal changes immediately.
        try {
            this.appRef.tick();
        } catch { /* tick() can throw if already running — safe to ignore */ }

        // Backup: also schedule on next microtask in case tick() ran too early
        queueMicrotask(() => {
            if (this.state.suggestionWizardOpen() && this.state.pendingSuggestions().length > 0) {
                try {
                    this.appRef.tick();
                } catch { /* safe to ignore */ }
            }
        });
    }

    /** Dismiss the wizard without applying any changes */
    dismissSuggestions(): void {
        this.state.pendingSuggestions.set([]);
        this.state.suggestionWizardOpen.set(false);
        this.toast.info('Suggestions dismissed — your data is unchanged');
    }

    // ========================================================================
    // LLM Pre-Fill from Draft
    // ========================================================================

    /**
     * Pre-fill Step 2 form fields from LLM draft.
     * Only fills fields that are currently empty — doesn't overwrite user data.
     */
    // B8: Use form.update() to read latest state atomically — prevents overwriting user edits during LLM roundtrip
    private preFillStep2FromDraft(draft: Step2Suggestions): void {
        this.state.form.update(f => {
            let changed = false;
            let newTone = { ...f.tone };

            // Voice Statement
            if (draft.voiceStatement && !f.tone.voiceStatement?.trim()) {
                newTone.voiceStatement = draft.voiceStatement;
                changed = true;
            }

            // Voice Characteristics
            if (draft.voiceCharacteristics?.length && (!f.tone.voiceCharacteristics || f.tone.voiceCharacteristics.length === 0)) {
                newTone.voiceCharacteristics = draft.voiceCharacteristics.map(c => ({ statement: c.statement, origin: 'llm' as const }));
                changed = true;
            }

            // Suggested Traits → Pillars — mark as LLM-generated for origin tracking
            if (draft.suggestedTraits?.length && f.tone.pillars.length === 0) {
                newTone.pillars = draft.suggestedTraits.map(t => ({
                    name: t.name,
                    description: t.description || '',
                    intensity: t.intensity || 'moderate',
                    examplePhrases: t.examplePhrases || [],
                    origin: 'llm' as const,
                }));
                changed = true;
            }

            let newRules = f.rules;
            // Guidelines — auto-apply if form has no rules yet — mark as LLM-generated
            if (draft.guidelines?.length && f.rules.length === 0) {
                newRules = draft.guidelines.map(g => ({
                    category: g.category,
                    guideline: g.guideline,
                    priority: (g.priority as 'must' | 'should' | 'nice-to-have') || 'should',
                    origin: 'llm' as const,
                }));
                changed = true;
            }

            if (!changed) return f;
            return { ...f, tone: newTone, rules: newRules };
        });
    }

    /**
     * Pre-fill Step 3 form fields from LLM draft.
     * Only fills fields that are currently empty.
     */
    // B8: Use form.update() to read latest state atomically
    private preFillStep3FromDraft(draft: Step3Suggestions): void {
        this.state.form.update(f => {
            let newVocab = { ...f.vocabulary };
            let changed = false;

            // Words to Use — mark as LLM-generated for delta tracking
            if (draft.wordsToUse?.length && f.vocabulary.recommendedPhrases.length === 0) {
                newVocab.recommendedPhrases = draft.wordsToUse.map(g => ({
                    category: g.category, terms: [...g.terms], language: undefined, origin: 'llm' as const,
                }));
                changed = true;
            }

            // Words to Avoid — mark as LLM-generated
            if (draft.wordsToAvoid?.length && f.vocabulary.forbiddenTerms.length === 0) {
                newVocab.forbiddenTerms = draft.wordsToAvoid.map(t => ({
                    term: t.term, reason: t.reason, origin: 'llm' as const,
                }));
                changed = true;
            }

            // Keep in Original
            if (draft.keepInOriginal?.length && f.vocabulary.doNotTranslate.length === 0) {
                newVocab.doNotTranslate = [...draft.keepInOriginal];
                changed = true;
            }

            if (!changed) return f;
            return { ...f, vocabulary: newVocab };
        });
    }

}
