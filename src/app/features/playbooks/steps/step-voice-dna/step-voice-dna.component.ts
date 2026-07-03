/**
 * StepVoiceDnaComponent — Step 2: Voice & Tone in the playbook wizard.
 *
 * Lets the user define the playbook's voice profile:
 * - Voice statement (free-text narrative of how the brand sounds)
 * - Voice characteristics (short "we sound like..." statements)
 * - Tone pillars (named traits with intensity and example phrases)
 * - Communication rules/guidelines (category + guideline + priority)
 *
 * When the user adds a new trait or guideline and an LLM is available,
 * the EnrichmentOrchestratorService fires a background enrichment call
 * to pre-fill descriptions, example phrases, and priorities.
 *
 * Ghost cards (M23) use signal-based focus tracking instead of DOM classList.
 */

import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlaybookFormStateService } from '../../playbook-form-state.service';
import { EnrichmentOrchestratorService } from '../../enrichment-orchestrator.service';
import { isGarbageValue } from '../../playbook-validation.utils';

@Component({
    selector: 'app-step-voice-dna',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule],
    templateUrl: './step-voice-dna.component.html',
    styleUrl: './step-voice-dna.component.css',
})
export class StepVoiceDnaComponent {
    /** Central form state — provides all playbook fields as signals */
    readonly state = inject(PlaybookFormStateService);

    /** Enrichment orchestrator — fires background LLM calls to fill trait/guideline details */
    readonly enricher = inject(EnrichmentOrchestratorService);

    readonly voiceStatementLimit = 80;
    readonly voiceCueExamples = ['Confident', 'Inspiring', 'Empathetic', 'Direct', 'Sustainable'];
    readonly voiceCharacteristicLimit = 6;
    readonly voiceCharacteristicExamples = ['Confident', 'Inspiring', 'Empathetic', 'Direct', 'Sustainable', 'Playful', 'Clear'];

    // ============================================================
    // Voice Statement
    // ============================================================

    /**
     * Update the playbook's voice statement (free-text narrative).
     * @param value — the new voice statement text
     */
    updateVoiceStatement(value: string): void {
        this.state.form.update(f => ({
            ...f,
            tone: { ...f.tone, voiceStatement: value.slice(0, this.voiceStatementLimit) }
        }));
    }

    addVoiceCue(cue: string): void {
        const current = (this.state.form().tone.voiceStatement || '').trim();
        const existing = current
            .split(',')
            .map(part => part.trim().toLowerCase())
            .filter(Boolean);
        if (existing.includes(cue.toLowerCase())) return;

        const next = current ? `${current.replace(/,+$/, '')}, ${cue.toLowerCase()}` : cue;
        this.updateVoiceStatement(next);
    }

    // ============================================================
    // Voice Characteristics
    // ============================================================

    voiceCharacteristicCount(): number {
        return this.state.form().tone.voiceCharacteristics?.length || 0;
    }

    voiceCharacteristicsLimitReached(): boolean {
        return this.voiceCharacteristicCount() >= this.voiceCharacteristicLimit;
    }

    addVoiceCharacteristic(value: string): void {
        const statement = value.trim();
        if (!statement || isGarbageValue(statement) || this.voiceCharacteristicsLimitReached()) return;

        const chars = this.state.form().tone.voiceCharacteristics || [];
        if (chars.some(c => c.statement.toLowerCase().trim() === statement.toLowerCase())) return;

        this.state.form.update(f => ({
            ...f,
            tone: {
                ...f.tone,
                voiceCharacteristics: [...(f.tone.voiceCharacteristics || []), { statement, origin: 'user' as const }]
            }
        }));
    }

    /**
     * Add a custom voice characteristic from an input field on Enter.
     * Performs duplicate check (B11) before appending.
     * @param event — the keyboard event from the input field
     */
    addCustomVoiceCharacteristic(event: Event): void {
        const input = event.target as HTMLInputElement;
        const value = input.value.trim();
        this.addVoiceCharacteristic(value);
        input.value = '';
        event.preventDefault();
    }

    /**
     * Remove a voice characteristic by index.
     * @param index — the array index of the characteristic to remove
     */
    removeVoiceCharacteristic(index: number): void {
        this.state.form.update(f => ({
            ...f,
            tone: { ...f.tone, voiceCharacteristics: (f.tone.voiceCharacteristics || []).filter((_, i) => i !== index) }
        }));
    }

    /**
     * Update the statement text of a voice characteristic at a given index.
     * @param index — the array index of the characteristic
     * @param value — the new statement text
     */
    updateVoiceCharacteristic(index: number, value: string): void {
        this.state.form.update(f => ({
            ...f,
            tone: {
                ...f.tone,
                voiceCharacteristics: (f.tone.voiceCharacteristics || []).map((c, i) =>
                    i === index ? { ...c, statement: value, origin: 'user' as const } : c
                )
            }
        }));
    }

    // ============================================================
    // Trait (Pillar) Methods
    // ============================================================

    /**
     * Add a new tone pillar (trait) from an input field on Enter.
     * Triggers LLM enrichment to auto-fill description and example phrases.
     * @param event — the keyboard event from the input field
     */
    addCustomTrait(event: Event): void {
        const input = event.target as HTMLInputElement;
        const name = input.value.trim();
        if (!name || isGarbageValue(name)) { event.preventDefault(); return; }

        this.state.form.update(f => ({
            ...f,
            tone: { ...f.tone, pillars: [...f.tone.pillars, { name, description: '', intensity: 'moderate' as const, examplePhrases: [], origin: 'user' as const }] }
        }));
        input.value = '';
        event.preventDefault();

        if (this.state.llmAvailable() && this.state.form().manifesto) {
            this.enricher.enrich('trait', name);
        }
    }

    /**
     * Remove a tone pillar by index.
     * @param i — the array index of the pillar to remove
     */
    removePillar(i: number): void {
        this.state.form.update(f => ({
            ...f,
            tone: { ...f.tone, pillars: f.tone.pillars.filter((_, idx) => idx !== i) }
        }));
    }

    /**
     * Set the intensity level of a tone pillar.
     * @param pillarIndex — the array index of the pillar
     * @param level — the intensity ('subtle', 'moderate', or 'strong')
     */
    setPillarIntensity(pillarIndex: number, level: 'subtle' | 'moderate' | 'strong'): void {
        this.state.form.update(f => ({
            ...f,
            tone: {
                ...f.tone,
                pillars: f.tone.pillars.map((p, i) =>
                    i === pillarIndex ? { ...p, intensity: level, origin: 'user' as const } : p
                )
            }
        }));
    }

    /**
     * Add an example phrase to a tone pillar on Enter.
     * @param pillarIndex — the array index of the target pillar
     * @param event — the keyboard event from the input field
     */
    addPillarPhrase(pillarIndex: number, event: Event): void {
        const input = event.target as HTMLInputElement;
        const value = input.value.trim();
        if (value) {
            this.state.form.update(f => ({
                ...f,
                tone: {
                    ...f.tone,
                    pillars: f.tone.pillars.map((p, i) =>
                        i === pillarIndex ? { ...p, examplePhrases: [...(p.examplePhrases || []), value], origin: 'user' as const } : p
                    )
                }
            }));
            input.value = '';
        }
        event.preventDefault();
    }

    /**
     * Remove an example phrase from a tone pillar.
     * @param pillarIndex — the array index of the target pillar
     * @param phraseIndex — the index of the phrase to remove within the pillar
     */
    removePillarPhrase(pillarIndex: number, phraseIndex: number): void {
        this.state.form.update(f => ({
            ...f,
            tone: {
                ...f.tone,
                pillars: f.tone.pillars.map((p, i) =>
                    i === pillarIndex ? { ...p, examplePhrases: (p.examplePhrases || []).filter((_, pi) => pi !== phraseIndex), origin: 'user' as const } : p
                )
            }
        }));
    }

    // ============================================================
    // Guideline (Rule) Methods
    // ============================================================

    /**
     * Add a new communication guideline from an input field on Enter.
     * Triggers LLM enrichment to auto-fill the guideline text and priority.
     * @param event — the keyboard event from the input field
     */
    addCustomGuideline(event: Event): void {
        const input = event.target as HTMLInputElement;
        const category = input.value.trim();
        if (!category || isGarbageValue(category)) { event.preventDefault(); return; }

        this.state.form.update(f => ({
            ...f,
            rules: [...f.rules, { category, guideline: '', priority: 'should' as const, origin: 'user' as const }]
        }));
        input.value = '';
        event.preventDefault();

        if (this.state.llmAvailable() && this.state.form().manifesto) {
            this.enricher.enrich('guideline', category);
        }
    }

    /**
     * Remove a communication rule by index.
     * @param i — the array index of the rule to remove
     */
    removeRule(i: number): void {
        this.state.form.update(f => ({
            ...f,
            rules: f.rules.filter((_, idx) => idx !== i)
        }));
    }

    /**
     * Set the priority of a communication rule.
     * @param ruleIndex — the array index of the rule
     * @param priority — the priority level ('must', 'should', or 'nice-to-have')
     */
    setRulePriority(ruleIndex: number, priority: 'must' | 'should' | 'nice-to-have'): void {
        this.state.form.update(f => ({
            ...f,
            rules: f.rules.map((r, i) =>
                i === ruleIndex ? { ...r, priority, origin: 'user' as const } : r
            )
        }));
    }

    // ============================================================
    // Field Update Helpers
    // ============================================================

    /**
     * Update a text field on a tone pillar (name or description).
     * @param index — the array index of the pillar
     * @param field — the field key ('name' or 'description')
     * @param value — the new string value
     */
    updatePillarField(index: number, field: 'name' | 'description', value: string): void {
        this.state.form.update(f => ({
            ...f,
            tone: {
                ...f.tone,
                pillars: f.tone.pillars.map((p, i) =>
                    i === index ? { ...p, [field]: value, origin: 'user' as const } : p
                )
            }
        }));
    }

    /**
     * Update a text field on a communication rule (category or guideline text).
     * @param index — the array index of the rule
     * @param field — the field key ('category' or 'guideline')
     * @param value — the new string value
     */
    updateRuleField(index: number, field: 'category' | 'guideline', value: string): void {
        this.state.form.update(f => ({
            ...f,
            rules: f.rules.map((r, i) =>
                i === index ? { ...r, [field]: value, origin: 'user' as const } : r
            )
        }));
    }

    // ============================================================
    // Ghost Card Helpers (M23: signal-based instead of DOM classList)
    // ============================================================

    /** Which ghost card is currently focused (null = none) */
    readonly focusedGhostId = signal<string | null>(null);

    /**
     * Focus the hidden input inside a ghost card when the card is clicked.
     * @param event — the click event on the ghost card container
     */
    focusGhostInput(event: Event): void {
        const card = (event.currentTarget as HTMLElement);
        const input = card.querySelector('.ghost-card-input') as HTMLInputElement;
        if (input) input.focus();
    }

    /**
     * Mark a ghost card as focused (activates the visual highlight).
     * @param id — the identifier of the ghost card (e.g. 'trait', 'guideline')
     */
    onGhostFocus(id: string): void {
        this.focusedGhostId.set(id);
    }

    /** Clear ghost card focus state (removes the visual highlight) */
    onGhostBlur(): void {
        this.focusedGhostId.set(null);
    }
}
