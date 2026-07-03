import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { SseService, type SSEConnection } from '../sse.service';
// Workspace ID — will be replaced with real workspace service when multi-workspace is implemented
const DEFAULT_WORKSPACE_ID = 'ws-default';
import type {
    DocSegment,
    OverflowCheckResult,
    DocReviewState,
    DocTranslationJobStatus,
    UnresolvedOverflow,
    AnchorConflictWarning,
    OverflowDecision,
} from './doc-review.models';

@Injectable({ providedIn: 'root' })
export class DocReviewService {
    private http = inject(HttpClient);
    private sseService = inject(SseService);
    private activeSSE: SSEConnection | null = null;
    // Workspace ID accessor — simplified for now
    private getWsId(): string { return DEFAULT_WORKSPACE_ID; }

    // ── State ───────────────────────────────────────────────────────────
    readonly segments = signal<DocSegment[]>([]);
    readonly sourceLanguage = signal('');
    readonly targetLanguage = signal('');
    readonly documentName = signal('');
    readonly isOpen = signal(false);

    /** Current async job ID */
    readonly jobId = signal<string | null>(null);
    /** Job progress (0-100) */
    readonly jobProgress = signal(0);
    /** Current pipeline stage name */
    readonly jobStage = signal('');
    /** Job status */
    readonly jobStatus = signal<DocTranslationJobStatus['status']>('processing');

    /** Unresolved overflows from the pipeline — user must decide */
    readonly unresolvedOverflows = signal<UnresolvedOverflow[]>([]);
    /** Anchor conflict warnings */
    readonly anchorConflictWarnings = signal<AnchorConflictWarning[]>([]);
    /** User decisions for overflows */
    readonly overflowDecisions = signal<Map<number, OverflowDecision['action']>>(new Map());

    readonly allApproved = computed(() =>
        this.segments().length > 0 && this.segments().every(s => s.status === 'approved')
    );

    readonly approvedCount = computed(() =>
        this.segments().filter(s => s.status === 'approved').length
    );

    readonly editedCount = computed(() =>
        this.segments().filter(s => s.status === 'edited').length
    );

    readonly hasOverflows = computed(() => this.unresolvedOverflows().length > 0);
    readonly hasAnchorWarnings = computed(() => this.anchorConflictWarnings().length > 0);

    /** Whether all overflows have a decision */
    readonly allOverflowsDecided = computed(() => {
        const overflows = this.unresolvedOverflows();
        const decisions = this.overflowDecisions();
        return overflows.length === 0 || overflows.every(o => decisions.has(o.nodeId));
    });

    // ── Job Streaming (SSE) ───────────────────────────────────────────

    /**
     * Start a document translation job and stream progress via SSE.
     * No HTTP polling — BullMQ QueueEvents push updates in real-time.
     */
    async startTranslation(file: File, sourceLanguage: string, targetLanguage: string, playbookKey?: string): Promise<void> {
        const wsId = this.getWsId();
        if (!wsId) throw new Error('No active workspace');

        const formData = new FormData();
        formData.append('file', file);
        formData.append('sourceLanguage', sourceLanguage);
        formData.append('targetLanguage', targetLanguage);
        if (playbookKey) formData.append('playbookKey', playbookKey);

        const response = await firstValueFrom(
            this.http.post<{ data: { jobId: string } }>(
                `/v1/workspaces/${wsId}/doc-translate`,
                formData,
            ),
        );

        const jobId = response.data.jobId;
        this.jobId.set(jobId);
        this.jobStatus.set('processing');
        this.jobProgress.set(0);
        this.jobStage.set('starting');
        this.documentName.set(file.name);
        this.sourceLanguage.set(sourceLanguage);
        this.targetLanguage.set(targetLanguage);
        this.isOpen.set(true);

        // Stream progress via SSE
        this.streamJobStatus(wsId, jobId);
    }

    private streamJobStatus(wsId: string, jobId: string): void {
        this.activeSSE?.close();

        this.activeSSE = this.sseService.connect(
            `/v1/workspaces/${wsId}/doc-translate/stream/${jobId}`,
            {
                onProgress: (data) => {
                    this.jobProgress.set(data.percent);
                    this.jobStage.set(data.stage);
                },
                onComplete: (data) => {
                    this.activeSSE = null;
                    const result = data as Record<string, unknown>;
                    if (result['status'] === 'review') {
                        this.jobStatus.set('review');
                        this.unresolvedOverflows.set((result['unresolvedOverflows'] ?? []) as UnresolvedOverflow[]);
                        this.anchorConflictWarnings.set((result['anchorConflictWarnings'] ?? []) as AnchorConflictWarning[]);
                        this.overflowDecisions.set(new Map());
                    } else {
                        this.jobStatus.set('complete');
                    }
                    this.jobProgress.set(100);
                },
                onFailed: (data) => {
                    this.activeSSE = null;
                    this.jobStatus.set('error');
                    console.error('[DocReview] Translation failed:', data.error);
                },
            },
        );
    }

    // ── Cancel ─────────────────────────────────────────────────────────

    // Translation cancel REMOVED — user pays for what they start.
    // Refunds happen server-side ONLY on LLM validation failures.

    // ── Overflow Decisions ──────────────────────────────────────────────

    /** User decisions — stores full decision including suggestionIndex */
    readonly overflowDecisionsFull = signal<Map<number, OverflowDecision>>(new Map());

    /**
     * Set user decision for an unresolved overflow.
     */
    setOverflowDecision(nodeId: number, action: OverflowDecision['action'], suggestionIndex?: number): void {
        this.overflowDecisions.update(map => {
            const updated = new Map(map);
            updated.set(nodeId, action);
            return updated;
        });
        this.overflowDecisionsFull.update(map => {
            const updated = new Map(map);
            updated.set(nodeId, { nodeId, action, suggestionIndex });
            return updated;
        });
    }

    /**
     * Submit overflow decisions to the backend.
     * Backend enqueues Phase B as a BullMQ job and returns 202 with a NEW jobId.
     * We open an SSE stream on the new jobId to track Phase B progress.
     */
    async submitOverflowDecisions(): Promise<void> {
        const id = this.jobId();
        const wsId = this.getWsId();
        if (!id || !wsId) throw new Error('No active job');

        const decisions: OverflowDecision[] = [];
        this.overflowDecisionsFull().forEach((decision) => {
            decisions.push(decision);
        });

        const response = await firstValueFrom(
            this.http.post<{ data: { jobId: string; message: string } }>(
                `/v1/workspaces/${wsId}/doc-translate/${id}/overflow-decisions`,
                { decisions },
            ),
        );

        // Backend returns 202 with a NEW Phase B jobId
        const phaseBJobId = response.data.jobId;
        if (phaseBJobId) {
            // Switch tracking to Phase B job
            this.jobId.set(phaseBJobId);
            this.jobStatus.set('processing');
            this.jobStage.set('assembling');
            this.jobProgress.set(0);

            // Stream Phase B progress via SSE
            this.streamJobStatus(wsId, phaseBJobId);
        } else {
            // Fallback: old sync response (shouldn't happen with new backend)
            this.jobStatus.set('complete');
        }
    }

    /**
     * Download the translated DOCX.
     */
    async downloadResult(): Promise<Blob> {
        const id = this.jobId();
        const wsId = this.getWsId();
        if (!id || !wsId) throw new Error('No active job');

        const blob = await firstValueFrom(
            this.http.get(
                `/v1/workspaces/${wsId}/doc-translate/${id}/result`,
                { responseType: 'blob' },
            ),
        );

        return blob;
    }

    // ── Review Actions ──────────────────────────────────────────────────

    /**
     * Open the review panel with segments from a translated document.
     */
    openReview(state: DocReviewState): void {
        this.segments.set(state.segments.map(s => ({ ...s, status: 'pending' as const })));
        this.sourceLanguage.set(state.sourceLanguage);
        this.targetLanguage.set(state.targetLanguage);
        this.documentName.set(state.documentName);
        this.unresolvedOverflows.set(state.unresolvedOverflows ?? []);
        this.anchorConflictWarnings.set(state.anchorConflictWarnings ?? []);
        this.overflowDecisions.set(new Map());
        this.isOpen.set(true);
    }

    /**
     * Close the review panel and stop SSE stream.
     */
    closeReview(): void {
        this.isOpen.set(false);
        this.activeSSE?.close();
        this.activeSSE = null;
        this.jobId.set(null);
    }

    /**
     * Update a segment's target text (user edit).
     */
    updateSegmentTarget(nodeId: number, newText: string): void {
        this.segments.update(segs =>
            segs.map(s => s.nodeId === nodeId
                ? { ...s, target: newText, status: 'edited' as const }
                : s
            )
        );
    }

    /**
     * Approve a single segment.
     */
    approveSegment(nodeId: number): void {
        this.segments.update(segs =>
            segs.map(s => s.nodeId === nodeId ? { ...s, status: 'approved' as const } : s)
        );
    }

    /**
     * Approve all segments at once.
     */
    approveAll(): void {
        this.segments.update(segs =>
            segs.map(s => ({ ...s, status: 'approved' as const }))
        );
    }

    /**
     * Check if edited text fits in its container (live overflow check).
     */
    async checkOverflow(
        text: string,
        container: DocSegment['container'],
    ): Promise<OverflowCheckResult> {
        if (!container) {
            return { fits: true, overflowChars: 0, maxChars: 999, currentChars: text.length };
        }

        const wsId = this.getWsId();
        if (!wsId) {
            return { fits: true, overflowChars: 0, maxChars: 999, currentChars: text.length };
        }

        try {
            const response = await firstValueFrom(
                this.http.post<{ data: OverflowCheckResult }>(
                    `/v1/workspaces/${wsId}/doc-translate/check-overflow`,
                    {
                        text,
                        containerWidthTwips: container.widthTwips,
                        fontSizeHalfPt: container.fontSizeHalfPt,
                        fontFamily: container.fontFamily,
                        targetLanguage: this.targetLanguage(),
                    },
                ),
            );
            return response.data;
        } catch {
            return { fits: true, overflowChars: 0, maxChars: 999, currentChars: text.length };
        }
    }

    /**
     * Get all final translations as a Map (nodeId → target text).
     */
    getFinalTranslations(): Map<number, string> {
        const map = new Map<number, string>();
        for (const seg of this.segments()) {
            map.set(seg.nodeId, seg.target);
        }
        return map;
    }
}
