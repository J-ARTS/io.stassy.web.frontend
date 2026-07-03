/**
 * StepReviewComponent — Step 7: Review & Publish in the playbook wizard.
 *
 * Displays a read-only summary of all previous steps as clickable review cards.
 * Each card shows aggregated counts (traits, guidelines, policies, etc.) and
 * navigates back to the corresponding step for quick edits.
 *
 * Also collects a mandatory "change note" that describes what this version contains,
 * used for the playbook version history audit trail.
 */

import { Component, ChangeDetectionStrategy, inject, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlaybookFormStep } from '../../playbook.models';
import { PlaybookFormStateService } from '../../playbook-form-state.service';
import { PlaybookFormValidationService } from '../../playbook-form-validation.service';

@Component({
    selector: 'app-step-review',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule],
    template: `
        <section class="step-section review-publish-step">
            <div class="subsection review-design-section">
                <div class="review-design-hero">
                    <div class="review-design-intro">
                        <span class="review-section-number">07</span>
                        <h3>Review & Publish</h3>
                        <p>Confirm every section, add a change note, and publish the playbook when everything is ready.</p>
                    </div>

                    <aside class="review-design-why" aria-label="Why this matters">
                        <span class="review-why-icon" aria-hidden="true">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M9 11l3 3L22 4"/>
                                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                            </svg>
                        </span>
                        <div>
                            <strong>Why this matters</strong>
                            <p>A final review keeps brand rules, vocabulary, references, and team governance aligned before publishing.</p>
                        </div>
                    </aside>
                </div>

                <div class="review-design-divider" aria-hidden="true"></div>

                <div class="review-design-editor-head">
                    <div>
                        <h4>Final checklist</h4>
                        <p>Jump back to any section to make changes before creating the playbook version.</p>
                    </div>
                    <span>6 sections</span>
                </div>

                <div class="review-summary-grid">
                    <button type="button" class="review-summary-card" (click)="navigate.emit('brand-identity')">
                        <span class="review-card-number">01</span>
                        <span class="review-card-icon" aria-hidden="true">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/>
                                <path d="M14 2v6h6"/>
                                <path d="M9 13h6"/>
                                <path d="M9 17h4"/>
                            </svg>
                        </span>
                        <span class="review-card-copy">
                            <strong>Playbook Identity</strong>
                            <small>{{ state.form().name || 'Not set' }} - {{ state.form().content.type }} - {{ state.getTranslationModeLabel(state.form().translationIntent.mode) }}</small>
                        </span>
                        <span class="review-card-action" aria-hidden="true">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M5 12h14"/>
                                <path d="m12 5 7 7-7 7"/>
                            </svg>
                        </span>
                    </button>

                    <button type="button" class="review-summary-card" (click)="navigate.emit('voice-dna')">
                        <span class="review-card-number">02</span>
                        <span class="review-card-icon" aria-hidden="true">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z"/>
                                <path d="M8 9h8"/>
                                <path d="M8 13h5"/>
                            </svg>
                        </span>
                        <span class="review-card-copy">
                            <strong>Voice & Tone</strong>
                            <small>{{ state.form().tone.voiceStatement ? 'Voice defined' : 'No voice statement' }} - {{ (state.form().tone.voiceCharacteristics || []).length }} characteristics - {{ state.form().tone.pillars.length }} traits - {{ state.form().rules.length }} guidelines</small>
                        </span>
                        <span class="review-card-action" aria-hidden="true">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M5 12h14"/>
                                <path d="m12 5 7 7-7 7"/>
                            </svg>
                        </span>
                    </button>

                    <button type="button" class="review-summary-card" (click)="navigate.emit('vocabulary')">
                        <span class="review-card-number">03</span>
                        <span class="review-card-icon" aria-hidden="true">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
                                <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5Z"/>
                                <path d="M9 7h6"/>
                                <path d="M9 11h5"/>
                            </svg>
                        </span>
                        <span class="review-card-copy">
                            <strong>Words & Terms</strong>
                            <small>{{ state.form().vocabulary.doNotTranslate.length }} protected, {{ state.form().vocabulary.forbiddenTerms.length }} avoided, {{ state.form().vocabulary.recommendedPhrases.length }} recommended</small>
                        </span>
                        <span class="review-card-action" aria-hidden="true">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M5 12h14"/>
                                <path d="m12 5 7 7-7 7"/>
                            </svg>
                        </span>
                    </button>

                    <button type="button" class="review-summary-card" (click)="navigate.emit('address-gender')">
                        <span class="review-card-number">04</span>
                        <span class="review-card-icon" aria-hidden="true">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                                <circle cx="9" cy="7" r="4"/>
                                <path d="M22 11h-6"/>
                                <path d="M19 8v6"/>
                            </svg>
                        </span>
                        <span class="review-card-copy">
                            <strong>Address & Gender</strong>
                            <small>{{ state.form().vocabulary.pronounPolicies.length }} language policies</small>
                        </span>
                        <span class="review-card-action" aria-hidden="true">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M5 12h14"/>
                                <path d="m12 5 7 7-7 7"/>
                            </svg>
                        </span>
                    </button>

                    <button type="button" class="review-summary-card" (click)="navigate.emit('references')">
                        <span class="review-card-number">05</span>
                        <span class="review-card-icon" aria-hidden="true">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                                <path d="M7 10l5 5 5-5"/>
                                <path d="M12 15V3"/>
                            </svg>
                        </span>
                        <span class="review-card-copy">
                            <strong>References</strong>
                            <small>{{ state.form().examples.length }} example themes, {{ state.form().references.sourceDocs.length + state.form().references.targetDocs.length }} documents</small>
                        </span>
                        <span class="review-card-action" aria-hidden="true">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M5 12h14"/>
                                <path d="m12 5 7 7-7 7"/>
                            </svg>
                        </span>
                    </button>

                    <button type="button" class="review-summary-card" (click)="navigate.emit('team')">
                        <span class="review-card-number">06</span>
                        <span class="review-card-icon" aria-hidden="true">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                                <circle cx="9" cy="7" r="4"/>
                                <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                                <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                            </svg>
                        </span>
                        <span class="review-card-copy">
                            <strong>Team</strong>
                            <small>{{ state.teamMembers().length + 1 }} members</small>
                        </span>
                        <span class="review-card-action" aria-hidden="true">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M5 12h14"/>
                                <path d="m12 5 7 7-7 7"/>
                            </svg>
                        </span>
                    </button>
                </div>

                <div class="review-design-divider" aria-hidden="true"></div>

                <div class="change-note-panel">
                    <div class="change-note-head">
                        <span class="review-card-number">07</span>
                        <div>
                            <h4>Change Note</h4>
                            <p>Describe what this version contains for the playbook history.</p>
                        </div>
                    </div>
                    <textarea id="changeNote"
                              [ngModel]="state.changeNote()"
                              (ngModelChange)="state.changeNote.set($event)"
                              rows="4"
                              placeholder="Describe what this version contains..."
                              class="input-premium change-note-textarea"
                              [class.input-error]="validation.formErrors()['changeNote']"
                              (blur)="validation.markTouched('changeNote')"></textarea>
                    @if (validation.formErrors()['changeNote']) {
                        <span class="field-error" role="alert">{{ validation.formErrors()['changeNote'] }}</span>
                    }
                </div>

                <div class="review-design-guidance">
                    <span class="review-tip-icon" aria-hidden="true">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 17 0Z"/>
                        </svg>
                    </span>
                    <div>
                        <strong>Guidance</strong>
                        <p>Use the cards above as a final checklist. Missing details can be edited without leaving the wizard.</p>
                    </div>
                </div>
            </div>
        </section>
    `,
    styleUrl: './step-review.component.css',
})
export class StepReviewComponent {
    /** Central form state — provides all playbook data for the review summary cards */
    readonly state = inject(PlaybookFormStateService);

    /** Validation service — gates the change note field and displays inline errors */
    readonly validation = inject(PlaybookFormValidationService);

    /**
     * Emitted when the user clicks a review card to jump back to a specific step.
     * The parent PlaybookFormComponent handles the actual step navigation.
     */
    readonly navigate = output<PlaybookFormStep>();
}
