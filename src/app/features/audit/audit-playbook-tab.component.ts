// ============================================================================
// AUDIT PLAYBOOK TAB — Playbook Version Change History
// ============================================================================
// Displays a paginated, searchable list of playbook version snapshots.
// Each row can be expanded to reveal a diff of the changes grouped by
// playbook section (Identity, Voice & Tone, Vocabulary, etc.).

import { Component, signal, computed, inject, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuditService } from './audit.service';
import { PlaybookChangeQueryFilters, PlaybookVersion } from './audit.models';
import { PlaybookDiffItem } from '../../shared/models';
import { getSectionFromPath, formatDiffPath, getUniqueSections } from '../../shared/utils/json-diff';

/**
 * AuditPlaybookTabComponent — Playbook version-change audit log.
 *
 * - Filterable by playbook (custom dropdown)
 * - Full-text search across version metadata
 * - Expandable rows showing section-grouped JSON diffs
 * - Paginated (15 items per page)
 */
@Component({
    selector: 'app-audit-playbook-tab',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './audit-playbook-tab.component.html',
    styleUrl: './audit-playbook-tab.component.css',
})
export class AuditPlaybookTabComponent implements OnDestroy {
    private auditService = inject(AuditService);

    // ── State ──────────────────────────────────────────────────────────────

    /** Active query filters (playbook key, date range, etc.). */
    filters = signal<PlaybookChangeQueryFilters>({});
    /** Current pagination page (1-based). */
    currentPage = signal(1);
    /** ID of the currently expanded version row (null = none). */
    expandedVersion = signal<string | null>(null);
    /** Full-text search query entered by the user. */
    searchQuery = signal('');

    // ── Dropdown State ─────────────────────────────────────────────────────

    /** Whether the playbook filter dropdown is open. */
    showPlaybookDropdown = signal(false);

    /** Document click listener reference for dropdown auto-close. */
    private documentClickListener: (() => void) | null = null;

    constructor() {
        if (typeof document !== 'undefined') {
            this.documentClickListener = () => {
                this.showPlaybookDropdown.set(false);
            };
            document.addEventListener('click', this.documentClickListener);
        }
    }

    ngOnDestroy(): void {
        if (this.documentClickListener) {
            document.removeEventListener('click', this.documentClickListener);
            this.documentClickListener = null;
        }
    }

    // ── Computed ────────────────────────────────────────────────────────────

    /** Unique playbooks extracted from all version snapshots (for filter dropdown). */
    availablePlaybooks = computed(() => this.auditService.getUniquePlaybooksFromVersions());

    /** Paginated + filtered version history with search applied. */
    paginatedData = computed(() => {
        const search = this.searchQuery().toLowerCase().trim();
        const filtersWithSearch: PlaybookChangeQueryFilters = {
            ...this.filters(),
            searchQuery: search || undefined
        };
        return this.auditService.queryPlaybookChanges(filtersWithSearch, this.currentPage(), 15);
    });

    /** Visible page numbers for the pagination bar (with ellipsis markers as −1). */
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

    // ── Filter Methods ─────────────────────────────────────────────────────

    /**
     * Updates a single query filter and resets pagination.
     *
     * @param key — Filter key to update
     * @param value — New filter value (empty string clears the filter)
     */
    updateFilter(key: keyof PlaybookChangeQueryFilters, value: string): void {
        this.filters.update(f => ({
            ...f,
            [key]: value || undefined
        }));
        this.currentPage.set(1);
        this.expandedVersion.set(null);
    }

    /** Navigates to the given page number (clamped to valid range). */
    goToPage(page: number): void {
        if (page >= 1 && page <= this.paginatedData().totalPages) {
            this.currentPage.set(page);
            this.expandedVersion.set(null);
        }
    }

    /** Toggles the expanded state of a version row. */
    toggleExpand(versionId: string): void {
        this.expandedVersion.set(this.expandedVersion() === versionId ? null : versionId);
    }

    // ── Dropdown Methods ───────────────────────────────────────────────────

    /** Toggles the playbook filter dropdown open/closed. */
    togglePlaybookDropdown(): void {
        this.showPlaybookDropdown.update(v => !v);
    }

    /**
     * Selects a playbook in the filter dropdown and closes it.
     *
     * @param key — Playbook key to filter by (empty string = all)
     */
    selectPlaybook(key: string): void {
        this.updateFilter('playbookKey', key);
        this.showPlaybookDropdown.set(false);
    }

    /** Returns the display label for the current playbook filter selection. */
    getPlaybookFilterLabel(): string {
        const key = this.filters().playbookKey;
        if (!key) return 'All Playbooks';
        const found = this.availablePlaybooks().find(p => p.key === key);
        return found?.name ?? key;
    }

    // ── Display Helpers ────────────────────────────────────────────────────

    /**
     * Returns the display name for a playbook version (from its content JSON).
     *
     * @param version — The playbook version record
     */
    getPlaybookName(version: PlaybookVersion): string {
        return version.contentJson?.name || version.playbookKey;
    }

    /** Extracts unique section names from a diff array for grouped display. */
    getDiffSections(diffJson: PlaybookDiffItem[]): string[] {
        return getUniqueSections(diffJson);
    }

    /** Filters diff items to those belonging to a specific section. */
    getDiffsForSection(diffJson: PlaybookDiffItem[], section: string): PlaybookDiffItem[] {
        return diffJson.filter(item => getSectionFromPath(item.path) === section);
    }

    /** Formats a JSON path into a human-readable field label. */
    formatPath(path: string): string {
        return formatDiffPath(path);
    }

    /** Truncates a value to 80 characters for compact row display. */
    truncateValue(value: any): string {
        if (value === null || value === undefined) return '';
        const str = typeof value === 'string' ? value : JSON.stringify(value);
        return str.length > 80 ? str.substring(0, 77) + '...' : str;
    }

    // ── Formatting ─────────────────────────────────────────────────────────

    /** Formats an ISO timestamp as a relative time string (e.g. '3h ago'). */
    formatRelativeTime(isoString: string): string {
        return this.auditService.formatRelativeTime(isoString);
    }

    /** Formats an ISO timestamp as a full locale date string. */
    formatFullDate(isoString: string): string {
        return this.auditService.formatFullDate(isoString);
    }

    // ── Search ─────────────────────────────────────────────────────────────

    /** Updates the search query and resets pagination to page 1. */
    onSearchChange(value: string): void {
        this.searchQuery.set(value);
        this.currentPage.set(1);
    }

    /** Clears the search query and resets pagination. */
    clearSearch(): void {
        this.searchQuery.set('');
        this.currentPage.set(1);
    }
}
