// ============================================================================
// DECISIONS COMPONENT — Translation decision management dashboard
// ============================================================================
// Full CRUD interface for translation decisions (term-base entries that guide
// LLM translations). Supports filtering, pagination, bulk operations, CSV
// import/export, scope promotion/demotion, and conflict detection.

import { Component, ElementRef, inject, signal, computed, effect, OnDestroy, DestroyRef, PLATFORM_ID, viewChild } from '@angular/core';
import { trigger, transition, style, animate } from '@angular/animations';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isPlatformBrowser, CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { from, mergeMap, catchError, of as rxOf } from 'rxjs';
import { RecordService } from './record.service';
import { TranslationRecord, RecordConflictWarning, CrossPlaybookConflict, RecordSuggestion, RecordConceptGroup, SUPPORTED_LANGUAGES, RecordScope, RecordOrigin, RecordGranularity, SCOPE_LABELS, ORIGIN_LABELS, MATCH_TYPE_LABELS, GRANULARITY_LABELS } from './record.models';
import { PlaybookService } from '../playbooks/playbook.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { ToastService } from '../../shared/toast/toast.service';

import { RecordApiService, RecordListParams } from './record-api.service';
import { RecordHistoryPanelComponent } from './record-history-panel.component';
import { RecordDetailPanelComponent } from './record-detail-panel.component';
import { RecordImportComponent } from './record-import.component';
import { RecordBulkActionsComponent } from './record-bulk-actions.component';
import { RecordConflictsPanelComponent } from './record-conflicts-panel.component';
import { RecordSuggestionsDrawerComponent } from './record-suggestions-drawer.component';
import { RecordStaleReviewComponent } from './record-stale-review.component';
import { detectGranularity } from './record-granularity.utils';
import { splitLangPair } from './records-utils';
import { RecordsExportService } from './records-export.service';

/**
 * Aggregated count of decisions for a specific language pair.
 * Used by the language-pair filter dropdown to show how many decisions
 * exist per source-target combination.
 */
interface LanguagePairCount {
    /** Composite key in "SOURCE-TARGET" format (e.g. "EN-DE"). */
    key: string;
    /** ISO source language code. */
    source: string;
    /** ISO target language code. */
    target: string;
    /** Number of decisions matching this language pair. */
    count: number;
}

/**
 * RecordsComponent — Dashboard for managing translation decisions.
 *
 * - CRUD operations for individual translation decisions (create, edit, delete)
 * - Filtering by language pair, scope, origin, and free-text search
 * - Paginated table display with select-all / bulk operations
 * - CSV import with drag-and-drop, preview, and progress feedback
 * - CSV export of filtered decision sets
 * - Scope promotion (playbook-specific to global) and demotion (global to playbook)
 * - Conflict detection when creating decisions with duplicate source text
 * - History drawer showing the audit trail for a single decision
 */
/** Number of records displayed per page. */
const PAGE_SIZE = 50;
/** Debounce delay (ms) for filter-driven backend fetches. */
const FETCH_DEBOUNCE_MS = 200;
/** Records unused for longer than this (ms) are considered stale. ~6 months. */
const STALE_THRESHOLD_MS = 6 * 30 * 24 * 60 * 60 * 1000;
/** Interval (ms) for updating the reactive clock signal. */
const CLOCK_TICK_MS = 60_000;
/** Maximum concurrent HTTP requests for bulk operations. */
const BULK_CONCURRENCY = 5;

@Component({
    selector: 'app-records',
    standalone: true,
    imports: [CommonModule, FormsModule, RecordHistoryPanelComponent, RecordDetailPanelComponent, RecordImportComponent, RecordBulkActionsComponent, RecordConflictsPanelComponent, RecordSuggestionsDrawerComponent, RecordStaleReviewComponent],
    templateUrl: './records.component.html',
    styleUrl: './records.component.css',
    providers: [RecordsExportService],
    animations: [
        trigger('variantsExpand', [
            transition(':enter', [
                style({ opacity: 0, height: 0, overflow: 'hidden' }),
                animate('200ms ease-out', style({ opacity: 1, height: '*' }))
            ]),
            transition(':leave', [
                style({ overflow: 'hidden' }),
                animate('150ms ease-in', style({ opacity: 0, height: 0 }))
            ])
        ])
    ],
})
export class RecordsComponent implements OnDestroy {
    private platformId = inject(PLATFORM_ID);
    private destroyRef = inject(DestroyRef);
    private host = inject(ElementRef<HTMLElement>);
    /** Service handling decision persistence, import/export, and bulk mutations. */
    recordService = inject(RecordService);
    /** Playbook service used to resolve playbook keys to display names. */
    playbookService = inject(PlaybookService);
    /** Workspace service — used for word usage tracking and plan limit enforcement. */
    workspaceService = inject(WorkspaceService);
    /** Toast notification service for user feedback. */
    private toastService = inject(ToastService);
    /** API service for backend record operations (merge, conflicts). */
    private recordApiService = inject(RecordApiService);
    /** Export service handling CSV, TMX, STR, and translation exports. */
    readonly exportService = inject(RecordsExportService);

    /** Full list of supported language codes for dropdowns. */
    languages = SUPPORTED_LANGUAGES;

    /** Current workspace ID — used for all direct http calls that need workspace scoping.
     *  R13-C03: Replaces hardcoded '/workspaces/default' across 8 direct http call sites. */
    get wsId(): string { return this.workspaceService.workspace().id || 'default'; }

    /**
     * R13-C04/R13-U05: Returns [sourceLang, targetLang] tuple from the active langPairFilter.
     * Uses splitLangPair() to correctly handle CJK/regional codes like ZH-HANS, PT-BR.
     * Falls back to the first available language pair from languagePairCounts.
     * Named Tuple variant (differs from `activeLangPair` getter which returns object|null).
     */
    private activeLangPairTuple(): [string, string] {
        const pair = this.langPairFilter();
        if (pair) return splitLangPair(pair);
        const first = this.languagePairCounts()?.[0];
        if (first) return [first.source, first.target];
        return ['', ''];
    }
    matchTypeLabels = MATCH_TYPE_LABELS;
    granularityLabels = GRANULARITY_LABELS;

    /** Stored reference to the global click handler so it can be removed in ngOnDestroy. */
    private documentClickListener: (() => void) | null = null;

    // ── Pagination ──

    /** Number of decisions shown per page. */
    readonly pageSize = PAGE_SIZE;

    // ── Filter & Search State ──

    /** Current 1-based page index. */
    currentPage = signal(1);
    /** Free-text search query applied against source and target text. */
    searchQuery = signal('');
    /** Active language-pair filter key ("EN-DE") or null for all pairs. */
    langPairFilter = signal<string | null>(null);
    /** Active scope filter or null for all scopes. */
    scopeFilter = signal<RecordScope | null>(null);
    /** Active origin filter or null for all origins. */
    originFilter = signal<RecordOrigin | null>(null);
    /** Active health tier filter (concept view only). */
    healthTierFilter = signal<string | null>(null);
    /** Whether the health tier dropdown is open. */
    showHealthTierDropdown = signal(false);
    /** Source language filter (concept view). */
    sourceLangFilter = signal<string | null>('EN');
    /** Target language filter (concept view). */
    targetLangFilter = signal<string | null>(null);
    /** Whether source lang dropdown is open. */
    showSourceLangDropdown = signal(false);
    /** Whether target lang dropdown is open. */
    showTargetLangDropdown = signal(false);
    /** Available languages list. */
    readonly supportedLanguages = SUPPORTED_LANGUAGES;

    // ── Granularity Tabs ──

    /** Active granularity tab controlling which record types are shown. */
    activeGranularityTab = signal<RecordGranularity>('TERM');

    /** Whether the settings panel is shown. */
    showSettings = signal(false);

    /** Active sub-tab within the settings panel. */
    activeSettingsTab = signal<'import' | 'export' | 'stale' | 'conflicts'>('import');

    /**
     * R15-C01: A signal that tracks the current time, updated every minute.
     * Used by `staleRecordCount` and any other computed that needs a time-reactive threshold.
     * Without this, `Date.now()` inside a `computed()` captures a stale snapshot taken at
     * the last reactive computation — it does NOT re-execute based on time passing.
     */
    private readonly _nowMs = signal(Date.now());
    private _clockInterval: ReturnType<typeof setInterval> | null = null;

    /** Count of stale records (unused >6 months or never used).
     * R15-C01: Uses `_nowMs` signal so the count stays current even in idle sessions.
     */
    staleRecordCount = computed(() => {
        const threshold = new Date(this._nowMs() - STALE_THRESHOLD_MS).toISOString();
        return this.recordService.records().filter(r =>
            !r.disabledAt && (!r.lastUsedAt || r.lastUsedAt < threshold),
        ).length;
    });

    /** Whether the stale review panel is visible. */
    showStaleReview = signal(false);

    // ── Records Copilot (Auto-Curation) Status ──

    /** Whether auto-curation is currently running for this workspace. */
    curationRunning = signal(false);
    /** Progress of active auto-curation job. */
    curationProgress = signal<{ stage?: string; percent?: number; message?: string } | null>(null);
    /** Timestamp of last completed curation run. */
    curationLastRun = signal<string | null>(null);
    private curationPollTimer: ReturnType<typeof setTimeout> | null = null;

    // ── Detail Panel State ──

    /** Whether the detail slide-over panel is visible. */
    showDetailPanel = signal(false);
    /** Record displayed in the detail panel, or null for create mode. */
    detailPanelRecord = signal<TranslationRecord | null>(null);
    /** Detail drawer width controlled by the table/drawer resize handle. */
    detailPanelWidthPx = signal(420);
    /** Whether the user is currently dragging the table/drawer resize handle. */
    isDetailResizing = signal(false);
    private detailResizeCleanup: (() => void) | null = null;

    // ── Selection State ──

    /** Set of decision IDs currently selected for bulk operations. */
    selectedIds = signal<Set<string>>(new Set());

    // ── Dropdown Visibility ──

    /** Whether the language-pair filter dropdown is open. */
    showLangPairDropdown = signal(false);
    /** Whether the scope filter dropdown is open. */
    showScopeDropdown = signal(false);
    /** Whether the origin filter dropdown is open. */
    showOriginDropdown = signal(false);

    // ── Action Menu State ──

    /** ID of the decision whose per-row action menu is open, or null if none. */
    openActionMenuId = signal<string | null>(null);

    // ── History Drawer State ──

    /** Whether the history side-drawer is visible. */
    showHistoryDrawer = signal(false);
    /** The decision whose change history is displayed in the drawer. */
    selectedRecordForHistory = signal<TranslationRecord | null>(null);

    // ── Modal Visibility & Payloads ──

    /** Whether the single-delete confirmation modal is open. */
    showDeleteModal = signal(false);
    /** Decision targeted for deletion. */
    recordToDelete = signal<TranslationRecord | null>(null);
    /** Whether the demote-to-playbook modal is open. */
    showDemoteModal = signal(false);
    /** Decision targeted for scope demotion from ALL to a specific playbook. */
    recordToDemote = signal<TranslationRecord | null>(null);
    /** Playbook key selected as the demotion target. */
    demotePlaybookKey = '';
    /** Whether the CSV import modal is open. */
    showImportModal = signal(false);

    /** Whether the export format dropdown is open. */
    showExportDropdown = signal(false);

    // ── Suggestions State ──

    /** Whether the suggestions drawer is visible. */
    showSuggestionDrawer = signal(false);
    /** Pending suggestion count (for badge). */
    suggestionCount = signal(0);

    // ── Cross-Playbook Conflicts State ──

    /** Whether the conflicts overlay panel is visible. */
    showConflicts = signal(false);
    /** Loaded cross-playbook conflicts (kept in parent for header badge count). */
    conflicts = signal<CrossPlaybookConflict[]>([]);
    /** Reference to the conflicts panel child component. */
    private conflictsPanel = viewChild(RecordConflictsPanelComponent);
    private staleReviewPanel = viewChild(RecordStaleReviewComponent);

    // ── Concept-Grouped View State ──

    /** Active view mode: flat list or concept-grouped. */
    viewMode = signal<'flat' | 'concepts'>('concepts');
    /** Concept groups for current page (concept mode). */
    conceptGroups = signal<RecordConceptGroup[]>([]);
    /** Total concept group count from backend (for pagination). */
    totalConceptGroups = signal(0);
    /** Set of currently expanded concept keys. */
    expandedConcepts = signal<Set<string>>(new Set());
    /** Cache of loaded variants per concept key. */
    conceptVariantsCache = signal<Map<string, TranslationRecord[]>>(new Map());
    /** Concept keys currently loading variants. */
    loadingConcepts = signal<Set<string>>(new Set());
    // ── Computed Signals ──

    /** Aggregated decision counts per language pair — loaded from backend. */
    languagePairCounts = signal<LanguagePairCount[]>([]);

    /** Record counts per granularity type — loaded from backend analytics. */
    granularityCounts = signal<Record<string, number>>({ TERM: 0, PHRASE: 0, SENTENCE: 0 });

    /** Total visible record inventory shown in the Records intelligence cards. */
    currentRecordCount = computed(() => {
        const counts = this.granularityCounts();
        return (counts['TERM'] ?? 0) + (counts['PHRASE'] ?? 0) + (counts['SENTENCE'] ?? 0);
    });

    /** Compact health score for the Record Health Index card. */
    recordHealthScore = computed(() => {
        const conflicts = this.conflicts().length;
        return Math.max(0, Math.min(100, 80 - Math.max(0, conflicts - 1) * 8));
    });

    /** Health label paired with the health score. */
    recordHealthLabel = computed(() => {
        const score = this.recordHealthScore();
        if (score >= 80) return 'Healthy';
        if (score >= 55) return 'Review';
        return 'Conflicts';
    });

    /** Circle metrics for the SVG health ring. */
    readonly healthRingRadius = 68;
    readonly healthRingCircumference = Number((2 * Math.PI * this.healthRingRadius).toFixed(3));

    /** SVG stroke offset for the current health score. */
    recordHealthRingOffset = computed(() => {
        const progress = this.recordHealthScore() / 100;
        return Number((this.healthRingCircumference * (1 - progress)).toFixed(3));
    });

    // ── Backend-Driven Data (replaces client-side filtering) ──

    /** Records for the current page — loaded from backend, not filtered client-side. */
    filteredRecords = signal<TranslationRecord[]>([]);
    /** Total record count from backend (for pagination). */
    totalBackendRecords = signal(0);
    /** Whether a backend query is in progress. */
    recordsLoading = signal(false);
    /** Whether a save/delete is in flight (prevents double-submit). */
    saving = signal(false);
    /** Whether a CSV export is in flight (prevents double-click). Delegated to exportService. */
    get exporting() { return this.exportService.exporting; }
    /** Whether the last fetch failed (shows retry button). */
    recordsError = signal(false);

    /** Slice of filtered decisions for the current page (same as filteredRecords now). */
    paginatedRecords = computed(() => this.filteredRecords());

    /** Total number of pages based on backend total count. */
    totalPages = computed(() => Math.ceil(this.totalBackendRecords() / this.pageSize) || 1);

    /** Zero-based start index for the "showing X-Y of Z" display label. */
    startIndex = computed(() => (this.currentPage() - 1) * this.pageSize);
    /** Exclusive end index clamped to the total count. */
    endIndex = computed(() => Math.min(this.startIndex() + this.pageSize, this.totalBackendRecords()));
    /** One-based pagination start label, clamped for empty result sets. */
    paginationStart = computed(() => this.totalBackendRecords() === 0 ? 0 : this.startIndex() + 1);
    /** Pagination end label, clamped for empty result sets. */
    paginationEnd = computed(() => this.totalBackendRecords() === 0 ? 0 : this.endIndex());

    /**
     * Page numbers and ellipsis markers for the pagination bar.
     * Collapses middle pages into "..." when total pages exceed 7.
     */
    visiblePages = computed<(number | string)[]>(() => {
        const total = this.totalPages();
        const current = this.currentPage();
        const pages: (number | string)[] = [];

        if (total <= 7) {
            for (let i = 1; i <= total; i++) pages.push(i);
        } else {
            pages.push(1);
            if (current > 3) pages.push('...');
            for (let i = Math.max(2, current - 1); i <= Math.min(total - 1, current + 1); i++) {
                pages.push(i);
            }
            if (current < total - 2) pages.push('...');
            pages.push(total);
        }

        return pages;
    });

    /** Whether every filtered decision is currently selected. */
    allSelected = computed(() => {
        const filtered = this.filteredRecords();
        if (filtered.length === 0) return false;
        return filtered.every(m => this.selectedIds().has(m.id));
    });

    /** Whether some (but not all) filtered decisions are selected — drives the indeterminate checkbox state. */
    someSelected = computed(() => {
        const filtered = this.filteredRecords();
        const selected = this.selectedIds();
        const someSelected = filtered.some(m => selected.has(m.id));
        const allSelected = filtered.every(m => selected.has(m.id));
        return someSelected && !allSelected;
    });

    /** Whether any filter or search is active — used for "export filtered" UX hint. */
    hasActiveFilters = computed(() => {
        return !!(this.langPairFilter() || this.scopeFilter() || this.originFilter() || this.searchQuery() || this.healthTierFilter() || this.sourceLangFilter() || this.targetLangFilter());
    });

    /**
     * Registers a global click listener to close open dropdowns and sets up
     * a reactive effect that clears the selection whenever filters change.
     */
    constructor() {
        // Close all dropdowns when clicking outside
        if (isPlatformBrowser(this.platformId)) {
            this.documentClickListener = () => {
                this.showLangPairDropdown.set(false);
                this.showScopeDropdown.set(false);
                this.showOriginDropdown.set(false);
                this.showExportDropdown.set(false);
                this.showHealthTierDropdown.set(false);
                this.showSourceLangDropdown.set(false);
                this.showTargetLangDropdown.set(false);
                this.openActionMenuId.set(null);
            };
            document.addEventListener('click', this.documentClickListener);

            // R15-C01: Update clock signal every 60 seconds so time-dependent computeds
            // (staleRecordCount) re-evaluate reactively rather than using a stale snapshot.
            this._clockInterval = setInterval(() => this._nowMs.set(Date.now()), CLOCK_TICK_MS);

            // Check if Records Copilot (auto-curation) is running for this workspace
            this.checkCurationStatus();
        }

        // Reset selection when filters, tab, OR page changes
        // FIX #12: Also clear selection on page change (user loses track of cross-page selections)
        effect(() => {
            this.langPairFilter();
            this.scopeFilter();
            this.originFilter();
            this.searchQuery();
            this.activeGranularityTab();
            this.healthTierFilter();
            this.sourceLangFilter();
            this.targetLangFilter();
            this.currentPage(); // Also track page changes
            this.selectedIds.set(new Set());
        }, { allowSignalWrites: true });

        // Reset page to 1 when filters change (separate effect to avoid circular dependency)
        effect(() => {
            this.langPairFilter();
            this.scopeFilter();
            this.originFilter();
            this.searchQuery();
            this.activeGranularityTab();
            this.healthTierFilter();
            this.sourceLangFilter();
            this.targetLangFilter();
            this.currentPage.set(1);
        }, { allowSignalWrites: true });

        // Suggestion count is loaded as part of /init (no separate call needed)

        // Reactive backend query: re-fetch whenever filters, page, or tab change.
        // Debounced to avoid N+1 HTTP calls on rapid typing or multi-filter resets.
        effect(() => {
            // Read all filter signals to register dependencies
            const tab = this.activeGranularityTab();
            const langPair = this.langPairFilter();
            const search = this.searchQuery();
            const scope = this.scopeFilter();
            const origin = this.originFilter();
            const page = this.currentPage();
            const healthTier = this.healthTierFilter();
            const sourceLang = this.sourceLangFilter();
            const targetLang = this.targetLangFilter();

            if (!isPlatformBrowser(this.platformId)) return;

            // Debounce: cancel pending fetch, wait 200ms before firing.
            // This handles rapid typing ("D", "Da", "Dat"...) and multi-filter resets.
            const mode = this.viewMode();

            clearTimeout(this._fetchDebounceTimer);
            this._fetchDebounceTimer = setTimeout(() => {
                if (mode === 'concepts') {
                    this.fetchConceptGroups(tab, search, page, healthTier, sourceLang, targetLang);
                } else {
                    this.fetchRecordsFromBackend(tab, langPair, search, scope, origin, page);
                }
            }, FETCH_DEBOUNCE_MS);
        }, { allowSignalWrites: true });
    }

    /** Debounce timer for backend fetches. */
    private _fetchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
    /** Monotonically increasing request ID to discard stale responses. */
    private _fetchRequestId = 0;
    // _refreshTrigger removed — CRUD uses refreshNow() directly (no debounce delay)

    /** Immediately re-fetch current page (bypass debounce). Used after CRUD mutations + retry. */
    refreshNow(): void {
        clearTimeout(this._fetchDebounceTimer);
        // Invalidate variant cache so expanded concepts reload fresh data after CRUD
        this.conceptVariantsCache.set(new Map());
        if (this.viewMode() === 'concepts') {
            this.fetchConceptGroups(
                this.activeGranularityTab(), this.searchQuery(), this.currentPage(),
                this.healthTierFilter(), this.sourceLangFilter(), this.targetLangFilter(),
            );
            // BUG-FIX: Reload variants for all currently expanded concepts.
            // Without this, expanded concepts show "No matching variants" after save
            // because the cache was cleared but loadConceptVariants only fires from toggleConceptExpand.
            for (const conceptKey of this.expandedConcepts()) {
                this.loadConceptVariants(conceptKey);
            }
        } else {
            this.fetchRecordsFromBackend(
                this.activeGranularityTab(), this.langPairFilter(), this.searchQuery(),
                this.scopeFilter(), this.originFilter(), this.currentPage(),
            );
        }
    }

    // ── Concept-Grouped View Methods ──

    /** Monotonically increasing request ID for concept fetches (stale response prevention). */
    private _conceptRequestId = 0;
    /** Concept whose first variant should open after its variants have loaded. */
    private pendingDetailConceptKey: string | null = null;

    /** Whether analytics have been loaded at least once. Prevents /init re-fetch on tab/filter changes. */

    /** Fetch concept groups from backend. Uses /init on first page for combined payload. */
    private fetchConceptGroups(
        granularity: string, search: string, page: number,
        healthTier?: string | null, sourceLang?: string | null, targetLang?: string | null,
    ): void {
        this.recordsLoading.set(true);
        this.recordsError.set(false);
        const requestId = ++this._conceptRequestId;

        const params = {
            granularity: granularity || undefined,
            search: search?.trim() || undefined,
            healthTier: healthTier || undefined,
            sourceLang: sourceLang || undefined,
            targetLang: targetLang || undefined,
            limit: this.pageSize,
            offset: (page - 1) * this.pageSize,
        };

        if (page === 1) {
            // Page 1: use /init for combined records + filtered granularity counts + suggestion count.
            // Always fires on page 1 because granularity counts are FILTERED (change with search/filter).
            this.recordApiService.getRecordsInit(params).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
                next: (res) => {
                    if (requestId !== this._conceptRequestId) return;

                    this.conceptGroups.set(res.records.data);
                    this.totalConceptGroups.set(res.records.total);
                    this.totalBackendRecords.set(res.records.total);
                    this.recordsLoading.set(false);

                    // Distribute analytics
                    if (res.analytics?.byGranularity) {
                        this.granularityCounts.set({
                            TERM: res.analytics.byGranularity['TERM'] ?? 0,
                            PHRASE: res.analytics.byGranularity['PHRASE'] ?? 0,
                            SENTENCE: res.analytics.byGranularity['SENTENCE'] ?? 0,
                        });
                    }
                    if (res.analytics?.languagePairs) {
                        this.languagePairCounts.set(
                            res.analytics.languagePairs.map((lp: { sourceLang: string; targetLang: string; count: number }) => ({
                                key: `${lp.sourceLang}|${lp.targetLang}`,
                                source: lp.sourceLang,
                                target: lp.targetLang,
                                count: lp.count,
                            })),
                        );
                        if (this.showConflicts()) {
                            this.conflictsPanel()?.retryLoadIfNeeded();
                        }
                    }

                    // Distribute suggestion count
                    this.suggestionCount.set(res.suggestions?.count ?? 0);
                },
                error: () => {
                    if (requestId !== this._conceptRequestId) return;
                    this.recordsLoading.set(false);
                    this.recordsError.set(true);

                    this.toastService.error('Failed to load concept groups');
                },
            });
        } else {
            // Subsequent pages — only fetch concept groups (analytics already loaded)
            this.recordApiService.listConceptGroups(params).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
                next: (res) => {
                    if (requestId !== this._conceptRequestId) return;
                    this.conceptGroups.set(res.data);
                    this.totalConceptGroups.set(res.total);
                    this.totalBackendRecords.set(res.total);
                    this.recordsLoading.set(false);
                },
                error: () => {
                    if (requestId !== this._conceptRequestId) return;
                    this.recordsLoading.set(false);
                    this.recordsError.set(true);
                    this.toastService.error('Failed to load concept groups');
                },
            });
        }
    }

    /** Toggle expand/collapse for a concept row. Loads variants on first expand. */
    toggleConceptExpand(conceptKey: string): void {
        const expanded = new Set(this.expandedConcepts());
        if (expanded.has(conceptKey)) {
            expanded.delete(conceptKey);
            this.expandedConcepts.set(expanded);
        } else {
            expanded.add(conceptKey);
            this.expandedConcepts.set(expanded);
            this.loadConceptVariants(conceptKey);
        }
    }

    /** Concept rows expand/collapse independently of the detail drawer state. */
    handleConceptRowClick(conceptKey: string): void {
        this.toggleConceptExpand(conceptKey);
    }

    /** Opens the first positive variant for a concept, loading variants first if needed. */
    openConceptDetail(conceptKey: string): void {
        const record = this.firstDetailRecordForConcept(conceptKey);
        if (record) {
            this.openDetailPanel(record);
            return;
        }

        this.pendingDetailConceptKey = conceptKey;
        this.loadConceptVariants(conceptKey);
    }

    /** Get cached variants for a concept (used by template). */
    getConceptVariants(conceptKey: string): TranslationRecord[] {
        return this.conceptVariantsCache().get(this.variantCacheKey(conceptKey)) ?? [];
    }

    /** Build a cache key that includes granularity + language filters so tab/filter switches don't serve stale data. */
    private variantCacheKey(conceptKey: string): string {
        return `${conceptKey}|${this.activeGranularityTab()}|${this.sourceLangFilter() ?? ''}|${this.targetLangFilter() ?? ''}`;
    }

    /** Load translation variants for a concept (cached per granularity + language filters). */
    private loadConceptVariants(conceptKey: string): void {
        const cacheKey = this.variantCacheKey(conceptKey);
        if (this.conceptVariantsCache().has(cacheKey)) return;

        const loading = new Set(this.loadingConcepts());
        loading.add(conceptKey);
        this.loadingConcepts.set(loading);

        this.recordApiService.getConceptVariants(conceptKey, {
            granularity: this.activeGranularityTab() || undefined,
            sourceLang: this.sourceLangFilter() || undefined,
            targetLang: this.targetLangFilter() || undefined,
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (res) => {
                const cache = new Map(this.conceptVariantsCache());
                cache.set(cacheKey, res.data);
                this.conceptVariantsCache.set(cache);
                const l = new Set(this.loadingConcepts());
                l.delete(conceptKey);
                this.loadingConcepts.set(l);

                if (this.pendingDetailConceptKey === conceptKey) {
                    this.pendingDetailConceptKey = null;
                    const record = this.firstDetailRecordForConcept(conceptKey, res.data);
                    if (record) {
                        this.openDetailPanel(record);
                    }
                }
            },
            error: () => {
                const l = new Set(this.loadingConcepts());
                l.delete(conceptKey);
                this.loadingConcepts.set(l);
                if (this.pendingDetailConceptKey === conceptKey) {
                    this.pendingDetailConceptKey = null;
                }
                this.toastService.error('Failed to load variants');
            },
        });
    }

    /** Switch between flat and concept view modes. Clears concept state on switch. */
    setViewMode(mode: 'flat' | 'concepts'): void {
        if (this.viewMode() === mode) return;
        this.viewMode.set(mode);
        this.expandedConcepts.set(new Set());
        this.conceptVariantsCache.set(new Map());
        this.currentPage.set(1);
    }

    /** Removes listeners and timers to prevent memory leaks. */
    ngOnDestroy(): void {
        this.stopDetailResize();
        if (this.documentClickListener) {
            document.removeEventListener('click', this.documentClickListener);
            this.documentClickListener = null;
        }
        clearTimeout(this._fetchDebounceTimer);
        // R15-C01: Clear the clock interval to prevent memory leak after component destruction.
        if (this._clockInterval !== null) {
            clearInterval(this._clockInterval);
            this._clockInterval = null;
        }
        if (this.curationPollTimer) {
            clearTimeout(this.curationPollTimer);
            this.curationPollTimer = null;
        }
    }

    /** Check if auto-curation is running for this workspace. Polls every 30s while active. */
    private checkCurationStatus(): void {
        this.recordApiService.getCurationStatus().subscribe({
            next: (status) => {
                this.curationRunning.set(status.running);
                this.curationProgress.set(status.progress ?? null);
                this.curationLastRun.set(status.lastCompletedAt ?? null);

                // Poll every 30s while running, stop when done
                if (status.running) {
                    this.curationPollTimer = setTimeout(() => this.checkCurationStatus(), 30_000);
                }
            },
            error: () => {
                this.curationRunning.set(false);
            },
        });
    }

    // ── Filter Methods ──

    /** Close all filter dropdowns. */
    private closeAllDropdowns(): void {
        this.showLangPairDropdown.set(false);
        this.showScopeDropdown.set(false);
        this.showOriginDropdown.set(false);
        this.showHealthTierDropdown.set(false);
        this.showSourceLangDropdown.set(false);
        this.showTargetLangDropdown.set(false);
        this.showExportDropdown.set(false);
    }

    /** Toggles the language-pair dropdown, closing other filter dropdowns. */
    toggleLangPairDropdown(): void {
        const next = !this.showLangPairDropdown();
        this.closeAllDropdowns();
        this.showLangPairDropdown.set(next);
    }

    /** Toggles the scope dropdown, closing other filter dropdowns. */
    toggleScopeDropdown(): void {
        const next = !this.showScopeDropdown();
        this.closeAllDropdowns();
        this.showScopeDropdown.set(next);
    }

    /** Toggles the origin dropdown, closing other filter dropdowns. */
    toggleOriginDropdown(): void {
        const next = !this.showOriginDropdown();
        this.closeAllDropdowns();
        this.showOriginDropdown.set(next);
    }

    /** Toggles the settings panel, closing the detail panel if opening. */
    toggleSettings(): void {
        const next = !this.showSettings();
        if (next) this.closeDetailPanel();
        this.showSettings.set(next);
    }

    /** Toggles the health tier dropdown, closing other filter dropdowns. */
    toggleHealthTierDropdown(): void {
        const next = !this.showHealthTierDropdown();
        this.closeAllDropdowns();
        this.showHealthTierDropdown.set(next);
    }

    /** Selects a health tier filter value (or null for "All"). */
    selectHealthTier(tier: string | null): void {
        this.healthTierFilter.set(tier);
        this.showHealthTierDropdown.set(false);
    }

    /** Toggles the source language dropdown. */
    toggleSourceLangDropdown(): void {
        const next = !this.showSourceLangDropdown();
        this.closeAllDropdowns();
        this.showSourceLangDropdown.set(next);
    }

    /** Toggles the target language dropdown. */
    toggleTargetLangDropdown(): void {
        const next = !this.showTargetLangDropdown();
        this.closeAllDropdowns();
        this.showTargetLangDropdown.set(next);
    }

    /** Selects a source language filter. */
    selectSourceLang(lang: string | null): void {
        this.sourceLangFilter.set(lang || 'EN');
        this.showSourceLangDropdown.set(false);
    }

    /** Selects a target language filter. */
    selectTargetLang(lang: string | null): void {
        this.targetLangFilter.set(lang);
        this.showTargetLangDropdown.set(false);
    }

    /**
     * Fetch records from backend with current filters + pagination.
     * Called reactively by the effect() in the constructor whenever any filter/page changes.
     */
    private fetchRecordsFromBackend(
        granularity: string, langPair: string | null, search: string,
        scope: string | null, origin: string | null, page: number,
    ): void {
        this.recordsLoading.set(true);

        // Stale response prevention: each fetch gets a unique ID.
        // If a newer fetch starts before this one returns, the old response is discarded.
        const requestId = ++this._fetchRequestId;

        const params: RecordListParams = {
            sourceLang: '', targetLang: '',
            page, limit: this.pageSize,
        };

        if (granularity) params.granularity = granularity;
        if (langPair) {
            const [src, tgt] = splitLangPair(langPair);
            params.sourceLang = src;
            params.targetLang = tgt;
        }
        if (search?.trim()) params.search = search.trim();
        if (scope) params.scope = scope as 'GLOBAL' | 'PLAYBOOK' | 'ALL';
        if (origin) params.origin = origin;

        this.recordsError.set(false);
        this.recordApiService.listRecords(params).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (res) => {
                if (requestId !== this._fetchRequestId) return;
                this.filteredRecords.set(res.data as TranslationRecord[]);
                this.totalBackendRecords.set(res.pagination.total);
                this.recordsLoading.set(false);
                this.recordsError.set(false);
            },
            error: () => {
                if (requestId !== this._fetchRequestId) return;
                this.recordsLoading.set(false);
                this.recordsError.set(true);
                this.toastService.error('Failed to load records from server');
            },
        });

        // Load analytics (granularity counts + language pairs) on first page only
        if (page === 1) {
            this.loadAnalytics();
        }
    }

    /**
     * Load analytics (granularity counts + language pairs) from backend. Single call.
     *
     * FIX 9 TODO: granularityCounts currently reflects TOTAL (unfiltered) counts because
     * getAnalytics() does not accept filter params. To make tab badge counts reflect the
     * current search/filter state, the backend /analytics endpoint needs to accept the same
     * query params as the list endpoint (search, sourceLang, targetLang, scope, origin,
     * healthTier) and return filtered byGranularity counts. Until then, tab badges show
     * workspace totals regardless of active filters.
     */
    private loadAnalytics(): void {
        this.recordApiService.getAnalytics().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (res) => {
                const data = res?.data ?? res;
                if (data?.byGranularity) {
                    this.granularityCounts.set({
                        TERM: data.byGranularity['TERM'] ?? 0,
                        PHRASE: data.byGranularity['PHRASE'] ?? 0,
                        SENTENCE: data.byGranularity['SENTENCE'] ?? 0,
                    });
                }
                if (data?.languagePairs) {
                    this.languagePairCounts.set(
                        data.languagePairs.map((lp: { sourceLang: string; targetLang: string; count: number }) => ({
                            // R14-C01/C04: Use `|` separator instead of `-` to avoid ambiguity
                            // with BCP-47 lang codes like ZH-HANS-CN. A key of `ZH-HANS-CN-EN`
                            // is ambiguous; `ZH-HANS-CN|EN` is not.
                            key: `${lp.sourceLang}|${lp.targetLang}`,
                            source: lp.sourceLang,
                            target: lp.targetLang,
                            count: lp.count,
                        })),
                    );

                    // R14-C06/U01: If the conflicts panel is open and had early-returned due to
                    // empty languagePairCounts, trigger a deferred reload now that we have pairs.
                    if (this.showConflicts()) {
                        this.conflictsPanel()?.retryLoadIfNeeded();
                    }
                }
            },
            error: () => {/* non-critical — tab badges show 0 */},
        });
    }

    /**
     * Sets the active language-pair filter and resets pagination.
     *
     * @param key — Language pair key ("EN-DE") or null to clear the filter
     */
    selectLangPair(key: string | null): void {
        this.langPairFilter.set(key);
        this.currentPage.set(1);
        this.showLangPairDropdown.set(false);
    }

    /**
     * Sets the active scope filter and resets pagination.
     *
     * @param scope — Scope value or null to clear the filter
     */
    selectScope(scope: RecordScope | null): void {
        this.scopeFilter.set(scope);
        this.currentPage.set(1);
        this.showScopeDropdown.set(false);
    }

    /**
     * Sets the active origin filter and resets pagination.
     *
     * @param origin — Origin value or null to clear the filter
     */
    selectOrigin(origin: RecordOrigin | null): void {
        this.originFilter.set(origin);
        this.currentPage.set(1);
        this.showOriginDropdown.set(false);
    }

    /** @returns Human-readable label for the active scope filter button. */
    getScopeFilterLabel(): string {
        const scope = this.scopeFilter();
        if (!scope) return 'All Scopes';
        return SCOPE_LABELS[scope];
    }

    /** @returns Human-readable label for the active origin filter button. */
    getOriginFilterLabel(): string {
        const origin = this.originFilter();
        if (!origin) return 'All Origins';
        return ORIGIN_LABELS[origin].label;
    }

    /**
     * Updates the search query and resets to page 1.
     *
     * @param value — Free-text search string from the search input
     */
    onSearchChange(value: string): void {
        this.searchQuery.set(value);
        this.currentPage.set(1);
    }

    /** Clears the search query and resets to page 1. */
    clearSearch(): void {
        this.searchQuery.set('');
        this.currentPage.set(1);
    }

    /** Resets all filters and search to their default (unfiltered) state. */
    clearFilters(): void {
        this.searchQuery.set('');
        this.langPairFilter.set(null);
        this.scopeFilter.set(null);
        this.originFilter.set(null);
        this.healthTierFilter.set(null);
        this.sourceLangFilter.set('EN');
        this.targetLangFilter.set(null);
        this.currentPage.set(1);
    }

    /**
     * Navigates to the specified page if within valid bounds.
     *
     * @param page — 1-based page number
     */
    goToPage(page: number): void {
        if (page >= 1 && page <= this.totalPages()) {
            this.currentPage.set(page);
        }
    }

    // ── Selection Methods ──

    /**
     * Toggles a single decision's selection state.
     *
     * @param id — Decision ID to toggle
     */
    toggleSelect(id: string): void {
        this.selectedIds.update(selected => {
            const newSet = new Set(selected);
            if (newSet.has(id)) {
                newSet.delete(id);
            } else {
                newSet.add(id);
            }
            return newSet;
        });
    }

    /** Whether a single record is selected. */
    isRecordSelected(id: string): boolean {
        return this.selectedIds().has(id);
    }

    /** Selects/deselects all visible concept records, loading concept variants when needed. */
    toggleVisibleConceptSelection(event?: Event): void {
        event?.stopPropagation();
        const concepts = this.conceptGroups();
        if (concepts.length === 0) return;
        const allVariants: TranslationRecord[] = [];

        from(concepts).pipe(
            mergeMap(concept => this.getConceptVariantsForSelection(concept.conceptKey), 5),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: variants => {
                allVariants.push(...variants);
            },
            complete: () => {
                const ids = allVariants.map(record => record.id);
                if (ids.length === 0) return;
                const selected = this.selectedIds();
                const shouldDeselect = ids.every(id => selected.has(id));
                this.selectedIds.update(current => {
                    const next = new Set(current);
                    for (const id of ids) {
                        if (shouldDeselect) {
                            next.delete(id);
                        } else {
                            next.add(id);
                        }
                    }
                    return next;
                });
            },
        });
    }

    /** Selects/deselects all records under a concept group. */
    toggleConceptSelection(concept: RecordConceptGroup, event?: Event): void {
        event?.stopPropagation();
        this.getConceptVariantsForSelection(concept.conceptKey).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: variants => {
                const ids = variants.map(record => record.id);
                if (ids.length === 0) return;
                const selected = this.selectedIds();
                const shouldDeselect = ids.every(id => selected.has(id));
                this.selectedIds.update(current => {
                    const next = new Set(current);
                    for (const id of ids) {
                        if (shouldDeselect) {
                            next.delete(id);
                        } else {
                            next.add(id);
                        }
                    }
                    return next;
                });
            },
        });
    }

    /** Whether all loaded records under a concept are selected. */
    isConceptFullySelected(conceptKey: string): boolean {
        const ids = this.getConceptVariants(conceptKey).map(record => record.id);
        return ids.length > 0 && ids.every(id => this.selectedIds().has(id));
    }

    /** Whether some loaded records under a concept are selected. */
    isConceptPartiallySelected(conceptKey: string): boolean {
        const ids = this.getConceptVariants(conceptKey).map(record => record.id);
        if (ids.length === 0) return false;
        const selected = this.selectedIds();
        return ids.some(id => selected.has(id)) && !ids.every(id => selected.has(id));
    }

    /** Whether every loaded record in the visible concept list is selected. */
    areVisibleConceptsFullySelected(): boolean {
        const ids = this.visibleConceptRecordIds();
        return ids.length > 0 && ids.every(id => this.selectedIds().has(id));
    }

    /** Whether the visible concept list has a partial selection. */
    areVisibleConceptsPartiallySelected(): boolean {
        const ids = this.visibleConceptRecordIds();
        if (ids.length === 0) return false;
        const selected = this.selectedIds();
        return ids.some(id => selected.has(id)) && !ids.every(id => selected.has(id));
    }

    /** Selects all filtered decisions, or deselects all if already fully selected. */
    toggleSelectAll(): void {
        const filtered = this.filteredRecords();
        if (this.allSelected()) {
            // Deselect all
            this.selectedIds.set(new Set());
        } else {
            // Select all filtered
            this.selectedIds.set(new Set(filtered.map(m => m.id)));
        }
    }

    /** Loaded variant IDs for concepts currently shown on the page. */
    private visibleConceptRecordIds(): string[] {
        return this.conceptGroups().flatMap(concept => this.getConceptVariants(concept.conceptKey).map(record => record.id));
    }

    /** Uses cached variants for selection, or fetches and caches them before selecting. */
    private getConceptVariantsForSelection(conceptKey: string) {
        const cacheKey = this.variantCacheKey(conceptKey);
        const cached = this.conceptVariantsCache().get(cacheKey);
        if (cached) return rxOf(cached);

        return this.recordApiService.getConceptVariants(conceptKey, {
            granularity: this.activeGranularityTab(),
            sourceLang: this.sourceLangFilter() || undefined,
            targetLang: this.targetLangFilter() || undefined,
        }).pipe(
            mergeMap(res => {
                const next = new Map(this.conceptVariantsCache());
                next.set(cacheKey, res.data);
                this.conceptVariantsCache.set(next);
                return rxOf(res.data);
            }),
            catchError(() => {
                this.toastService.error('Failed to load records for selection');
                return rxOf([]);
            }),
        );
    }

    // ── Action Menu ──

    /**
     * Toggles the per-row action menu for a given decision.
     *
     * @param id — Decision ID whose menu to toggle
     */
    toggleActionMenu(id: string): void {
        if (this.openActionMenuId() === id) {
            this.openActionMenuId.set(null);
        } else {
            this.openActionMenuId.set(id);
        }
    }

    /** Closes any open per-row action menu. */
    closeActionMenu(): void {
        this.openActionMenuId.set(null);
    }

    // ── History Drawer ──

    /**
     * Opens the history side-drawer for the given decision and closes the action menu.
     *
     * @param decision — Decision whose change history to display
     */
    openHistoryDrawer(decision: TranslationRecord): void {
        this.selectedRecordForHistory.set(decision);
        this.showHistoryDrawer.set(true);
        this.closeActionMenu();
    }

    /** Closes the history drawer and clears the selected decision. */
    closeHistoryDrawer(): void {
        this.showHistoryDrawer.set(false);
        this.selectedRecordForHistory.set(null);
    }

    // ── Display Helpers ──

    /**
     * Returns a human-readable scope label, resolving playbook keys to names.
     *
     * @param decision — Decision to get the label for
     * @returns Display string like "All playbooks" or "Marketing playbook"
     */
    getScopeDisplayLabel(decision: TranslationRecord): string {
        const playbooks = this.playbookService.playbooks();
        return this.recordService.getScopeDisplayLabel(decision, playbooks);
    }

    /**
     * Checks whether text is a single word or empty — used to conditionally
     * hide the "reason" field (single-word decisions don't need rationale).
     *
     * @param text — Text to evaluate
     * @returns True if the text contains zero or one word
     */
    isSingleWordText(text: string): boolean {
        if (!text) return true;
        const words = text.trim().split(/\s+/).filter(w => w.length > 0);
        return words.length <= 1;
    }

    /**
     * Truncates text for table cell display with an ellipsis suffix.
     *
     * @param text — Text to truncate
     * @param maxLength — Maximum character length before truncation
     * @returns Original text or truncated text with "..."
     */
    truncateText(text: string, maxLength: number): string {
        if (text.length <= maxLength) return text;
        return text.substring(0, maxLength) + '...';
    }

    /** Check if a record is stale (unused for >6 months or never used).
     * R14-C05: Compute threshold dynamically on each call instead of once at construction.
     * A class field initializer runs once at component instantiation — in long-lived sessions
     * (hours open) the threshold becomes stale, causing wrong stale badge states.
     */
    isRecordStale(record: TranslationRecord): boolean {
        if (!record.lastUsedAt) return true; // Never used
        const threshold = new Date(Date.now() - STALE_THRESHOLD_MS).toISOString();
        return record.lastUsedAt < threshold;
    }

    /** Get a human-readable stale tooltip for a record. */
    getStaleTooltip(record: TranslationRecord): string {
        if (!record.lastUsedAt) return 'Never used since creation';
        const months = Math.floor(
            (Date.now() - new Date(record.lastUsedAt).getTime()) / (30 * 24 * 60 * 60 * 1000),
        );
        return `Unused for ${months} month${months !== 1 ? 's' : ''} — review or archive`;
    }

    // ── Detail Panel Methods ──

    /** Opens the detail panel for an existing record (view/edit). */
    openDetailPanel(record: TranslationRecord | null): void {
        this.showSettings.set(false);
        this.detailPanelRecord.set(record);
        this.detailPanelWidthPx.set(this.clampDetailPanelWidth(this.detailPanelWidthPx()));
        this.showDetailPanel.set(true);
        this.closeActionMenu();
    }

    /** Closes the detail panel and resets the saving guard. */
    closeDetailPanel(): void {
        this.showDetailPanel.set(false);
        this.detailPanelRecord.set(null);
        this.saving.set(false);
        this.stopDetailResize();
    }

    /** Starts resizing the split between the records table and detail drawer. */
    startDetailResize(event: PointerEvent): void {
        if (!isPlatformBrowser(this.platformId)) return;
        event.preventDefault();
        event.stopPropagation();
        this.stopDetailResize();
        this.isDetailResizing.set(true);
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const onMove = (moveEvent: PointerEvent) => {
            moveEvent.preventDefault();
            this.resizeDetailPanelFromX(moveEvent.clientX);
        };
        const onUp = () => this.stopDetailResize();

        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp, { once: true });
        this.detailResizeCleanup = () => {
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            this.isDetailResizing.set(false);
        };
        this.resizeDetailPanelFromX(event.clientX);
    }

    /** Keyboard-accessible width adjustment for the detail drawer. */
    adjustDetailPanelWidth(delta: number): void {
        this.detailPanelWidthPx.update(width => this.clampDetailPanelWidth(width + delta));
    }

    /** Restores the default split width. */
    resetDetailPanelWidth(event?: Event): void {
        event?.preventDefault();
        event?.stopPropagation();
        this.detailPanelWidthPx.set(this.clampDetailPanelWidth(420));
    }

    private resizeDetailPanelFromX(clientX: number): void {
        const pageRect = (this.host.nativeElement.querySelector('.page') as HTMLElement | null)?.getBoundingClientRect();
        const rightEdge = pageRect?.right ?? window.innerWidth;
        this.detailPanelWidthPx.set(this.clampDetailPanelWidth(rightEdge - clientX - 10));
    }

    private clampDetailPanelWidth(width: number): number {
        const pageWidth = (this.host.nativeElement.querySelector('.page') as HTMLElement | null)?.getBoundingClientRect().width ?? window.innerWidth;
        const min = 352;
        const max = Math.max(min, Math.min(560, pageWidth - 300));
        return Math.round(Math.min(max, Math.max(min, width)));
    }

    private stopDetailResize(): void {
        this.detailResizeCleanup?.();
        this.detailResizeCleanup = null;
    }

    /** Handles save events from the detail panel. Persists to backend, closes panel on success. */
    onDetailPanelSave(event: { record: Partial<TranslationRecord>; isNew: boolean; existingId?: string }): void {
        // FIX R2-3: Guard against double-submit while save is in flight
        if (this.saving()) return;
        this.saving.set(true);

        if (event.isNew) {
            this.recordApiService.createRecord(event.record).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
                next: () => {
                    this.closeDetailPanel();
                    this.refreshNow();
                    this.loadAnalytics();
                    this.checkBackendConflicts(event.record);
                    this.toastService.success('Record created');
                },
                error: (err) => {
                    this.toastService.error(`Failed to create record: ${err?.message || 'Unknown error'}`);
                    this.saving.set(false); // Allow retry
                },
            });
        } else if (event.existingId) {
            this.recordApiService.updateRecord(event.existingId, event.record).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
                next: () => {
                    this.closeDetailPanel();
                    this.refreshNow();
                    // R13-U03: pass excludeId so the saved record isn't flagged as its own conflict
                    this.checkBackendConflicts(event.record, event.existingId);
                    this.toastService.success('Record updated');
                },
                error: (err) => {
                    this.saving.set(false);
                    if (err?.status === 409) {
                        this.toastService.warning('Record was modified by another user. Reloading latest version...');
                        // Re-fetch the record and reopen the panel with fresh data
                        this.recordApiService.getRecord(event.existingId!).pipe(
                            takeUntilDestroyed(this.destroyRef)
                        ).subscribe({
                            next: (freshRecord) => {
                                this.detailPanelRecord.set(freshRecord);
                            },
                            error: () => {
                                this.closeDetailPanel();
                                this.refreshNow();
                            },
                        });
                    } else {
                        this.toastService.error(`Failed to update record: ${err?.message || 'Unknown error'}`);
                    }
                },
            });
        }
    }

    /**
     * Checks for record conflicts from the backend after a create/update.
     * Calls the GET /conflicts endpoint to detect records with the same source text
     * but different translations, and shows a toast warning if any are found.
     */
    private checkBackendConflicts(record: Partial<TranslationRecord>, excludeId?: string): void {
        if (!record.sourceText || !record.sourceLang || !record.targetLang) return;

        // R13-C02/U03: Use RecordApiService.getConflictsForText() which:
        //  (a) uses the actual workspace ID (not hardcoded /workspaces/default/)
        //  (b) carries the Angular XSRF interceptor tokens
        //  (c) accepts excludeId to prevent the saved record from flagging itself as a conflict
        this.recordApiService.getConflictsForText(
            record.sourceText, record.sourceLang, record.targetLang, excludeId,
        ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (res) => {
                const conflicts = res.data ?? res.conflicts ?? [];
                if (conflicts.length > 0) {
                    this.toastService.warning(
                        `Warning: Record conflicts detected \u2014 ${conflicts.length} record(s) share the same source text with different translations`,
                    );
                }
            },
            error: () => { /* Silently ignore — record was already saved */ },
        });
    }

    /** Handles delete events from the detail panel. Closes panel on success only. */
    onDetailPanelDelete(id: string): void {
        this.recordApiService.deleteRecord(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: () => {
                this.closeDetailPanel();
                this.refreshNow();
                this.loadAnalytics();
                this.toastService.success('Record deleted');
            },
            error: (err) => {
                this.toastService.error(`Failed to delete record: ${err?.message || 'Unknown error'}`);
            },
        });
    }

    // ── Granularity Tab Methods ──

    /** Switches the active granularity tab without closing drawers or jumping scroll position. */
    selectGranularityTab(tab: RecordGranularity): void {
        if (this.activeGranularityTab() === tab) return;
        const currentScrollY = isPlatformBrowser(this.platformId) ? window.scrollY : 0;

        this.expandedConcepts.set(new Set());
        this.activeGranularityTab.set(tab);

        if (isPlatformBrowser(this.platformId)) {
            requestAnimationFrame(() => window.scrollTo({ top: currentScrollY, behavior: 'instant' as ScrollBehavior }));
        }
    }

    /** Returns a human-readable label for a granularity type. */
    tabLabel(tab: string): string {
        const labels: Record<string, string> = {
            TERM: 'Terms',
            PHRASE: 'Phrases',
            SENTENCE: 'Sentences',
        };
        return labels[tab] || tab;
    }

    /** Contextual create button label matching the active tab. */
    createButtonLabel = computed(() => {
        const labels: Record<string, string> = {
            TERM: 'New Term',
            PHRASE: 'New Phrase',
            SENTENCE: 'New Sentence',
        };
        return labels[this.activeGranularityTab()] || 'New Record';
    });

    /** Returns the active language pair from the filter, if set. */
    activeLangPair = computed((): { sourceLang: string; targetLang: string } | null => {
        const pair = this.langPairFilter();
        if (pair) {
            const [sourceLang, targetLang] = splitLangPair(pair);
            return { sourceLang, targetLang };
        }
        // Concept view uses separate source/target filters
        const source = this.sourceLangFilter();
        const target = this.targetLangFilter();
        if (source && target) return { sourceLang: source, targetLang: target };
        if (source) return { sourceLang: source, targetLang: '' };
        if (target) return { sourceLang: '', targetLang: target };
        return null;
    });

    // ── Delete Operations ──

    /**
     * Opens the single-delete confirmation modal for the given decision.
     *
     * @param decision — Decision to mark for deletion
     */
    confirmDelete(decision: TranslationRecord): void {
        this.recordToDelete.set(decision);
        this.showDeleteModal.set(true);
    }

    /** Closes the single-delete confirmation modal. */
    closeDeleteModal(): void {
        this.showDeleteModal.set(false);
        this.recordToDelete.set(null);
        this.saving.set(false);
    }

    /** Permanently deletes the decision staged in the delete modal. */
    deleteRecord(): void {
        const decision = this.recordToDelete();
        if (decision && !this.saving()) {
            this.saving.set(true); // Guard against double-click
            this.recordApiService.deleteRecord(decision.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
                next: () => {
                    this.closeDeleteModal();
                    this.refreshNow();
                    this.loadAnalytics(); // FIX R2-7: Analytics stale after delete-via-modal
                    this.toastService.success('Record deleted');
                },
                error: (err) => {
                    this.closeDeleteModal();
                    this.toastService.error(`Failed to delete: ${err?.message || 'Unknown error'}`);
                },
            });
        }
    }

    // ── Promote / Demote ──

    /**
     * Promotes a playbook-scoped decision to apply to all playbooks (scope ALL).
     *
     * @param decision — Decision to promote
     */
    promoteToAll(decision: TranslationRecord): void {
        this.recordApiService.updateRecord(decision.id, { scope: 'ALL', playbookKeys: [] }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: () => {
                this.refreshNow();
                this.toastService.success('Record promoted to ALL');
            },
            error: (err) => this.toastService.error(`Failed to promote: ${err?.message || 'Unknown error'}`),
        });
    }

    /**
     * Opens the demote modal, allowing the user to narrow a global decision
     * to a specific playbook.
     *
     * @param decision — Decision to demote
     */
    openDemoteModal(decision: TranslationRecord): void {
        this.recordToDemote.set(decision);
        this.demotePlaybookKey = '';
        this.showDemoteModal.set(true);
    }

    /** Closes the demote modal and resets the selected playbook key. */
    closeDemoteModal(): void {
        this.showDemoteModal.set(false);
        this.recordToDemote.set(null);
        this.demotePlaybookKey = '';
    }

    /** Applies the demotion, restricting the decision to the selected playbook. */
    demoteRecord(): void {
        const decision = this.recordToDemote();
        if (decision && this.demotePlaybookKey) {
            this.recordApiService.updateRecord(decision.id, {
                scope: 'THIS', playbookKeys: [this.demotePlaybookKey],
            }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
                next: () => {
                    // R14-U05: Close modal INSIDE next handler — not before subscribe().
                    // If API fails, modal stays open so the user can retry without reopening.
                    // Compare to deleteRecord() which correctly closes in the next handler.
                    this.closeDemoteModal();
                    this.refreshNow();
                    this.toastService.success('Record demoted to playbook');
                },
                error: (err) => this.toastService.error(`Failed to demote: ${err?.message || 'Unknown error'}`),
            });
            // R14-U05: Removed pre-subscribe closeDemoteModal() call that was here.
        }
    }

    /** Clears the selection set. */
    clearSelection(): void {
        this.selectedIds.set(new Set());
    }

    // ── Bulk Operations (delegated to RecordBulkActionsComponent) ──

    /** Handles bulk scope change. Per-record updates with error tracking. */
    onBulkScopeChanged(event: { ids: string[]; scope: RecordScope; playbookKeys: string[] }): void {
        if (event.ids.length > 50) {
            this.toastService.warning('Maximum 50 records at once. Please select fewer records.');
            return;
        }
        // R12-U02: Use mergeMap(id => ..., 5) to cap concurrent HTTP requests at 5.
        // The previous for-loop with subscribe fired ALL N requests simultaneously — up to 50
        // concurrent PUTs that cause request queuing, partial success, and backend DB contention.
        let succeeded = 0;
        let failed = 0;
        const failedIds: string[] = [];
        const total = event.ids.length;

        from(event.ids).pipe(
            // Max 5 concurrent requests — was N simultaneous (up to 50), causing DB contention
            mergeMap(id =>
                this.recordApiService.updateRecord(id, {
                    scope: event.scope, playbookKeys: event.playbookKeys,
                }).pipe(
                    // Per-item catchError: absorb individual failures so the stream continues
                    catchError(() => {
                        failed++;
                        failedIds.push(id);
                        return rxOf(null);
                    }),
                    mergeMap(res => { if (res !== null) succeeded++; return rxOf(null); }),
                ),
                BULK_CONCURRENCY,
            ),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            // R13-C05: Remove `next` handler — it fires N times (once per item), causing N toasts.
            // `complete` fires exactly once after all items finish — the only correct place for feedback.
            complete: () => this.onBulkOpDone(succeeded, failed, failedIds, total),
            // R14-C03: Handle stream-level errors (e.g. network drop mid-stream).
            // Per-item errors are already absorbed by catchError inside the mergeMap.
            // A stream error here means the `from()` itself failed — extremely unlikely
            // but without this handler the exporting state is never cleared.
            error: () => {
                this.selectedIds.set(new Set());
                this.toastService.error(`Bulk operation failed (${failed} of ${total} errors)`);
            },
        });
    }

    /** Handles bulk delete via backend stale bulk-action endpoint. */
    onBulkDeleted(ids: string[]): void {
        // FIX #7: Use 'delete' action (actual delete), not 'disable' (soft-disable).
        this.recordApiService.bulkStaleAction(ids, 'delete').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (res) => {
                this.refreshNow();
                this.loadAnalytics();
                this.selectedIds.set(new Set());
                // R11-03: Use res.data.affected (actual DB rows deleted) not ids.length (requested).
                // If some records were already deleted or had conflicts, the backend may delete fewer.
                const affected = res?.data?.affected ?? ids.length;
                this.toastService.success(`${affected} record${affected !== 1 ? 's' : ''} deleted`);
            },
            error: (err) => this.toastService.error(`Bulk delete failed: ${err?.message || 'Unknown error'}`),
        });
    }

    /** Handles bulk assign playbooks. Per-record updates with error tracking. */
    onBulkAssigned(event: { ids: string[]; playbookKeys: string[] }): void {
        if (event.ids.length > 50) {
            this.toastService.warning('Maximum 50 records at once. Please select fewer records.');
            return;
        }
        // R12-U02: Concurrency-limited to 5 simultaneous requests (same pattern as onBulkScopeChanged)
        let succeeded = 0;
        let failed = 0;
        const failedIds: string[] = [];
        const total = event.ids.length;

        from(event.ids).pipe(
            mergeMap(id =>
                this.recordApiService.updateRecord(id, {
                    scope: 'SELECTED', playbookKeys: event.playbookKeys,
                }).pipe(
                    catchError(() => {
                        failed++;
                        failedIds.push(id);
                        return rxOf(null);
                    }),
                    mergeMap(res => { if (res !== null) succeeded++; return rxOf(null); }),
                ),
                BULK_CONCURRENCY,
            ),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            // R13-C05: Remove `next` — fires N times per item. `complete` fires once after all done.
            complete: () => this.onBulkOpDone(succeeded, failed, failedIds, total),
            // R14-C03: Stream-level error handler — clears state if `from()` itself fails
            error: () => {
                this.selectedIds.set(new Set());
                this.toastService.error(`Bulk assign failed (${failed} of ${total} errors)`);
            },
        });
    }

    /** FIX #8: Shared completion handler for bulk ops — called from the `complete` handler only.
     * R15-C05: The `if (succeeded + failed < total) return` guard has been removed.
     * With `complete`-only subscribe (no `next`), `complete` fires exactly once after ALL items
     * finish, meaning `succeeded + failed` always equals `total` here — the guard was dead code
     * that misleadingly implied it could return early in normal operation.
     */
    private onBulkOpDone(succeeded: number, failed: number, failedIds: string[], total: number): void {
        this.refreshNow();
        this.loadAnalytics();
        if (failed > 0) {
            // Keep failed IDs selected so user can retry
            this.selectedIds.set(new Set(failedIds));
            this.toastService.warning(`${succeeded} succeeded, ${failed} failed — failed records remain selected`);
        } else {
            this.selectedIds.set(new Set());
            this.toastService.success(`${succeeded} records updated`);
        }
    }

    // ── Import / Export ──

    /** Opens the CSV import modal. */
    openImportModal(): void {
        this.showImportModal.set(true);
    }

    /** Closes the import modal. */
    closeImportModal(): void {
        this.showImportModal.set(false);
    }

    /** Handles import completion from RecordImportComponent — refreshes record list. */
    onImportComplete(event: { result: { imported: number; updated: number; skipped: number; errors: { row: number; error: string }[] }; sourceLang: string; targetLang: string }): void {
        this.showImportModal.set(false);
        // FIX #13: Show import result summary
        const r = event.result;
        const parts = [];
        if (r.imported > 0) parts.push(`${r.imported} imported`);
        if (r.updated > 0) parts.push(`${r.updated} updated`);
        if (r.skipped > 0) parts.push(`${r.skipped} skipped`);
        if (r.errors.length > 0) parts.push(`${r.errors.length} errors`);
        this.toastService.success(`Import complete: ${parts.join(', ')}`);
        this.refreshNow();
        this.loadAnalytics();
    }

    /** Delegates CSV export to RecordsExportService with current filter state. */
    exportCSV(): void {
        this.exportService.exportCSV(
            this.langPairFilter(),
            this.activeGranularityTab(),
            this.scopeFilter() ?? undefined,
            this.originFilter() ?? undefined,
            this.searchQuery() || undefined,
        );
    }

    /** Delegates translation export to RecordsExportService. */
    exportTranslations(): void {
        this.exportService.exportTranslations(this.langPairFilter());
    }

    /** Delegates TMX export to RecordsExportService. */
    exportTMX(): void {
        this.exportService.exportTMX(this.langPairFilter());
    }

    /** Delegates STR export to RecordsExportService. */
    exportSTR(): void {
        this.exportService.exportSTR(this.langPairFilter());
    }

    // ── Suggestions ──

    /** Load pending suggestion count for the badge. */
    loadSuggestionCount(): void {
        this.recordApiService.getSuggestionCount().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (count) => this.suggestionCount.set(count),
            error: () => {},
        });
    }

    /** Open the suggestions drawer. */
    openSuggestionDrawer(): void {
        this.showSuggestionDrawer.set(true);
    }

    /** Handle suggestion accepted — refresh count and switch to matching granularity tab. */
    onSuggestionAccepted(suggestion: RecordSuggestion): void {
        this.suggestionCount.update(c => Math.max(0, c - 1));
        // R11-04: Switch to the granularity tab that matches the accepted suggestion.
        // R14-U02: For legacy suggestions without granularity, detect from source term.
        const gran: string | undefined = suggestion.granularity
            || (suggestion.sourceTerm ? detectGranularity(suggestion.sourceTerm) : undefined);
        if (gran === 'TERM' || gran === 'PHRASE' || gran === 'SENTENCE') {
            this.activeGranularityTab.set(gran as RecordGranularity);
        } else {
            this.refreshNow();
        }
        this.loadSuggestionCount();
    }

    /** Handle suggestion dismissed — update badge count. */
    onSuggestionDismissed(): void {
        this.suggestionCount.update(c => Math.max(0, c - 1));
    }

    // ── Cross-Playbook Conflicts (delegated to RecordConflictsPanelComponent) ──

    /** Open the conflicts overlay panel. The child component handles loading. */
    openConflictsPanel(): void {
        this.showConflicts.set(true);
        // Give Angular a tick to render the child, then call open()
        setTimeout(() => this.conflictsPanel()?.open(), 0);
    }

    /** Called by the child when cross-playbook conflicts are loaded — updates parent badge count. */
    onConflictsLoaded(data: CrossPlaybookConflict[]): void {
        this.conflicts.set(data);
    }

    /** Open the stale review panel. The child component handles loading. */
    openStaleReview(): void {
        this.showStaleReview.set(true);
        // Defer so the child renders before we call open().
        setTimeout(() => this.staleReviewPanel()?.open(), 0);
    }

    // ── Merge Operations ──

    /** Whether the merge confirmation UI is visible. */
    showMergeConfirm = signal(false);
    /** Primary record ID for merge (the record that survives). */
    mergePrimaryId = signal<string | null>(null);
    /** Secondary record ID for merge (the record absorbed into the primary). */
    mergeSecondaryId = signal<string | null>(null);
    /** Whether a merge operation is in progress. */
    mergeInProgress = signal(false);

    /**
     * Merges two conflicting records into one. The primary record survives and
     * the secondary record's translation is added as a synonym. Uses the
     * RecordApiService.mergeRecords() backend endpoint.
     *
     * @param primaryId — ID of the record to keep as the primary
     * @param secondaryId — ID of the record to merge into the primary
     */
    mergeRecords(primaryId: string, secondaryId: string): void {
        this.mergeInProgress.set(true);

        this.recordApiService.mergeRecords(primaryId, secondaryId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (res) => {
                this.toastService.success('Records merged successfully');
                this.mergeInProgress.set(false);
                this.closeMergeConfirm();

                // R14-C08: Call refreshNow() to reload the backend-driven `filteredRecords` signal.
                // The in-memory `recordService.updateRecord/deleteRecord` calls below have NO effect
                // on the table — the table reads `filteredRecords` (backend-driven signal), not
                // `recordService.records()`. Without refreshNow(), the secondary record stays
                // visible in the table until the user manually changes a filter.
                this.refreshNow();
                this.loadAnalytics(); // Update tab badge counts after merge

                // Also update in-memory service for components that might use it (e.g. detail panel cache)
                const mergedRecord = res.data;
                if (mergedRecord) {
                    this.recordService.updateRecord(primaryId, mergedRecord, true);
                }
                this.recordService.deleteRecord(secondaryId);
            },
            error: () => {
                this.toastService.error('Failed to merge records');
                this.mergeInProgress.set(false);
            },
        });
    }

    /**
     * Opens the merge confirmation UI for two conflicting records.
     *
     * @param primaryId — ID of the record to keep
     * @param secondaryId — ID of the record to absorb
     */
    openMergeConfirm(primaryId: string, secondaryId: string): void {
        this.mergePrimaryId.set(primaryId);
        this.mergeSecondaryId.set(secondaryId);
        this.showMergeConfirm.set(true);
    }

    /** Closes the merge confirmation UI. */
    closeMergeConfirm(): void {
        this.showMergeConfirm.set(false);
        this.mergePrimaryId.set(null);
        this.mergeSecondaryId.set(null);
    }

    /** Confirms and executes the merge operation. */
    confirmMerge(): void {
        const primary = this.mergePrimaryId();
        const secondary = this.mergeSecondaryId();
        if (primary && secondary) {
            this.mergeRecords(primary, secondary);
        }
    }

    /** Helper for template: Object.entries() for iterating key-value pairs. */
    objectEntries(obj: Record<string, string> | null | undefined): [string, string][] {
        if (!obj) return [];
        return Object.entries(obj);
    }

    /** Template helper: truncate text with ellipsis. */
    truncateSnippet(text: string, max = 120): string {
        return text.length > max ? text.slice(0, max) + '...' : text;
    }

    /** Map language code to full name (e.g. "DE" → "German"). */
    private readonly langMap = new Map<string, string>(SUPPORTED_LANGUAGES.map(l => [l.code, l.label]));
    langLabel(code: string): string {
        return this.langMap.get(code.toUpperCase()) ?? code;
    }

    /** User-facing label for the health tier pill in the records table. */
    healthTierLabel(tier: string | null | undefined): string {
        switch ((tier ?? 'unclassified').toLowerCase()) {
            case 'gold':
                return 'Healthy';
            case 'silver':
                return 'Review';
            case 'bronze':
                return 'Attention';
            default:
                return 'Unclassified';
        }
    }

    /** Format synonyms for display: "text1 · text2 (context)" */
    formatSynonyms(synonyms: { text: string; context?: string }[]): string {
        return synonyms.map(s => s.context ? `${s.text} (${s.context})` : s.text).join(' · ');
    }

    /** Check if record has context conditions. */
    /** Get positive (non-forbidden) variants for a concept. */
    getPositiveVariants(conceptKey: string): TranslationRecord[] {
        return this.getConceptVariants(conceptKey).filter(r => !r.isNegative);
    }

    /** Pick the most useful record to show when opening a grouped concept. */
    private firstDetailRecordForConcept(conceptKey: string, variants = this.getConceptVariants(conceptKey)): TranslationRecord | null {
        return variants.find(record => !record.isNegative) ?? variants[0] ?? null;
    }

    /** Get negative (forbidden) variants for a specific language within a concept. */
    getNegativeVariants(conceptKey: string, targetLang: string): TranslationRecord[] {
        return this.getConceptVariants(conceptKey).filter(r => r.isNegative && r.targetLang === targetLang);
    }

    /** Get orphan negative variants (no matching positive record for that language). */
    getOrphanNegativeVariants(conceptKey: string): TranslationRecord[] {
        const variants = this.getConceptVariants(conceptKey);
        const positiveLangs = new Set(variants.filter(r => !r.isNegative).map(r => r.targetLang));
        return variants.filter(r => r.isNegative && !positiveLangs.has(r.targetLang));
    }

    /** Collect all unique synonym texts across all variants of a concept. */
    getConceptSynonyms(conceptKey: string): string[] {
        const variants = this.getConceptVariants(conceptKey);
        const seen = new Set<string>();
        const result: string[] = [];
        for (const v of variants) {
            if (!v.synonyms) continue;
            for (const s of v.synonyms) {
                const key = s.text.toLowerCase();
                if (!seen.has(key)) {
                    seen.add(key);
                    result.push(s.text);
                }
            }
        }
        return result;
    }

    hasContextConditions(record: TranslationRecord): boolean {
        return !!record.contextConditions && Object.keys(record.contextConditions).length > 0;
    }

    /** Format context conditions as "Audience: Youth · Content Type: Marketing" */
    private readonly conditionLabels: Record<string, string> = {
        audience: 'Audience', content_type: 'Content Type',
        surface: 'Surface', translation_mode: 'Translation Mode',
    };
    formatConditions(conditions: Record<string, string> | null | undefined): string {
        if (!conditions) return '';
        return Object.entries(conditions)
            .map(([k, v]) => `${this.conditionLabels[k] ?? k}: ${v}`)
            .join(' · ');
    }

    /** Template helper: get human label for a context condition key. */
    conditionLabel(key: string): string {
        return this.conditionLabels[key] ?? key;
    }

}
