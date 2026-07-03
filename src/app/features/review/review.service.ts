import { Injectable, signal, computed, inject, PLATFORM_ID, DestroyRef } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Observable, tap } from 'rxjs';
import type { TranslationApproval } from '../audit/audit.models';
import { WorkspaceService } from '../workspace/workspace.service';
import { WorkflowRuntimeService } from './workflow-runtime.service';
import type { ActionResponse } from './workflow-runtime.service';
import { formatRelativeTime } from '../../shared/utils/formatting.utils';
import type { ReviewQueueItem, ReviewAction, GateAction } from './workflow-runtime.models';

/**
 * Service for managing the review workflow.
 * Handles the review queue, approvals, and rejection with audit trail.
 * Backed by the WorkflowRuntimeService API layer (no more in-memory mock data).
 */
@Injectable({
    providedIn: 'root'
})
export class ReviewService {
    private platformId = inject(PLATFORM_ID);
    private destroyRef = inject(DestroyRef);
    private workflowRuntime = inject(WorkflowRuntimeService);
    private workspaceService = inject(WorkspaceService);

    // ========================================
    // State (loaded from backend API)
    // ========================================

    /** D6: Translations awaiting review — refreshed from backend on each action. */
    private readonly reviewQueueState = signal<ReviewQueueItem[]>([]);
    /** D6: True while the initial queue load or a refresh is in flight. */
    private readonly isLoadingState = signal(false);
    /** D6: Last error message from a failed queue load (null = no error). */
    private readonly errorState = signal<string | null>(null);

    /** D6: Exposed readonly — true while queue is loading or refreshing. */
    readonly isLoading = this.isLoadingState.asReadonly();
    /** D6: Exposed readonly — last error message from queue load, or null. */
    readonly error = this.errorState.asReadonly();

    // ========================================
    // Computed Signals
    // ========================================

    /**
     * Current user's review queue based on their assignments.
     * Loaded from backend API (stage-aware for pipeline translations).
     */
    readonly reviewQueue = computed(() => this.reviewQueueState());

    /** D6: Count of translations currently awaiting review. */
    readonly queueCount = computed(() => this.reviewQueueState().length);

    /** D6: Whether the current user has review permissions in this workspace. */
    readonly canReview = computed(() => {
        const member = this.workspaceService.currentMember();
        return member?.canReview ?? false;
    });

    /** Polling interval ID for auto-refresh. */
    private pollIntervalId: ReturnType<typeof setInterval> | null = null;

    /** Polling interval in ms — 30s balances freshness vs API load. */
    private static readonly POLL_INTERVAL_MS = 30_000;

    constructor() {
        if (!isPlatformBrowser(this.platformId)) return;
        // Initial load
        this.refreshQueue();
        // Background polling so sidebar badge and queue stay fresh
        this.pollIntervalId = setInterval(() => this.refreshQueue(), ReviewService.POLL_INTERVAL_MS);
        this.destroyRef.onDestroy(() => {
            if (this.pollIntervalId) clearInterval(this.pollIntervalId);
        });
    }

    // ========================================
    // Queue Management
    // ========================================

    /** Refresh the review queue from the backend API. */
    refreshQueue(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        this.isLoadingState.set(true);
        this.errorState.set(null);

        this.workflowRuntime.getReviewQueue().subscribe({
            next: (items) => {
                this.reviewQueueState.set(items);
                this.isLoadingState.set(false);
            },
            error: (err) => {
                console.error('[ReviewService] Failed to load review queue:', err);
                this.errorState.set(err.error?.message || err.message || 'Failed to load review queue');
                this.isLoadingState.set(false);
            },
        });
    }

    // ========================================
    // Review Actions
    // ========================================

    /**
     * Approve a translation (or a specific stage in a pipeline workflow).
     * M5: Uses stageId or falls back to '_simple' for non-pipeline translations.
     * Returns Observable so callers can handle success/error (e.g. close modal only on success).
     */
    approveTranslation(params: {
        translationId: string;
        stageId?: string;
        finalText: string;
        learnAsRecord: boolean;
        acceptedSuggestions?: { original: string; suggested: string; reason: string; dimension: string; type: 'word' | 'sentence' }[];
    }): Observable<ActionResponse> {
        return this.workflowRuntime.submitReviewAction(params.translationId, {
            action: 'approve',
            stageId: params.stageId || '_simple',
            finalTargetText: params.finalText,
            learnAsRecord: params.learnAsRecord,
            acceptedSuggestions: params.acceptedSuggestions ?? [],
        }).pipe(tap(() => this.refreshQueue()));
    }

    /**
     * Reject a translation (or a specific stage in a pipeline workflow).
     * M5: Uses stageId or falls back to '_simple' for non-pipeline translations.
     * Returns Observable so callers can handle success/error.
     */
    rejectTranslation(params: {
        translationId: string;
        stageId?: string;
        reason: string;
    }): Observable<ActionResponse> {
        return this.workflowRuntime.submitReviewAction(params.translationId, {
            action: 'reject',
            stageId: params.stageId || '_simple',
            rejectionReason: params.reason,
        }).pipe(tap(() => this.refreshQueue()));
    }

    /**
     * Submit a gate action (approve/reject at a gate stage).
     * Returns Observable so callers can handle success/error.
     */
    submitGateAction(translationId: string, action: GateAction): Observable<ActionResponse> {
        return this.workflowRuntime.submitGateAction(translationId, action)
            .pipe(tap(() => this.refreshQueue()));
    }

    /**
     * Retry a failed insights stage.
     */
    retryInsights(translationId: string, stageId: string): void {
        this.workflowRuntime.retryInsights(translationId, stageId).subscribe({
            next: () => this.refreshQueue(),
            error: (err) => console.error('[ReviewService] Insights retry failed:', err),
        });
    }

    /** Re-assess insights after text edit (works on passed/failed/skipped stages). Returns Observable for caller feedback. */
    reassessInsights(translationId: string, stageId: string, editedText?: string): Observable<ActionResponse> {
        const result$ = this.workflowRuntime.reassessInsights(translationId, stageId, editedText);
        result$.subscribe({
            next: () => this.refreshQueue(),
            error: (err) => console.error('[ReviewService] Insights reassess failed:', err),
        });
        return result$;
    }

    /** Cancel a running workflow. Returns Observable for caller feedback. */
    cancelWorkflow(translationId: string): Observable<ActionResponse> {
        return this.workflowRuntime.cancelWorkflow(translationId)
            .pipe(tap(() => this.refreshQueue()));
    }

    // ========================================
    // Multi-Approval Helpers
    // ========================================

    /**
     * @deprecated F3: Stub — backend enforces duplicate-approval prevention server-side (409).
     * Cannot determine user-level approval from queue data alone.
     * Kept for interface compatibility; may be removed in a future cleanup.
     */
    hasUserApproved(_translationId: string, _userId: string): boolean {
        return false;
    }

    /**
     * Count approvals for a translation.
     * Reads from queue item data (populated by backend).
     */
    getApprovalCountForTranslation(translationId: string): number {
        const queueItem = this.reviewQueueState().find(t => t.id === translationId);
        return queueItem?.approvalCount ?? 0;
    }

    /**
     * @deprecated F3: Stub — approval records are not in the review queue payload.
     * Use WorkflowRuntimeService.getTranslationDetail() for per-translation approvals.
     * Kept for interface compatibility; may be removed in a future cleanup.
     */
    getApprovalsForTranslation(_translationId: string): TranslationApproval[] {
        return [];
    }

    /**
     * Get approval progress for a translation.
     * Reads directly from queue item data (backend-provided counts).
     */
    getApprovalProgressForTranslation(
        translationId: string,
        _userId?: string
    ): { current: number; required: number; userApproved: boolean } | null {
        const queueItem = this.reviewQueueState().find(t => t.id === translationId);
        if (!queueItem) return null;

        const current = queueItem.approvalCount ?? 0;
        const required = queueItem.requiredApprovals ?? 1;

        // Only return for multi-approval
        if (required <= 1) return null;

        return { current, required, userApproved: false };
    }

    // ========================================
    // Filtering & Sorting
    // ========================================

    /** D6: Returns queue items matching the given playbook key. */
    filterQueueByPlaybook(playbookKey: string): ReviewQueueItem[] {
        return this.reviewQueue().filter(t => t.playbookKey === playbookKey);
    }

    /** D6: Returns queue items matching the given source→target language pair. */
    filterQueueByLanguagePair(sourceLang: string, targetLang: string): ReviewQueueItem[] {
        return this.reviewQueue().filter(t =>
            t.sourceLang === sourceLang && t.targetLang === targetLang
        );
    }

    /** D6: Returns the review queue sorted chronologically by creation date. */
    sortQueueByDate(ascending = true): ReviewQueueItem[] {
        const queue = [...this.reviewQueue()];
        return queue.sort((a, b) => {
            const dateA = new Date(a.createdAt).getTime();
            const dateB = new Date(b.createdAt).getTime();
            return ascending ? dateA - dateB : dateB - dateA;
        });
    }

    // ========================================
    // Utility Methods
    // ========================================

    /** D6: Returns the distinct playbook keys present in the current review queue. */
    getUniquePlaybooksInQueue(): string[] {
        const playbooks = new Set(this.reviewQueue().map(t => t.playbookKey));
        return Array.from(playbooks);
    }

    /** D6: Returns the distinct source→target language pairs in the current review queue. */
    getUniqueLanguagePairsInQueue(): Array<{ source: string; target: string }> {
        const pairs = new Map<string, { source: string; target: string }>();
        for (const t of this.reviewQueue()) {
            const key = `${t.sourceLang}-${t.targetLang}`;
            if (!pairs.has(key)) {
                pairs.set(key, { source: t.sourceLang, target: t.targetLang });
            }
        }
        return Array.from(pairs.values());
    }

    /** D6: Delegates to shared utility to format an ISO timestamp as relative time (e.g. '2 hours ago'). */
    formatRelativeTime(isoString: string): string {
        return formatRelativeTime(isoString);
    }
}
