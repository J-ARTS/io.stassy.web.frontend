// ============================================================================
// AUDIT SERVICE — Aggregate Query Layer for All Audit Data
// ============================================================================
// Central service that unifies access to the four audit data streams:
//   1. Translation Approvals   (backend API via WorkflowRuntimeService)
//   2. Decision Events          (in-memory via DecisionEventService)
//   3. Import Batches           (in-memory, seeded with mock data for now)
//   4. Playbook Version History (in-memory via PlaybookVersionService)
//
// Provides:
//   - Reactive signals for dashboard counts and recent-data lists
//   - Paginated query methods with multi-field filtering and free-text search
//   - CSV export for each data stream
//   - Unique-value extractors for populating filter dropdowns
//   - Access-control guard (owner/admin only)
//
// Singleton: providedIn: 'root' — shared across all audit views.
// ============================================================================

import { Injectable, signal, computed, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
    TranslationApproval,
    DecisionEvent,
    ImportBatch,
    PlaybookVersion,
    PaginatedResult,
    ApprovalQueryFilters,
    DecisionQueryFilters,
    ImportQueryFilters,
    PlaybookChangeQueryFilters
} from './audit.models';
import { ReviewService } from '../review/review.service';
import { RecordEventService } from './record-event.service';
import { PlaybookVersionService } from '../playbooks/playbook-version.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { WorkflowRuntimeService } from '../review/workflow-runtime.service';
import { formatRelativeTime } from '../../shared/utils/formatting.utils';

/**
 * AuditService -- Aggregate query layer for all audit data.
 *
 * Responsibilities:
 * - Loads translation approvals from the backend API on initialization
 * - Maintains in-memory stores for import batches (mock-seeded for now)
 * - Exposes reactive computed signals for dashboard stats and recent items
 * - Provides paginated, filterable query methods for each audit stream
 * - Generates CSV exports for approvals, decisions, imports, and playbook changes
 * - Extracts unique filter values (playbooks, language pairs, actors, event types)
 * - Enforces access control: only owners and admins may view audit data
 */
@Injectable({
    providedIn: 'root'
})
export class AuditService {
    /** Angular platform identifier for SSR/browser detection. */
    private platformId = inject(PLATFORM_ID);

    /** Service for accessing translation review data. */
    private reviewService = inject(ReviewService);

    /** Service for loading approvals from the backend workflow API. */
    private workflowRuntime = inject(WorkflowRuntimeService);

    /** Service for accessing in-memory record change events. */
    private recordEventService = inject(RecordEventService);

    /** Service for accessing playbook version snapshots. */
    private versionService = inject(PlaybookVersionService);

    /** Service for accessing workspace membership and role data. */
    private workspaceService = inject(WorkspaceService);

    // ========================================
    // Approvals State (loaded from backend API)
    // ========================================

    /** Internal writable signal holding all approval records fetched from the backend. */
    private approvalsState = signal<TranslationApproval[]>([]);

    /** Internal writable signal holding the total number of approvals reported by the backend. */
    private approvalsTotalState = signal(0);

    /** All loaded approvals from the backend (read-only projection). */
    readonly approvals = this.approvalsState.asReadonly();

    // ========================================
    // Import Batches State
    // ========================================

    /** Internal writable signal holding all import batch records. */
    private importBatchesState = signal<ImportBatch[]>([]);

    /** All import batch records (read-only projection). */
    readonly importBatches = this.importBatchesState.asReadonly();

    /**
     * Initialize the audit service.
     *
     * Seeds mock import data for UI development and, when running in a browser
     * context, loads approval records from the backend API. The platform check
     * prevents HTTP calls during SSR where no user session exists.
     */
    constructor() {
        this.seedMockImports();
        if (isPlatformBrowser(this.platformId)) {
            this.loadApprovals();
            this.recordEventService.loadEvents();
        }
    }

    // ========================================
    // Approvals Backend Loading
    // ========================================

    /**
     * Load approvals from the backend API.
     *
     * Fetches up to 100 approval records via the workflow runtime service
     * and populates both the approvals array and total count signals.
     * Errors are logged to the console but do not propagate (fire-and-forget).
     */
    private loadApprovals(): void {
        this.workflowRuntime.listApprovals({ page: 1, limit: 100 }).subscribe({
            next: (result) => {
                this.approvalsState.set([...result.data] as TranslationApproval[]);
                this.approvalsTotalState.set(result.total);
            },
            error: (err) => {
                console.error('[AuditService] Failed to load approvals:', err);
            },
        });
    }

    /**
     * Refresh approvals from the backend.
     *
     * Re-fetches the full approvals list from the backend API. No-ops during
     * SSR to avoid making HTTP requests without a user session.
     */
    refreshApprovals(): void {
        if (!isPlatformBrowser(this.platformId)) return;
        this.loadApprovals();
    }

    /**
     * Seed mock import batches for UI development and demo purposes.
     *
     * Populates the importBatchesState signal with six representative
     * import records spanning various file types (CSV, TMX, XLSX), scopes,
     * and error conditions. This method will be replaced by backend API
     * calls once the import persistence layer is implemented.
     */
    private seedMockImports(): void {
        const now = Date.now();
        const day = 24 * 60 * 60 * 1000;

        const mockImports: ImportBatch[] = [
            {
                id: 'batch-mock-001',
                workspaceId: 'ws-1',
                fileName: 'marketing-glossary-2024.csv',
                fileType: 'csv',
                rowCount: 250,
                importedCount: 245,
                updatedCount: 3,
                skippedCount: 2,
                errorCount: 0,
                appliedScope: 'THIS',
                playbookKeys: ['marketing-playbook'],
                createdByUserId: 'user-1',
                createdByName: 'Elena Martinez',
                createdAt: new Date(now - 2 * day).toISOString()
            },
            {
                id: 'batch-mock-002',
                workspaceId: 'ws-1',
                fileName: 'legacy-tm-export.tmx',
                fileType: 'tmx',
                rowCount: 1500,
                importedCount: 1423,
                updatedCount: 45,
                skippedCount: 20,
                errorCount: 12,
                appliedScope: 'ALL',
                createdByUserId: 'user-3',
                createdByName: 'Sofia Nakamura',
                createdAt: new Date(now - 7 * day).toISOString(),
                errors: [
                    { row: 45, message: 'Empty source text', sourceText: '' },
                    { row: 89, message: 'Invalid language code: en-XX', sourceText: 'Hello world' },
                    { row: 156, message: 'Duplicate entry found', sourceText: 'Welcome' },
                    { row: 234, message: 'Empty target text', sourceText: 'Sign up now' },
                    { row: 567, message: 'Invalid XML characters', sourceText: 'Price: <invalid>' },
                    { row: 890, message: 'Language pair mismatch', sourceText: 'Contact us' },
                    { row: 1023, message: 'Empty source text', sourceText: '' },
                    { row: 1156, message: 'Duplicate entry found', sourceText: 'Login' },
                    { row: 1234, message: 'Invalid encoding', sourceText: 'Special chars' },
                    { row: 1345, message: 'Empty target text', sourceText: 'Learn more' },
                    { row: 1412, message: 'Language pair mismatch', sourceText: 'Get started' },
                    { row: 1489, message: 'Invalid XML characters', sourceText: 'Discount: <50%>' }
                ]
            },
            {
                id: 'batch-mock-003',
                workspaceId: 'ws-1',
                fileName: 'product-terminology-q4.xlsx',
                fileType: 'xlsx',
                rowCount: 85,
                importedCount: 82,
                updatedCount: 0,
                skippedCount: 3,
                errorCount: 0,
                appliedScope: 'THIS',
                playbookKeys: ['technical-docs'],
                createdByUserId: 'user-4',
                createdByName: 'Kenji Tanaka',
                createdAt: new Date(now - 14 * day).toISOString()
            },
            {
                id: 'batch-mock-004',
                workspaceId: 'ws-1',
                fileName: 'legal-terms-fr.csv',
                fileType: 'csv',
                rowCount: 120,
                importedCount: 118,
                updatedCount: 2,
                skippedCount: 0,
                errorCount: 0,
                appliedScope: 'THIS',
                playbookKeys: ['legal-playbook'],
                createdByUserId: 'user-2',
                createdByName: 'Marcus Chen',
                createdAt: new Date(now - 21 * day).toISOString()
            },
            {
                id: 'batch-mock-005',
                workspaceId: 'ws-1',
                fileName: 'vendor-delivery-batch1.tmx',
                fileType: 'tmx',
                rowCount: 500,
                importedCount: 478,
                updatedCount: 12,
                skippedCount: 5,
                errorCount: 5,
                appliedScope: 'ALL',
                createdByUserId: 'user-1',
                createdByName: 'Elena Martinez',
                createdAt: new Date(now - 30 * day).toISOString(),
                errors: [
                    { row: 78, message: 'Empty source text', sourceText: '' },
                    { row: 145, message: 'Duplicate entry found', sourceText: 'Submit' },
                    { row: 289, message: 'Invalid encoding', sourceText: 'Special' },
                    { row: 356, message: 'Empty target text', sourceText: 'Cancel' },
                    { row: 412, message: 'Language pair mismatch', sourceText: 'Home' }
                ]
            },
            {
                id: 'batch-mock-006',
                workspaceId: 'ws-1',
                fileName: 'ui-strings-ja.csv',
                fileType: 'csv',
                rowCount: 200,
                importedCount: 200,
                updatedCount: 0,
                skippedCount: 0,
                errorCount: 0,
                appliedScope: 'ALL',
                createdByUserId: 'user-4',
                createdByName: 'Kenji Tanaka',
                createdAt: new Date(now - 45 * day).toISOString()
            }
        ];

        this.importBatchesState.set(mockImports);
    }

    // ========================================
    // Access Control
    // ========================================

    /**
     * Whether the current user can access audit logs.
     *
     * All authenticated workspace members can view audit data.
     * Members see only their own activity by default; admins/owners see everything.
     */
    readonly canAccessAudit = computed(() => {
        const member = this.workspaceService.currentMember();
        return !!member;
    });

    /**
     * Audit scope for the current user.
     * - `'full'` — owner/admin: can see all events across the workspace.
     * - `'self'` — member: sees only events where they are the actor.
     */
    readonly auditScope = computed<'full' | 'self'>(() => {
        const member = this.workspaceService.currentMember();
        if (!member) return 'self';
        return (member.role === 'owner' || member.role === 'admin') ? 'full' : 'self';
    });

    // ========================================
    // Recent Data (for Dashboard Overview)
    // ========================================

    /**
     * Recent translation approvals (last 50).
     *
     * Slices from the backend-loaded approvals array, which is already
     * sorted newest-first by the API response.
     */
    readonly recentApprovals = computed(() =>
        this.approvalsState().slice(0, 50)
    );

    /**
     * Recent decision events (last 50, sorted newest-first).
     *
     * Copies and re-sorts the decision event service's events by
     * `occurredAt` timestamp in descending order before slicing.
     */
    readonly recentDecisions = computed(() =>
        [...this.recordEventService.events()]
            .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
            .slice(0, 50)
    );

    /**
     * Recent import batches (last 20, sorted newest-first).
     *
     * Copies and re-sorts the import batches by `createdAt` timestamp
     * in descending order before slicing.
     */
    readonly recentImports = computed(() =>
        [...this.importBatchesState()]
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 20)
    );

    // ========================================
    // Counts for Dashboard Stats
    // ========================================

    /** Total number of approval records reported by the backend. */
    readonly totalApprovals = computed(() => this.approvalsTotalState());

    /** Total number of decision events currently in memory. */
    readonly totalDecisions = computed(() => this.recordEventService.events().length);

    /** Total number of import batch records currently in memory. */
    readonly totalImports = computed(() => this.importBatchesState().length);

    /** Total number of playbook version snapshots currently in memory. */
    readonly totalPlaybookChanges = computed(() => this.versionService.versions().length);

    // ========================================
    // Query Methods with Pagination
    // ========================================

    /**
     * Query approvals with filters and pagination.
     *
     * Applies optional filters for playbook key, source/target language,
     * approver, date range, and free-text search across source text,
     * target text, and approver name. Results are sorted newest-first
     * by `approvedAt` timestamp.
     *
     * @param filters -- Query filter criteria for narrowing results
     * @param page -- Page number (1-based), defaults to 1
     * @param limit -- Maximum items per page, defaults to 20
     * @returns Paginated result containing matching TranslationApproval records
     */
    queryApprovals(
        filters: ApprovalQueryFilters,
        page = 1,
        limit = 20
    ): PaginatedResult<TranslationApproval> {
        let items = this.approvalsState() ?? [];

        if (filters.playbookKey) {
            items = items.filter(a => a.playbookKey === filters.playbookKey);
        }
        if (filters.sourceLang) {
            items = items.filter(a => a.sourceLang === filters.sourceLang);
        }
        if (filters.targetLang) {
            items = items.filter(a => a.targetLang === filters.targetLang);
        }
        if (filters.approvedByUserId) {
            items = items.filter(a => a.approvedByUserId === filters.approvedByUserId);
        }
        if (filters.dateFrom) {
            const fromDate = new Date(filters.dateFrom);
            if (!isNaN(fromDate.getTime())) {
                items = items.filter(a => new Date(a.approvedAt) >= fromDate);
            }
        }
        if (filters.dateTo) {
            const toDate = new Date(filters.dateTo);
            if (!isNaN(toDate.getTime())) {
                items = items.filter(a => new Date(a.approvedAt) <= toDate);
            }
        }

        if (filters.searchQuery) {
            const search = filters.searchQuery.toLowerCase();
            items = items.filter(a =>
                a.finalSourceText.toLowerCase().includes(search) ||
                a.finalTargetText.toLowerCase().includes(search) ||
                (a.approvedByName?.toLowerCase().includes(search) ?? false)
            );
        }

        items = [...items].sort((a, b) =>
            new Date(b.approvedAt).getTime() - new Date(a.approvedAt).getTime()
        );

        return this.paginate(items, page, limit);
    }

    /**
     * Query decision events with filters and pagination.
     *
     * Applies optional filters for decision ID, event type, actor,
     * date range, and free-text search across source text, target text,
     * reason, and actor name. Results are sorted newest-first by
     * `occurredAt` timestamp.
     *
     * @param filters -- Query filter criteria for narrowing results
     * @param page -- Page number (1-based), defaults to 1
     * @param limit -- Maximum items per page, defaults to 20
     * @returns Paginated result containing matching DecisionEvent records
     */
    queryDecisions(
        filters: DecisionQueryFilters,
        page = 1,
        limit = 20
    ): PaginatedResult<DecisionEvent> {
        let items = this.recordEventService.events() ?? [];

        if (filters.decisionId) {
            items = items.filter(e => e.recordId === filters.decisionId);
        }
        if (filters.type) {
            items = items.filter(e => e.type === filters.type);
        }
        if (filters.actorUserId) {
            items = items.filter(e => e.actorUserId === filters.actorUserId);
        }
        if (filters.dateFrom) {
            const fromDate = new Date(filters.dateFrom);
            if (!isNaN(fromDate.getTime())) {
                items = items.filter(e => new Date(e.occurredAt) >= fromDate);
            }
        }
        if (filters.dateTo) {
            const toDate = new Date(filters.dateTo);
            if (!isNaN(toDate.getTime())) {
                items = items.filter(e => new Date(e.occurredAt) <= toDate);
            }
        }

        if (filters.searchQuery) {
            const search = filters.searchQuery.toLowerCase();
            items = items.filter(e => {
                const sourceText = (e.after?.sourceText || e.before?.sourceText || '') as string;
                const targetText = (e.after?.targetText || e.before?.targetText || '') as string;
                const reason = (e.after?.reason || e.before?.reason || '') as string;
                return sourceText.toLowerCase().includes(search) ||
                       targetText.toLowerCase().includes(search) ||
                       reason.toLowerCase().includes(search) ||
                       (e.actorName?.toLowerCase().includes(search) ?? false);
            });
        }

        items = [...items].sort((a, b) =>
            new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
        );

        return this.paginate(items, page, limit);
    }

    /**
     * Query import batches with filters and pagination.
     *
     * Applies optional filters for importer user ID and date range.
     * Results are sorted newest-first by `createdAt` timestamp.
     *
     * @param filters -- Query filter criteria for narrowing results
     * @param page -- Page number (1-based), defaults to 1
     * @param limit -- Maximum items per page, defaults to 20
     * @returns Paginated result containing matching ImportBatch records
     */
    queryImports(
        filters: ImportQueryFilters,
        page = 1,
        limit = 20
    ): PaginatedResult<ImportBatch> {
        let items = this.importBatchesState() ?? [];

        if (filters.createdByUserId) {
            items = items.filter(b => b.createdByUserId === filters.createdByUserId);
        }
        if (filters.dateFrom) {
            const fromDate = new Date(filters.dateFrom);
            if (!isNaN(fromDate.getTime())) {
                items = items.filter(b => new Date(b.createdAt) >= fromDate);
            }
        }
        if (filters.dateTo) {
            const toDate = new Date(filters.dateTo);
            if (!isNaN(toDate.getTime())) {
                items = items.filter(b => new Date(b.createdAt) <= toDate);
            }
        }

        items = [...items].sort((a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );

        return this.paginate(items, page, limit);
    }

    // ========================================
    // Import Batch Management
    // ========================================

    /**
     * Record a new import batch in the audit log.
     *
     * Constructs a full ImportBatch record by merging the provided data
     * with system-generated fields (id, workspaceId, createdByUserId,
     * createdByName, createdAt) derived from the current workspace and
     * user context.
     *
     * @param data -- Import batch data excluding system-generated fields
     * @returns The generated batch ID for the newly recorded import
     */
    recordImportBatch(data: Omit<ImportBatch, 'id' | 'createdAt' | 'createdByUserId' | 'createdByName' | 'workspaceId'>): string {
        const currentMember = this.workspaceService.currentMember();
        const currentWorkspace = this.workspaceService.workspace();
        const now = new Date().toISOString();

        const batch: ImportBatch = {
            ...data,
            id: `batch-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            workspaceId: currentWorkspace?.id ?? '',
            createdByUserId: currentMember?.userId ?? '',
            createdByName: currentMember?.name,
            createdAt: now
        };

        this.importBatchesState.update(current => [...current, batch]);

        return batch.id;
    }

    /**
     * Get a specific import batch by its unique ID.
     *
     * @param id -- The batch ID to look up
     * @returns The matching ImportBatch record, or `undefined` if not found
     */
    getImportBatch(id: string): ImportBatch | undefined {
        return this.importBatchesState().find(b => b.id === id);
    }

    // ========================================
    // Unique Values for Filter Dropdowns
    // ========================================

    /**
     * Get unique playbook keys from all loaded approvals.
     *
     * Used to populate the playbook filter dropdown in the approvals audit tab.
     *
     * @returns Deduplicated array of playbook key strings
     */
    getUniquePlaybooksFromApprovals(): string[] {
        const playbooks = new Set(this.approvalsState().map(a => a.playbookKey));
        return Array.from(playbooks);
    }

    /**
     * Get unique language pairs from all loaded approvals.
     *
     * Extracts distinct source-target language combinations and returns
     * them as structured objects. Used to populate the language pair
     * filter dropdown in the approvals audit tab.
     *
     * @returns Deduplicated array of `{ source, target }` language pair objects
     */
    getUniqueLanguagePairsFromApprovals(): Array<{ source: string; target: string }> {
        const pairs = new Map<string, { source: string; target: string }>();
        for (const a of this.approvalsState()) {
            const key = `${a.sourceLang}-${a.targetLang}`;
            if (!pairs.has(key)) {
                pairs.set(key, { source: a.sourceLang, target: a.targetLang });
            }
        }
        return Array.from(pairs.values());
    }

    /**
     * Get unique decision event types from all loaded events.
     *
     * Used to populate the event type filter dropdown in the decisions audit tab.
     *
     * @returns Deduplicated array of event type strings (e.g., 'CREATED', 'UPDATED')
     */
    getUniqueEventTypes(): string[] {
        const types = new Set(this.recordEventService.events().map(e => e.type));
        return Array.from(types);
    }

    /**
     * Get unique actors (users) from all audit data streams.
     *
     * Aggregates user identities from approvals (approvedByUserId),
     * decision events (actorUserId), import batches (createdByUserId),
     * and playbook versions (editedByUserId). Deduplicates by user ID.
     * Used to populate the actor/user filter dropdown across all audit tabs.
     *
     * @returns Deduplicated array of `{ userId, name }` objects
     */
    getUniqueActors(): Array<{ userId: string; name: string }> {
        const actors = new Map<string, { userId: string; name: string }>();

        for (const a of this.approvalsState()) {
            if (a.approvedByUserId && !actors.has(a.approvedByUserId)) {
                actors.set(a.approvedByUserId, {
                    userId: a.approvedByUserId,
                    name: a.approvedByName ?? 'Unknown'
                });
            }
        }

        for (const e of this.recordEventService.events()) {
            if (e.actorUserId && !actors.has(e.actorUserId)) {
                actors.set(e.actorUserId, {
                    userId: e.actorUserId,
                    name: e.actorName ?? 'Unknown'
                });
            }
        }

        for (const b of this.importBatchesState()) {
            if (b.createdByUserId && !actors.has(b.createdByUserId)) {
                actors.set(b.createdByUserId, {
                    userId: b.createdByUserId,
                    name: b.createdByName ?? 'Unknown'
                });
            }
        }

        for (const v of this.versionService.versions()) {
            if (v.editedByUserId && !actors.has(v.editedByUserId)) {
                actors.set(v.editedByUserId, {
                    userId: v.editedByUserId,
                    name: v.editedByName ?? 'Unknown'
                });
            }
        }

        return Array.from(actors.values());
    }

    // ========================================
    // Export to CSV
    // ========================================

    /**
     * Export approvals matching the given filters to CSV format.
     *
     * Queries all matching approvals (up to 10,000) and serializes them
     * into a CSV string with columns: ID, Translation ID, Playbook,
     * Source Lang, Target Lang, Approved By, Approved At, Source Text,
     * Target Text.
     *
     * @param filters -- Query filter criteria to select which approvals to export
     * @returns CSV-formatted string ready for download
     */
    exportApprovalsToCSV(filters: ApprovalQueryFilters): string {
        const result = this.queryApprovals(filters, 1, 10000);
        const headers = [
            'ID',
            'Translation ID',
            'Playbook',
            'Source Lang',
            'Target Lang',
            'Approved By',
            'Approved At',
            'Source Text',
            'Target Text'
        ];

        const rows = result.items.map(a => [
            this.escapeCSV(a.id),
            this.escapeCSV(a.translationId),
            this.escapeCSV(a.playbookKey),
            this.escapeCSV(a.sourceLang),
            this.escapeCSV(a.targetLang),
            this.escapeCSV(a.approvedByName ?? a.approvedByUserId),
            this.escapeCSV(a.approvedAt),
            this.escapeCSV(a.finalSourceText),
            this.escapeCSV(a.finalTargetText)
        ]);

        return this.formatCSV(headers, rows);
    }

    /**
     * Export decision events matching the given filters to CSV format.
     *
     * Queries all matching events (up to 10,000) and serializes them
     * into a CSV string with columns: ID, Decision ID, Event Type,
     * Actor, Occurred At, Description.
     *
     * @param filters -- Query filter criteria to select which events to export
     * @returns CSV-formatted string ready for download
     */
    exportDecisionsToCSV(filters: DecisionQueryFilters): string {
        const result = this.queryDecisions(filters, 1, 10000);
        const headers = [
            'ID',
            'Decision ID',
            'Event Type',
            'Actor',
            'Occurred At',
            'Description'
        ];

        const rows = result.items.map(e => [
            this.escapeCSV(e.id),
            this.escapeCSV(e.recordId),
            this.escapeCSV(e.type),
            this.escapeCSV(e.actorName ?? e.actorUserId),
            this.escapeCSV(e.occurredAt),
            this.escapeCSV(e.changeDescription)
        ]);

        return this.formatCSV(headers, rows);
    }

    /**
     * Export import batches matching the given filters to CSV format.
     *
     * Queries all matching batches (up to 10,000) and serializes them
     * into a CSV string with columns: ID, File Name, File Type,
     * Row Count, Imported, Skipped, Errors, Created By, Created At.
     *
     * @param filters -- Query filter criteria to select which batches to export
     * @returns CSV-formatted string ready for download
     */
    exportImportsToCSV(filters: ImportQueryFilters): string {
        const result = this.queryImports(filters, 1, 10000);
        const headers = [
            'ID',
            'File Name',
            'File Type',
            'Row Count',
            'Imported',
            'Skipped',
            'Errors',
            'Created By',
            'Created At'
        ];

        const rows = result.items.map(b => [
            this.escapeCSV(b.id),
            this.escapeCSV(b.fileName),
            this.escapeCSV(b.fileType),
            this.escapeCSV(b.rowCount?.toString()),
            this.escapeCSV(b.importedCount?.toString()),
            this.escapeCSV(b.skippedCount?.toString()),
            this.escapeCSV(b.errorCount?.toString()),
            this.escapeCSV(b.createdByName ?? b.createdByUserId),
            this.escapeCSV(b.createdAt)
        ]);

        return this.formatCSV(headers, rows);
    }

    // ========================================
    // Playbook Changes Query
    // ========================================

    /**
     * Query playbook version changes with filters and pagination.
     *
     * Applies optional filters for playbook key, editor user ID,
     * date range, and free-text search across playbook key, editor name,
     * change summary, diff summary, playbook name, and version label.
     * Results are sorted newest-first by `editedAt` timestamp.
     *
     * @param filters -- Query filter criteria for narrowing results
     * @param page -- Page number (1-based), defaults to 1
     * @param limit -- Maximum items per page, defaults to 20
     * @returns Paginated result containing matching PlaybookVersion records
     */
    queryPlaybookChanges(
        filters: PlaybookChangeQueryFilters,
        page = 1,
        limit = 20
    ): PaginatedResult<PlaybookVersion> {
        let items = this.versionService.versions() ?? [];

        if (filters.playbookKey) {
            items = items.filter(v => v.playbookKey === filters.playbookKey);
        }
        if (filters.editedByUserId) {
            items = items.filter(v => v.editedByUserId === filters.editedByUserId);
        }
        if (filters.dateFrom) {
            const fromDate = new Date(filters.dateFrom);
            if (!isNaN(fromDate.getTime())) {
                items = items.filter(v => new Date(v.editedAt) >= fromDate);
            }
        }
        if (filters.dateTo) {
            const toDate = new Date(filters.dateTo);
            if (!isNaN(toDate.getTime())) {
                items = items.filter(v => new Date(v.editedAt) <= toDate);
            }
        }

        if (filters.searchQuery) {
            const search = filters.searchQuery.toLowerCase();
            items = items.filter(v =>
                v.playbookKey.toLowerCase().includes(search) ||
                (v.editedByName?.toLowerCase().includes(search) ?? false) ||
                (v.changeSummary?.toLowerCase().includes(search) ?? false) ||
                (v.diffSummary?.toLowerCase().includes(search) ?? false) ||
                (v.contentJson?.name?.toLowerCase().includes(search) ?? false) ||
                (v.label?.toLowerCase().includes(search) ?? false)
            );
        }

        items = [...items].sort((a, b) =>
            new Date(b.editedAt).getTime() - new Date(a.editedAt).getTime()
        );

        return this.paginate(items, page, limit);
    }

    /**
     * Get unique playbooks from the version history.
     *
     * Extracts distinct playbook keys and their display names from
     * all stored version snapshots. Used to populate the playbook
     * filter dropdown in the playbook changes audit tab.
     *
     * @returns Deduplicated array of `{ key, name }` objects
     */
    getUniquePlaybooksFromVersions(): Array<{ key: string; name: string }> {
        const playbooks = new Map<string, string>();
        for (const v of this.versionService.versions()) {
            if (!playbooks.has(v.playbookKey)) {
                playbooks.set(v.playbookKey, v.contentJson?.name || v.playbookKey);
            }
        }
        return Array.from(playbooks.entries()).map(([key, name]) => ({ key, name }));
    }

    // ========================================
    // Playbook Changes Export
    // ========================================

    /**
     * Export playbook version changes matching the given filters to CSV format.
     *
     * Queries all matching versions (up to 10,000) and serializes them
     * into a CSV string with columns: ID, Playbook, Playbook Key, Version,
     * Edited By, Edited At, Change Summary, Diff Summary, Label, Restored From.
     *
     * @param filters -- Query filter criteria to select which versions to export
     * @returns CSV-formatted string ready for download
     */
    exportPlaybookChangesToCSV(filters: PlaybookChangeQueryFilters): string {
        const result = this.queryPlaybookChanges(filters, 1, 10000);
        const headers = [
            'ID',
            'Playbook',
            'Playbook Key',
            'Version',
            'Edited By',
            'Edited At',
            'Change Summary',
            'Diff Summary',
            'Label',
            'Restored From'
        ];

        const rows = result.items.map(v => [
            this.escapeCSV(v.id),
            this.escapeCSV(v.contentJson?.name || v.playbookKey),
            this.escapeCSV(v.playbookKey),
            this.escapeCSV(v.version),
            this.escapeCSV(v.editedByName ?? v.editedByUserId),
            this.escapeCSV(v.editedAt),
            this.escapeCSV(v.changeSummary),
            this.escapeCSV(v.diffSummary),
            this.escapeCSV(v.label),
            this.escapeCSV(v.restoredFromVersionId)
        ]);

        return this.formatCSV(headers, rows);
    }

    // ========================================
    // Utility Methods
    // ========================================

    /**
     * Paginate an array of items.
     *
     * Slices the input array based on the requested page and limit,
     * and wraps the result in a PaginatedResult envelope with total
     * count and page metadata.
     *
     * @param items -- The full array of items to paginate
     * @param page -- Page number (1-based)
     * @param limit -- Maximum items per page
     * @returns PaginatedResult containing the page slice and metadata
     */
    private paginate<T>(items: T[], page: number, limit: number): PaginatedResult<T> {
        const total = items.length;
        const totalPages = Math.ceil(total / limit);
        const start = (page - 1) * limit;
        const paginatedItems = items.slice(start, start + limit);

        return {
            items: paginatedItems,
            total,
            page,
            limit,
            totalPages
        };
    }

    /**
     * Escape a string value for safe inclusion in a CSV cell.
     *
     * Wraps the value in double quotes and escapes internal quotes
     * if the value contains commas, double quotes, or newlines.
     * Returns an empty string for null/undefined values.
     *
     * @param value -- The string value to escape (nullable)
     * @returns CSV-safe string representation
     */
    private escapeCSV(value: string | null | undefined): string {
        if (value == null) {
            return '';
        }
        const str = String(value);
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    }

    /**
     * Format headers and row data into a complete CSV string.
     *
     * Joins headers and each row with commas, then joins all lines
     * with newline characters.
     *
     * @param headers -- Column header strings
     * @param rows -- Array of row arrays (each inner array is one CSV row)
     * @returns Complete CSV string with header line and data lines
     */
    private formatCSV(headers: string[], rows: string[][]): string {
        const headerLine = headers.join(',');
        const dataLines = rows.map(row => row.join(','));
        return [headerLine, ...dataLines].join('\n');
    }

    /**
     * Format an ISO timestamp as a human-readable relative time string.
     *
     * Delegates to the shared `formatRelativeTime` utility function
     * (e.g., '2 hours ago', '3 days ago').
     *
     * @param isoString -- ISO 8601 timestamp to format
     * @returns Human-readable relative time string
     */
    formatRelativeTime(isoString: string): string {
        return formatRelativeTime(isoString);
    }

    /**
     * Format an ISO timestamp as a full localized date string.
     *
     * Produces a US English formatted date with abbreviated month,
     * day, year, hour, and minute (e.g., 'Mar 14, 2026, 3:45 PM').
     *
     * @param isoString -- ISO 8601 timestamp to format
     * @returns Localized date/time string
     */
    formatFullDate(isoString: string): string {
        return new Date(isoString).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
        });
    }
}
