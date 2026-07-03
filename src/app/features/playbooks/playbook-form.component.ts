/**
 * PlaybookFormComponent -- 7-step wizard for creating and editing translation playbooks.
 *
 * Architecture overview:
 * - Standalone component with component-scoped providers (not root-scoped).
 *   Each provider instance lives and dies with this component:
 *     PlaybookFormStateService      -- central form state (signals, step navigation)
 *     PlaybookFormValidationService -- per-step validation and unsaved-changes detection
 *     EnrichmentOrchestratorService -- LLM enrichment pipeline (step 2 + step 3)
 *     PlaybookLlmOrchestrationService -- edit-mode cascade: fingerprint diffing, delta flows
 *     PlaybookAutogenOrchestratorService -- document-import auto-generation pipeline
 *     PlaybookPersistenceService    -- load / save / version management
 *     ReferenceExtractionService    -- extracts reference material from uploaded docs
 *
 * - Wizard steps: Brand Identity -> Voice DNA -> Vocabulary -> Address & Gender
 *     -> References -> Team -> Review
 * - Navigation uses a highwater-mark pattern: users can only advance one step
 *   at a time but freely revisit completed steps.
 * - LLM cascade: when Brand Identity fields change, Voice DNA is regenerated;
 *   when Voice DNA changes, Vocabulary is regenerated. In edit mode this uses
 *   delta diffing with a Suggestion Wizard for user review.
 * - H4: Stale-response protection via sequence counters on async LLM calls.
 * - B1: beforeunload handler warns about unsaved changes on tab close/refresh.
 * - B5: SSR-safe -- browser-only APIs guarded with `typeof window !== 'undefined'`.
 */
import { Component, ChangeDetectionStrategy, ViewEncapsulation, inject, OnDestroy, ElementRef, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute } from '@angular/router';
import { ToastService } from '../../shared/toast/toast.service';
import {
    PlaybookFormStep,
    PLAYBOOK_CONTENT_TYPES,
    TranslationIntent,
} from './playbook.models';
import { LlmPlaybookService } from './llm/llm-playbook.service';
import { PlaybookLlmOrchestrationService } from './playbook-llm-orchestration.service';
import { LlmSettingsComponent } from './llm/llm-settings.component';
import { PlaybookFormStateService } from './playbook-form-state.service';
import { PlaybookFormValidationService } from './playbook-form-validation.service';
import { EnrichmentOrchestratorService } from './enrichment-orchestrator.service';
import { PlaybookAutogenOrchestratorService } from './playbook-autogen-orchestrator.service';
import { PlaybookPersistenceService } from './playbook-persistence.service';
import { GroupsService } from '../workspace/groups.service';
import { ReferenceExtractionService } from './reference-extraction.service';
import { StepReviewComponent } from './steps/step-review/step-review.component';
import { StepTeamComponent } from './steps/step-team/step-team.component';
import { StepAddressGenderComponent } from './steps/step-address-gender/step-address-gender.component';
import { StepReferencesComponent } from './steps/step-references/step-references.component';
import { StepIdentityComponent } from './steps/step-identity/step-identity.component';
import { StepVocabularyComponent } from './steps/step-vocabulary/step-vocabulary.component';
import { StepVoiceDnaComponent } from './steps/step-voice-dna/step-voice-dna.component';
import { SuggestionWizardComponent } from './suggestion-wizard/suggestion-wizard.component';
import { SuggestionGroup } from './playbook-suggestion.models';
import { ImportModalComponent } from './import-modal/import-modal.component';

@Component({
    selector: 'app-playbook-form',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    encapsulation: ViewEncapsulation.None,
    imports: [CommonModule, LlmSettingsComponent, StepReviewComponent, StepTeamComponent, StepAddressGenderComponent, StepReferencesComponent, StepIdentityComponent, StepVocabularyComponent, StepVoiceDnaComponent, SuggestionWizardComponent, ImportModalComponent],
    providers: [PlaybookFormStateService, PlaybookFormValidationService, EnrichmentOrchestratorService, PlaybookLlmOrchestrationService, PlaybookAutogenOrchestratorService, PlaybookPersistenceService, ReferenceExtractionService],
    template: `
    @if (state.showImportModal()) {
        <app-import-modal (closed)="state.showImportModal.set(false)" />
    }
    <div class="form-page">
      <!-- Unsaved Changes Modal -->
      @if (state.showUnsavedModal()) {
        <div class="modal-backdrop" (click)="cancelNavigation()">
          <div class="modal-dialog" (click)="$event.stopPropagation()" role="alertdialog" aria-labelledby="modal-title" aria-describedby="modal-desc">
            <h3 id="modal-title">Unsaved Changes</h3>
            <p id="modal-desc">You have unsaved changes. Are you sure you want to leave? Your progress will be lost.</p>
            <div class="modal-actions">
              <button type="button" class="btn-secondary" (click)="cancelNavigation()">Keep Editing</button>
              <button type="button" class="btn-danger" (click)="confirmNavigation()">Discard Changes</button>
            </div>
          </div>
        </div>
      }

      <!-- Suggestion Wizard (Edit-Cascade Review) -->
      @if (wizardShouldRender()) {
        <app-suggestion-wizard
            [groups]="state.pendingSuggestions()"
            (applied)="onSuggestionsApplied($event)"
            (cancelled)="onSuggestionsCancelled()"
        />
      }

      <!-- LLM Settings Modal -->
      @if (state.showLlmSettings()) {
        <app-llm-settings (closed)="state.showLlmSettings.set(false)" />
      }

      <section class="playbook-form-shell animate-slide-up" style="--delay: 1">
      <!-- Page Header -->
      <header class="page-header">
        <div class="page-header-row">
          <div class="page-header-left">
            <span class="page-header-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M6 4.5h8.25a3.25 3.25 0 0 1 3.25 3.25v11.75H8.25A3.25 3.25 0 0 1 5 16.25V5.5a1 1 0 0 1 1-1Z"/>
                <path d="M8.5 8h6.25M8.5 11.5h6.25M8.5 15h4.25"/>
              </svg>
            </span>
            <div class="page-header-copy">
              <h1 class="page-title">{{ state.isEditing() ? state.form().name || 'Edit Playbook' : 'New Playbook' }}</h1>
              <p class="page-subtitle">{{ state.getCurrentStepDescription() }}</p>
            </div>
          </div>
          <button type="button" class="page-header-close" (click)="handleCancel()" aria-label="Close playbook form">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round">
              <path d="M18 6 6 18"/>
              <path d="m6 6 12 12"/>
            </svg>
          </button>
        </div>
      </header>

      <div class="wizard-layout">
        <!-- Step Navigation -->
        <nav class="step-tabs" aria-label="Form steps">
          @for (step of state.steps; track step.id; let i = $index) {
            <button class="step-tab"
                    [class.active]="state.currentStep() === step.id"
                    [class.completed]="i <= state.highestReachedStepIdx() && state.currentStep() !== step.id"
                    [class.next-step]="i === state.highestReachedStepIdx() + 1 && i === state.getStepIndex(state.currentStep()) + 1"
                    [class.future]="i > state.highestReachedStepIdx() + 1 || (i === state.highestReachedStepIdx() + 1 && i !== state.getStepIndex(state.currentStep()) + 1)"
                    (click)="goToStep(step.id)"
                    [attr.aria-current]="state.currentStep() === step.id ? 'step' : null"
                    [attr.aria-disabled]="i > state.highestReachedStepIdx() + 1 ? 'true' : null">
              <span class="step-number" aria-hidden="true">{{ i + 1 }}</span>
              <span class="step-copy">
                <span class="step-title">{{ step.label }}</span>
                <span class="step-subtitle">{{ getStepSubtitle(step.id) }}</span>
              </span>
            </button>
          }
        </nav>

        <!-- Content -->
        <div class="content-area">
            @if (isStepGenerating()) {
              <div class="step-loading-overlay">
                <div class="step-loading-content">
                  <div class="step-loading-shimmer"></div>
                  <span class="step-loading-title">Preparing section…</span>
                  <span class="step-loading-subtitle">{{ getLoadingMessage() }}</span>
                  <div class="step-loading-skeleton">
                    <div class="skeleton-bar"></div>
                    <div class="skeleton-bar"></div>
                    <div class="skeleton-bar"></div>
                    <div class="skeleton-bar"></div>
                  </div>
                </div>
              </div>
            }
            <div [class.step-content-dimmed]="isStepGenerating()">
            @if (state.currentStep() === 'brand-identity') {
              <app-step-identity
                (contentTypeChanged)="onContentTypeChanged($event)"
                (translationModeChanged)="onTranslationModeChanged($event)" />
            }
            @if (state.currentStep() === 'voice-dna') {
              <app-step-voice-dna />
            }
            @if (state.currentStep() === 'vocabulary') {
              <app-step-vocabulary />
            }
            @if (state.currentStep() === 'address-gender') {
              <app-step-address-gender />
            }
            @if (state.currentStep() === 'references') {
              <app-step-references />
            }
            @if (state.currentStep() === 'team') {
              <app-step-team [isEditing]="state.isEditing()" [originalPrimaryOwner]="persistence.originalPrimaryOwner" />
            }
            @if (state.currentStep() === 'review') {
              <app-step-review (navigate)="goToStep($event)" />
            }
            </div>
        </div>
      </div>

      <!-- Bottom Navigation -->
      <div class="bottom-nav">
        @if (state.currentStep() !== 'brand-identity') {
          <button type="button" class="action-btn action-btn-back" (click)="prevStep()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 19l-7-7 7-7"/></svg>
            Back
          </button>
        } @else {
          <button type="button" class="action-btn" (click)="handleCancel()">
            Cancel
          </button>
        }
        @if (state.currentStep() !== 'review') {
          <button type="button" class="action-btn action-btn-primary" (click)="nextStep()"
                  [disabled]="state.autogenState() === 'processing' || state.llmState() === 'generating-step2' || state.llmState() === 'generating-step3'">
            {{ state.getContinueLabel() }}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5l7 7-7 7"/></svg>
          </button>
        } @else {
          <button type="button" class="action-btn action-btn-primary" (click)="persistence.save()" [disabled]="persistence.saving()">
            {{ state.isEditing() ? 'Update Playbook' : 'Save Playbook' }}
          </button>
        }
      </div>
      </section>
    </div>
  `,
    styleUrl: "./playbook-form.component.css"
})
export class PlaybookFormComponent implements OnDestroy {

    // ========================================================================
    // Injected Services
    // ========================================================================

    private router = inject(Router);
    private route = inject(ActivatedRoute);
    private el = inject(ElementRef);
    private toast = inject(ToastService);
    private llmService = inject(LlmPlaybookService);

    /** Central form state -- signals for current step, form data, UI flags */
    readonly state = inject(PlaybookFormStateService);

    /** Per-step validation logic and unsaved-changes detection */
    readonly validation = inject(PlaybookFormValidationService);

    /** Edit-mode LLM cascade: fingerprint diffing, delta flows, suggestion wizard */
    readonly llmOrchestration = inject(PlaybookLlmOrchestrationService);

    /** Document-import auto-generation pipeline */
    readonly autogen = inject(PlaybookAutogenOrchestratorService);

    /** Load/save operations and version management */
    readonly persistence = inject(PlaybookPersistenceService);

    /** Groups service — pre-loaded for workflow builder group picker + validation */
    private groupsService = inject(GroupsService);

    // ========================================================================
    // Component-Level State
    // ========================================================================

    /** Whether the suggestion wizard modal should render (open flag AND has groups) */
    protected readonly wizardShouldRender = computed(() => {
        return this.state.suggestionWizardOpen() && this.state.pendingSuggestions().length > 0;
    });

    protected getStepSubtitle(step: PlaybookFormStep): string {
        const subtitles: Record<PlaybookFormStep, string> = {
            'brand-identity': 'Define the basics',
            'voice-dna': 'Set communication style',
            'vocabulary': 'Add key terminology',
            'address-gender': 'Define usage rules',
            'references': 'Add helpful resources',
            'team': 'Assign collaborators',
            'review': 'Confirm and create',
        };
        return subtitles[step] ?? '';
    }

    /** Timer handle for debouncing custom-content-type approach recommendations */
    private approachDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    /** True once the user manually selects a translation mode, suppressing auto-set */
    private userOverrodeApproach = false;

    /** H4: Sequence counter to discard stale approach recommendations */
    private approachSeqId = 0;

    /** Whether the current step is waiting for LLM generation */
    isStepGenerating(): boolean {
        const step = this.state.currentStep();
        const llm = this.state.llmState();
        return (step === 'voice-dna' && llm === 'generating-step2')
            || (step === 'vocabulary' && llm === 'generating-step3');
    }

    /** Loading message for the current generating step */
    getLoadingMessage(): string {
        const step = this.state.currentStep();
        if (step === 'voice-dna') return 'Analyzing your brand identity to suggest voice traits and guidelines…';
        if (step === 'vocabulary') return 'Building vocabulary recommendations from your voice profile…';
        return '';
    }

    /** B1: Warn user when closing/refreshing tab with unsaved changes */
    private readonly beforeUnloadHandler = (e: BeforeUnloadEvent) => {
        if (this.validation.hasUnsavedChanges()) {
            e.preventDefault();
        }
    };

    /** Deferred navigation callback set by handleCancel() when unsaved modal is shown */
    pendingNavigation: (() => void) | null = null;

    // ========================================================================
    // Constructor
    // ========================================================================

    /**
     * Initializes the wizard for either create or edit mode.
     *
     * Create mode: triggers initial approach recommendation for the default content type.
     * Edit mode: loads the existing playbook, unlocks all tabs, snapshots step fingerprints
     * for change detection, and triggers approach recommendation (display only, no auto-set).
     */
    constructor() {
        // Pre-load groups for workflow builder group picker + validation
        this.groupsService.loadGroups();

        // B5: Register beforeunload handler only in browser (SSR-safe)
        if (typeof window !== 'undefined') {
            window.addEventListener('beforeunload', this.beforeUnloadHandler);
        }

        const id = this.route.snapshot.paramMap.get('id');
        if (id) {
            this.state.isEditing.set(true);
            const loaded = this.persistence.loadPlaybook(id);
            if (loaded) {
                // Unlock all tabs in edit mode — playbook is already complete
                this.state.highestReachedStepIdx.set(this.state.steps.length - 1);
                // Snapshot Step 1 baseline for edit-mode cascade detection
                this.llmOrchestration.snapshotStep1ForEdit();
                // Snapshot step fingerprints so hasStepChanged() doesn't false-positive on first navigation
                this.llmOrchestration.snapshotStepFingerprint('brand-identity' as PlaybookFormStep, this.state.customContentType());
                this.llmOrchestration.snapshotStepFingerprint('voice-dna' as PlaybookFormStep);
                // Trigger approach recommendation for display (badge), but don't auto-set
                this.userOverrodeApproach = true;
                this.triggerApproachRecommendation(this.state.form().content.type);
            }
        } else {
            // New playbook: trigger initial approach recommendation for default type
            setTimeout(() => this.triggerApproachRecommendation(this.state.form().content.type), 0);
        }
    }

    /** B5: Cleans up browser event listeners and pending timers on component teardown */
    ngOnDestroy(): void {
        // B5: Remove beforeunload handler (SSR-safe)
        if (typeof window !== 'undefined') {
            window.removeEventListener('beforeunload', this.beforeUnloadHandler);
        }

        // B4: Clear pending navigation callback to prevent memory leaks
        this.pendingNavigation = null;

        if (this.approachDebounceTimer) {
            clearTimeout(this.approachDebounceTimer);
            this.approachDebounceTimer = null;
        }
    }

    // ========================================================================
    // Navigation
    // ========================================================================

    /**
     * Navigate to a specific wizard step via tab click.
     *
     * Enforces several rules:
     * - M7: Blocks navigation while LLM is generating (prevents data loss)
     * - Clicking the immediate next tab acts like "Continue" (runs validation)
     * - Free navigation allowed to any step at or below the highwater mark
     * - Edit-mode cascade: redirects to intermediate steps when upstream changes
     *   need review (e.g., Identity changed -> must review Voice & Tone first)
     * - Standard forward-navigation: silently triggers LLM generation for skipped steps
     *
     * @param step - Target step identifier to navigate to
     */
    goToStep(step: PlaybookFormStep) {
        // M7: Block tab navigation while LLM is generating to prevent data loss
        const llmState = this.state.llmState();
        if (llmState === 'generating-step2' || llmState === 'generating-step3') return;

        const targetIdx = this.state.getStepIndex(step);
        const currentIdx = this.state.getStepIndex(this.state.currentStep());
        const highwater = this.state.highestReachedStepIdx();

        // Clicking the immediate next tab acts like "Continue"
        const isNextStep = targetIdx === highwater + 1 && targetIdx === currentIdx + 1;
        if (isNextStep) {
            this.nextStep();
            return;
        }

        // Allow free navigation to any step up to the highest reached step
        if (targetIdx <= highwater) {
            const leaving = this.state.currentStep();

            // When navigating forward, check if steps in between have changed
            if (targetIdx > currentIdx) {
                const identityIdx = this.state.getStepIndex('brand-identity' as PlaybookFormStep);
                const voiceIdx = this.state.getStepIndex('voice-dna' as PlaybookFormStep);
                const vocabIdx = this.state.getStepIndex('vocabulary' as PlaybookFormStep);

                // === Edit-Mode Cascade Warning + Redirect ===
                // When user skips over tabs that need review, redirect to the first
                // tab that needs attention and show a warning toast.
                if (this.state.isEditing()) {
                    // Check 1: Identity changed → Voice & Tone must be reviewed first
                    // Use shouldCascadeStep2() (only cascade-relevant fields) — NOT hasStepChanged()
                    // so name-only changes don't trigger unnecessary redirects
                    if (targetIdx > voiceIdx
                        && currentIdx <= identityIdx
                        && this.llmOrchestration.shouldCascadeStep2(this.state.customContentType())) {
                        this.toast.warning('Playbook Identity was changed. Please review Voice & Tone first.');
                        this.llmOrchestration.snapshotStepFingerprint('brand-identity', this.state.customContentType());
                        this.llmOrchestration.snapshotStep2ForDelta();
                        this.llmOrchestration.triggerEditStep2(this.state.customContentType());
                        this.state.currentStep.set('voice-dna' as PlaybookFormStep);
                        this.scrollToTop();
                        return; // Redirect — don't navigate to original target
                    }

                    // Check 2: Voice & Tone changed → Words & Terms must be reviewed first
                    if (targetIdx > vocabIdx
                        && currentIdx <= voiceIdx
                        && this.llmOrchestration.hasStepChanged('voice-dna')) {
                        this.toast.warning('Voice & Tone was changed. Please review Words & Terms first.');
                        this.llmOrchestration.snapshotStepFingerprint('voice-dna');
                        this.llmOrchestration.triggerVocabularyReview(this.state.customContentType());
                        this.state.currentStep.set('vocabulary' as PlaybookFormStep);
                        this.scrollToTop();
                        return; // Redirect — don't navigate to original target
                    }
                }

                // === Standard Forward-Navigation Cascade (no redirect) ===
                // Silently trigger LLM generation when passing over changed steps
                if (currentIdx <= identityIdx && targetIdx > identityIdx) {
                    if (this.llmOrchestration.hasStepChanged('brand-identity', this.state.customContentType())) {
                        this.llmOrchestration.snapshotStepFingerprint('brand-identity', this.state.customContentType());
                        if (this.state.isEditing()) {
                            this.llmOrchestration.triggerEditStep2(this.state.customContentType());
                        } else {
                            this.llmOrchestration.triggerLlmStep2(this.state.customContentType());
                        }
                    }
                }
                if (currentIdx <= voiceIdx && targetIdx > voiceIdx) {
                    if (this.llmOrchestration.hasStepChanged('voice-dna')) {
                        this.llmOrchestration.snapshotStepFingerprint('voice-dna');
                        if (this.state.isEditing()) {
                            this.llmOrchestration.triggerVocabularyReview(this.state.customContentType());
                        } else {
                            this.llmOrchestration.triggerLlmStep3(this.state.customContentType());
                        }
                    }
                }
            }

            // Snapshot fingerprint of the step we're leaving
            this.llmOrchestration.snapshotStepFingerprint(leaving, this.state.customContentType());

            // Snapshot Step 2 voice data when entering voice-dna for delta detection
            if (step === 'voice-dna') {
                this.llmOrchestration.snapshotStep2ForDelta();
            }

            this.state.currentStep.set(step);
            this.scrollToTop();
        }
    }

    /**
     * Advance to the next wizard step (triggered by the "Continue" button).
     *
     * Validates the current step before advancing. If the step data changed
     * since the last snapshot, triggers LLM generation for the next step:
     * - brand-identity -> Voice DNA generation (create) or edit cascade (edit)
     * - voice-dna -> Vocabulary generation (create) or vocabulary review (edit)
     *
     * Updates the highwater mark to unlock the new step for free navigation.
     */
    nextStep() {
        this.validation.markStepTouched();
        if (!this.validation.isStepValid()) return;

        // Block navigation while LLM cascade is in progress (prevents async race with delta flow)
        const llmState = this.state.llmState();
        if (llmState === 'generating-step2' || llmState === 'generating-step3') return;

        const leaving = this.state.currentStep();
        const idx = this.state.getStepIndex(leaving);
        if (idx >= this.state.steps.length - 1) return;

        // Check if the step data changed since last snapshot
        const stepChanged = this.llmOrchestration.hasStepChanged(leaving, this.state.customContentType());

        // Snapshot fingerprint of the step we're leaving
        this.llmOrchestration.snapshotStepFingerprint(leaving, this.state.customContentType());

        // Clear "new suggestion" badges when leaving vocabulary step
        if (leaving === 'vocabulary') {
            this.state.newSuggestionKeys.set(new Set());
        }

        const nextIdx = idx + 1;

        // Navigate first, then trigger LLM in background
        const nextStepId = this.state.steps[nextIdx].id;
        this.state.currentStep.set(nextStepId);
        this.scrollToTop();

        // Update highwater mark
        this.state.highestReachedStepIdx.update(h => Math.max(h, nextIdx));

        // Snapshot Step 2 voice data when entering voice-dna for delta detection
        if (nextStepId === 'voice-dna') {
            this.llmOrchestration.snapshotStep2ForDelta();
        }

        // Trigger LLM generation when leaving specific steps — ONLY if data changed
        if (leaving === 'brand-identity' && stepChanged) {
            // Edit mode → intelligent cascade (only if cascade-triggering fields changed)
            // Create mode → standard full generation flow
            if (this.state.isEditing()) {
                this.llmOrchestration.triggerEditStep2(this.state.customContentType());
            } else {
                this.llmOrchestration.triggerLlmStep2(this.state.customContentType());
            }
        } else if (leaving === 'voice-dna' && stepChanged) {
            // Edit mode → delta flow (only additions for changed traits/guidelines)
            // Create mode → standard full generation flow
            if (this.state.isEditing()) {
                this.llmOrchestration.triggerVocabularyReview(this.state.customContentType());
            } else {
                this.llmOrchestration.triggerLlmStep3(this.state.customContentType());
            }
        }
    }

    /** Navigate to the previous wizard step (triggered by the "Back" button) */
    prevStep() {
        const current = this.state.currentStep();
        const idx = this.state.getStepIndex(current);
        if (idx > 0) {
            const prevStepId = this.state.steps[idx - 1].id;
            // Snapshot Step 2 voice data when entering voice-dna for delta detection
            if (prevStepId === 'voice-dna') {
                this.llmOrchestration.snapshotStep2ForDelta();
            }
            this.state.currentStep.set(prevStepId);
            this.scrollToTop();
        }
    }

    /** Scroll the parent .app-content container to top when navigating between steps */
    private scrollToTop(): void {
        const scrollContainer = this.el.nativeElement.closest('.app-content');
        if (scrollContainer) {
            scrollContainer.scrollTop = 0;
        }
    }

    // ========================================================================
    // Unsaved Changes Modal
    // ========================================================================

    /**
     * Handle cancel navigation.
     * If there are unsaved changes, shows the unsaved-changes modal instead of navigating.
     * In edit mode, navigates back to the playbook detail; in create mode, to the library.
     */
    handleCancel() {
        const target = this.state.isEditing() && this.persistence.editingPlaybookKey
            ? ['/playbooks', this.persistence.editingPlaybookKey]
            : ['/playbooks'];

        if (this.validation.hasUnsavedChanges()) {
            this.pendingNavigation = () => this.router.navigate(target);
            this.state.showUnsavedModal.set(true);
        } else {
            this.router.navigate(target);
        }
    }

    /** H6: Confirm discarding unsaved changes and execute the pending navigation */
    confirmNavigation() {
        this.state.showUnsavedModal.set(false);
        // H6: Null out callback before invoking to prevent double-execution
        const nav = this.pendingNavigation;
        this.pendingNavigation = null;
        nav?.();
    }

    /** Dismiss the unsaved-changes modal and stay on the current step */
    cancelNavigation() {
        this.state.showUnsavedModal.set(false);
        this.pendingNavigation = null;
    }

    // ========================================================================
    // Suggestion Wizard Handlers
    // ========================================================================

    /**
     * Apply user-reviewed suggestions from the Suggestion Wizard.
     * Delegates to the LLM orchestration service to merge accepted items into form state.
     * @param groups - Suggestion groups with user accept/skip decisions
     */
    onSuggestionsApplied(groups: SuggestionGroup[]) {
        this.llmOrchestration.applyAcceptedSuggestions(groups);
    }

    /** Dismiss all pending suggestions without applying any changes */
    onSuggestionsCancelled() {
        this.llmOrchestration.dismissSuggestions();
    }

    // ========================================================================
    // Step-Component Event Handlers
    // ========================================================================

    /** Called when Identity step emits a content type change */
    onContentTypeChanged(type: string): void {
        this.userOverrodeApproach = false;
        this.triggerApproachRecommendation(type);
    }

    /** Called when Identity step emits a translation mode change */
    onTranslationModeChanged(_mode: string): void {
        this.userOverrodeApproach = true;
    }

    // ========================================================================
    // Approach Recommendation
    // ========================================================================

    /**
     * Trigger an LLM-based translation approach recommendation for the given content type.
     *
     * Standard content types (from PLAYBOOK_CONTENT_TYPES) fire immediately.
     * Custom/free-text types are debounced by 400ms to avoid excessive API calls.
     *
     * @param contentType - The content type string to get a recommendation for
     */
    private triggerApproachRecommendation(contentType: string): void {
        if (this.approachDebounceTimer) {
            clearTimeout(this.approachDebounceTimer);
            this.approachDebounceTimer = null;
        }

        const normalized = contentType.trim().toLowerCase();
        const isStandardType = PLAYBOOK_CONTENT_TYPES.some(
            ct => ct.value !== 'custom' && ct.value === normalized
        );

        if (isStandardType) {
            this.fetchApproachRecommendation(contentType);
        } else {
            this.state.approachRecommendationLoading.set(true);
            this.approachDebounceTimer = setTimeout(() => {
                this.fetchApproachRecommendation(contentType);
            }, 400);
        }
    }

    /**
     * Fetch the approach recommendation from the LLM and optionally auto-apply it.
     *
     * H4: Uses a sequence counter to discard stale responses when rapid content-type
     * changes cause overlapping requests. Only the most recent request's result is applied.
     *
     * If the user has not manually overridden the approach, the recommendation is
     * automatically set as the form's translation mode.
     *
     * @param contentType - The content type to recommend an approach for
     */
    private async fetchApproachRecommendation(contentType: string): Promise<void> {
        // H4: Increment sequence to detect stale responses
        const mySeq = ++this.approachSeqId;
        this.state.approachRecommendationLoading.set(true);
        try {
            const recommendation = await this.llmService.recommendApproach(contentType);
            // H4: Discard if a newer request was issued while we were waiting
            if (mySeq !== this.approachSeqId) return;

            this.state.approachRecommendation.set(recommendation);

            if (!this.userOverrodeApproach) {
                this.state.form.update(f => ({
                    ...f,
                    translationIntent: {
                        ...f.translationIntent,
                        mode: (['strict', 'faithful', 'balanced', 'native', 'transcreation'] as const).includes(
                            recommendation.recommended as TranslationIntent['mode']
                        ) ? recommendation.recommended as TranslationIntent['mode'] : 'balanced'
                    }
                }));
            }
        } catch {
            if (mySeq !== this.approachSeqId) return;
            this.state.approachRecommendation.set(null);
        } finally {
            if (mySeq === this.approachSeqId) {
                this.state.approachRecommendationLoading.set(false);
            }
        }
    }
}
