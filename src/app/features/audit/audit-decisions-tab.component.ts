// ============================================================================
// AUDIT DECISIONS TAB — Decision (Translation Memory) Change History
// ============================================================================
// Displays a paginated, searchable timeline of decision CRUD events
// (CREATED, UPDATED, DISABLED, SCOPE_CHANGED). Each row shows a summary
// and can be expanded for before/after field-level detail.

import { Component, signal, computed, inject, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuditService } from './audit.service';
import {
    DecisionQueryFilters,
    MemoryEvent,
    MemoryEventType
} from './audit.models';
import { describeDecisionEvent, EventDescription } from '../../shared/utils/event-descriptions';
import { formatLanguageName } from '../../shared/utils/language-display';

/**
 * AuditDecisionsTabComponent — Decision change-event audit log.
 *
 * - Filterable by event type (custom dropdown)
 * - Full-text search across decision source/target text
 * - Expandable rows showing before/after decision data
 * - CSV export of filtered results
 * - Paginated (15 items per page)
 */
@Component({
    selector: 'app-audit-decisions-tab',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './audit-decisions-tab.component.html',
    styleUrl: './audit-decisions-tab.component.css',
})
export class AuditDecisionsTabComponent implements OnDestroy {
    private auditService = inject(AuditService);

    /** All available event types for the filter dropdown. */
    eventTypes: MemoryEventType[] = ['CREATED', 'UPDATED', 'DISABLED', 'SCOPE_CHANGED'];

    /** Human-readable display labels for each event type. */
    private eventLabels: Record<MemoryEventType, string> = {
        CREATED: 'Created',
        UPDATED: 'Updated',
        DISABLED: 'Archived',
        SCOPE_CHANGED: 'Scope changed'
    };

    // ── State ──────────────────────────────────────────────────────────────

    /** Active query filters (event type, date range, etc.). */
    filters = signal<DecisionQueryFilters>({});
    /** Current pagination page (1-based). */
    currentPage = signal(1);
    /** ID of the currently expanded event row (null = none). */
    expandedEvent = signal<string | null>(null);
    /** Full-text search query entered by the user. */
    searchQuery = signal('');

    // ── Dropdown State ─────────────────────────────────────────────────────

    /** Whether the event-type filter dropdown is open. */
    showTypeDropdown = signal(false);

    /** Document click listener reference for dropdown auto-close. */
    private documentClickListener: (() => void) | null = null;

    constructor() {
        if (typeof document !== 'undefined') {
            this.documentClickListener = () => {
                this.showTypeDropdown.set(false);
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

    /** Paginated + filtered decision events with search applied. */
    paginatedData = computed(() => {
        const search = this.searchQuery().toLowerCase().trim();
        const filtersWithSearch = {
            ...this.filters(),
            searchQuery: search || undefined
        };
        return this.auditService.queryDecisions(filtersWithSearch, this.currentPage(), 15);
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
    updateFilter(key: keyof DecisionQueryFilters, value: string): void {
        this.filters.update(f => ({
            ...f,
            [key]: value || undefined
        }));
        this.currentPage.set(1);
        this.expandedEvent.set(null);
    }

    /** Navigates to the given page number (clamped to valid range). */
    goToPage(page: number): void {
        if (page >= 1 && page <= this.paginatedData().totalPages) {
            this.currentPage.set(page);
            this.expandedEvent.set(null);
        }
    }

    /** Toggles the expanded state of an event row. */
    toggleExpand(eventId: string): void {
        this.expandedEvent.set(this.expandedEvent() === eventId ? null : eventId);
    }

    // ── Export ──────────────────────────────────────────────────────────────

    /** Exports the currently filtered decision events as a CSV download. */
    exportCSV(): void {
        const csv = this.auditService.exportDecisionsToCSV(this.filters());
        this.downloadCSV(csv, 'memory-decisions-export.csv');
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

    /** Returns the human-readable label for an event type. */
    getEventLabel(type: MemoryEventType): string {
        return this.eventLabels[type];
    }

    /** Toggles the event-type filter dropdown open/closed. */
    toggleTypeDropdown(): void {
        this.showTypeDropdown.update(v => !v);
    }

    /**
     * Selects an event type in the filter dropdown and closes it.
     *
     * @param type — Event type to filter by (empty string = all)
     */
    selectType(type: string): void {
        this.updateFilter('type', type);
        this.showTypeDropdown.set(false);
    }

    /** Builds a structured event description for display in the timeline. */
    getDescription(event: MemoryEvent): EventDescription {
        return describeDecisionEvent(event);
    }

    // ── Event Data Extractors ──────────────────────────────────────────────
    // These helpers safely extract decision fields from the before/after
    // snapshots, preferring the "after" state for current values.

    /** Extracts the source text from a decision event's before/after snapshots. */
    getSourceText(event: MemoryEvent): string {
        return (event.after?.sourceText || event.before?.sourceText || '') as string;
    }

    /** Extracts the target text from a decision event's before/after snapshots. */
    getTargetText(event: MemoryEvent): string {
        return (event.after?.targetText || event.before?.targetText || '') as string;
    }

    /** Extracts the source language code from a decision event. */
    getSourceLang(event: MemoryEvent): string {
        return (event.after?.sourceLang || event.before?.sourceLang || '') as string;
    }

    /** Extracts the target language code from a decision event. */
    getTargetLang(event: MemoryEvent): string {
        return (event.after?.targetLang || event.before?.targetLang || '') as string;
    }

    /** Extracts the reason/context from a decision event. */
    getReason(event: MemoryEvent): string {
        return (event.after?.reason || event.before?.reason || '') as string;
    }

    // ── Formatting ─────────────────────────────────────────────────────────

    /** Returns the full display name for a language code (e.g. 'EN' → 'English'). */
    formatLanguageName(code: string): string {
        return formatLanguageName(code);
    }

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
