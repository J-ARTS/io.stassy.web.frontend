// ============================================================================
// AUDIT APPROVALS TAB — Translation Approval History
// ============================================================================
// Displays a paginated, searchable list of translation approval records.
// Filterable by playbook, language pair, and actor. Each row can be
// expanded for full source/target text and reviewer details.

import { Component, signal, computed, inject, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuditService } from './audit.service';
import { PlaybookService } from '../playbooks/playbook.service';
import { ApprovalQueryFilters, TranslationApproval } from './audit.models';
import { formatLanguageName, formatLanguagePair } from '../../shared/utils/language-display';

/**
 * AuditApprovalsTabComponent — Translation approval audit log.
 *
 * - Filterable by playbook (custom dropdown) and language pair
 * - Full-text search across source/target text
 * - Expandable rows showing full approval details
 * - CSV export of filtered results
 * - Paginated (15 items per page)
 */
@Component({
    selector: 'app-audit-approvals-tab',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './audit-approvals-tab.component.html',
    styleUrl: './audit-approvals-tab.component.css',
})
export class AuditApprovalsTabComponent implements OnDestroy {
    private auditService = inject(AuditService);
    private playbookService = inject(PlaybookService);

    // ── State ──────────────────────────────────────────────────────────────

    /** Active query filters (playbook, language, actor, etc.). */
    filters = signal<ApprovalQueryFilters>({});
    /** Current pagination page (1-based). */
    currentPage = signal(1);
    /** ID of the currently expanded approval row (null = none). */
    expandedItem = signal<string | null>(null);
    /** Combined "SOURCE-TARGET" language pair filter value. */
    selectedLangPair = signal('');
    /** Full-text search query entered by the user. */
    searchQuery = signal('');

    // ── Dropdown State ─────────────────────────────────────────────────────

    /** Whether the playbook filter dropdown is open. */
    showPlaybookDropdown = signal(false);
    /** Whether the language-pair filter dropdown is open. */
    showLangDropdown = signal(false);

    /** Document click listener reference for dropdown auto-close. */
    private documentClickListener: (() => void) | null = null;

    constructor() {
        if (typeof document !== 'undefined') {
            this.documentClickListener = () => {
                this.showPlaybookDropdown.set(false);
                this.showLangDropdown.set(false);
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

    /** Paginated + filtered approval records with search applied. */
    paginatedData = computed(() => {
        const search = this.searchQuery().toLowerCase().trim();
        const filtersWithSearch = {
            ...this.filters(),
            searchQuery: search || undefined
        };
        return this.auditService.queryApprovals(filtersWithSearch, this.currentPage(), 15);
    });

    /** Unique playbooks across all approval records (for filter dropdown). */
    uniquePlaybooks = computed(() => this.auditService.getUniquePlaybooksFromApprovals());
    /** Unique language pairs across all approval records (for filter dropdown). */
    uniqueLangPairs = computed(() => this.auditService.getUniqueLanguagePairsFromApprovals());
    /** Unique reviewer/actor names across all approval records. */
    uniqueActors = computed(() => this.auditService.getUniqueActors());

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
    updateFilter(key: keyof ApprovalQueryFilters, value: string): void {
        this.filters.update(f => ({
            ...f,
            [key]: value || undefined
        }));
        this.currentPage.set(1);
        this.expandedItem.set(null);
    }

    /**
     * Updates the language-pair filter by splitting a combined "SOURCE-TARGET" string.
     *
     * @param value — Combined language pair (e.g. 'EN-DE') or empty string to clear
     */
    updateLangPair(value: string): void {
        this.selectedLangPair.set(value);
        if (value) {
            const lastDash = value.lastIndexOf('-');
            const source = value.substring(0, lastDash);
            const target = value.substring(lastDash + 1);
            this.filters.update(f => ({
                ...f,
                sourceLang: source,
                targetLang: target
            }));
        } else {
            this.filters.update(f => ({
                ...f,
                sourceLang: undefined,
                targetLang: undefined
            }));
        }
        this.currentPage.set(1);
        this.expandedItem.set(null);
    }

    // ── Dropdown Methods ───────────────────────────────────────────────────

    /** Toggles the playbook filter dropdown (closes language dropdown). */
    togglePlaybookDropdown(): void {
        this.showPlaybookDropdown.update(v => !v);
        this.showLangDropdown.set(false);
    }

    /** Toggles the language-pair filter dropdown (closes playbook dropdown). */
    toggleLangDropdown(): void {
        this.showLangDropdown.update(v => !v);
        this.showPlaybookDropdown.set(false);
    }

    /** Selects a playbook in the filter dropdown and closes it. */
    selectPlaybook(key: string): void {
        this.updateFilter('playbookKey', key);
        this.showPlaybookDropdown.set(false);
    }

    /** Selects a language pair in the filter dropdown and closes it. */
    selectLangPair(pair: string): void {
        this.updateLangPair(pair);
        this.showLangDropdown.set(false);
    }

    /** Returns the display label for the current language-pair filter selection. */
    getSelectedLangPairLabel(): string {
        const pair = this.selectedLangPair();
        if (!pair) return 'All Languages';
        const lastDash = pair.lastIndexOf('-');
        if (lastDash > 0) {
            const source = pair.substring(0, lastDash);
            const target = pair.substring(lastDash + 1);
            return this.formatLangPair(source, target);
        }
        return pair;
    }

    // ── Pagination & Expand ────────────────────────────────────────────────

    /** Navigates to the given page number (clamped to valid range). */
    goToPage(page: number): void {
        if (page >= 1 && page <= this.paginatedData().totalPages) {
            this.currentPage.set(page);
            this.expandedItem.set(null);
        }
    }

    /** Toggles the expanded state of an approval row. */
    toggleExpand(itemId: string): void {
        this.expandedItem.set(this.expandedItem() === itemId ? null : itemId);
    }

    // ── Export ──────────────────────────────────────────────────────────────

    /** Exports the currently filtered approval records as a CSV download. */
    exportCSV(): void {
        const csv = this.auditService.exportApprovalsToCSV(this.filters());
        this.downloadCSV(csv, 'approvals-export.csv');
    }

    /** Creates a Blob from CSV content and triggers a browser download. */
    private downloadCSV(content: string, filename: string): void {
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        URL.revokeObjectURL(link.href);
    }

    // ── Display Helpers ────────────────────────────────────────────────────

    /**
     * Looks up the display name for a playbook key.
     *
     * @param key — Playbook key to resolve
     * @returns The playbook name, or the raw key if not found
     */
    getPlaybookName(key: string): string {
        const playbook = this.playbookService.getPlaybook(key);
        return playbook?.name ?? key;
    }

    /** Formats an ISO timestamp as a relative time string (e.g. '3h ago'). */
    formatRelativeTime(isoString: string): string {
        return this.auditService.formatRelativeTime(isoString);
    }

    /** Formats an ISO timestamp as a full locale date string. */
    formatFullDate(isoString: string): string {
        return this.auditService.formatFullDate(isoString);
    }

    /** Truncates text to a maximum length with an ellipsis. */
    truncate(text: string, maxLength: number): string {
        if (text.length <= maxLength) return text;
        return text.substring(0, maxLength - 3) + '...';
    }

    /** Returns the full display name for a language code (e.g. 'EN' → 'English'). */
    formatLangName(code: string): string {
        return formatLanguageName(code);
    }

    /** Formats a source→target language pair for display (e.g. 'English → German'). */
    formatLangPair(source: string, target: string): string {
        return formatLanguagePair(source, target);
    }

    /**
     * Extracts up to two initials from a name for avatar display.
     *
     * @param name — Full name (e.g. 'John Doe')
     * @returns Uppercase initials (e.g. 'JD'), or '?' if no name
     */
    getInitials(name: string | undefined): string {
        if (!name) return '?';
        return name
            .split(' ')
            .map(part => part.charAt(0).toUpperCase())
            .slice(0, 2)
            .join('');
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
