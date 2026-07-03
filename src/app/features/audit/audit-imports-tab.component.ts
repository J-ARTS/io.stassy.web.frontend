// ============================================================================
// AUDIT IMPORTS TAB — Decision import history with filtering and pagination
// ============================================================================
// Displays a chronological list of bulk decision imports (CSV, TMX, XLSX)
// with per-user filtering, expandable batch details, error summaries, and
// paginated navigation. Used as a child tab within the AuditComponent.

import { Component, signal, computed, inject, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuditService } from './audit.service';
import { ImportQueryFilters, ImportBatch } from './audit.models';

@Component({
    selector: 'app-audit-imports-tab',
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        <!-- Filter Bar - Dropdown Style -->
        <div class="filter-bar">
            <div class="filter-dropdowns">
                <!-- User Filter Dropdown -->
                <div class="filter-dropdown" [class.open]="showUserDropdown()">
                    <button
                        class="filter-dropdown-trigger"
                        (click)="toggleUserDropdown(); $event.stopPropagation()"
                    >
                        <span>{{ getSelectedUserLabel() }}</span>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M6 9l6 6 6-6"/>
                        </svg>
                    </button>
                    @if (showUserDropdown()) {
                        <div class="filter-dropdown-menu" (click)="$event.stopPropagation()">
                            <button
                                class="filter-option"
                                [class.active]="!filters().createdByUserId"
                                (click)="selectUser('')"
                            >
                                <span>All users</span>
                                @if (!filters().createdByUserId) {
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M20 6L9 17l-5-5"/>
                                    </svg>
                                }
                            </button>
                            @for (actor of uniqueActors(); track actor.userId) {
                                <button
                                    class="filter-option"
                                    [class.active]="filters().createdByUserId === actor.userId"
                                    (click)="selectUser(actor.userId)"
                                >
                                    <span>{{ actor.name }}</span>
                                    @if (filters().createdByUserId === actor.userId) {
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <path d="M20 6L9 17l-5-5"/>
                                        </svg>
                                    }
                                </button>
                            }
                        </div>
                    }
                </div>
            </div>
        </div>

        <!-- Results Info -->
        <div class="results-info">
            {{ paginatedData().total }} decision import{{ paginatedData().total !== 1 ? 's' : '' }}
            @if (paginatedData().totalPages > 1) {
                <span class="page-info">· Page {{ currentPage() }} of {{ paginatedData().totalPages }}</span>
            }
        </div>

        <!-- Imports List -->
        @if (paginatedData().items.length === 0) {
            <div class="empty-state">
                <div class="empty-illustration">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/>
                    </svg>
                </div>
                <h2 class="empty-headline">No decision imports yet</h2>
                <p class="empty-description">
                    When you bulk import translation decisions (CSV, TMX, XLSX) from the Decisions page,
                    the import history will appear here.
                </p>
            </div>
        } @else {
            <div class="imports-list">
                @for (batch of paginatedData().items; track batch.id) {
                    <div class="import-card" [class.expanded]="expandedBatch() === batch.id" (click)="toggleExpand(batch.id)">
                        <div class="import-header">
                            <div class="import-icon">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                                    <path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>
                                </svg>
                            </div>
                            <div class="import-info">
                                <div class="import-title">
                                    <span class="file-name">{{ batch.fileName }}</span>
                                    <span class="file-type-badge">{{ batch.fileType.toUpperCase() }}</span>
                                </div>
                                <div class="import-meta">
                                    <span class="import-by">{{ batch.createdByName || 'Unknown' }}</span>
                                    <span class="import-time">{{ formatRelativeTime(batch.createdAt) }}</span>
                                </div>
                            </div>
                            <div class="import-stats">
                                <div class="stat-item success">
                                    <span class="stat-value">{{ batch.importedCount }}</span>
                                    <span class="stat-label">Imported</span>
                                </div>
                                @if (batch.updatedCount > 0) {
                                    <div class="stat-item updated">
                                        <span class="stat-value">{{ batch.updatedCount }}</span>
                                        <span class="stat-label">Updated</span>
                                    </div>
                                }
                                @if (batch.skippedCount > 0) {
                                    <div class="stat-item skipped">
                                        <span class="stat-value">{{ batch.skippedCount }}</span>
                                        <span class="stat-label">Skipped</span>
                                    </div>
                                }
                                @if (batch.errorCount > 0) {
                                    <div class="stat-item error">
                                        <span class="stat-value">{{ batch.errorCount }}</span>
                                        <span class="stat-label">Errors</span>
                                    </div>
                                }
                            </div>
                            <div class="expand-icon" [class.rotated]="expandedBatch() === batch.id">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M6 9l6 6 6-6"/>
                                </svg>
                            </div>
                        </div>

                        @if (expandedBatch() === batch.id) {
                            <div class="import-details">
                                <div class="detail-grid">
                                    <div class="detail-item">
                                        <span class="detail-label">Batch ID</span>
                                        <span class="detail-value mono">{{ batch.id }}</span>
                                    </div>
                                    <div class="detail-item">
                                        <span class="detail-label">Total Rows</span>
                                        <span class="detail-value">{{ batch.rowCount }}</span>
                                    </div>
                                    <div class="detail-item">
                                        <span class="detail-label">Applied Scope</span>
                                        <span class="detail-value">{{ formatScope(batch.appliedScope) }}</span>
                                    </div>
                                    <div class="detail-item">
                                        <span class="detail-label">Imported At</span>
                                        <span class="detail-value">{{ formatFullDate(batch.createdAt) }}</span>
                                    </div>
                                    @if (batch.playbookKeys && batch.playbookKeys.length > 0) {
                                        <div class="detail-item full-width">
                                            <span class="detail-label">Applied to Playbooks</span>
                                            <span class="detail-value">{{ batch.playbookKeys.join(', ') }}</span>
                                        </div>
                                    }
                                </div>

                                @if (batch.errors && batch.errors.length > 0) {
                                    <div class="errors-section">
                                        <h4>Import Errors</h4>
                                        <div class="errors-list">
                                            @for (error of batch.errors; track error.row) {
                                                <div class="error-item">
                                                    <span class="error-row">Row {{ error.row }}</span>
                                                    <span class="error-message">{{ error.message }}</span>
                                                    @if (error.sourceText) {
                                                        <span class="error-source">"{{ truncate(error.sourceText, 40) }}"</span>
                                                    }
                                                </div>
                                            }
                                        </div>
                                    </div>
                                }
                            </div>
                        }
                    </div>
                }
            </div>

            <!-- Pagination -->
            @if (paginatedData().totalPages > 1) {
                <div class="pagination">
                    <button
                        class="page-btn"
                        [disabled]="currentPage() === 1"
                        (click)="goToPage(currentPage() - 1)"
                    >
                        ← Previous
                    </button>
                    <div class="page-numbers">
                        @for (page of visiblePages(); track page) {
                            @if (page === -1) {
                                <span class="page-ellipsis">...</span>
                            } @else {
                                <button
                                    class="page-num"
                                    [class.active]="page === currentPage()"
                                    (click)="goToPage(page)"
                                >
                                    {{ page }}
                                </button>
                            }
                        }
                    </div>
                    <button
                        class="page-btn"
                        [disabled]="currentPage() === paginatedData().totalPages"
                        (click)="goToPage(currentPage() + 1)"
                    >
                        Next →
                    </button>
                </div>
            }
        }
    `,
    styles: [`
        /* Filter Bar - Dropdown Style */
        .filter-bar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 1.5rem;
            padding: 1rem 0;
            margin-bottom: 1rem;
            border-bottom: 1px solid var(--border-light);
        }

        /* Filter Dropdowns */
        .filter-dropdowns {
            display: flex;
            gap: 0.75rem;
        }

        .filter-dropdown {
            position: relative;
        }

        .filter-dropdown-trigger {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.5rem 1rem;
            background: white;
            border: 1px solid var(--border-light);
            border-radius: 100px;
            cursor: pointer;
            transition: all 0.15s ease;
            font-family: var(--font-ui);
            font-size: 0.8125rem;
            color: var(--charcoal);
        }

        .filter-dropdown-trigger:hover {
            border-color: var(--slate-400);
        }

        .filter-dropdown.open .filter-dropdown-trigger {
            border-color: var(--slate-400);
            box-shadow: 0 2px 8px rgba(100, 116, 139, 0.15);
        }

        .filter-dropdown-menu {
            position: absolute;
            top: calc(100% + 4px);
            left: 0;
            min-width: 180px;
            background: white;
            border: 1px solid var(--border-light);
            border-radius: 8px;
            box-shadow: 0 4px 20px rgba(26, 21, 18, 0.12);
            z-index: 100;
            padding: 0.25rem 0;
            animation: dropdownReveal 0.15s ease-out;
        }

        @keyframes dropdownReveal {
            from {
                opacity: 0;
                transform: translateY(-4px);
            }
            to {
                opacity: 1;
                transform: translateY(0);
            }
        }

        .filter-option {
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            padding: 0.5rem 1rem;
            background: transparent;
            border: none;
            cursor: pointer;
            font-family: var(--font-ui);
            font-size: 0.8125rem;
            color: var(--charcoal);
            text-align: left;
            transition: background 0.15s;
        }

        .filter-option:hover {
            background: rgba(100, 116, 139, 0.06);
        }

        .filter-option.active {
            background: rgba(100, 116, 139, 0.08);
        }

        .filter-option svg {
            color: var(--slate-600);
            flex-shrink: 0;
        }


        /* Results Info */
        .results-info {
            font-size: 0.8125rem;
            color: var(--muted);
            margin-bottom: 1.5rem;
        }

        .page-info {
            color: var(--stone);
        }

        /* Imports List */
        .imports-list {
            display: flex;
            flex-direction: column;
            gap: var(--space-3);
        }

        .import-card {
            background: white;
            border: 1px solid var(--border-light);
            border-radius: 12px;
            overflow: hidden;
            cursor: pointer;
            transition: all 0.2s;
        }
        .import-card:hover {
            border-color: var(--border);
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
        }
        .import-card.expanded {
            border-color: var(--slate-300);
        }

        .import-header {
            display: flex;
            align-items: center;
            gap: var(--space-4);
            padding: var(--space-4);
        }

        .import-icon {
            width: 48px;
            height: 48px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: rgba(139, 126, 176, 0.1);
            color: var(--activity-purple);
            border-radius: 12px;
            flex-shrink: 0;
        }

        .import-info {
            flex: 1;
            min-width: 0;
        }
        .import-title {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            margin-bottom: var(--space-1);
        }
        .file-name {
            font-size: var(--text-sm);
            font-weight: 600;
            color: var(--charcoal);
        }
        .file-type-badge {
            font-size: var(--text-xs);
            font-weight: 600;
            padding: 2px 6px;
            background: var(--warm-100);
            color: var(--stone);
            border-radius: 4px;
        }
        .import-meta {
            display: flex;
            gap: var(--space-3);
            font-size: var(--text-xs);
            color: var(--muted);
        }
        .import-by {
            font-weight: 500;
        }

        .import-stats {
            display: flex;
            gap: var(--space-3);
        }
        .stat-item {
            display: flex;
            flex-direction: column;
            align-items: center;
            padding: var(--space-2) var(--space-3);
            border-radius: 8px;
            min-width: 60px;
        }
        .stat-item.success {
            background: var(--status-success-bg);
        }
        .stat-item.success .stat-value {
            color: var(--status-success);
        }
        .stat-item.updated {
            background: var(--status-info-bg);
        }
        .stat-item.updated .stat-value {
            color: var(--status-info);
        }
        .stat-item.skipped {
            background: var(--status-warning-bg);
        }
        .stat-item.skipped .stat-value {
            color: var(--status-warning);
        }
        .stat-item.error {
            background: var(--status-neutral-bg);
        }
        .stat-item.error .stat-value {
            color: var(--charcoal);
        }
        .stat-value {
            font-size: var(--text-lg);
            font-weight: 600;
        }
        .stat-label {
            font-size: var(--text-xs);
            color: var(--muted);
        }

        .expand-icon {
            color: var(--muted);
            transition: transform 0.2s;
        }
        .expand-icon.rotated {
            transform: rotate(180deg);
        }

        /* Import Details */
        .import-details {
            padding: 0 var(--space-4) var(--space-4);
            border-top: 1px solid var(--border-light);
            background: var(--warm-50);
        }

        .detail-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: var(--space-3);
            padding: var(--space-4) 0;
        }
        .detail-item {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .detail-item.full-width {
            grid-column: 1 / -1;
        }
        .detail-label {
            font-size: var(--text-xs);
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }
        .detail-value {
            font-size: var(--text-sm);
            color: var(--charcoal);
        }
        .detail-value.mono {
            font-family: var(--font-mono);
            font-size: var(--text-xs);
        }

        .errors-section {
            padding-top: var(--space-3);
            border-top: 1px solid var(--border-light);
        }
        .errors-section h4 {
            font-size: var(--text-sm);
            font-weight: 600;
            color: var(--charcoal);
            margin: 0 0 var(--space-3) 0;
        }
        .errors-list {
            display: flex;
            flex-direction: column;
            gap: var(--space-2);
        }
        .error-item {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            padding: var(--space-2) var(--space-3);
            background: var(--status-neutral-bg);
            border: 1px solid var(--border-light);
            border-radius: 6px;
            font-size: var(--text-sm);
        }
        .error-row {
            font-weight: 600;
            color: var(--charcoal);
            white-space: nowrap;
        }
        .error-message {
            color: var(--charcoal);
        }
        .error-source {
            color: var(--muted);
            font-style: italic;
        }

        /* Empty State (Left-aligned) */
        .empty-state {
            text-align: left;
            padding: 3rem 0;
            max-width: 480px;
        }

        .empty-illustration {
            width: 80px;
            height: 80px;
            margin: 0 0 1.5rem 0;
            display: flex;
            align-items: center;
            justify-content: center;
            background: var(--warm-100);
            border-radius: 16px;
            color: var(--muted);
        }

        .empty-illustration svg {
            width: 40px;
            height: 40px;
        }

        .empty-headline {
            font-family: var(--font-display);
            font-size: 1.25rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0 0 0.75rem 0;
        }

        .empty-description {
            font-size: 0.9375rem;
            line-height: 1.6;
            color: var(--muted);
            margin: 0;
        }

        /* Pagination (Left-aligned) */
        .pagination {
            display: flex;
            justify-content: flex-start;
            align-items: center;
            gap: var(--space-2);
            padding: var(--space-4) 0;
        }
        .page-btn {
            padding: var(--space-2) var(--space-3);
            font-size: var(--text-sm);
            font-weight: 500;
            color: var(--stone);
            background: white;
            border: 1px solid var(--border);
            border-radius: 6px;
            cursor: pointer;
            transition: all 0.15s;
        }
        .page-btn:hover:not(:disabled) {
            background: var(--warm-100);
            color: var(--charcoal);
        }
        .page-btn:disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }
        .page-numbers {
            display: flex;
            gap: var(--space-1);
        }
        .page-num {
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: var(--text-sm);
            font-weight: 500;
            color: var(--stone);
            background: white;
            border: 1px solid var(--border);
            border-radius: 6px;
            cursor: pointer;
            transition: all 0.15s;
        }
        .page-num:hover {
            background: var(--warm-100);
        }
        .page-num.active {
            background: var(--charcoal);
            color: white;
            border-color: var(--charcoal);
        }
        .page-ellipsis {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 32px;
            color: var(--muted);
        }

        /* Responsive */
        @media (max-width: 768px) {
            .filter-bar {
                flex-wrap: wrap;
            }
            .filter-group {
                flex: 1;
                min-width: 120px;
            }
            .export-btn {
                width: 100%;
                justify-content: center;
            }
            .import-stats {
                flex-wrap: wrap;
                gap: var(--space-2);
            }
            .stat-item {
                min-width: 50px;
                padding: var(--space-1) var(--space-2);
            }
        }
    `]
})
/**
 * AuditImportsTabComponent — Displays decision import batch history.
 *
 * - Lists all bulk import batches with file name, type, actor, and outcome stats.
 * - Supports user-based filtering via a dropdown populated from unique actors.
 * - Each batch card expands to show batch ID, row count, scope, timestamps, and errors.
 * - Provides client-side pagination with smart page-number windowing.
 * - Registers a global click listener to auto-close the user filter dropdown.
 */
export class AuditImportsTabComponent implements OnDestroy {
    private auditService = inject(AuditService);

    /** Bound reference to the global click handler so it can be removed on destroy. */
    private documentClickListener: (() => void) | null = null;

    /** Active query filters (currently supports filtering by `createdByUserId`). */
    filters = signal<ImportQueryFilters>({});

    /** Current page number for the paginated import list (1-based). */
    currentPage = signal(1);

    /** ID of the currently expanded batch card, or null if none is expanded. */
    expandedBatch = signal<string | null>(null);

    /** Whether the user-filter dropdown menu is visible. */
    showUserDropdown = signal(false);

    /** Registers a document-level click listener to dismiss the dropdown on outside clicks. */
    constructor() {
        if (typeof document !== 'undefined') {
            this.documentClickListener = () => {
                this.showUserDropdown.set(false);
            };
            document.addEventListener('click', this.documentClickListener);
        }
    }

    /** Removes the global click listener to prevent memory leaks. */
    ngOnDestroy(): void {
        if (this.documentClickListener) {
            document.removeEventListener('click', this.documentClickListener);
        }
    }

    /**
     * Paginated import batch results — derives from current filters and page.
     * Returns an object with `items`, `total`, and `totalPages`.
     */
    paginatedData = computed(() =>
        this.auditService.queryImports(this.filters(), this.currentPage(), 15)
    );

    /** De-duplicated list of actors who have performed imports, for the filter dropdown. */
    uniqueActors = computed(() => this.auditService.getUniqueActors());

    /**
     * Computes the visible page numbers for the pagination controls.
     * Uses a windowed approach: always shows page 1 and the last page,
     * with ellipsis (-1) placeholders when the range is too large.
     */
    visiblePages = computed(() => {
        const total = this.paginatedData().totalPages;
        const current = this.currentPage();
        const pages: number[] = [];

        if (total <= 7) {
            for (let i = 1; i <= total; i++) pages.push(i);
        } else {
            pages.push(1);
            if (current > 3) pages.push(-1);
            for (let i = Math.max(2, current - 1); i <= Math.min(total - 1, current + 1); i++) {
                pages.push(i);
            }
            if (current < total - 2) pages.push(-1);
            pages.push(total);
        }

        return pages;
    });

    /**
     * Updates a single filter field and resets pagination to page 1.
     * Collapses any expanded batch card when filters change.
     *
     * @param key — The filter property to update (e.g. 'createdByUserId')
     * @param value — The new filter value; empty string clears the filter
     */
    updateFilter(key: keyof ImportQueryFilters, value: string): void {
        this.filters.update(f => ({
            ...f,
            [key]: value || undefined
        }));
        this.currentPage.set(1);
        this.expandedBatch.set(null);
    }

    /** Toggles the visibility of the user-filter dropdown menu. */
    toggleUserDropdown(): void {
        this.showUserDropdown.update(v => !v);
    }

    /**
     * Selects a user in the filter dropdown and closes the menu.
     *
     * @param userId — User ID to filter by, or empty string for "All users"
     */
    selectUser(userId: string): void {
        this.updateFilter('createdByUserId', userId);
        this.showUserDropdown.set(false);
    }

    /**
     * Returns the display label for the user-filter dropdown trigger button.
     * Shows "All users" when no filter is active, otherwise the actor's name.
     *
     * @returns Human-readable label for the currently selected user filter
     */
    getSelectedUserLabel(): string {
        const userId = this.filters().createdByUserId;
        if (!userId) return 'All users';
        const actor = this.uniqueActors().find(a => a.userId === userId);
        return actor?.name || userId;
    }

    /**
     * Navigates to the given page number, collapsing any expanded batch.
     * No-op if the page is out of bounds.
     *
     * @param page — 1-based page number to navigate to
     */
    goToPage(page: number): void {
        if (page >= 1 && page <= this.paginatedData().totalPages) {
            this.currentPage.set(page);
            this.expandedBatch.set(null);
        }
    }

    /**
     * Toggles the expanded/collapsed state of a batch detail card.
     *
     * @param batchId — ID of the import batch to expand or collapse
     */
    toggleExpand(batchId: string): void {
        this.expandedBatch.set(this.expandedBatch() === batchId ? null : batchId);
    }

    /** Exports the currently filtered import batches as a CSV file download. */
    exportCSV(): void {
        const csv = this.auditService.exportImportsToCSV(this.filters());
        this.downloadCSV(csv, 'imports-export.csv');
    }

    /**
     * Creates a Blob from CSV content and triggers a browser file download.
     *
     * @param content — Raw CSV string to write to the file
     * @param filename — Suggested download filename
     */
    private downloadCSV(content: string, filename: string): void {
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        URL.revokeObjectURL(link.href);
    }

    /**
     * Converts a scope code (ALL, THIS, OTHER) to a human-readable label.
     *
     * @param scope — Raw scope string from the import batch
     * @returns Friendly label such as "All Playbooks"
     */
    formatScope(scope: string): string {
        const scopeMap: Record<string, string> = {
            'ALL': 'All Playbooks',
            'THIS': 'Specific Playbooks',
            'OTHER': 'Other Playbooks'
        };
        return scopeMap[scope] ?? scope;
    }

    /**
     * Truncates a string to the given maximum length, appending an ellipsis if needed.
     *
     * @param text — Input string to truncate
     * @param maxLength — Maximum allowed character count (including ellipsis)
     * @returns The original string, or a truncated version ending with "..."
     */
    truncate(text: string, maxLength: number): string {
        if (text.length <= maxLength) return text;
        return text.substring(0, maxLength - 3) + '...';
    }

    /**
     * Formats an ISO timestamp as a relative time string (e.g. "5m ago", "2d ago").
     *
     * @param isoString — ISO 8601 timestamp
     * @returns Human-readable relative time
     */
    formatRelativeTime(isoString: string): string {
        return this.auditService.formatRelativeTime(isoString);
    }

    /**
     * Formats an ISO timestamp as a full locale-specific date string.
     *
     * @param isoString — ISO 8601 timestamp
     * @returns Formatted date string (e.g. "Mar 14, 2026, 2:30 PM")
     */
    formatFullDate(isoString: string): string {
        return this.auditService.formatFullDate(isoString);
    }
}
