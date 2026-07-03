import { Injectable, computed, inject, signal, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, from } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import {
    Playbook,
    PlaybookFormStep,
    PlaybookTeamMember,
    PlaybookRole,
    PlaybookEditRole,
    ReviewStage,
    WorkflowColumn,
    ReviewerSuggestion,
    PLAYBOOK_CONTENT_TYPES,
    PLAYBOOK_LANGUAGES,
    TRANSLATION_MODES,
    COMMON_PRESERVE_PATTERNS,
    VOICE_STATEMENT_PLACEHOLDER,
    Step2Suggestions,
    Step3Suggestions,
} from './playbook.models';
import { MultiSelectItem } from '../../shared/components/multi-select-dropdown/multi-select-dropdown.component';
import { ApproachRecommendation, EnrichmentContext } from './llm/llm.models';
import { SuggestionGroup } from './playbook-suggestion.models';
import { getTranslationModeLabel as sharedGetTranslationModeLabel } from '../../shared/utils/formatting.utils';
import { LlmPlaybookService } from './llm/llm-playbook.service';
import { PlaybookService } from './playbook.service';
import { ContentTypeService } from './content-type.service';
import { WorkspaceService } from '../workspace/workspace.service';


/**
 * PlaybookFormStateService — Centralized state container for the Playbook Form Wizard.
 *
 * Component-scoped: provided in PlaybookFormComponent's `providers: []` array.
 * NOT `providedIn: 'root'` — each form instance gets its own state.
 *
 * Contains:
 * - Core form data signals (form, currentStep, changeNote, touched, etc.)
 * - UI micro-state signals (customContentType, isAutogenDragOver, etc.)
 * - Autogen state signals
 * - LLM state signals
 * - Team state signals
 * - Static data / constants references
 * - Content-type computeds
 * - Immutable update helpers
 * - Enrichment context builder
 *
 * Validation logic → PlaybookFormValidationService
 */
@Injectable()
export class PlaybookFormStateService {

    // ========================================================================
    // Injected Dependencies
    // ========================================================================

    private readonly llmService = inject(LlmPlaybookService);
    private readonly playbookService = inject(PlaybookService);
    private readonly contentTypeService = inject(ContentTypeService);
    private readonly workspaceService = inject(WorkspaceService);
    private readonly destroyRef = inject(DestroyRef);
    /**
     * Signals set by the parent component after route resolution.
     * Carry data derived from route params that cannot be obtained via DI.
     */
    readonly isEditing = signal(false);
    readonly originalFormSnapshot = signal<string | null>(null);

    /**
     * B5: Snapshot of the initial empty form state used for create-mode dirty checking.
     * Computed lazily so it always reflects the current default form shape.
     */
    private _createModeSnapshotCache: string | null = null;

    private sortedTeamSnapshot(): PlaybookTeamMember[] {
        return [...this.teamMembers()].sort((a, b) => a.memberId.localeCompare(b.memberId));
    }

    dirtySnapshot(): string {
        return JSON.stringify({
            form: this.form(),
            team: this.sortedTeamSnapshot(),
            workflow: this.workflowColumns(),
        });
    }

    createModeSnapshot(): string {
        if (!this._createModeSnapshotCache) {
            this._createModeSnapshotCache = this.dirtySnapshot();
        }
        return this._createModeSnapshotCache;
    }

    /**
     * Reset dirty state so hasUnsavedChanges() returns false.
     * Called after successful save, before router.navigate(), to prevent
     * the canDeactivate guard from showing "unsaved changes" dialog.
     */
    resetDirtyState(): void {
        const snapshot = this.dirtySnapshot();
        if (this.isEditing()) {
            this.originalFormSnapshot.set(snapshot);
        } else {
            this._createModeSnapshotCache = snapshot;
        }
    }

    // ========================================================================
    // Core Signals
    // ========================================================================

    /** Master form data signal — contains all playbook fields except playbookKey and governance. */
    readonly form = signal<Omit<Playbook, 'playbookKey' | 'governance'>>({
        name: '',
        headline: '',
        manifesto: '',
        bgTint: '',
        language: 'English',
        content: { type: 'marketing', surface: '', audience: '' },
        translationIntent: { mode: 'native', preserveStructure: false },
        tone: { voiceStatement: '', voiceCharacteristics: [], pillars: [] },
        rules: [],
        messaging: [],
        examples: [],
        vocabulary: {
            doNotTranslate: [],
            forbiddenTerms: [],
            preferredTerminology: [],
            pronounPolicies: [],
            recommendedPhrases: [],
            alwaysPreserve: [],
            placeholderPatterns: []
        },
        references: { sourceLanguage: '', targetLanguage: '', sourceDocs: [], targetDocs: [], packs: [], injection: { enabled: false, maxSnippets: 5, strategy: 'topK', strength: 0.5 } }
    });

    /** Active wizard step identifier. */
    readonly currentStep = signal<PlaybookFormStep>('brand-identity');

    /** User-entered change note shown in edit-mode review step. */
    readonly changeNote = signal('');

    /** Per-field touched flags — a field is touched once the user interacts with it or validation fires. */
    readonly touched = signal<Record<string, boolean>>({});

    /** Highest step index the user has reached — drives the navigation gating continuum. */
    readonly highestReachedStepIdx = signal(0);

    // ========================================================================
    // UI Micro-State Signals
    // ========================================================================

    /** Free-text value of the custom content type input (visible when content.type === 'custom'). */
    readonly customContentType = signal('');

    /** Whether the user is dragging a file over the auto-generate drop zone. */
    readonly isAutogenDragOver = signal(false);

    /** Whether the LLM settings panel is open. */
    readonly showLlmSettings = signal(false);

    /** Whether the "unsaved changes" confirmation modal is displayed. */
    readonly showUnsavedModal = signal(false);

    /** Whether the playbook import modal overlay is displayed. */
    readonly showImportModal = signal(false);

    // ========================================================================
    // Auto-Generate Signals
    // ========================================================================

    /** Current state of the auto-generate-from-document pipeline. */
    readonly autogenState = signal<'idle' | 'file-selected' | 'processing' | 'success' | 'error'>('idle');

    /** The document file the user selected/dropped for auto-generation. */
    readonly autogenFile = signal<File | null>(null);

    /** Human-readable summary produced by auto-generation on success. */
    readonly autogenSummary = signal('');

    /** Error message when auto-generation fails. */
    readonly autogenError = signal('');

    /** Whether the full-playbook auto-gen result has been applied to the form. */
    readonly autogenFullPlaybookApplied = signal(false);

    // ========================================================================
    // LLM State Signals
    // ========================================================================

    /** LLM generation state for Step 2 (Voice & Tone). */
    readonly llmStep2State = signal<'idle' | 'generating' | 'done' | 'error'>('idle');

    /** LLM generation state for Step 3 (Words & Terms). */
    readonly llmStep3State = signal<'idle' | 'generating' | 'done' | 'error'>('idle');

    /** Backward-compatible derived signal combining step2 + step3 states into a single value. */
    readonly llmState = computed(() => {
        if (this.llmStep2State() === 'generating') return 'generating-step2' as const;
        if (this.llmStep3State() === 'generating') return 'generating-step3' as const;
        if (this.llmStep2State() === 'error' || this.llmStep3State() === 'error') return 'error' as const;
        if (this.llmStep2State() === 'done' || this.llmStep3State() === 'done') return 'done' as const;
        return 'idle' as const;
    });
    /** Cached LLM draft containing Step 2 and/or Step 3 suggestions awaiting user review. */
    readonly llmDraft = signal<{ step2?: Step2Suggestions; step3?: Step3Suggestions } | null>(null);

    /** User-facing error message from the most recent LLM call failure. */
    readonly llmError = signal<string>('');

    /** Transient keys of vocabulary items newly added by delta generation (for UI badges). */
    readonly newSuggestionKeys = signal<Set<string>>(new Set());

    // ========================================================================
    // Suggestion Wizard (Edit-Cascade Review)
    // ========================================================================

    /** Pending suggestions from edit cascade — shown in the guided wizard */
    readonly pendingSuggestions = signal<SuggestionGroup[]>([]);

    /** Whether the suggestion wizard is currently open */
    readonly suggestionWizardOpen = signal(false);

    /** LLM-generated translation approach recommendation for the current content type. */
    readonly approachRecommendation = signal<ApproachRecommendation | null>(null);

    /** Whether the approach recommendation LLM call is in flight. */
    readonly approachRecommendationLoading = signal(false);

    // ========================================================================
    // Dimension Preview Signals (edit mode — shows quality dimension delta)
    // ========================================================================

    /** Dimension delta preview returned by POST /playbooks/:id/dimension-preview */
    readonly dimensionPreview = signal<{
        added: { key: string; label: string }[];
        removed: { key: string; label: string }[];
        unchanged: { key: string; label: string }[];
    } | null>(null);

    /** Whether a dimension preview API call is currently in flight. */
    readonly dimensionPreviewLoading = signal(false);

    // ========================================================================
    // Team Signals
    // ========================================================================

    /** Search query text for filtering the workspace member list. */
    readonly teamMemberSearchQuery = signal('');

    /** Update search query and trigger debounced server search. */
    setTeamMemberSearch(query: string): void {
        this.teamMemberSearchQuery.set(query);
        this.teamSearchSubject.next(query);
    }

    /** Debounced server-side search for large workspaces. */
    private readonly teamSearchSubject = new Subject<string>();
    private readonly asyncMemberResults = signal<{ id: string; userId: string; name: string; email: string; initials: string; status: string }[]>([]);

    // Wire debounced search — runs in injection context via inject(DestroyRef)
    private readonly _searchSub = this.teamSearchSubject.pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap(query => {
            if (!query.trim()) { this.asyncMemberResults.set([]); return []; }
            return from(this.workspaceService.searchMembersAsync(query, 50));
        }),
        takeUntilDestroyed(this.destroyRef),
    ).subscribe(results => {
        if (Array.isArray(results)) this.asyncMemberResults.set(results as any);
    });

    /** Auth user ID of the member selected in the "add member" dropdown (before confirmation). */
    readonly selectedNewMemberId = signal<string | null>(null);

    /** Role chosen for the member about to be added. */
    readonly selectedNewMemberRole = signal<PlaybookRole | null>(null);

    /** Whether the member about to be added will have reviewer permissions. */
    readonly selectedNewMemberCanReview = signal(false);

    /** Non-owner team members currently assigned to this playbook (excludes primary owner). */
    readonly teamMembers = signal<PlaybookTeamMember[]>([]);

    /** Review workflow stages — each stage has assigned reviewers and an approval threshold. */
    readonly reviewStages = signal<ReviewStage[]>([]);

    // ========================================================================
    // Workflow Builder Signals (v2 — Column-based pipeline)
    // ========================================================================

    /** Workflow columns — the primary pipeline data structure. Each column holds 1+ stages (parallel branches). */
    readonly workflowColumns = signal<WorkflowColumn[]>([]);

    /** Currently selected stage ID in the pipeline builder (for the config panel). */
    readonly selectedStageId = signal<string | null>(null);

    /** Resolved stage object for the selected stage (searched across all columns). */
    readonly selectedStage = computed<ReviewStage | null>(() => {
        const stageId = this.selectedStageId();
        if (!stageId) return null;
        for (const col of this.workflowColumns()) {
            const found = col.stages.find(s => s.id === stageId);
            if (found) return found;
        }
        return null;
    });

    /** Column that contains the currently selected stage. */
    readonly selectedStageColumn = computed<WorkflowColumn | null>(() => {
        const stageId = this.selectedStageId();
        if (!stageId) return null;
        return this.workflowColumns().find(col => col.stages.some(s => s.id === stageId)) ?? null;
    });

    /** LLM reviewer suggestion loading state. */
    readonly reviewerSuggestionsLoading = signal(false);

    /** LLM-generated reviewer suggestions for the selected stage. */
    readonly reviewerSuggestions = signal<ReviewerSuggestion[]>([]);

    /** Error message from the most recent reviewer suggestion call. */
    readonly reviewerSuggestionsError = signal<string>('');

    // ========================================================================
    // Static Data & Constants
    // ========================================================================

    readonly contentTypes = PLAYBOOK_CONTENT_TYPES;
    readonly playbookLanguages = PLAYBOOK_LANGUAGES;
    readonly translationModes = TRANSLATION_MODES;
    readonly preservePatterns = COMMON_PRESERVE_PATTERNS;
    readonly intensityLevels: ('subtle' | 'moderate' | 'strong')[] = ['subtle', 'moderate', 'strong'];
    readonly priorityLevels: ('must' | 'should' | 'nice-to-have')[] = ['must', 'should', 'nice-to-have'];
    readonly assignableRoles: PlaybookRole[] = ['co_owner', 'user'];
    readonly priorityLabels: Record<string, string> = { 'must': 'Must', 'should': 'Should', 'nice-to-have': 'Nice' };
    readonly voiceStatementPlaceholder = VOICE_STATEMENT_PLACEHOLDER;

    readonly steps: { id: PlaybookFormStep; label: string }[] = [
        { id: 'brand-identity', label: 'Playbook Identity' },
        { id: 'voice-dna', label: 'Voice & Tone' },
        { id: 'vocabulary', label: 'Words & Terms' },
        { id: 'address-gender', label: 'Address & Gender' },
        { id: 'references', label: 'References' },
        { id: 'team', label: 'Team' },
        { id: 'review', label: 'Review' }
    ];

    // ========================================================================
    // Computed Properties
    // ========================================================================

    /** Whether LLM features are available (backend has API keys configured). */
    readonly llmAvailable = computed(() => this.llmService.isAvailable());

    /** The recommended translation approach value (e.g. 'native', 'balanced'), or null. */
    readonly recommendedApproachValue = computed(() => this.approachRecommendation()?.recommended ?? null);

    // --- Content Type Chain ---

    /** The currently selected content type value from the form. */
    readonly effectiveContentType = computed(() => this.form().content.type);

    /** Human-readable label for the current content type. */
    readonly contentTypeLabel = computed(() => {
        const type = this.effectiveContentType();
        const found = PLAYBOOK_CONTENT_TYPES.find(ct => ct.value === type);
        return found ? found.label : type;
    });

    /** Merged list of workspace custom content types (backend + in-use by playbooks). */
    readonly workspaceCustomTypes = computed(() => {
        // Primary source: backend-persisted custom content types
        const backendTypes = this.contentTypeService.customTypes();
        const seen = new Set(backendTypes.map(t => t.label.toLowerCase()));
        const result = backendTypes.map(t => ({ value: t.label, label: t.label }));

        // Also include any custom types from existing playbooks not yet in the backend
        const knownValues = new Set(PLAYBOOK_CONTENT_TYPES.map(ct => ct.value as string));
        for (const pb of this.playbookService.playbooks()) {
            const type = pb.content.type;
            if (type && !knownValues.has(type) && !seen.has(type.toLowerCase())) {
                seen.add(type.toLowerCase());
                result.push({ value: type, label: type });
            }
        }

        return result.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
    });

    // --- Language ---

    /** Description text for the currently selected translation mode. */
    readonly selectedModeDesc = computed(() => {
        const mode = this.form().translationIntent.mode;
        return this.translationModes.find(m => m.value === mode)?.description ?? '';
    });

    /** Language options for reference document selectors. */
    readonly referenceLanguageOptions = computed(() => this.playbookLanguages);

    /** Workspace members filtered by search query — uses server search for large workspaces. */
    readonly filteredWorkspaceMembers = computed(() => {
        const query = this.teamMemberSearchQuery().toLowerCase().trim();
        const currentUserId = this.workspaceService.currentMember()?.userId;
        const teamMemberUserIds = new Set(this.teamMembers().map(m => m.memberId));
        const asyncResults = this.asyncMemberResults();

        // Server returned results for large workspaces — filter out assigned members
        if (query && asyncResults.length > 0) {
            return asyncResults.filter(m =>
                m.userId !== currentUserId &&
                !teamMemberUserIds.has(m.userId) &&
                m.status === 'active'
            );
        }

        // Fallback: local filter for small workspaces
        const members = this.workspaceService.members() as { id: string; userId: string; name: string; email: string; initials: string; status: string }[];
        return members.filter(m =>
            m.userId !== currentUserId &&
            !teamMemberUserIds.has(m.userId) &&
            m.status === 'active' &&
            (query === '' ||
             m.name.toLowerCase().includes(query) ||
             m.email.toLowerCase().includes(query))
        );
    });

    // ========================================================================
    // Pure Helper Methods
    // ========================================================================

    /**
     * Get the zero-based index of a wizard step.
     *
     * @param step — The step identifier to look up
     * @returns The index within the steps array, or -1 if not found
     */
    getStepIndex(step: PlaybookFormStep): number {
        return this.steps.findIndex(s => s.id === step);
    }

    /**
     * Get a user-facing description for the current wizard step.
     *
     * @returns A short sentence describing what the user does in this step
     */
    getCurrentStepDescription(): string {
        const descriptions: Record<PlaybookFormStep, string> = {
            'brand-identity': 'Define your playbook identity and what it\'s for.',
            'voice-dna': 'Shape your voice, tone traits, and writing guidelines.',
            'vocabulary': 'Curate words, key phrases, and terminology.',
            'address-gender': 'Set formality and gender approach for each language.',
            'references': 'Add translation examples and reference documents.',
            'team': 'Assign team members and manage permissions.',
            'review': 'Review all sections and finalize your playbook.',
        };
        return descriptions[this.currentStep()] ?? '';
    }

    /**
     * Get the human-readable label for a translation mode value.
     * M1(R5): Delegates to shared formatting utility.
     *
     * @param mode — The translation mode key (e.g. 'native', 'balanced')
     * @returns Display label string
     */
    getTranslationModeLabel(mode: string): string {
        return sharedGetTranslationModeLabel(mode);
    }

    /**
     * Get the label for the wizard's "continue" button.
     *
     * @returns Button label text
     */
    getContinueLabel(): string {
        return 'Continue';
    }

    // ========================================================================
    // Immutable Update Helpers (M11)
    // ========================================================================

    /** Update the vocabulary sub-object immutably. */
    updateVocabulary(updater: (v: Playbook['vocabulary']) => Playbook['vocabulary']): void {
        this.form.update(f => ({ ...f, vocabulary: updater(f.vocabulary) }));
    }

    /** Update the tone sub-object immutably. */
    updateTone(updater: (t: Playbook['tone']) => Playbook['tone']): void {
        this.form.update(f => ({ ...f, tone: updater(f.tone) }));
    }

    /** Update the content sub-object immutably. */
    updateContent(updater: (c: Playbook['content']) => Playbook['content']): void {
        this.form.update(f => ({ ...f, content: updater(f.content) }));
    }

    /** Update the rules array immutably. */
    updateRules(updater: (r: Playbook['rules']) => Playbook['rules']): void {
        this.form.update(f => ({ ...f, rules: updater(f.rules) }));
    }

    /**
     * Build the full EnrichmentContext from current form state.
     * Used by LLM enrichment calls (trait, guideline, word theme, etc.)
     * to provide the LLM with complete brand/voice context.
     *
     * @returns A snapshot of the form data shaped for the LLM enrichment pipeline
     */
    buildEnrichmentContext(): EnrichmentContext {
        const f = this.form();
        const allTerms: string[] = [];
        if (f.vocabulary?.recommendedPhrases?.length) {
            for (const group of f.vocabulary.recommendedPhrases) {
                allTerms.push(...(group.terms || []));
            }
        }
        return {
            name: f.name || '',
            manifesto: f.manifesto || '',
            headline: f.headline || undefined,
            contentType: f.content.type === 'custom'
                ? (this.customContentType() || f.content.type || 'marketing')
                : (f.content.type || 'marketing'),
            audience: f.content.audience || undefined,
            language: f.language || 'English',
            translationMode: f.translationIntent?.mode || undefined,
            voiceStatement: f.tone.voiceStatement || undefined,
            existingTraits: f.tone.pillars.map(p => ({
                name: p.name,
                description: p.description || '',
                intensity: p.intensity || 'moderate',
            })),
            existingGuidelines: f.rules.map(r => ({
                category: r.category,
                guideline: r.guideline || '',
            })),
            existingTerms: allTerms.length > 0 ? allTerms : undefined,
        };
    }
}
