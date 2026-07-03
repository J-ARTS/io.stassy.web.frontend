/**
 * Record API Service - Backend Integration Layer
 * ================================================
 *
 * This service handles all HTTP communication with the backend for Record operations.
 * It replaces the mock data in RecordService when connecting to a real backend.
 *
 * ARCHITECTURE NOTES:
 * - Uses Angular's HttpClient for API calls
 * - Returns Observables that can be converted to Signals in the consuming service
 * - Implements error handling, loading states, and caching
 * - Supports pagination for large datasets (4000+ decisions)
 *
 * BACKEND REQUIREMENTS:
 * - RESTful API endpoints (see API_ENDPOINTS below)
 * - JWT authentication (token passed in Authorization header)
 * - Multi-tenancy (organizationId scoped data)
 * - PostgreSQL or MongoDB with full-text search capabilities
 */

import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpParams, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Observable, throwError, of } from 'rxjs';
import { map, catchError, tap, shareReplay, retry } from 'rxjs/operators';
import { TranslationRecord, RecordMatch, RecordImpact, RecordEffectivenessRow, RecordEffectivenessDetail, StaleRecord, StaleSummary, RecordConflictWarning, HealthCheckEstimate, HealthCheckResult, HealthScanEstimate, HealthScanResult, CrossPlaybookConflict, SemanticConflict, RecordSuggestion, RecordConceptGroup, PivotChain } from './record.models';
import { RecordEvent, RecordEventType } from '../../shared/models/audit.models';
import { WorkspaceService } from '../workspace/workspace.service';

// ============================================================================
// API CONFIGURATION
// ============================================================================

/**
 * Build workspace-scoped API URLs.
 * Backend routes: /v1/workspaces/:wsId/records/...
 * Proxy: /v1 → http://localhost:3000/v1
 */
function recordsUrl(wsId: string, path = ''): string {
    return `/v1/workspaces/${encodeURIComponent(wsId)}/records${path}`;
}

/** Fallback workspace ID when WorkspaceService hasn't resolved yet. */
const FALLBACK_WS_ID = 'default';

// ============================================================================
// REQUEST/RESPONSE INTERFACES
// ============================================================================

/**
 * Query parameters for listing decisions
 * Maps to URL query string: ?sourceLang=EN&targetLang=DE&page=1&limit=50
 */
export interface RecordListParams {
    // Required: Language pair filter
    sourceLang: string;      // ISO 639-1 code (EN, DE, FR, etc.)
    targetLang: string;      // ISO 639-1 code

    // Optional: Scope filtering
    scope?: 'GLOBAL' | 'PLAYBOOK' | 'ALL';  // Filter by scope type
    playbookKey?: string;    // Filter to specific playbook

    // Optional: Text search (searches sourceText, targetText, reason)
    search?: string;         // Fuzzy search query

    // Optional: Granularity and origin filters
    granularity?: string;    // TERM | PHRASE | SENTENCE
    origin?: string;         // USER | IMPORT | AI | ...

    // Pagination (required for large datasets)
    page?: number;           // 1-indexed page number (default: 1)
    limit?: number;          // Items per page (default: 50, max: 100)

    // Sorting
    sortBy?: 'createdAt' | 'updatedAt' | 'sourceText';  // Sort field
    sortOrder?: 'asc' | 'desc';                          // Sort direction
}

/**
 * Paginated response wrapper
 * Backend should return this structure for all list endpoints
 */
export interface PaginatedResponse<T> {
    data: T[];               // Array of items for current page
    pagination: {
        page: number;        // Current page (1-indexed)
        limit: number;       // Items per page
        total: number;       // Total items across all pages
        totalPages: number;  // Total number of pages
        hasMore: boolean;    // Convenience flag: page < totalPages
    };
}

/**
 * Request body for finding matches in source text
 * Used during translation to show applicable records
 */
export interface MatchRequest {
    sourceText: string;      // The text user is translating
    sourceLang: string;      // Source language code
    targetLang: string;      // Target language code
    playbookKey?: string;    // Optional: Include playbook-scoped decisions

    // Advanced matching options (for future backend implementation)
    fuzzyThreshold?: number; // Minimum confidence for fuzzy matches (0-100)
    maxMatches?: number;     // Limit number of results
}

/**
 * Response from match endpoint
 * Includes match details and position information for highlighting
 */
export interface MatchResponse {
    matches: RecordMatchWithPosition[];  // Matches sorted by confidence
    summary: {
        exactCount: number;      // Number of exact matches
        fuzzyCount: number;      // Number of fuzzy matches
        appliedCount: number;    // Matches that will be auto-applied
        suggestedCount: number;  // Matches that need user confirmation
    };
}

/**
 * Extended RecordMatch with position data for UI highlighting
 */
export interface RecordMatchWithPosition extends RecordMatch {
    // Position in source text where match was found
    positions?: Array<{
        start: number;       // Character index where match starts
        end: number;         // Character index where match ends
    }>;
}

/**
 * Analytics response from GET /records/analytics.
 * Contains granularity breakdown and language pair statistics.
 */
export interface RecordAnalyticsData {
    byGranularity?: Record<string, number>;
    languagePairs?: Array<{ sourceLang: string; targetLang: string; count: number }>;
    totalRecords?: number;
}

/**
 * Language pair with count - for dropdown population
 */
export interface LanguagePairCount {
    sourceLang: string;
    targetLang: string;
    count: number;
    lastUpdated: string;     // ISO date of most recent decision in this pair
}

/**
 * Bulk import request
 */
export interface ImportRequest {
    format: 'csv' | 'tmx' | 'tbx';  // Import file format
    file: File | string;            // File or base64 content
    options: {
        sourceLang: string;         // Default source language
        targetLang: string;         // Default target language
        scope: 'GLOBAL' | 'PLAYBOOK';
        playbookKey?: string;
        overwriteExisting: boolean; // Replace duplicates
        skipErrors: boolean;        // Continue on row errors
    };
}

/**
 * Import result summary
 */
export interface ImportResult {
    success: boolean;
    imported: number;        // Successfully imported count
    skipped: number;         // Skipped (duplicates/errors)
    errors: Array<{
        row: number;
        message: string;
    }>;
}

// ============================================================================
// API SERVICE IMPLEMENTATION
// ============================================================================

@Injectable({
    providedIn: 'root'
})
export class RecordApiService {

    // Inject Angular's HttpClient for making requests
    private http = inject(HttpClient);

    /** Workspace service — provides current workspace context for multi-tenant scoping. */
    private workspaceService = inject(WorkspaceService);

    /** E-01: Dynamic workspace ID from WorkspaceService. Falls back to 'default' during init. */
    get wsId(): string { return this.workspaceService.workspace().id || FALLBACK_WS_ID; }

    // ========================================================================
    // LOADING & ERROR STATE
    // These signals allow UI components to show loading spinners and errors
    // ========================================================================

    /**
     * True when any API request is in progress
     * Use this to show loading spinners in the UI
     */
    readonly loading = signal(false);

    /**
     * Contains error message when last request failed
     * Null when no error. Reset on next successful request.
     */
    readonly error = signal<string | null>(null);

    // ========================================================================
    // CACHING
    // Cache frequently accessed data to reduce API calls
    // ========================================================================

    /**
     * Cache for language pair counts
     * Invalidate after create/update/delete operations
     */
    private languagePairCache$: Observable<LanguagePairCount[]> | null = null;

    /**
     * Clear all caches - call after mutations
     */
    private invalidateCache(): void {
        this.languagePairCache$ = null;
    }

    // ========================================================================
    // CORE CRUD OPERATIONS
    // ========================================================================

    /**
     * List decisions with filtering and pagination
     *
     * BACKEND IMPLEMENTATION NOTES:
     * - Index on (sourceLang, targetLang) for fast filtering
     * - Use PostgreSQL full-text search or Elasticsearch for 'search' param
     * - Return empty array (not error) when no results
     *
     * @param params - Query parameters for filtering
     * @returns Observable of paginated decision list
     */
    listRecords(params: RecordListParams): Observable<PaginatedResponse<TranslationRecord>> {
        this.loading.set(true);
        this.error.set(null);

        // Build query string from params — backend uses limit/offset, not page
        const page = params.page ?? 1;
        const limit = params.limit ?? 50;
        const offset = (page - 1) * limit;

        let httpParams = new HttpParams()
            .set('limit', limit.toString())
            .set('offset', offset.toString());

        // Language pair filter (only add if non-empty)
        if (params.sourceLang) httpParams = httpParams.set('sourceLang', params.sourceLang);
        if (params.targetLang) httpParams = httpParams.set('targetLang', params.targetLang);

        // Add optional filters — match backend query param names
        if (params.scope) httpParams = httpParams.set('scope', params.scope);
        if (params.playbookKey) httpParams = httpParams.set('playbookKey', params.playbookKey);
        if (params.search) httpParams = httpParams.set('search', params.search);
        if (params.sortBy) httpParams = httpParams.set('sortBy', params.sortBy);
        if (params.sortOrder) httpParams = httpParams.set('sortOrder', params.sortOrder);
        if (params.granularity) httpParams = httpParams.set('granularity', params.granularity);
        if (params.origin) httpParams = httpParams.set('origin', params.origin);

        return this.http.get<{ data: TranslationRecord[]; total: number }>(recordsUrl(this.wsId), { params: httpParams })
            .pipe(
                retry({ count: 1, delay: 1000 }),
                // Map backend { data, total } to PaginatedResponse shape
                map(res => ({
                    data: res.data,
                    pagination: {
                        page,
                        limit,
                        total: res.total,
                        totalPages: Math.ceil(res.total / limit),
                        hasMore: page * limit < res.total,
                    },
                } as PaginatedResponse<TranslationRecord>)),
                tap(() => this.loading.set(false)),
                catchError(error => this.handleError(error, 'Failed to load records'))
            );
    }

    /** Get workspace record analytics (granularity counts, language pairs). */
    getAnalytics(): Observable<{ data: RecordAnalyticsData }> {
        return this.http.get<{ data: RecordAnalyticsData }>(recordsUrl(this.wsId, '/analytics')).pipe(
            catchError(() => of({ data: {} as RecordAnalyticsData })),
        );
    }

    /**
     * Combined initial page load — fetches concept groups, analytics, and suggestion count
     * in a single HTTP request. Replaces 3 separate calls on Records page init.
     */
    getRecordsInit(params?: {
        granularity?: string;
        sourceLang?: string;
        targetLang?: string;
        search?: string;
        healthTier?: string;
        limit?: number;
        offset?: number;
    }): Observable<{
        records: { data: RecordConceptGroup[]; total: number; limit: number; offset: number };
        analytics: { byGranularity: Record<string, number>; languagePairs: Array<{ sourceLang: string; targetLang: string; count: number }> };
        suggestions: { count: number };
    }> {
        const wsId = this.wsId;
        let httpParams = new HttpParams();
        if (params?.granularity) httpParams = httpParams.set('granularity', params.granularity);
        if (params?.sourceLang) httpParams = httpParams.set('sourceLang', params.sourceLang);
        if (params?.targetLang) httpParams = httpParams.set('targetLang', params.targetLang);
        if (params?.search) httpParams = httpParams.set('search', params.search);
        if (params?.healthTier) httpParams = httpParams.set('healthTier', params.healthTier);
        if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));
        if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

        return this.http.get<{
            records: { data: RecordConceptGroup[]; total: number; limit: number; offset: number };
            analytics: { byGranularity: Record<string, number>; languagePairs: Array<{ sourceLang: string; targetLang: string; count: number }> };
            suggestions: { count: number };
        }>(recordsUrl(wsId, '/init'), { params: httpParams });
    }

    /**
     * Get a single decision by ID
     *
     * BACKEND IMPLEMENTATION NOTES:
     * - Return 404 if not found
     * - Check organization access (multi-tenancy)
     *
     * @param id - Record UUID
     * @returns Observable of single decision
     */
    getRecord(id: string): Observable<TranslationRecord> {
        this.loading.set(true);
        this.error.set(null);

        return this.http.get<{ data: TranslationRecord }>(recordsUrl(this.wsId, `/${id}`))
            .pipe(
                map(res => res.data),
                tap(() => this.loading.set(false)),
                catchError(error => this.handleError(error, 'Failed to load record'))
            );
    }

    /**
     * Create a new decision
     *
     * BACKEND IMPLEMENTATION NOTES:
     * - Validate all required fields
     * - Generate UUID server-side for id
     * - Set createdAt and updatedAt timestamps
     * - Verify playbookKey exists if scope is PLAYBOOK
     * - Check for duplicates (same source/target text in language pair)
     *
     * @param decision - Record data without id, createdAt, updatedAt
     * @returns Observable of created decision with generated fields
     */
    createRecord(decision: Partial<TranslationRecord>): Observable<TranslationRecord> {
        this.loading.set(true);
        this.error.set(null);

        return this.http.post<{ data: TranslationRecord }>(recordsUrl(this.wsId), decision)
            .pipe(
                map(res => res.data),
                tap(() => {
                    this.loading.set(false);
                    this.invalidateCache();
                }),
                catchError(error => this.handleError(error, 'Failed to create record'))
            );
    }

    /**
     * Update an existing decision
     *
     * BACKEND IMPLEMENTATION NOTES:
     * - Return 404 if decision not found
     * - Update only provided fields (partial update)
     * - Always update 'updatedAt' timestamp
     * - Verify user has permission to modify
     *
     * @param id - Record UUID
     * @param updates - Partial decision data to update
     * @returns Observable of updated decision
     */
    updateRecord(id: string, updates: Partial<TranslationRecord>): Observable<TranslationRecord> {
        this.loading.set(true);
        this.error.set(null);

        return this.http.put<{ data: TranslationRecord }>(recordsUrl(this.wsId, `/${id}`), updates)
            .pipe(
                map(res => res.data),
                tap(() => {
                    this.loading.set(false);
                    this.invalidateCache();
                }),
                catchError(error => this.handleError(error, 'Failed to update record'))
            );
    }

    /**
     * Delete a decision
     *
     * BACKEND IMPLEMENTATION NOTES:
     * - Soft delete recommended (set deletedAt timestamp)
     * - Return 404 if already deleted or not found
     * - Verify user has permission to delete
     *
     * @param id - Record UUID
     * @returns Observable<void>
     */
    deleteRecord(id: string): Observable<void> {
        this.loading.set(true);
        this.error.set(null);

        return this.http.delete<{ data: { deleted: boolean } }>(recordsUrl(this.wsId, `/${id}`))
            .pipe(
                map(() => void 0),
                tap(() => {
                    this.loading.set(false);
                    this.invalidateCache();
                }),
                catchError(error => this.handleError(error, 'Failed to delete record'))
            );
    }

    // ========================================================================
    // SPECIALIZED OPERATIONS
    // ========================================================================

    /**
     * Find record matches for source text during translation
     *
     * This is the CRITICAL endpoint for the translation workflow.
     * Called in real-time as user types/pastes text.
     *
     * BACKEND IMPLEMENTATION NOTES:
     * - Must be FAST (<100ms for good UX)
     * - Use pre-computed lowercase text index for exact matches
     * - Use trigram index (pg_trgm) or Elasticsearch for fuzzy matching
     * - Limit results (max 20-50 matches)
     * - Return matches sorted by confidence descending
     *
     * MATCHING ALGORITHM:
     * 1. Exact match: sourceText.toLowerCase().includes(decision.sourceText.toLowerCase())
     *    - confidence: 100
     *    - status: APPLIED (auto-apply to translation)
     *
     * 2. Fuzzy match: Word overlap ratio >= threshold (default 70%)
     *    - confidence: calculated overlap percentage
     *    - status: SUGGESTED (show to user for confirmation)
     *
     * 3. Include both GLOBAL decisions and decisions matching playbookKey
     *
     * PERFORMANCE OPTIMIZATION:
     * - Pre-tokenize and store sourceWords[] on decision records
     * - Use GIN index on sourceWords for fast array overlap queries
     * - Consider caching hot language pairs in Redis
     *
     * @param request - Match request with source text and context
     * @returns Observable of match response
     */
    findMatches(request: MatchRequest): Observable<MatchResponse> {
        // Don't set loading state - this is called on every keystroke
        // Use debouncing in the component instead

        return this.http.post<MatchResponse>(recordsUrl(this.wsId, '/match'), {
            sourceText: request.sourceText,
            sourceLang: request.sourceLang,
            targetLang: request.targetLang,
            playbookKey: request.playbookKey,
            fuzzyThreshold: request.fuzzyThreshold || 70,
            maxMatches: request.maxMatches || 50
        })
        .pipe(
            // Don't retry - this is called frequently
            catchError(error => {
                // E-18: Surface match endpoint failures in dev console.
                // Graceful degradation (empty matches) so translation is never blocked,
                // but warn so broken endpoints don't go unnoticed.
                console.warn('[RecordApiService.findMatches] Match endpoint failed — returning empty matches. Status:', error?.status, 'Message:', error?.message);
                return of({
                    matches: [],
                    summary: { exactCount: 0, fuzzyCount: 0, appliedCount: 0, suggestedCount: 0 }
                });
            })
        );
    }

    /**
     * Get unique language pairs with counts
     *
     * Used to populate the language pair dropdown in the Records view.
     *
     * BACKEND IMPLEMENTATION NOTES:
     * - Aggregate query: GROUP BY sourceLang, targetLang
     * - Cache this result - changes only on create/delete
     * - Example SQL:
     *   SELECT source_lang, target_lang, COUNT(*) as count, MAX(updated_at) as last_updated
     *   FROM decisions
     *   WHERE organization_id = ? AND deleted_at IS NULL
     *   GROUP BY source_lang, target_lang
     *   ORDER BY count DESC
     *
     * @returns Observable of language pair counts
     */
    getLanguagePairs(): Observable<LanguagePairCount[]> {
        // Return cached observable if available
        if (this.languagePairCache$) {
            return this.languagePairCache$;
        }

        this.loading.set(true);

        // Create and cache the observable
        this.languagePairCache$ = this.http.get<{ data: LanguagePairCount[] }>(recordsUrl(this.wsId, '/pairs'))
            .pipe(
                map(res => res.data),
                tap(() => this.loading.set(false)),
                shareReplay(1),
                catchError(error => this.handleError(error, 'Failed to load language pairs'))
            );

        return this.languagePairCache$;
    }

    /**
     * Bulk import decisions from file
     *
     * BACKEND IMPLEMENTATION NOTES:
     * - Accept multipart/form-data with file
     * - Parse CSV/TMX/TBX formats
     * - Validate each row before inserting
     * - Use database transactions for atomicity
     * - Stream large files to avoid memory issues
     * - Return detailed error report
     *
     * CSV FORMAT EXPECTED:
     * source_lang,target_lang,source_text,target_text,reason,scope,playbook_key
     * EN,DE,"Hello","Hallo","Standard greeting",GLOBAL,
     * EN,DE,"Welcome","Willkommen","Brand greeting",PLAYBOOK,voltex-marketing
     *
     * @param request - Import configuration and file
     * @returns Observable of import result
     */
    bulkImport(request: ImportRequest): Observable<ImportResult> {
        this.loading.set(true);
        this.error.set(null);

        // Create FormData for file upload
        const formData = new FormData();

        if (request.file instanceof File) {
            formData.append('file', request.file);
        } else {
            // Base64 string - convert to blob
            const blob = this.base64ToBlob(request.file, 'text/csv');
            formData.append('file', blob, 'import.csv');
        }

        formData.append('format', request.format);
        formData.append('options', JSON.stringify(request.options));

        return this.http.post<ImportResult>(recordsUrl(this.wsId, '/import'), formData)
            .pipe(
                tap(() => {
                    this.loading.set(false);
                    this.invalidateCache();
                }),
                catchError(error => this.handleError(error, 'Import failed'))
            );
    }

    /**
     * Export records to CSV
     *
     * BACKEND IMPLEMENTATION NOTES:
     * - Return CSV file with Content-Disposition header
     * - Stream large datasets
     * - Include BOM for Excel compatibility
     *
     * @param params - Filter parameters (same as list)
     * @returns Observable of blob (CSV file)
     */
    /**
     * R7-01: Stream ALL records as CSV via backend GET endpoint.
     * No 100k cap — backend streams in 500-row pages (O(1) memory).
     * HttpClient buffers the response blob on the client; for 1M records
     * this is ~200-500MB. Future improvement: presigned URL or <a href> download.
     */
    // R8-U4/R9-U3/R11-06: Added granularity, scope, origin, search so export = "what you see"
    exportRecords(params: { sourceLang: string; targetLang: string; playbookKey?: string; granularity?: string; scope?: string; origin?: string; search?: string }): Observable<Blob> {
        this.loading.set(true);

        // Only set params when non-empty — omit = no filter applied
        let httpParams = new HttpParams();
        if (params.sourceLang) httpParams = httpParams.set('sourceLang', params.sourceLang);
        if (params.targetLang) httpParams = httpParams.set('targetLang', params.targetLang);
        if (params.playbookKey) httpParams = httpParams.set('playbookKey', params.playbookKey);
        if (params.granularity) httpParams = httpParams.set('granularity', params.granularity);
        if (params.scope) httpParams = httpParams.set('scope', params.scope);
        if (params.origin) httpParams = httpParams.set('origin', params.origin);
        // R11-06: Pass search query so export respects the current search filter.
        if (params.search) httpParams = httpParams.set('search', params.search);

        return this.http.get(recordsUrl(this.wsId, '/export/csv'), {
            params: httpParams,
            responseType: 'blob',
        }).pipe(
            tap(() => this.loading.set(false)),
            catchError(error => this.handleError(error, 'CSV export failed')),
        );
    }

    /**
     * E-06: Export approved translations as CSV via backend API.
     * Moved from RecordsComponent to centralize all HTTP calls through this service.
     */
    exportTranslations(sourceLang?: string, targetLang?: string): Observable<Blob> {
        return this.http.post(`/v1/workspaces/${this.wsId}/translations/export`, {
            sourceLang: sourceLang || undefined,
            targetLang: targetLang || undefined,
            status: 'approved',
        }, { responseType: 'blob' }).pipe(
            catchError(error => this.handleError(error, 'Translation export failed')),
        );
    }

    /**
     * E-06: Export records as TMX via backend API.
     * Returns full HttpResponse to access X-Export-Truncated header.
     */
    exportTMX(sourceLang?: string, targetLang?: string): Observable<HttpResponse<Blob>> {
        const body: Record<string, string> = {};
        if (sourceLang) body['sourceLang'] = sourceLang;
        if (targetLang) body['targetLang'] = targetLang;

        return this.http.post(recordsUrl(this.wsId, '/export/tmx'), body, {
            responseType: 'blob',
            observe: 'response',
        }).pipe(
            catchError(error => this.handleError(error, 'TMX export failed')),
        );
    }

    /**
     * E-06: Export records as encrypted .str via backend API.
     * Returns full HttpResponse to access X-Export-Truncated header.
     */
    exportSTR(sourceLang?: string, targetLang?: string): Observable<HttpResponse<Blob>> {
        const body: Record<string, string> = {};
        if (sourceLang) body['sourceLang'] = sourceLang;
        if (targetLang) body['targetLang'] = targetLang;

        return this.http.post(recordsUrl(this.wsId, '/export/str'), body, {
            responseType: 'blob',
            observe: 'response',
        }).pipe(
            catchError(error => this.handleError(error, 'STR export failed')),
        );
    }

    // ========================================================================
    // EFFECTIVENESS TRACKING
    // ========================================================================

    getEffectivenessStats(params?: {
        minMatches?: number; limit?: number; offset?: number; sortBy?: string;
    }): Observable<{ data: RecordEffectivenessRow[]; total: number }> {
        let httpParams = new HttpParams();
        if (params?.minMatches) httpParams = httpParams.set('minMatches', params.minMatches.toString());
        if (params?.limit) httpParams = httpParams.set('limit', params.limit.toString());
        if (params?.offset) httpParams = httpParams.set('offset', params.offset.toString());
        if (params?.sortBy) httpParams = httpParams.set('sortBy', params.sortBy);

        return this.http.get<{ data: RecordEffectivenessRow[]; total: number }>(
            `${recordsUrl(this.wsId, '/effectiveness')}`, { params: httpParams },
        ).pipe(catchError(error => this.handleError(error, 'Failed to load effectiveness stats')));
    }

    getRecordEffectiveness(id: string): Observable<{ data: RecordEffectivenessDetail }> {
        return this.http.get<{ data: RecordEffectivenessDetail }>(
            `${recordsUrl(this.wsId, `/${id}/effectiveness`)}`,
        ).pipe(catchError(error => this.handleError(error, 'Failed to load record effectiveness')));
    }

    // ========================================================================
    // ENHANCED STALE DETECTION
    // ========================================================================

    getStaleRecords(params?: {
        category?: string; limit?: number; offset?: number;
    }): Observable<{ data: StaleRecord[]; total: number; summary: StaleSummary }> {
        let httpParams = new HttpParams();
        if (params?.category) httpParams = httpParams.set('category', params.category);
        if (params?.limit) httpParams = httpParams.set('limit', params.limit.toString());
        if (params?.offset) httpParams = httpParams.set('offset', params.offset.toString());

        return this.http.get<{ data: StaleRecord[]; total: number; summary: StaleSummary }>(
            `${recordsUrl(this.wsId, '/stale/enhanced')}`, { params: httpParams },
        ).pipe(catchError(error => this.handleError(error, 'Failed to load stale records')));
    }

    bulkStaleAction(recordIds: string[], action: 'disable' | 'delete'): Observable<{ data: { affected: number; action: string } }> {
        return this.http.post<{ data: { affected: number; action: string } }>(
            `${recordsUrl(this.wsId, '/stale/bulk-action')}`,
            { recordIds, action },
        ).pipe(
            tap(() => this.invalidateCache()),
            catchError(error => this.handleError(error, 'Failed to perform bulk action')),
        );
    }

    // ========================================================================
    // IMPACT GRAPH
    // ========================================================================

    /**
     * Get impact data for a record — usage stats, playbook associations,
     * and recent translations that used this record.
     *
     * @param recordId - Record UUID
     * @returns Observable of RecordImpact
     */
    getRecordImpact(recordId: string): Observable<RecordImpact> {
        return this.http.get<{ data: RecordImpact }>(`${recordsUrl(this.wsId, `/${recordId}/impact`)}`)
            .pipe(
                map(res => res.data),
                catchError(error => this.handleError(error, 'Failed to load record impact data')),
            );
    }

    // ========================================================================
    // RECORD MERGE
    // ========================================================================

    mergeRecords(primaryId: string, secondaryId: string): Observable<{ data: TranslationRecord }> {
        return this.http.post<{ data: TranslationRecord }>(
            `${recordsUrl(this.wsId, `/${primaryId}/merge`)}`,
            { secondaryId },
        ).pipe(
            tap(() => this.invalidateCache()),
            catchError(error => this.handleError(error, 'Failed to merge records')),
        );
    }

    // ========================================================================
    // CROSS-PLAYBOOK CONFLICT DETECTION
    // ========================================================================

    /**
     * Fetch cross-playbook conflicts — records with the same source text
     * but different translations across different playbooks.
     */
    getCrossPlaybookConflicts(sourceLang: string, targetLang: string): Observable<CrossPlaybookConflict[]> {
        return this.http.get<{ data: CrossPlaybookConflict[] }>(
            `${recordsUrl(this.wsId, '/conflicts/cross-playbook')}`,
            { params: { sourceLang, targetLang } },
        ).pipe(
            map(res => res.data ?? []),
            catchError(error => this.handleError(error, 'Failed to load cross-playbook conflicts')),
        );
    }

    /**
     * Get semantic conflicts — records with similar source meaning but different target translations.
     * Uses Qdrant vectors, costs $0.
     */
    getSemanticConflicts(sourceLang: string, targetLang: string, limit = 50): Observable<SemanticConflict[]> {
        return this.http.get<{ data: SemanticConflict[] }>(
            `${recordsUrl(this.wsId, '/conflicts/semantic')}`,
            { params: { sourceLang, targetLang, limit: limit.toString() } },
        ).pipe(
            map(res => res.data ?? []),
            catchError(error => this.handleError(error, 'Failed to load semantic conflicts')),
        );
    }

    /**
     * R12-C06/C07: Check for record conflicts by source text and language pair.
     * Used by the detail panel in both CREATE and EDIT modes.
     * In edit mode, pass `excludeId` to exclude the record being edited from results.
     *
     * Replaces the raw fetch() call that previously bypassed Angular's XSRF interceptor.
     */
    getConflictsForText(
        sourceText: string,
        sourceLang: string,
        targetLang: string,
        excludeId?: string,
    ): Observable<{ data?: RecordConflictWarning[]; conflicts?: RecordConflictWarning[] }> {
        let params: Record<string, string> = { sourceText, sourceLang, targetLang };
        if (excludeId) params['excludeId'] = excludeId;
        return this.http.get<{ data?: RecordConflictWarning[]; conflicts?: RecordConflictWarning[] }>(
            `${recordsUrl(this.wsId, '/conflicts')}`,
            { params },
        ).pipe(
            catchError(() => of({ data: [] })),
        );
    }

    /**
     * Resolve a cross-playbook conflict by merging, archiving, or scoping.
     */
    resolveCrossPlaybookConflict(body: {
        action: 'scope' | 'merge' | 'archive';
        primaryRecordId: string;
        secondaryRecordId: string;
    }): Observable<unknown> {
        return this.http.post(
            `${recordsUrl(this.wsId, '/conflicts/cross-playbook/resolve')}`,
            body,
        ).pipe(
            tap(() => this.invalidateCache()),
            catchError(error => this.handleError(error, 'Failed to resolve conflict')),
        );
    }

    // ========================================================================
    // TM HEALTH CHECK
    // DEPRECATED: Health Scan UI removed. These endpoints still exist for
    // internal use by Auto-Curation. Do not call from UI code.
    // ========================================================================

    /**
     * @deprecated Health Scan is now internal-only (called by Auto-Curation).
     * Get a cost/duration estimate before running a TM health check.
     */
    getHealthCheckEstimate(): Observable<HealthCheckEstimate> {
        return this.http.get<HealthCheckEstimate>(
            `${recordsUrl(this.wsId, '/health-check/estimate')}`,
        ).pipe(
            catchError(error => this.handleError(error, 'Failed to get health check estimate')),
        );
    }

    /**
     * @deprecated Health Scan is now internal-only (called by Auto-Curation).
     * Start a TM health check run. Returns a batchId used to poll for results.
     */
    runHealthCheck(): Observable<{ batchId: string }> {
        return this.http.post<{ batchId: string }>(
            `${recordsUrl(this.wsId, '/health-check')}`,
            {},
        ).pipe(
            catchError(error => this.handleError(error, 'Failed to start health check')),
        );
    }

    /**
     * @deprecated Health Scan is now internal-only (called by Auto-Curation).
     * Get the results of a completed health check batch.
     */
    getHealthCheckResults(batchId: string): Observable<HealthCheckResult[]> {
        return this.http.get<HealthCheckResult[]>(
            `${recordsUrl(this.wsId, `/health-check/${batchId}`)}`,
        ).pipe(
            catchError(error => this.handleError(error, 'Failed to load health check results')),
        );
    }

    // ========================================================================
    // HEALTH SCAN (4-Badge Assessment)
    // DEPRECATED: Health Scan UI removed. Kept for internal Auto-Curation use.
    // ========================================================================

    /**
     * @deprecated Health Scan is now internal-only (called by Auto-Curation).
     * Get cost/duration estimate for the unified health scan.
     * R13-C01: Backend returns { data: HealthScanEstimate } — unwrap the envelope.
     */
    getHealthScanEstimate(): Observable<HealthScanEstimate> {
        return this.http.get<{ data: HealthScanEstimate }>(
            `${recordsUrl(this.wsId, '/health-scan/estimate')}`,
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to get health scan estimate')),
        );
    }

    /**
     * @deprecated Health Scan is now internal-only (called by Auto-Curation).
     * Run a unified health scan (Tier 1 + Tier 2). Returns full results.
     * R13-C01: Backend returns { data: HealthScanResult } — unwrap the envelope.
     */
    runHealthScan(): Observable<HealthScanResult> {
        return this.http.post<{ data: HealthScanResult }>(
            `${recordsUrl(this.wsId, '/health-scan')}`,
            {},
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to run health scan')),
        );
    }

    // ========================================================================
    // RECORD JOB POLLING (BullMQ async jobs)
    // ========================================================================

    /**
     * Poll for a record job's status. Used after POST endpoints return 202 + jobId.
     * @param jobId - The BullMQ job ID returned by the enqueue endpoint
     * @returns Observable of job status with progress, result, or error
     */
    pollRecordJob<T = unknown>(jobId: string): Observable<{
        status: 'queued' | 'processing' | 'complete' | 'failed';
        progress?: { stage: string; percent: number; message: string; phase?: string };
        result?: T;
        error?: string;
    }> {
        return this.http.get<{ data: {
            status: 'queued' | 'processing' | 'complete' | 'failed';
            progress?: { stage: string; percent: number; message: string; phase?: string };
            result?: T;
            error?: string;
        } }>(
            recordsUrl(this.wsId, `/jobs/${jobId}`),
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to poll job status')),
        );
    }

    /**
     * Cancel a running or queued record job.
     * @param jobId - The BullMQ job ID to cancel
     */
    cancelRecordJob(jobId: string): Observable<{ cancelled: boolean; message: string }> {
        return this.http.delete<{ data: { cancelled: boolean; message: string } }>(
            recordsUrl(this.wsId, `/jobs/${jobId}`),
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to cancel job')),
        );
    }

    /**
     * Enqueue the full automated import pipeline (parse → quality → enrich → import).
     * One-shot: user selects file, everything runs automatically.
     * Returns jobId for polling progress via pollRecordJob().
     */
    enqueueImportFlow(file: File, options: {
        sourceLang?: string;
        targetLang?: string;
        scope: string;
        playbookKeys: string[];
        updateExisting: boolean;
    }): Observable<{ jobId: string }> {
        const formData = new FormData();
        formData.append('file', file);
        if (options.sourceLang) formData.append('sourceLang', options.sourceLang);
        if (options.targetLang) formData.append('targetLang', options.targetLang);
        formData.append('scope', options.scope);
        formData.append('playbookKeys', JSON.stringify(options.playbookKeys));
        formData.append('updateExisting', String(options.updateExisting));

        return this.http.post<{ data: { jobId: string } }>(
            recordsUrl(this.wsId, '/import-flow'),
            formData,
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to start import')),
        );
    }

    /**
     * Enqueue a record import and poll until complete.
     * Replaces the old synchronous bulkImport() for backend-connected mode.
     */
    enqueueImport(body: {
        rows: Array<{ sourceText: string; targetText: string; reason?: string }>;
        sourceLang: string;
        targetLang: string;
        scope: string;
        playbookKeys: string[];
        updateExisting: boolean;
    }): Observable<{ jobId: string }> {
        return this.http.post<{ data: { jobId: string } }>(
            recordsUrl(this.wsId, '/import'),
            body,
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to queue import')),
        );
    }

    /**
     * Enqueue a staged import and get jobId for polling.
     */
    enqueueImportStaged(body: {
        importId: string;
        sourceLang: string;
        targetLang: string;
        scope: string;
        playbookKeys: string[];
        updateExisting: boolean;
        enrichmentOverrides?: Record<string, unknown>;
        qualityDecisions?: { excludeKeys?: string[]; disableKeys?: string[] };
    }): Observable<{ jobId: string }> {
        return this.http.post<{ data: { jobId: string } }>(
            recordsUrl(this.wsId, '/import-staged'),
            body,
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to queue staged import')),
        );
    }

    /**
     * Enqueue AI enrichment and get jobId for polling.
     */
    enqueueEnrich(body: {
        sourceLang: string;
        targetLang: string;
        groups: unknown[];
        ungroupedTerms: unknown[];
        playbookSummary?: string;
    }): Observable<{ jobId: string }> {
        return this.http.post<{ data: { jobId: string } }>(
            recordsUrl(this.wsId, '/enrich'),
            body,
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to queue enrichment')),
        );
    }

    /**
     * Enqueue quality check and get jobId for polling.
     */
    enqueueQualityCheck(body: {
        importId: string;
        playbookSummary?: string;
    }): Observable<{ jobId: string }> {
        return this.http.post<{ data: { jobId: string } }>(
            recordsUrl(this.wsId, '/quality-check'),
            body,
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to queue quality check')),
        );
    }

    /**
     * Enqueue auto-curation pipeline and get jobId for polling.
     */
    enqueueAutoCuration(config?: Record<string, unknown>): Observable<{ jobId: string }> {
        return this.http.post<{ data: { jobId: string } }>(
            recordsUrl(this.wsId, '/auto-curation'),
            config ? { config } : {},
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to queue auto-curation')),
        );
    }

    /**
     * List recent record jobs (imports, curation, health) for this workspace.
     */
    listRecordJobs(limit = 10): Observable<{
        data: Array<{
            jobId: string;
            name: string;
            status: string;
            createdAt: string;
            finishedAt: string | null;
            progress: Record<string, unknown> | null;
            result: unknown;
        }>;
        total: number;
    }> {
        return this.http.get<{
            data: Array<{
                jobId: string;
                name: string;
                status: string;
                createdAt: string;
                finishedAt: string | null;
                progress: Record<string, unknown> | null;
                result: unknown;
            }>;
            total: number;
        }>(
            recordsUrl(this.wsId, `/jobs?limit=${limit}`),
        ).pipe(
            catchError(error => this.handleError(error, 'Failed to load job history')),
        );
    }

    /**
     * Get post-import diff report showing created/updated records for a batch.
     */
    getImportDiff(batchId: string): Observable<{
        batchId: string;
        importMeta: unknown;
        created: Array<{ recordId: string; sourceText: string; targetText: string; granularity: string }>;
        createdCount: number;
        updated: Array<{ recordId: string; sourceText: string; oldTarget: string; newTarget: string }>;
        updatedCount: number;
    }> {
        return this.http.get<{ data: any }>(
            recordsUrl(this.wsId, `/imports/${batchId}`),
        ).pipe(
            map(res => res.data),
            catchError(error => this.handleError(error, 'Failed to load import details')),
        );
    }

    /**
     * Check if auto-curation is currently running for this workspace.
     */
    getCurationStatus(): Observable<{
        running: boolean;
        jobId?: string;
        progress?: { stage?: string; percent?: number; message?: string };
        lastCompletedAt?: string;
    }> {
        return this.http.get<{ data: {
            running: boolean;
            jobId?: string;
            progress?: { stage?: string; percent?: number; message?: string };
            lastCompletedAt?: string;
        } }>(
            recordsUrl(this.wsId, '/auto-curation/status'),
        ).pipe(
            map(res => res.data),
            catchError(() => of({ running: false })),
        );
    }

    // ========================================================================
    // ERROR HANDLING
    // ========================================================================

    /**
     * Centralized error handler
     *
     * Maps HTTP errors to user-friendly messages and updates error signal.
     *
     * @param error - HttpErrorResponse from failed request
     * @param defaultMessage - Fallback message if specific error not found
     * @returns Observable that throws the error
     */
    private handleError(error: HttpErrorResponse, defaultMessage: string): Observable<never> {
        this.loading.set(false);

        let message = defaultMessage;

        // Map common HTTP errors to user-friendly messages
        if (error.status === 0) {
            message = 'Network error. Please check your connection.';
        } else if (error.status === 401) {
            message = 'Session expired. Please log in again.';
        } else if (error.status === 403) {
            message = 'You do not have permission to perform this action.';
        } else if (error.status === 404) {
            message = 'The requested resource was not found.';
        } else if (error.status === 409) {
            message = 'A conflict occurred. The item may already exist.';
        } else if (error.status === 422) {
            // Validation error - use server message if available
            message = error.error?.message || 'Invalid data provided.';
        } else if (error.status >= 500) {
            message = 'Server error. Please try again later.';
        }

        this.error.set(message);

        // Log full error for debugging
        console.error('API Error:', {
            status: error.status,
            message: error.message,
            url: error.url,
            body: error.error
        });

        // Preserve HTTP status on the error so callers can check err.status (e.g. 409 optimistic lock)
        const apiError = new Error(message) as Error & { status: number };
        apiError.status = error.status;
        return throwError(() => apiError);
    }

    // ========================================================================
    // SUGGESTIONS
    // ========================================================================

    /** Get pending suggestion count. */
    getSuggestionCount(): Observable<number> {
        return this.http.get<{ data: { count: number } }>(`/v1/workspaces/${this.wsId}/suggestions/count`).pipe(
            map(res => res.data?.count ?? 0),
            catchError(() => of(0)),
        );
    }

    /** Get pending suggestions list. */
    getSuggestions(limit = 50): Observable<RecordSuggestion[]> {
        return this.http.get<{ data: RecordSuggestion[] }>(`/v1/workspaces/${this.wsId}/suggestions`, {
            params: { limit: String(limit) },
        }).pipe(
            map(res => res.data ?? []),
            catchError(() => of([] as RecordSuggestion[])),
        );
    }

    /** Accept a suggestion — creates a record from it. */
    acceptSuggestion(suggestionId: string, body: Record<string, unknown>): Observable<unknown> {
        return this.http.post(`/v1/workspaces/${this.wsId}/suggestions/${suggestionId}/accept`, body).pipe(
            catchError(error => this.handleError(error, 'Failed to accept suggestion')),
        );
    }

    /** Dismiss a suggestion. */
    dismissSuggestion(suggestionId: string): Observable<unknown> {
        return this.http.post(`/v1/workspaces/${this.wsId}/suggestions/${suggestionId}/dismiss`, {}).pipe(
            catchError(error => this.handleError(error, 'Failed to dismiss suggestion')),
        );
    }

    /** Manually trigger suggestion generation. */
    generateSuggestions(): Observable<unknown> {
        return this.http.post(`/v1/workspaces/${this.wsId}/suggestions/generate`, {}).pipe(
            catchError(error => this.handleError(error, 'Failed to generate suggestions')),
        );
    }

    // ========================================================================
    // ========================================================================
    // CONCEPT-GROUPED VIEW
    // ========================================================================

    listConceptGroups(params: {
        granularity?: string;
        sourceLang?: string;
        targetLang?: string;
        search?: string;
        healthTier?: string;
        limit?: number;
        offset?: number;
    } = {}): Observable<{ data: RecordConceptGroup[]; total: number }> {
        const wsId = this.wsId;
        let httpParams = new HttpParams();
        if (params.granularity) httpParams = httpParams.set('granularity', params.granularity);
        if (params.sourceLang) httpParams = httpParams.set('sourceLang', params.sourceLang);
        if (params.targetLang) httpParams = httpParams.set('targetLang', params.targetLang);
        if (params.search) httpParams = httpParams.set('search', params.search);
        if (params.healthTier) httpParams = httpParams.set('healthTier', params.healthTier);
        if (params.limit != null) httpParams = httpParams.set('limit', String(params.limit));
        if (params.offset != null) httpParams = httpParams.set('offset', String(params.offset));

        return this.http.get<{ data: RecordConceptGroup[]; total: number }>(
            recordsUrl(wsId, '/concepts'), { params: httpParams }
        );
    }

    getConceptVariants(conceptKey: string, filters?: {
        granularity?: string;
        sourceLang?: string;
        targetLang?: string;
    }): Observable<{ data: TranslationRecord[] }> {
        const wsId = this.wsId;
        let httpParams = new HttpParams();
        if (filters?.granularity) httpParams = httpParams.set('granularity', filters.granularity);
        if (filters?.sourceLang) httpParams = httpParams.set('sourceLang', filters.sourceLang);
        if (filters?.targetLang) httpParams = httpParams.set('targetLang', filters.targetLang);

        return this.http.get<{ data: TranslationRecord[] }>(
            recordsUrl(wsId, `/concepts/${encodeURIComponent(conceptKey)}/variants`),
            { params: httpParams }
        );
    }

    getConceptPivots(conceptKey: string): Observable<{ data: PivotChain[] }> {
        const wsId = this.wsId;
        return this.http.get<{ data: PivotChain[] }>(
            recordsUrl(wsId, `/concepts/${encodeURIComponent(conceptKey)}/pivots`)
        );
    }

    // UTILITIES
    // ========================================================================

    /**
     * Convert base64 string to Blob for file upload
     */
    private base64ToBlob(base64: string, mimeType: string): Blob {
        try {
            const byteCharacters = atob(base64);
            const byteNumbers = new Array(byteCharacters.length);

            for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
            }

            const byteArray = new Uint8Array(byteNumbers);
            return new Blob([byteArray], { type: mimeType });
        } catch {
            return new Blob([], { type: mimeType });
        }
    }

    // ========================================================================
    // AUDIT EVENTS
    // ========================================================================

    /**
     * Fetch workspace-level record audit events with optional filters.
     * Backend: GET /workspaces/:wsId/records/events
     */
    getRecordEvents(
        filters?: {
            recordId?: string;
            eventType?: string;
            actorUserId?: string;
            dateFrom?: string;
            dateTo?: string;
            search?: string;
        },
        page = 1,
        limit = 50,
    ): Observable<{ data: RecordEvent[]; total: number; page: number; limit: number }> {
        let params = new HttpParams()
            .set('page', String(page))
            .set('limit', String(limit));

        if (filters?.recordId) params = params.set('recordId', filters.recordId);
        if (filters?.eventType) params = params.set('eventType', filters.eventType);
        if (filters?.actorUserId) params = params.set('actorUserId', filters.actorUserId);
        if (filters?.dateFrom) params = params.set('dateFrom', filters.dateFrom);
        if (filters?.dateTo) params = params.set('dateTo', filters.dateTo);
        if (filters?.search) params = params.set('search', filters.search);

        return this.http.get<{ data: ApiRecordEvent[]; total: number; page: number; limit: number }>(
            recordsUrl(this.wsId, '/events'),
            { params },
        ).pipe(
            map(res => ({
                ...res,
                data: res.data.map(mapApiEventToRecordEvent),
            })),
            catchError(err => {
                this.error.set(err instanceof HttpErrorResponse ? err.message : 'Failed to load events');
                return throwError(() => err);
            }),
        );
    }

    /**
     * Fetch event history for a single record.
     * Backend: GET /workspaces/:wsId/records/:id/history
     */
    getRecordHistory(recordId: string): Observable<RecordEvent[]> {
        return this.http.get<{ data: ApiRecordEvent[] }>(
            recordsUrl(this.wsId, `/${encodeURIComponent(recordId)}/history`),
        ).pipe(
            map(res => res.data.map(mapApiEventToRecordEvent)),
            catchError(err => {
                this.error.set(err instanceof HttpErrorResponse ? err.message : 'Failed to load history');
                return throwError(() => err);
            }),
        );
    }
}

/** Backend record_event row shape (camelCase from API). */
interface ApiRecordEvent {
    id: string;
    recordId: string;
    workspaceId: string;
    eventType: string;
    actorUserId: string;
    actorName?: string | null;
    occurredAt: string;
    beforeJson?: string | null;
    afterJson?: string | null;
    translationId?: string | null;
    batchId?: string | null;
    changeDescription?: string | null;
}

/** Map backend API shape to frontend RecordEvent model. */
function mapApiEventToRecordEvent(raw: ApiRecordEvent): RecordEvent {
    let before: RecordEvent['before'];
    let after: RecordEvent['after'];
    try { if (raw.beforeJson) before = JSON.parse(raw.beforeJson); } catch { /* ignore */ }
    try { if (raw.afterJson) after = JSON.parse(raw.afterJson); } catch { /* ignore */ }

    return {
        id: raw.id,
        recordId: raw.recordId,
        workspaceId: raw.workspaceId,
        type: raw.eventType as RecordEventType,
        actorUserId: raw.actorUserId,
        actorName: raw.actorName ?? undefined,
        occurredAt: raw.occurredAt,
        before,
        after,
        translationId: raw.translationId ?? undefined,
        batchId: raw.batchId ?? undefined,
        changeDescription: raw.changeDescription ?? undefined,
    };
}

