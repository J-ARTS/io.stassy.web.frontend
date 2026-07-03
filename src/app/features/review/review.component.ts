import { Component, signal, computed, inject, OnDestroy, OnInit, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { ReviewService } from './review.service';
import { PlaybookService } from '../playbooks/playbook.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { Translation } from '../audit/audit.models';
import { ReviewEditorComponent } from './review-editor.component';
import { WorkflowProgressComponent } from './components/workflow-progress.component';
import { WorkflowRuntimeService } from './workflow-runtime.service';
import { ToastService } from '../../shared/toast/toast.service';
import { formatLanguageName, formatLanguagePair } from '../../shared/utils/language-display';
import type { ReviewQueueItem, StageResult, TranslationDetail } from './workflow-runtime.models';
import type { WorkflowColumn } from '../playbooks/playbook.models';

@Component({
    selector: 'app-review',
    standalone: true,
    imports: [CommonModule, FormsModule, ReviewEditorComponent, WorkflowProgressComponent],
    templateUrl: './review.component.html',
    styleUrl: './review.component.css',
})
/**
 * ReviewComponent — Main review queue page.
 *
 * D5: Displays pending translations, provides filtering (playbook, language pair, search),
 * and opens the ReviewEditorComponent modal for approve/reject actions.
 * Sub-components: WorkflowProgressComponent (pipeline visualisation), ReviewEditorComponent (modal).
 *
 * State is driven by ReviewService (queue data) and local signals (UI state).
 */
export class ReviewComponent implements OnDestroy, OnInit {
    private reviewService = inject(ReviewService);
    private playbookService = inject(PlaybookService);
    private workspaceService = inject(WorkspaceService);
    private workflowRuntime = inject(WorkflowRuntimeService);
    private toast = inject(ToastService);
    private route = inject(ActivatedRoute);
    private platformId = inject(PLATFORM_ID);

    // ── Editor state — which translation is open for review ──

    /** D5: Whether the review editor modal is currently open. */
    editorOpen = signal(false);
    /** D5: The translation currently selected for review in the editor. */
    selectedTranslation = signal<Translation | null>(null);
    /** D5: Pipeline configuration of the selected translation's workflow. */
    selectedPipelineConfig = signal<readonly WorkflowColumn[] | null>(null);
    /** D5: Current column index in the workflow pipeline for the selected translation. */
    selectedColumnIndex = signal<number>(0);
    /** D5: Stage execution results for the selected translation's workflow. */
    selectedStageResults = signal<readonly StageResult[]>([]);
    /** D5: Current workflow status for the selected translation (running, completed, etc.). */
    selectedWorkflowStatus = signal<string | null>(null);

    // ── Filter state — controls which queue items are visible ──

    /** D5: Selected playbook key filter (empty = all playbooks). */
    selectedPlaybook = signal('');
    /** D5: F2: Selected language pair filter using '|' delimiter (e.g. 'en|de', empty = all). */
    selectedLangPair = signal('');
    /** D5: Free-text search query for filtering queue items by source/target text or creator name. */
    searchQuery = signal('');
    /** B2: Sort order — 'date' (FIFO) or 'risk' (highest risk first). */
    sortBy = signal<'date' | 'risk'>('date');

    // ── Dropdown UI state ──

    /** Whether an approve/reject action is currently in-flight (prevents double-click and premature close). */
    actionInProgress = signal(false);

    /** D5: Controls visibility of the playbook filter dropdown. */
    showPlaybookDropdown = signal(false);
    /** D5: Controls visibility of the language pair filter dropdown. */
    showLangDropdown = signal(false);

    // Document click listener for closing dropdowns
    private documentClickListener: (() => void) | null = null;

    // F1: Track detail subscription to prevent memory leaks when editor is opened multiple times
    private detailSub: Subscription | null = null;

    constructor() {
        if (typeof document !== 'undefined') {
            this.documentClickListener = () => {
                this.showPlaybookDropdown.set(false);
                this.showLangDropdown.set(false);
            };
            document.addEventListener('click', this.documentClickListener);
        }
    }

    /** P7: Deep link — auto-open editor if ?translationId query param is present. */
    ngOnInit(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        const translationId = this.route.snapshot.queryParamMap.get('translationId');
        if (translationId) {
            // Wait for queue to load, then auto-open the matching translation
            const checkQueue = () => {
                const queue = this.reviewService.reviewQueue();
                const item = queue.find(q => q.id === translationId);
                if (item) {
                    this.openEditor(item);
                } else if (queue.length === 0) {
                    // Queue not loaded yet — retry once after a short delay
                    setTimeout(checkQueue, 500);
                }
                // If queue loaded but item not found, do nothing (user navigated with stale link)
            };
            // Give the queue signal time to populate from the service
            setTimeout(checkQueue, 100);
        }
    }

    ngOnDestroy(): void {
        if (this.documentClickListener) {
            document.removeEventListener('click', this.documentClickListener);
            this.documentClickListener = null;
        }
        // F1: Clean up any pending detail subscription
        this.detailSub?.unsubscribe();
    }

    // ── Computed Properties ──

    /** D5: Whether the current user has review permissions in this workspace. */
    canReview = this.reviewService.canReview;
    /** D5: Total number of items in the review queue (unfiltered). */
    queueCount = this.reviewService.queueCount;
    /** D5: Unique playbook keys present in the current review queue (for filter dropdown). */
    uniquePlaybooks = computed(() => this.reviewService.getUniquePlaybooksInQueue());
    /** D5: Unique source→target language pairs in the queue (for filter dropdown). */
    uniqueLangPairs = computed(() => this.reviewService.getUniqueLanguagePairsInQueue());

    /**
     * D5: Queue items filtered by search, playbook, and language pair, sorted FIFO by creation date.
     * Applies three filter stages: text search → playbook → language pair.
     */
    filteredQueue = computed(() => {
        // Access reviewQueue signal directly to establish reactive dependency
        const baseQueue = this.reviewService.reviewQueue();
        const sort = this.sortBy();

        let queue: ReviewQueueItem[];
        if (sort === 'risk') {
            // B2: Sort by riskScore DESC (highest risk first), items without risk at the end
            queue = [...baseQueue].sort((a, b) => {
                const aScore = a.risk?.riskScore ?? -1;
                const bScore = b.risk?.riskScore ?? -1;
                return bScore - aScore;
            });
        } else {
            // Sort by date (oldest first for FIFO)
            queue = [...baseQueue].sort((a, b) => {
                const dateA = new Date(a.createdAt).getTime();
                const dateB = new Date(b.createdAt).getTime();
                return dateA - dateB;
            });
        }

        // Search filter
        const search = this.searchQuery().toLowerCase().trim();
        if (search) {
            queue = queue.filter(t =>
                t.sourceText.toLowerCase().includes(search) ||
                t.targetText.toLowerCase().includes(search) ||
                (t.createdByName?.toLowerCase().includes(search) ?? false)
            );
        }

        const playbookFilter = this.selectedPlaybook();
        if (playbookFilter) {
            queue = queue.filter(t => t.playbookKey === playbookFilter);
        }

        // F2: Use '|' delimiter for unambiguous source/target splitting
        // (hyphen '-' is ambiguous with locale codes like 'zh-CN')
        const langPairFilter = this.selectedLangPair();
        if (langPairFilter) {
            const [source, target] = langPairFilter.split('|');
            if (source && target) {
                queue = queue.filter(t => t.sourceLang === source && t.targetLang === target);
            }
        }

        return queue;
    });

    // ── Template Helpers ──

    /** D5: Resolves a playbook key to its display name, falling back to the key. */
    getPlaybookName(key: string): string {
        const playbook = this.playbookService.getPlaybook(key);
        return playbook?.name ?? key;
    }

    /** D5: Formats an ISO timestamp as a relative time string (e.g. '2 hours ago'). */
    formatTime(isoString: string): string {
        return this.reviewService.formatRelativeTime(isoString);
    }

    /** D5: Truncates text to maxLength with '...' suffix if exceeded. */
    truncate(text: string, maxLength: number): string {
        if (text.length <= maxLength) return text;
        return text.substring(0, maxLength - 3) + '...';
    }

    /** D5: Formats a language code into a human-readable name (e.g. 'de' → 'German'). */
    formatLangName(code: string): string {
        return formatLanguageName(code);
    }

    /** D5: Formats a source→target language pair for display (e.g. 'English → German'). */
    formatLangPair(source: string, target: string): string {
        return formatLanguagePair(source, target);
    }

    /**
     * Get approval progress for a translation.
     * Returns null if single-approval (requiredApprovals <= 1).
     */
    getApprovalProgress(item: Translation): { current: number; required: number; userApproved: boolean } | null {
        const required = item.requiredApprovals ?? 1;
        if (required <= 1) return null;  // Don't show badge for single-approval
        const userId = this.workspaceService.currentMember()?.userId ?? undefined;
        return this.reviewService.getApprovalProgressForTranslation(item.id, userId);
    }

    // ── Pipeline Helpers ──

    /** D5: True when the queue item has an associated workflow instance and pipeline config. */
    hasWorkflow(item: ReviewQueueItem): boolean {
        return !!item.workflowInstanceId && !!item.pipelineConfig;
    }

    /** D5: Returns the pipeline column config for a queue item (empty array if none). */
    getWorkflowConfig(item: ReviewQueueItem): readonly WorkflowColumn[] {
        return item.pipelineConfig ?? [];
    }

    /** D5: Returns the current pipeline column index for a queue item (defaults to 0). */
    getWorkflowColumnIndex(item: ReviewQueueItem): number {
        return item.currentColumnIndex ?? 0;
    }

    /** D5: Returns stage execution results for a queue item (empty array if none). */
    getWorkflowStageResults(item: ReviewQueueItem): readonly StageResult[] {
        return item.stageResults ?? [];
    }

    /** Get the name of the current actionable stage for this queue item */
    getWorkflowStageName(item: ReviewQueueItem): string | null {
        if (!item.pipelineConfig || item.currentColumnIndex == null) return null;
        const col = item.pipelineConfig[item.currentColumnIndex];
        if (!col) return null;
        // Find the first pending review/gate stage in the current column
        const actionableStage = col.stages.find(s =>
            (s.type === 'review' || s.type === 'gate') &&
            (!item.stageResults || item.stageResults.some(r => r.stageId === s.id && r.status === 'pending'))
        );
        return actionableStage?.name ?? col.stages[0]?.name ?? null;
    }

    /** D5: Extracts initials from a display name (e.g. 'John Doe' → 'JD'). Returns '?' if empty. */
    getInitials(name: string | undefined): string {
        if (!name) return '?';
        return name
            .split(' ')
            .map(part => part.charAt(0).toUpperCase())
            .slice(0, 2)
            .join('');
    }

    // ── Search ──

    /** D5: Updates the search query signal when the search input changes. */
    onSearchChange(value: string): void {
        this.searchQuery.set(value);
    }

    /** D5: Clears the search query and resets the search filter. */
    clearSearch(): void {
        this.searchQuery.set('');
    }

    /** B2: Toggles sort order between 'date' (FIFO) and 'risk' (highest risk first). */
    toggleSort(): void {
        this.sortBy.update(v => v === 'date' ? 'risk' : 'date');
    }

    // ── Dropdown Methods ──

    /** D5: Toggles playbook filter dropdown visibility, closes language dropdown. */
    togglePlaybookDropdown(): void {
        this.showPlaybookDropdown.update(v => !v);
        this.showLangDropdown.set(false);
    }

    /** D5: Toggles language pair filter dropdown visibility, closes playbook dropdown. */
    toggleLangDropdown(): void {
        this.showLangDropdown.update(v => !v);
        this.showPlaybookDropdown.set(false);
    }

    /** D5: Sets the playbook filter and closes the dropdown. */
    selectPlaybook(key: string): void {
        this.selectedPlaybook.set(key);
        this.showPlaybookDropdown.set(false);
    }

    /** D5: Sets the language pair filter (using '|' delimiter) and closes the dropdown. */
    selectLangPair(pair: string): void {
        this.selectedLangPair.set(pair);
        this.showLangDropdown.set(false);
    }

    /** F2: Parse selected lang pair (uses '|' delimiter) for display. */
    getSelectedLangPairLabel(): string {
        const pair = this.selectedLangPair();
        if (!pair) return 'All Languages';
        const [source, target] = pair.split('|');
        if (source && target) return this.formatLangPair(source, target);
        return pair;
    }

    // ── Editor ──

    /**
     * D5: Opens the review editor modal for a queue item.
     * For pipeline translations, loads fresh workflow details from the backend
     * to ensure stage results are up-to-date. F1: Cancels prior subscription on re-open.
     */
    openEditor(item: ReviewQueueItem): void {
        this.selectedTranslation.set(item);

        // Set workflow context if available
        if (item.workflowInstanceId && item.pipelineConfig) {
            this.selectedPipelineConfig.set(item.pipelineConfig);
            this.selectedColumnIndex.set(item.currentColumnIndex ?? 0);
            this.selectedStageResults.set(item.stageResults ?? []);
            this.selectedWorkflowStatus.set(item.workflowStatus ?? null);

            // F1: Cancel any prior detail subscription to prevent memory leaks
            this.detailSub?.unsubscribe();
            // Load fresh details (latest stage results) from the backend
            this.detailSub = this.workflowRuntime.getTranslationDetail(item.id).subscribe({
                next: (detail) => {
                    if (detail.workflowInstance) {
                        this.selectedPipelineConfig.set(detail.workflowInstance.pipelineConfig);
                        this.selectedColumnIndex.set(detail.workflowInstance.currentColumnIndex);
                        this.selectedWorkflowStatus.set(detail.workflowInstance.status);
                    }
                    if (detail.stageResults) {
                        this.selectedStageResults.set(detail.stageResults);
                    }
                },
                error: (err) => {
                    console.error('[ReviewComponent] Failed to load detail:', err);
                    this.toast.error('Could not load review details — please close and reopen.');
                },
            });
        } else {
            this.selectedPipelineConfig.set(null);
            this.selectedColumnIndex.set(0);
            this.selectedStageResults.set([]);
            this.selectedWorkflowStatus.set(null);
        }

        this.editorOpen.set(true);
    }

    /** D5: Closes the review editor modal and resets all editor-related signals. */
    closeEditor(): void {
        this.editorOpen.set(false);
        this.selectedTranslation.set(null);
        this.selectedPipelineConfig.set(null);
        this.selectedColumnIndex.set(0);
        this.selectedStageResults.set([]);
        this.selectedWorkflowStatus.set(null);
    }

    /** D5: Handles the approve event from the editor — routes to correct service method (review vs gate), closes on success, shows error on failure. */
    onApprove(event: { translationId: string; stageId?: string; stageType?: 'review' | 'insights' | 'gate'; finalText: string; learnAsRecord: boolean; acceptedSuggestions?: { original: string; suggested: string; reason: string; dimension: string; type: 'word' | 'sentence' }[] }): void {
        this.actionInProgress.set(true);

        const action$ = event.stageType === 'gate'
            ? this.reviewService.submitGateAction(event.translationId, {
                stageId: event.stageId || '_simple',
                action: 'approve',
            })
            : this.reviewService.approveTranslation({
                translationId: event.translationId,
                stageId: event.stageId,
                finalText: event.finalText,
                learnAsRecord: event.learnAsRecord,
                acceptedSuggestions: event.acceptedSuggestions,
            });

        action$.subscribe({
            next: () => {
                this.actionInProgress.set(false);
                this.closeEditor();
            },
            error: (err) => {
                this.actionInProgress.set(false);
                const msg = err.error?.message || err.message || 'Action failed';
                this.toast.error(msg);
            },
        });
    }

    /** D5: Handles the reject event from the editor — routes to correct service method (review vs gate), closes on success, shows error on failure. */
    onReject(event: { translationId: string; stageId?: string; stageType?: 'review' | 'insights' | 'gate'; reason: string }): void {
        this.actionInProgress.set(true);

        const action$ = event.stageType === 'gate'
            ? this.reviewService.submitGateAction(event.translationId, {
                stageId: event.stageId || '_simple',
                action: 'reject',
                rejectionReason: event.reason,
            })
            : this.reviewService.rejectTranslation({
                translationId: event.translationId,
                stageId: event.stageId,
                reason: event.reason,
            });

        action$.subscribe({
            next: () => {
                this.actionInProgress.set(false);
                this.closeEditor();
            },
            error: (err) => {
                this.actionInProgress.set(false);
                const msg = err.error?.message || err.message || 'Action failed';
                this.toast.error(msg);
            },
        });
    }

    /** Handles the cancel workflow event from the editor — cancels the workflow and closes the modal on success. */
    onCancelWorkflow(event: { translationId: string }): void {
        this.actionInProgress.set(true);
        this.reviewService.cancelWorkflow(event.translationId).subscribe({
            next: () => {
                this.actionInProgress.set(false);
                this.closeEditor();
                this.toast.success('Workflow cancelled');
            },
            error: (err) => {
                this.actionInProgress.set(false);
                const msg = err.error?.message || err.message || 'Cancel failed';
                this.toast.error(msg);
            },
        });
    }
}
