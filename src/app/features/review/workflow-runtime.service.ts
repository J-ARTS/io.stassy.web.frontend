// ============================================================================
// Workflow Runtime Service — Frontend API client for workflow pipeline
// ============================================================================
// Communicates with POST/GET /v1/workspaces/:wsId/translations endpoints.
// Uses ApiService for automatic workspace scoping and response unwrapping.

import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Observable, timer, switchMap, map, of, concat, catchError, EMPTY } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiService } from '../../core/services/api.service';
import type { Translation, TranslationApproval, WorkflowAuditEvent } from '../audit/audit.models';
import type {
    TranslationDetail,
    ReviewQueueItem,
    ReviewAction,
    GateAction,
    TranslationListFilters,
    PaginatedResponse,
    StageResult,
    WorkflowInstance,
} from './workflow-runtime.models';

// ── API Response Shapes (raw from backend) ──────────────────────────────
// D7: Backend returns snake_case JSON; these interfaces capture the raw shapes
// before mapping to the typed camelCase frontend models.

/** D7: Response from POST /translations — submit a translation for review. */
interface SubmitResponse {
    translationId: string;
    workflowInstanceId?: string;
    status: string;
}

/** D7: Response from POST /translations/:id/review and /gate — review/gate action result. */
export interface ActionResponse {
    status: string;
    approvalCount?: number;
    required?: number;
}

/** D7: Raw response from GET /translations/:id — snake_case keys, needs mapping to typed models. */
interface TranslationDetailRaw {
    translation: Record<string, unknown>;
    workflowInstance: Record<string, unknown> | null;
    stageResults: Record<string, unknown>[];
    approvals: Record<string, unknown>[];
    auditEvents: Record<string, unknown>[];
}

// ── Service ─────────────────────────────────────────────────────────────

/**
 * D7: Frontend API client for the workflow translation pipeline.
 * Communicates with `POST/GET /v1/workspaces/:wsId/translations` endpoints.
 * Uses ApiService for automatic workspace scoping, auth headers, and response unwrapping.
 * Maps snake_case backend responses to camelCase frontend models via `mapSnakeToCamel()`.
 */
@Injectable({ providedIn: 'root' })
export class WorkflowRuntimeService {
    private api = inject(ApiService);
    private platformId = inject(PLATFORM_ID);

    private readonly basePath = '/translations';

    // ── Submit ───────────────────────────────────────────────────────

    /** D7: Submits a translation for review. Creates the translation and optionally a workflow instance. */
    submitForReview(params: {
        playbookKey: string;
        playbookVersion: string;
        sourceLang: string;
        targetLang: string;
        sourceText: string;
        targetText: string;
    }): Observable<SubmitResponse> {
        return this.api.post<SubmitResponse>(this.basePath, params);
    }

    // ── Queries ──────────────────────────────────────────────────────

    /** D7: Fetches full translation detail (workflow, stages, approvals, audit) with snake→camel mapping. */
    getTranslationDetail(translationId: string): Observable<TranslationDetail> {
        return this.api.get<TranslationDetailRaw>(`${this.basePath}/${translationId}`).pipe(
            map(raw => mapTranslationDetail(raw)),
        );
    }

    /** D7: Fetches the review queue — translations awaiting review, enriched with pipeline data. Maps snake_case→camelCase. */
    getReviewQueue(): Observable<ReviewQueueItem[]> {
        return this.api.get<Record<string, unknown>[]>(`${this.basePath}/queue`).pipe(
            map(items => items.map(item => mapSnakeToCamel(item) as unknown as ReviewQueueItem)),
        );
    }

    /** D7: Lists translations with filtering and pagination. */
    listTranslations(filters: TranslationListFilters): Observable<PaginatedResponse<Translation>> {
        const params: Record<string, string | number> = {};
        if (filters.status) params['status'] = filters.status;
        if (filters.playbookKey) params['playbookKey'] = filters.playbookKey;
        if (filters.sourceLang) params['sourceLang'] = filters.sourceLang;
        if (filters.targetLang) params['targetLang'] = filters.targetLang;
        if (filters.search) params['search'] = filters.search;
        if (filters.page) params['page'] = filters.page;
        if (filters.limit) params['limit'] = filters.limit;

        return this.api.get<PaginatedResponse<Translation>>(this.basePath, { params });
    }

    // ── Actions ──────────────────────────────────────────────────────

    /** D7: Submits an approve or reject action at a review stage. */
    submitReviewAction(translationId: string, action: ReviewAction): Observable<ActionResponse> {
        return this.api.post<ActionResponse>(`${this.basePath}/${translationId}/review`, action);
    }

    /** D7: Submits an approve or reject action at a gate (sign-off) stage. */
    submitGateAction(translationId: string, action: GateAction): Observable<ActionResponse> {
        return this.api.post<ActionResponse>(`${this.basePath}/${translationId}/gate`, action);
    }

    /** D7: Retries a failed insights (LLM analysis) stage by re-triggering the LLM call. */
    retryInsights(translationId: string, stageId: string): Observable<ActionResponse> {
        return this.api.post<ActionResponse>(`${this.basePath}/${translationId}/retry-insights`, { stageId });
    }

    /** Re-assess insights after text edit — works on passed/failed/skipped stages. */
    reassessInsights(translationId: string, stageId: string, editedText?: string): Observable<ActionResponse> {
        return this.api.post<ActionResponse>(`${this.basePath}/${translationId}/reassess-insights`, { stageId, editedText });
    }

    /** Cancel a running workflow. Marks workflow and translation as cancelled. */
    cancelWorkflow(translationId: string): Observable<ActionResponse> {
        return this.api.post<ActionResponse>(`${this.basePath}/${translationId}/cancel`, {});
    }

    // ── Approvals ─────────────────────────────────────────────────────

    /** D7: Lists approval records with filtering and pagination. */
    listApprovals(filters: {
        playbookKey?: string;
        sourceLang?: string;
        targetLang?: string;
        approvedByUserId?: string;
        dateFrom?: string;
        dateTo?: string;
        search?: string;
        page?: number;
        limit?: number;
    }): Observable<PaginatedResponse<TranslationApproval>> {
        const params: Record<string, string | number> = {};
        if (filters.playbookKey) params['playbookKey'] = filters.playbookKey;
        if (filters.sourceLang) params['sourceLang'] = filters.sourceLang;
        if (filters.targetLang) params['targetLang'] = filters.targetLang;
        if (filters.approvedByUserId) params['approvedByUserId'] = filters.approvedByUserId;
        if (filters.dateFrom) params['dateFrom'] = filters.dateFrom;
        if (filters.dateTo) params['dateTo'] = filters.dateTo;
        if (filters.search) params['search'] = filters.search;
        if (filters.page) params['page'] = filters.page;
        if (filters.limit) params['limit'] = filters.limit;

        return this.api.get<PaginatedResponse<TranslationApproval>>(`${this.basePath}/approvals`, { params });
    }

    // ── Audit ────────────────────────────────────────────────────────

    /** D7: Fetches the audit trail for a specific translation. */
    getAuditTrail(translationId: string): Observable<WorkflowAuditEvent[]> {
        return this.api.get<WorkflowAuditEvent[]>(`${this.basePath}/${translationId}/audit`);
    }

    /** D7: Fetches workspace-level audit events with filtering and pagination. */
    getWorkspaceAuditEvents(filters: {
        playbookKey?: string;
        stageType?: string;
        eventType?: string;
        actorUserId?: string;
        dateFrom?: string;
        dateTo?: string;
        page?: number;
        limit?: number;
    }): Observable<PaginatedResponse<WorkflowAuditEvent>> {
        const params: Record<string, string | number> = {};
        if (filters.playbookKey) params['playbookKey'] = filters.playbookKey;
        if (filters.stageType) params['stageType'] = filters.stageType;
        if (filters.eventType) params['eventType'] = filters.eventType;
        if (filters.actorUserId) params['actorUserId'] = filters.actorUserId;
        if (filters.dateFrom) params['dateFrom'] = filters.dateFrom;
        if (filters.dateTo) params['dateTo'] = filters.dateTo;
        if (filters.page) params['page'] = filters.page;
        if (filters.limit) params['limit'] = filters.limit;

        return this.api.get<PaginatedResponse<WorkflowAuditEvent>>(`${this.basePath}/audit`, { params });
    }

    // ── Polling ──────────────────────────────────────────────────────

    /**
     * D7: Polls translation detail until all insights stages are no longer 'running'.
     * C7: Uses recursive switchMap with dynamic interval (2s first 30s, then 5s).
     * Stops after 120s max. Emits each intermediate result for live UI updates.
     * F4: Includes error recovery — transient HTTP errors (e.g. 502) are silently
     * retried instead of breaking the polling chain.
     */
    pollTranslationUntilStable(translationId: string): Observable<TranslationDetail> {
        if (!isPlatformBrowser(this.platformId)) return EMPTY;

        const poll = (elapsed: number): Observable<TranslationDetail> =>
            this.getTranslationDetail(translationId).pipe(
                switchMap(detail => {
                    const hasRunning = detail.stageResults?.some(
                        sr => sr.stageType === 'insights' && sr.status === 'running'
                    );
                    if (!hasRunning || elapsed >= 120_000) {
                        return of(detail); // Final emission — stable or timed out
                    }
                    const nextInterval = elapsed < 30_000 ? 2_000 : 5_000;
                    // Emit current state, then continue polling after interval
                    return concat(
                        of(detail),
                        timer(nextInterval).pipe(
                            switchMap(() => poll(elapsed + nextInterval))
                        )
                    );
                }),
                // F4: Recover from transient HTTP errors by retrying after the next interval.
                // 4xx errors are split: 429 (rate limit) is transient — retry with backoff.
                // Other 4xx (400, 401, 403, 404, 410) are permanent — stop immediately.
                // 5xx / network errors are transient — retry until max timeout.
                catchError((err: unknown) => {
                    if (err instanceof HttpErrorResponse && err.status >= 400 && err.status < 500 && err.status !== 429) {
                        return EMPTY; // Permanent client error (404 deleted, 403 forbidden) — stop polling
                    }
                    if (elapsed >= 120_000) return EMPTY; // Give up after max timeout
                    const retryInterval = elapsed < 30_000 ? 2_000 : 5_000;
                    return timer(retryInterval).pipe(
                        switchMap(() => poll(elapsed + retryInterval))
                    );
                })
            );

        return poll(0);
    }
}

// ── Mapper ──────────────────────────────────────────────────────────────

/** D7: Maps raw backend response (snake_case) to typed TranslationDetail model (camelCase). */
function mapTranslationDetail(raw: TranslationDetailRaw): TranslationDetail {
    return {
        translation: mapSnakeToCamel(raw.translation) as unknown as Translation,
        workflowInstance: raw.workflowInstance
            ? mapSnakeToCamel(raw.workflowInstance) as unknown as WorkflowInstance
            : null,
        stageResults: (raw.stageResults || []).map(sr => mapSnakeToCamel(sr) as unknown as StageResult),
        approvals: (raw.approvals || []).map(a => mapSnakeToCamel(a) as unknown as TranslationApproval),
        auditEvents: (raw.auditEvents || []).map(e => mapSnakeToCamel(e) as unknown as WorkflowAuditEvent),
    };
}

/**
 * Convert snake_case keys to camelCase recursively.
 * W7: Handles nested objects and arrays (e.g., stage results with result objects).
 * Backend returns snake_case DB column names; frontend expects camelCase.
 */
function mapSnakeToCamel(obj: Record<string, unknown>): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
        const camelKey = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
        result[camelKey] = mapSnakeToCamelValue(value);
    }
    return result;
}

/** D7: Recursively maps a single value (array, object, or primitive) from snake_case to camelCase. */
function mapSnakeToCamelValue(value: unknown): unknown {
    if (value === null || value === undefined) return value;
    if (Array.isArray(value)) return value.map(mapSnakeToCamelValue);
    if (typeof value === 'object' && value.constructor === Object) {
        return mapSnakeToCamel(value as Record<string, unknown>);
    }
    return value;
}
