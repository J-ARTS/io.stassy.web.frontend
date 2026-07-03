/**
 * StepAddressGenderComponent — Step 4: Address & Gender in the playbook wizard.
 *
 * Configures language-specific pronoun policies: formality (du/Sie),
 * gender approach (neutral, inclusive, traditional), and additional notes.
 *
 * Provides a "Language Hub" with quick-add tiles for common languages
 * and a custom language input. When a language is added, the
 * EnrichmentOrchestratorService fires a background LLM call to
 * pre-fill formality and gender approach based on the playbook's identity.
 *
 * Each language gets its own policy card with card-based selection
 * (no dropdowns) for formality and gender approach.
 */

import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlaybookFormStateService } from '../../playbook-form-state.service';
import { EnrichmentOrchestratorService } from '../../enrichment-orchestrator.service';
import { PLAYBOOK_LANGUAGES } from '../../playbook.models';
import { extractInputValue } from '../../../../shared/utils/dom.utils';
import { isGarbageValue } from '../../playbook-validation.utils';

@Component({
    selector: 'app-step-address-gender',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule],
    template: `
        <section class="step-section address-gender-step">
            <div class="subsection address-design-section">
                <div class="address-design-hero">
                    <div class="address-design-intro">
                        <span class="address-section-number">01</span>
                        <h3>Language Rules</h3>
                        <p>Set formality, gender approach, and style notes for each target language.</p>
                    </div>

                    <aside class="address-design-why" aria-label="Why this matters">
                        <span class="address-why-icon" aria-hidden="true">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M12 3 5 6v5c0 4.4 2.8 8.4 7 10 4.2-1.6 7-5.6 7-10V6l-7-3Z"/>
                                <path d="m9 12 2 2 4-4"/>
                            </svg>
                        </span>
                        <div>
                            <strong>Why this matters</strong>
                            <p>Explicit rules remove ambiguity for translators when formality or gendered language matters.</p>
                        </div>
                    </aside>
                </div>

                <div class="address-design-divider" aria-hidden="true"></div>

                <div class="address-design-editor-head">
                    <div>
                        <h4>Configured languages</h4>
                        <p>Add target languages, then choose how readers should be addressed.</p>
                    </div>
                    <span>{{ state.form().vocabulary.pronounPolicies.length }} configured</span>
                </div>

                @if (availableLanguageChips().length > 0) {
                    <div class="language-hub">
                        <div class="language-hub-header">
                            <span class="language-hub-title">Add Languages</span>
                            <span class="language-count-badge">Quick add</span>
                        </div>
                        <div class="language-hub-tiles">
                            @for (lang of availableLanguageChips(); track lang.code) {
                                <button type="button" class="language-tile" (click)="addPronounPolicyForLanguage(lang.code)">
                                    <span class="language-tile-icon" aria-hidden="true">
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="m5 8 6 6"/>
                                            <path d="m4 14 6-6 2-3"/>
                                            <path d="M2 5h12"/>
                                            <path d="M7 2h1"/>
                                            <path d="m22 22-5-10-5 10"/>
                                            <path d="M14 18h6"/>
                                        </svg>
                                    </span>
                                    <span class="language-tile-name">{{ lang.label }}</span>
                                    <svg class="language-tile-add" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                                </button>
                            }
                            <div class="language-tile language-tile-custom" [class.ghost-active]="focusedGhostId() === 'custom-lang'" (click)="focusGhostInput($event)">
                                <span class="language-tile-icon" aria-hidden="true">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <circle cx="12" cy="12" r="10"/>
                                        <path d="M2 12h20"/>
                                        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                                    </svg>
                                </span>
                                <input type="text" class="language-tile-input" placeholder="Other..."
                                       (keydown.enter)="addCustomPronounPolicy($event)"
                                       (focus)="onGhostFocus('custom-lang')" (blur)="onGhostBlur()">
                            </div>
                        </div>
                    </div>
                }

                <div class="language-policies">
                    @for (policy of state.form().vocabulary.pronounPolicies; track policy.language || $index; let i = $index) {
                        <article class="language-policy-card" [class.enriching]="enricher.enrichingPronounLanguages().has(policy.language)">
                            @if (enricher.enrichingPronounLanguages().has(policy.language)) {
                                <span class="enrichment-badge">Enriching&#x2026;</span>
                            }
                            <div class="language-policy-header">
                                <span class="language-policy-number">{{ (i + 1).toString().padStart(2, '0') }}</span>
                                <div class="language-policy-flag-name">
                                    <input type="text" [ngModel]="policy.language" (ngModelChange)="updatePolicy(i, 'language', $event)" placeholder="Language (e.g., German)" class="language-name-input">
                                </div>
                                <button type="button" class="btn-remove-card" (click)="removePronounPolicy(i)">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>
                                </button>
                            </div>

                            <div class="policy-choice-section">
                                <span class="policy-choice-label">How do you address the reader?</span>
                                <div class="policy-choice-cards">
                                    <button type="button" class="policy-choice-card"
                                            [class.active]="policy.formality === 'informal'"
                                            [attr.aria-pressed]="policy.formality === 'informal'"
                                            (click)="updatePolicy(i, 'formality', 'informal')">
                                        <span class="policy-choice-dot" aria-hidden="true"></span>
                                        <div class="policy-choice-text">
                                            <strong>Informal</strong>
                                            <span>Use "du" &#x2014; casual, approachable</span>
                                        </div>
                                    </button>
                                    <button type="button" class="policy-choice-card"
                                            [class.active]="policy.formality === 'formal'"
                                            [attr.aria-pressed]="policy.formality === 'formal'"
                                            (click)="updatePolicy(i, 'formality', 'formal')">
                                        <span class="policy-choice-dot" aria-hidden="true"></span>
                                        <div class="policy-choice-text">
                                            <strong>Formal</strong>
                                            <span>Use "Sie" &#x2014; professional, respectful</span>
                                        </div>
                                    </button>
                                </div>
                            </div>

                            <div class="policy-choice-section">
                                <span class="policy-choice-label">How do you handle gender?</span>
                                <div class="policy-choice-cards policy-choice-cards-3">
                                    <button type="button" class="policy-choice-card"
                                            [class.active]="policy.genderApproach === 'neutral'"
                                            [attr.aria-pressed]="policy.genderApproach === 'neutral'"
                                            (click)="updatePolicy(i, 'genderApproach', 'neutral')">
                                        <span class="policy-choice-dot" aria-hidden="true"></span>
                                        <div class="policy-choice-text">
                                            <strong>Gender-neutral</strong>
                                            <span>Avoid gendered forms entirely</span>
                                        </div>
                                    </button>
                                    <button type="button" class="policy-choice-card"
                                            [class.active]="policy.genderApproach === 'inclusive'"
                                            [attr.aria-pressed]="policy.genderApproach === 'inclusive'"
                                            (click)="updatePolicy(i, 'genderApproach', 'inclusive')">
                                        <span class="policy-choice-dot" aria-hidden="true"></span>
                                        <div class="policy-choice-text">
                                            <strong>Inclusive forms</strong>
                                            <span>Use constructions like "Nutzer:innen"</span>
                                        </div>
                                    </button>
                                    <button type="button" class="policy-choice-card"
                                            [class.active]="policy.genderApproach === 'masculine-default'"
                                            [attr.aria-pressed]="policy.genderApproach === 'masculine-default'"
                                            (click)="updatePolicy(i, 'genderApproach', 'masculine-default')">
                                        <span class="policy-choice-dot" aria-hidden="true"></span>
                                        <div class="policy-choice-text">
                                            <strong>Traditional</strong>
                                            <span>Generic masculine as default</span>
                                        </div>
                                    </button>
                                </div>
                            </div>

                            <div class="policy-notes-section">
                                <label class="policy-notes-label">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                                    Additional notes
                                </label>
                                <textarea class="policy-notes-textarea" [ngModel]="policy.notes || ''" (ngModelChange)="updatePolicy(i, 'notes', $event || undefined)"
                                          placeholder="e.g., Use 'eBike-Begeisterte' instead of 'Fahrer'" rows="2"></textarea>
                            </div>
                        </article>
                    }
                </div>

                @if (availableLanguageChips().length === 0) {
                    <label class="address-add-card" [class.ghost-active]="focusedGhostId() === 'custom-lang'">
                        <span class="address-add-icon" aria-hidden="true">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                                <path d="M12 5v14"/>
                                <path d="M5 12h14"/>
                            </svg>
                        </span>
                        <span class="address-add-copy">
                            <strong>Add language</strong>
                            <small>e.g., German, French, Japanese</small>
                        </span>
                        <input type="text"
                               class="language-tile-input"
                               placeholder="Type language and press Enter..."
                               (keydown.enter)="addCustomPronounPolicy($event)"
                               (focus)="onGhostFocus('custom-lang')"
                               (blur)="onGhostBlur()"
                               aria-label="Add language">
                    </label>
                }

                <div class="address-design-guidance">
                    <span class="address-tip-icon" aria-hidden="true">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 17 0Z"/>
                        </svg>
                    </span>
                    <div>
                        <strong>Guidance</strong>
                        <p>Use one policy per target language. Keep notes specific enough for translators to apply without guessing.</p>
                    </div>
                </div>
            </div>
        </section>
    `,
    styleUrl: './step-address-gender.component.css',
})
export class StepAddressGenderComponent {
    /** Central form state — provides pronoun policies and custom content type signals */
    readonly state = inject(PlaybookFormStateService);

    /** Enrichment orchestrator — fires LLM calls to pre-fill formality/gender for new languages */
    readonly enricher = inject(EnrichmentOrchestratorService);

    /** Available language chips — common languages not yet added to pronoun policies */
    readonly availableLanguageChips = computed(() => {
        const existing = new Set(
            this.state.form().vocabulary.pronounPolicies.map(p => p.language.toLowerCase())
        );
        const common = [
            { code: 'German', label: 'German' },
            { code: 'French', label: 'French' },
            { code: 'Spanish', label: 'Spanish' },
            { code: 'Italian', label: 'Italian' },
            { code: 'Portuguese', label: 'Portuguese' },
            { code: 'Japanese', label: 'Japanese' },
            { code: 'Korean', label: 'Korean' },
            { code: 'Chinese', label: 'Chinese' },
        ];
        return common.filter(l => !existing.has(l.code.toLowerCase()));
    });

    /** M23: Signal-based ghost card focus state */
    readonly focusedGhostId = signal<string | null>(null);

    // ============================================================
    // Immutable Policy Update Helper
    // ============================================================

    /**
     * Update a single field on a pronoun policy at the given index.
     * @param index — the array index of the pronoun policy
     * @param field — the field key (e.g. 'language', 'formality', 'genderApproach', 'notes')
     * @param value — the new value (or undefined to clear)
     */
    updatePolicy(index: number, field: string, value: string | undefined): void {
        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                pronounPolicies: f.vocabulary.pronounPolicies.map((p, i) =>
                    i === index ? { ...p, [field]: value, origin: 'user' as const } : p
                )
            }
        }));
    }

    /**
     * Add a pronoun policy for a common language (quick-add tile click).
     * Performs duplicate check (B12) and triggers LLM enrichment (B5).
     * @param lang — the language name (e.g. 'German', 'French')
     */
    addPronounPolicyForLanguage(lang: string): void {
        // B12: Prevent duplicate pronoun policies
        if (this.state.form().vocabulary.pronounPolicies.some(p => p.language.toLowerCase() === lang.toLowerCase())) return;
        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                pronounPolicies: [...f.vocabulary.pronounPolicies, {
                    language: lang,
                    formality: 'informal' as const,
                    genderApproach: 'neutral' as const,
                    origin: 'user' as const,
                }]
            }
        }));
        // B5: Trigger LLM enrichment for quick-add tiles (same as custom input)
        if (this.state.llmAvailable() && this.state.form().manifesto) {
            this.enricher.enrich('pronoun', lang);
        }
    }

    /**
     * Add a custom pronoun policy from a text input or ghost card.
     * Performs duplicate check (B12) and triggers LLM enrichment.
     * @param eventOrValue — either a DOM Event (from keydown.enter) or a string (from ghost card)
     */
    addCustomPronounPolicy(eventOrValue: Event | string): void {
        const language = extractInputValue(eventOrValue);
        if (!language || isGarbageValue(language)) return;
        // B12: Prevent duplicate pronoun policies
        if (this.state.form().vocabulary.pronounPolicies.some(p => p.language.toLowerCase() === language.toLowerCase())) return;

        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                pronounPolicies: [...f.vocabulary.pronounPolicies, {
                    language,
                    formality: 'informal' as const,
                    genderApproach: 'neutral' as const,
                    origin: 'user' as const,
                }],
            }
        }));

        if (this.state.llmAvailable() && this.state.form().manifesto) {
            this.enricher.enrich('pronoun', language);
        }
    }

    /**
     * Remove a pronoun policy by index.
     * @param i — the array index of the policy to remove
     */
    removePronounPolicy(i: number): void {
        this.state.form.update(f => ({
            ...f,
            vocabulary: {
                ...f.vocabulary,
                pronounPolicies: f.vocabulary.pronounPolicies.filter((_, idx) => idx !== i)
            }
        }));
    }

    /**
     * Focus the hidden input inside the custom language tile when clicked.
     * @param event — the click event on the tile container
     */
    focusGhostInput(event: Event): void {
        const card = (event.currentTarget as HTMLElement);
        const input = card.querySelector('.language-tile-input') as HTMLInputElement;
        if (input) input.focus();
    }

    /**
     * Mark a ghost card as focused (activates the visual highlight).
     * @param id — the identifier of the ghost card
     */
    onGhostFocus(id: string): void {
        this.focusedGhostId.set(id);
    }

    /** Clear ghost card focus state (removes the visual highlight) */
    onGhostBlur(): void {
        this.focusedGhostId.set(null);
    }
}
