// ============================================================================
// DOCUMENT LIST — Shows all documents with status badges, SQF, and actions
// ============================================================================

import { AfterViewInit, Component, computed, ElementRef, HostListener, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DocumentService } from './document.service';
import { DocumentUploadComponent } from './document-upload.component';
import { DocumentReviewComponent } from './document-review.component';
import { STATUS_CONFIG, type Document, type DocumentStatus } from './document.models';

type SortKey = 'document' | 'status' | 'format' | 'uploaded';
type SortDirection = 'asc' | 'desc';
type DateRangePreset = 'all' | 'today' | '7d' | '30d';
type StatTrendKey = 'total' | 'review' | 'approved';

interface SortState {
    key: SortKey;
    direction: SortDirection;
}

interface StatTrendDay {
    label: string;
    name: string;
    height: string;
}

interface CalendarDay {
    value: string;
    label: number;
    isCurrentMonth: boolean;
    isToday: boolean;
}

@Component({
    selector: 'app-document-list',
    standalone: true,
    imports: [CommonModule, DocumentUploadComponent, DocumentReviewComponent],
    template: `
        <!-- Show review when a document is selected -->
        @if (docService.selectedDocument()) {
            <app-document-review></app-document-review>
        } @else {
            <section class="documents-card" [class.documents-card--has-selection]="selectedCount() > 0" aria-label="Documents">
                <div class="documents-card__glow" aria-hidden="true"></div>

                <div class="documents-stats" aria-label="Document summary">
                    <div class="stat-chip stat-chip--total">
                        <div class="stat-hero">
                            <div class="stat-top">
                                <span class="stat-icon" aria-hidden="true">
                                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"></path>
                                        <path d="M14 2v5h5"></path>
                                        <path d="M9 13h5"></path>
                                        <path d="M9 17h3"></path>
                                    </svg>
                                </span>
                                <span class="stat-copy">
                                    <span class="stat-label">Total Documents</span>
                                    <span class="stat-message">This week's document volume is higher than last week's.</span>
                                </span>
                            </div>
                            <strong class="stat-value">+20%</strong>
                        </div>
                        <div class="stat-body">
                            <div class="stat-trend" aria-label="Total documents by day">
                                @for (day of totalTrendDays; track day.name) {
                                    <button
                                        class="trend-day"
                                        type="button"
                                        [class.trend-day--active]="activeTrendDay('total') === $index"
                                        [style.--h]="day.height"
                                        [attr.aria-label]="day.name + ' total documents'"
                                        [attr.aria-pressed]="activeTrendDay('total') === $index"
                                        (click)="selectTrendDay('total', $index)">
                                        @if (activeTrendDay('total') === $index) {
                                            <span class="trend-badge">{{ trendBadgeValue('total') }}</span>
                                        }
                                        <span class="trend-line"></span>
                                        <span class="trend-label">{{ day.label }}</span>
                                    </button>
                                }
                            </div>
                        </div>
                    </div>
                    <div class="stat-chip stat-chip--review">
                        <div class="stat-hero">
                            <div class="stat-top">
                                <span class="stat-icon" aria-hidden="true">
                                    <svg width="31" height="31" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"></path>
                                        <circle cx="12" cy="12" r="3"></circle>
                                    </svg>
                                </span>
                                <span class="stat-copy">
                                    <span class="stat-label">In Review</span>
                                    <span class="stat-message">This week's review queue is lower than last week's.</span>
                                </span>
                            </div>
                            <strong class="stat-value">-30%</strong>
                        </div>
                        <div class="stat-body">
                            <div class="stat-trend" aria-label="In review by day">
                                @for (day of reviewTrendDays; track day.name) {
                                    <button
                                        class="trend-day"
                                        type="button"
                                        [class.trend-day--active]="activeTrendDay('review') === $index"
                                        [style.--h]="day.height"
                                        [attr.aria-label]="day.name + ' in review'"
                                        [attr.aria-pressed]="activeTrendDay('review') === $index"
                                        (click)="selectTrendDay('review', $index)">
                                        @if (activeTrendDay('review') === $index) {
                                            <span class="trend-badge">{{ trendBadgeValue('review') }}</span>
                                        }
                                        <span class="trend-line"></span>
                                        <span class="trend-label">{{ day.label }}</span>
                                    </button>
                                }
                            </div>
                        </div>
                    </div>
                    <div class="stat-chip stat-chip--approved">
                        <div class="stat-hero">
                            <div class="stat-top">
                                <span class="stat-icon" aria-hidden="true">
                                    <svg width="31" height="31" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M8.2 12.2l2.6 2.6 5.4-5.6"></path>
                                        <circle cx="12" cy="12" r="8.4"></circle>
                                    </svg>
                                </span>
                                <span class="stat-copy">
                                    <span class="stat-label">Approved</span>
                                    <span class="stat-message">This week's approvals are higher than last week's.</span>
                                </span>
                            </div>
                            <strong class="stat-value">+10%</strong>
                        </div>
                        <div class="stat-body">
                            <div class="stat-trend" aria-label="Approved by day">
                                @for (day of approvedTrendDays; track day.name) {
                                    <button
                                        class="trend-day"
                                        type="button"
                                        [class.trend-day--active]="activeTrendDay('approved') === $index"
                                        [style.--h]="day.height"
                                        [attr.aria-label]="day.name + ' approved'"
                                        [attr.aria-pressed]="activeTrendDay('approved') === $index"
                                        (click)="selectTrendDay('approved', $index)">
                                        @if (activeTrendDay('approved') === $index) {
                                            <span class="trend-badge">{{ trendBadgeValue('approved') }}</span>
                                        }
                                        <span class="trend-line"></span>
                                        <span class="trend-label">{{ day.label }}</span>
                                    </button>
                                }
                            </div>
                        </div>
                    </div>
                </div>

                <div class="documents-table" role="table" aria-label="Documents">
                    <div class="table-toolbar">
                        <label class="search-field">
                            <span class="sr-only">Search documents</span>
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <circle cx="11" cy="11" r="7"></circle>
                                <path d="M20 20l-3.5-3.5"></path>
                            </svg>
                            <input
                                type="search"
                                placeholder="Search documents"
                                [value]="searchQuery()"
                                (input)="onSearchInput($event)">
                        </label>

                        <div class="table-toolbar-actions">
                            <div class="status-dropdown" [class.status-dropdown--open]="showStatusDropdown" (click)="$event.stopPropagation()">
                                <span class="sr-only">Filter document status</span>
                                <button
                                    class="status-dropdown__trigger"
                                    type="button"
                                    aria-haspopup="listbox"
                                    [attr.aria-expanded]="showStatusDropdown"
                                    (click)="toggleStatusDropdown()">
                                    <span>{{ selectedStatusLabel() }}</span>
                                    <svg class="status-dropdown__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                                        <path d="M6 9l6 6 6-6"></path>
                                    </svg>
                                </button>

                                @if (showStatusDropdown) {
                                    <div class="status-dropdown__menu" role="listbox" aria-label="Filter document status">
                                        @for (option of statusOptions; track option.label) {
                                            <button
                                                class="status-dropdown__option"
                                                [class.status-dropdown__option--active]="docService.statusFilter() === option.value"
                                                type="button"
                                                role="option"
                                                [attr.aria-selected]="docService.statusFilter() === option.value"
                                                (click)="selectStatusFilter(option.value)">
                                                <span>{{ option.label }}</span>
                                                @if (docService.statusFilter() === option.value) {
                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                                        <path d="M20 6L9 17l-5-5"></path>
                                                    </svg>
                                                }
                                            </button>
                                        }
                                    </div>
                                }
                            </div>

                            <div class="date-range-dropdown" [class.date-range-dropdown--open]="showDateRangeDropdown" (click)="$event.stopPropagation()">
                                <span class="sr-only">Filter upload date range</span>
                                <button
                                    class="status-dropdown__trigger date-range__trigger"
                                    type="button"
                                    aria-haspopup="dialog"
                                    [attr.aria-expanded]="showDateRangeDropdown"
                                    (click)="toggleDateRangeDropdown()">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M8 2v4"></path>
                                        <path d="M16 2v4"></path>
                                        <rect x="3" y="4" width="18" height="18" rx="2"></rect>
                                        <path d="M3 10h18"></path>
                                    </svg>
                                    <span>{{ dateRangeLabel() }}</span>
                                    <svg class="status-dropdown__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                                        <path d="M6 9l6 6 6-6"></path>
                                    </svg>
                                </button>

                                @if (showDateRangeDropdown) {
                                    <div class="date-range__menu" role="dialog" aria-label="Filter upload date range">
                                        <div class="date-range__presets" aria-label="Date range presets">
                                            @for (preset of dateRangePresets; track preset.value) {
                                                <button
                                                    class="date-range__preset"
                                                    [class.date-range__preset--active]="activeDatePreset() === preset.value"
                                                    type="button"
                                                    (click)="selectDatePreset(preset.value)">
                                                    {{ preset.label }}
                                                </button>
                                            }
                                        </div>

                                        <div class="date-picker" aria-label="Choose upload date range">
                                            <div class="date-picker__head">
                                                <button class="date-picker__nav" type="button" aria-label="Previous month" (click)="changeCalendarMonth(-1)">
                                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                                        <path d="M15 18l-6-6 6-6"></path>
                                                    </svg>
                                                </button>
                                                <span>{{ calendarMonthLabel() }}</span>
                                                <button class="date-picker__nav" type="button" aria-label="Next month" (click)="changeCalendarMonth(1)">
                                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                                        <path d="M9 18l6-6-6-6"></path>
                                                    </svg>
                                                </button>
                                            </div>

                                            <div class="date-picker__weekdays" aria-hidden="true">
                                                @for (weekday of calendarWeekdays; track $index) {
                                                    <span>{{ weekday }}</span>
                                                }
                                            </div>

                                            <div class="date-picker__grid">
                                                @for (day of calendarDays(); track day.value) {
                                                    <button
                                                        class="date-picker__day"
                                                        type="button"
                                                        [class.date-picker__day--muted]="!day.isCurrentMonth"
                                                        [class.date-picker__day--today]="day.isToday"
                                                        [class.date-picker__day--range]="isCalendarDateInRange(day.value)"
                                                        [class.date-picker__day--start]="isCalendarDateStart(day.value)"
                                                        [class.date-picker__day--end]="isCalendarDateEnd(day.value)"
                                                        [attr.aria-pressed]="isCalendarDateInRange(day.value)"
                                                        (click)="selectCalendarDate(day.value)">
                                                        {{ day.label }}
                                                    </button>
                                                }
                                            </div>
                                        </div>

                                        <div class="date-range__selection">
                                            <span>{{ dateRangeSelectionLabel() }}</span>
                                        </div>

                                        <div class="date-range__footer">
                                            <button class="date-range__clear" type="button" (click)="clearDateRange()">Clear range</button>
                                            <button class="date-range__done" type="button" (click)="showDateRangeDropdown = false">Done</button>
                                        </div>
                                    </div>
                                }
                            </div>

                            <button class="btn btn-primary" type="button" (click)="showUpload = true">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M12 16V4"></path>
                                    <path d="M7 9l5-5 5 5"></path>
                                    <path d="M20 16v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3"></path>
                                </svg>
                                <span>Upload Document</span>
                            </button>
                        </div>
                    </div>

                    @if (docService.isLoading()) {
                        <div class="state-panel loading">
                            <span class="loading-spinner" aria-hidden="true"></span>
                            <span>Loading documents...</span>
                        </div>
                    } @else if (visibleDocuments().length === 0) {
                        <div class="state-panel empty-state">
                            <div class="empty-icon" aria-hidden="true">
                                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                    <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"></path>
                                    <path d="M14 2v5h5"></path>
                                    <path d="M9 14h6"></path>
                                    <path d="M9 18h4"></path>
                                </svg>
                            </div>
                            <h2>No documents found</h2>
                            <p>Upload a Gotenberg-supported file to start the document workflow.</p>
                        </div>
                    } @else {
                        <div class="doc-table-head" role="row">
                            <span class="doc-table-cell doc-table-cell--select" role="columnheader">
                                <label class="doc-check" aria-label="Select all visible documents" (click)="$event.stopPropagation()">
                                    <input
                                        type="checkbox"
                                        [checked]="allVisibleSelected()"
                                        [indeterminate]="someVisibleSelected() && !allVisibleSelected()"
                                        (click)="toggleAllVisibleSelection($event)">
                                    <span aria-hidden="true"></span>
                                </label>
                            </span>
                            <span class="doc-table-cell doc-table-cell--document" role="columnheader" [attr.aria-sort]="sortAriaSort('document')">
                                <button
                                    class="sort-header"
                                    type="button"
                                    [class.sort-header--active]="isSortedBy('document')"
                                    [class.sort-header--desc]="sortDirection('document') === 'desc'"
                                    (click)="sortBy('document')">
                                    <span>Document</span>
                                    <span class="sort-indicator" aria-hidden="true">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M12 19V5"></path>
                                            <path d="M5 12l7-7 7 7"></path>
                                        </svg>
                                    </span>
                                </button>
                            </span>
                            <span class="doc-table-cell" role="columnheader" [attr.aria-sort]="sortAriaSort('status')">
                                <button
                                    class="sort-header"
                                    type="button"
                                    [class.sort-header--active]="isSortedBy('status')"
                                    [class.sort-header--desc]="sortDirection('status') === 'desc'"
                                    (click)="sortBy('status')">
                                    <span>Status</span>
                                    <span class="sort-indicator" aria-hidden="true">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M12 19V5"></path>
                                            <path d="M5 12l7-7 7 7"></path>
                                        </svg>
                                    </span>
                                </button>
                            </span>
                            <span class="doc-table-cell" role="columnheader" [attr.aria-sort]="sortAriaSort('format')">
                                <button
                                    class="sort-header"
                                    type="button"
                                    [class.sort-header--active]="isSortedBy('format')"
                                    [class.sort-header--desc]="sortDirection('format') === 'desc'"
                                    (click)="sortBy('format')">
                                    <span>Format</span>
                                    <span class="sort-indicator" aria-hidden="true">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M12 19V5"></path>
                                            <path d="M5 12l7-7 7 7"></path>
                                        </svg>
                                    </span>
                                </button>
                            </span>
                            <span class="doc-table-cell doc-table-cell--uploaded" role="columnheader" [attr.aria-sort]="sortAriaSort('uploaded')">
                                <button
                                    class="sort-header"
                                    type="button"
                                    [class.sort-header--active]="isSortedBy('uploaded')"
                                    [class.sort-header--desc]="sortDirection('uploaded') === 'desc'"
                                    (click)="sortBy('uploaded')">
                                    <span>Uploaded</span>
                                    <span class="sort-indicator" aria-hidden="true">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M12 19V5"></path>
                                            <path d="M5 12l7-7 7 7"></path>
                                        </svg>
                                    </span>
                                </button>
                            </span>
                        </div>

                        <div class="doc-list" role="rowgroup">
                            @for (doc of paginatedDocuments(); track doc.id) {
                                <article class="doc-row" role="row" [class.doc-row--selected]="isSelected(doc.id)" (click)="onSelectDocument(doc.id)">
                                    <div class="doc-table-cell doc-table-cell--select" role="cell">
                                        <label class="doc-check" [attr.aria-label]="'Select ' + doc.originalFilename" (click)="$event.stopPropagation()">
                                            <input
                                                type="checkbox"
                                                [checked]="isSelected(doc.id)"
                                                (click)="toggleDocumentSelection(doc.id, $event)">
                                            <span aria-hidden="true"></span>
                                        </label>
                                    </div>

                                    <div class="doc-table-cell doc-table-cell--document doc-document" role="cell">
                                        <div class="doc-file-mark" aria-hidden="true">
                                            <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                                <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"></path>
                                                <path d="M14 2v5h5"></path>
                                                <path d="M9 13h6"></path>
                                                <path d="M9 17h4"></path>
                                            </svg>
                                        </div>

                                        <div class="doc-info">
                                            <span class="doc-name">{{ doc.originalFilename }}</span>
                                            <span class="doc-meta">
                                                <span>{{ doc.sourceLanguage }} &rarr; {{ doc.targetLanguage }}</span>
                                                <span>{{ formatFileSize(doc.fileSizeBytes) }}</span>
                                                <span>{{ doc.totalSegments }} segments</span>
                                            </span>
                                        </div>
                                    </div>

                                    <div class="doc-table-cell doc-status" role="cell">
                                        <span class="status-badge" [ngClass]="'status-badge--' + doc.status">
                                            <span class="status-dot" aria-hidden="true"></span>
                                            {{ getStatusConfig(doc.status).label }}
                                        </span>
                                    </div>

                                    <div class="doc-table-cell doc-format" role="cell">
                                        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                                            <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"></path>
                                            <path d="M14 2v5h5"></path>
                                        </svg>
                                        <span>{{ displayDocumentFormat(doc) }}</span>
                                    </div>

                                    <time class="doc-table-cell doc-date" role="cell" [attr.datetime]="doc.createdAt">
                                        {{ formatDate(doc.createdAt) }}
                                    </time>

                                </article>
                            }
                        </div>

                        <div class="table-pagination" aria-label="Document pagination">
                            <div class="pagination-summary">
                                <span>{{ paginationStart() }}-{{ paginationEnd() }} of {{ visibleDocuments().length }}</span>
                            </div>

                            <div class="pagination-controls">
                                <button
                                    class="pagination-btn"
                                    type="button"
                                    aria-label="Previous page"
                                    [disabled]="currentPage() === 0"
                                    (click)="previousPage()">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M15 18l-6-6 6-6"></path>
                                    </svg>
                                </button>

                                @for (page of paginationPages(); track page) {
                                    <button
                                        class="pagination-page"
                                        [class.pagination-page--active]="currentPage() === page"
                                        type="button"
                                        [attr.aria-current]="currentPage() === page ? 'page' : null"
                                        (click)="goToPage(page)">
                                        {{ page + 1 }}
                                    </button>
                                }

                                <button
                                    class="pagination-btn"
                                    type="button"
                                    aria-label="Next page"
                                    [disabled]="currentPage() >= totalPages() - 1"
                                    (click)="nextPage()">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M9 18l6-6-6-6"></path>
                                    </svg>
                                </button>
                            </div>
                        </div>
                    }
                </div>

                @if (selectedCount() > 0) {
                    <div class="documents-actionbar" role="toolbar" aria-label="Selected document actions">
                        <div class="documents-actionbar__summary" aria-live="polite">
                            <span class="documents-actionbar__mark" aria-hidden="true">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M20 6L9 17l-5-5"></path>
                                </svg>
                            </span>
                            <span class="documents-actionbar__label"><strong>{{ selectedCount() }}</strong> selected</span>
                        </div>

                        <span class="documents-actionbar__divider" aria-hidden="true"></span>

                        <div class="documents-actionbar__actions">
                            <button
                                class="documents-actionbar__button"
                                type="button"
                                [disabled]="isRetranslatingSelected || isDeletingSelected"
                                (click)="retranslateSelectedDocuments()">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M21 12a9 9 0 0 1-15.4 6.4"></path>
                                    <path d="M3 12a9 9 0 0 1 15.4-6.4"></path>
                                    <path d="M18 2v4h-4"></path>
                                    <path d="M6 22v-4h4"></path>
                                </svg>
                                <span>{{ isRetranslatingSelected ? 'Retranslating...' : 'Retranslate' }}</span>
                            </button>
                            <button
                                class="documents-actionbar__button documents-actionbar__button--danger"
                                type="button"
                                [disabled]="isDeletingSelected || isRetranslatingSelected"
                                (click)="deleteSelectedDocuments()">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M3 6h18"></path>
                                    <path d="M8 6V4h8v2"></path>
                                    <path d="M19 6l-1 14H6L5 6"></path>
                                </svg>
                                <span>{{ isDeletingSelected ? 'Deleting...' : 'Delete' }}</span>
                            </button>
                        </div>
                    </div>
                }

                @if (showDeleteConfirm()) {
                    <div class="documents-confirm-backdrop" (click)="closeDeleteSelectedDialog()">
                        <div class="documents-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="documents-delete-title" aria-describedby="documents-delete-description" (click)="$event.stopPropagation()">
                            <header class="documents-confirm-dialog__header">
                                <div class="documents-confirm-dialog__heading">
                                    <span class="documents-confirm-dialog__icon" aria-hidden="true">
                                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M3 6h18"></path>
                                            <path d="M8 6V4h8v2"></path>
                                            <path d="M19 6l-1 14H6L5 6"></path>
                                        </svg>
                                    </span>
                                    <h2 id="documents-delete-title">Delete {{ selectedCount() }} Document{{ selectedCount() === 1 ? '' : 's' }}</h2>
                                </div>
                                <button class="documents-confirm-dialog__close" type="button" aria-label="Close delete dialog" (click)="closeDeleteSelectedDialog()">
                                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M18 6L6 18"></path>
                                        <path d="M6 6l12 12"></path>
                                    </svg>
                                </button>
                            </header>

                            <div class="documents-confirm-dialog__body" id="documents-delete-description">
                                <p>Are you sure you want to delete {{ selectedCount() }} document{{ selectedCount() === 1 ? '' : 's' }}?</p>
                                <p>This action cannot be undone.</p>
                            </div>

                            <footer class="documents-confirm-dialog__actions">
                                <button class="btn btn-secondary" type="button" [disabled]="isDeletingSelected" (click)="closeDeleteSelectedDialog()">Cancel</button>
                                <button class="btn btn-danger" type="button" [disabled]="isDeletingSelected" (click)="confirmDeleteSelectedDocuments()">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M3 6h18"></path>
                                        <path d="M8 6V4h8v2"></path>
                                        <path d="M19 6l-1 14H6L5 6"></path>
                                    </svg>
                                    <span>{{ isDeletingSelected ? 'Deleting...' : 'Delete ' + selectedCount() + ' Document' + (selectedCount() === 1 ? '' : 's') }}</span>
                                </button>
                            </footer>
                        </div>
                    </div>
                }
            </section>

        <!-- Upload Modal -->
        @if (showUpload) {
            <app-document-upload (close)="showUpload = false" (uploaded)="onUploaded()"></app-document-upload>
        }
        }
    `,
    styles: [`
        :host {
            display: block;
            width: 100%;
        }

        .documents-card {
            --doc-control-size: 2.75rem;
            --doc-icon-size: 1.2rem;
            --doc-icon-small: 1rem;
            --doc-control-font: 12px;
            position: relative;
            display: flex;
            flex-direction: column;
            min-height: calc(100vh - 3.75rem);
            padding: 0;
            border: 0;
            border-radius: 0;
            background: transparent;
            color: #6b7078;
            overflow: visible;
        }

        .documents-card--has-selection {
            padding-bottom: 5.5rem;
        }

        .documents-card__glow {
            display: none;
        }

        .documents-header,
        .documents-stats,
        .doc-list,
        .state-panel {
            position: relative;
            z-index: 1;
        }

        .documents-header {
            display: flex;
            justify-content: flex-end;
            align-items: center;
            gap: 1.5rem;
            z-index: 20;
            padding: 0 0.15rem;
        }

        .header-actions {
            position: relative;
            z-index: 30;
            display: flex;
            align-items: center;
            gap: 0.75rem;
            flex-shrink: 0;
        }

        .status-dropdown {
            position: relative;
            z-index: 40;
            display: inline-flex;
            align-items: center;
        }

        .date-range-dropdown {
            position: relative;
            z-index: 40;
            display: inline-flex;
            align-items: center;
        }

        .status-dropdown--open,
        .date-range-dropdown--open {
            z-index: 1490;
        }

        .status-dropdown__trigger {
            display: inline-flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.75rem;
            min-width: 10.5rem;
            height: var(--doc-control-size);
            padding: 0 0.875rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.74);
            color: #6b7078;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 600;
            outline: none;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.6) inset;
            cursor: pointer;
            transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
        }

        .status-dropdown__trigger svg:not(.status-dropdown__chevron) {
            width: var(--doc-icon-size);
            height: var(--doc-icon-size);
            flex: 0 0 var(--doc-icon-size);
        }

        .status-dropdown__trigger:hover,
        .status-dropdown--open .status-dropdown__trigger,
        .date-range-dropdown--open .status-dropdown__trigger {
            background: rgba(255, 255, 255, 0.88);
            border-color: rgba(184, 115, 51, 0.22);
        }

        .status-dropdown__trigger:focus-visible {
            border-color: rgba(184, 115, 51, 0.42);
            box-shadow: 0 0 0 3px rgba(184, 115, 51, 0.12);
        }

        .status-dropdown__chevron {
            color: #6b7078;
            flex-shrink: 0;
            width: var(--doc-icon-small);
            height: var(--doc-icon-small);
            transition: transform 0.18s ease;
            pointer-events: none;
        }

        .status-dropdown--open .status-dropdown__chevron {
            transform: rotate(180deg);
        }

        .date-range-dropdown--open .status-dropdown__chevron {
            transform: none;
        }

        .status-dropdown__menu {
            position: absolute;
            top: calc(100% + 0.45rem);
            right: 0;
            z-index: 1500;
            width: 12rem;
            padding: 0.35rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.94);
            backdrop-filter: blur(var(--glass-blur-md));
            -webkit-backdrop-filter: blur(var(--glass-blur-md));
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.68) inset,
                0 18px 44px -24px rgba(11, 13, 16, 0.28),
                0 6px 18px -12px rgba(11, 13, 16, 0.16);
        }

        .status-dropdown__option {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.75rem;
            width: 100%;
            min-height: var(--doc-control-size);
            padding: 0 0.875rem;
            border: 0;
            border-radius: 999px;
            background: transparent;
            color: #6b7078;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 600;
            text-align: left;
            cursor: pointer;
        }

        .status-dropdown__option svg {
            width: var(--doc-icon-small);
            height: var(--doc-icon-small);
            flex: 0 0 var(--doc-icon-small);
        }

        .status-dropdown__option:hover {
            background: rgba(239, 234, 227, 0.72);
        }

        .status-dropdown__option--active {
            background: rgba(184, 115, 51, 0.1);
            color: #6b7078;
        }

        .date-range__trigger {
            min-width: 11rem;
        }

        .date-range__trigger > span:not(.sr-only) {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .date-range__menu {
            position: absolute;
            top: calc(100% + 0.45rem);
            bottom: auto;
            right: 0;
            z-index: 1500;
            width: min(22.5rem, calc(100vw - 2rem));
            max-height: min(24rem, calc(100vh - 2rem));
            overflow-y: auto;
            overscroll-behavior: contain;
            padding: 0.75rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 18px;
            background: rgba(255, 255, 255, 0.94);
            color: #6b7078;
            backdrop-filter: blur(var(--glass-blur-md));
            -webkit-backdrop-filter: blur(var(--glass-blur-md));
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.68) inset,
                0 18px 44px -24px rgba(11, 13, 16, 0.28),
                0 6px 18px -12px rgba(11, 13, 16, 0.16);
        }

        .date-range__presets {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 0.45rem;
        }

        .date-range__preset,
        .date-range__clear,
        .date-range__done {
            min-height: var(--doc-control-size);
            border: 0;
            border-radius: 999px;
            color: #6b7078;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 700;
            cursor: pointer;
        }

        .date-range__preset {
            background: rgba(239, 234, 227, 0.52);
        }

        .date-range__preset:hover {
            background: rgba(239, 234, 227, 0.78);
        }

        .date-range__preset--active {
            background: rgba(184, 115, 51, 0.12);
            color: #9a5f27;
        }

        .date-picker {
            margin-top: 0.75rem;
            padding: 0.75rem;
            border: 1px solid rgba(11, 13, 16, 0.07);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.56);
        }

        .date-picker__head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.65rem;
            color: #17191a;
            font-size: var(--doc-control-font);
            font-weight: 800;
        }

        .date-picker__nav {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 2.1rem;
            height: 2.1rem;
            border: 0;
            border-radius: 999px;
            background: rgba(239, 234, 227, 0.64);
            color: #6b7078;
            cursor: pointer;
        }

        .date-picker__nav:hover {
            background: rgba(184, 115, 51, 0.12);
            color: #9a5f27;
        }

        .date-picker__weekdays,
        .date-picker__grid {
            display: grid;
            grid-template-columns: repeat(7, minmax(0, 1fr));
            gap: 0.3rem;
        }

        .date-picker__weekdays {
            margin-top: 0.75rem;
            color: rgba(107, 112, 120, 0.62);
            font-size: 0.68rem;
            font-weight: 800;
            text-align: center;
        }

        .date-picker__grid {
            margin-top: 0.35rem;
        }

        .date-picker__day {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            aspect-ratio: 1;
            min-width: 0;
            border: 0;
            border-radius: 999px;
            background: transparent;
            color: #6b7078;
            font: inherit;
            font-size: 0.78rem;
            font-weight: 800;
            cursor: pointer;
            transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
        }

        .date-picker__day:hover {
            background: rgba(107, 112, 120, 0.08);
        }

        .date-picker__day--muted {
            color: rgba(107, 112, 120, 0.36);
        }

        .date-picker__day--today {
            box-shadow: 0 0 0 1px rgba(154, 95, 39, 0.22) inset;
        }

        .date-picker__day--range {
            background: rgba(184, 115, 51, 0.1);
            color: #9a5f27;
        }

        .date-picker__day--start,
        .date-picker__day--end {
            background: #6b7078;
            color: #fff;
            box-shadow: none;
        }

        .date-picker__day--start:hover,
        .date-picker__day--end:hover {
            background: #6b7078;
            color: #fff;
        }

        .date-range__selection {
            margin-top: 0.65rem;
            padding: 0 0.2rem;
            color: rgba(107, 112, 120, 0.78);
            font-size: 0.78rem;
            font-weight: 700;
            line-height: 1.35;
        }

        .date-range__footer {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.65rem;
            margin-top: 0.75rem;
        }

        .date-range__clear {
            flex: 1 1 auto;
            background: transparent;
            text-align: left;
        }

        .date-range__clear:hover {
            color: #9a5f27;
        }

        .date-range__done {
            flex: 0 0 auto;
            padding: 0 1rem;
            background: #6b7078;
            color: #fff;
        }

        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 0.625rem;
            min-height: var(--doc-control-size);
            padding: 0 1rem;
            border: 1px solid transparent;
            border-radius: 999px;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 600;
            white-space: nowrap;
            cursor: pointer;
            transition: transform 0.18s ease, border-color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
        }

        .btn svg {
            width: var(--doc-icon-size);
            height: var(--doc-icon-size);
            flex: 0 0 var(--doc-icon-size);
        }

        .btn:hover {
            transform: translateY(-1px);
        }

        .btn:disabled {
            cursor: not-allowed;
            opacity: 0.62;
            transform: none;
        }

        .btn-primary {
            background: linear-gradient(135deg, var(--copper, #B87333), var(--copper-500, #9A5F27));
            color: #fff;
            box-shadow: 0 12px 28px -18px rgba(154, 95, 39, 0.8);
        }

        .btn-primary:hover {
            box-shadow: 0 16px 32px -18px rgba(154, 95, 39, 0.9);
        }

        .btn-secondary {
            border-color: var(--glass-surface-border);
            background: rgba(255, 255, 255, 0.74);
            color: #6b7078;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
        }

        .btn-secondary:hover {
            border-color: rgba(107, 112, 120, 0.2);
            background: rgba(255, 255, 255, 0.9);
        }

        .btn-sm {
            min-height: var(--doc-control-size);
            padding: 0 1rem;
            border-color: var(--glass-surface-border);
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.72);
            color: #6b7078;
            font-size: var(--doc-control-font);
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
        }

        .btn-sm:hover {
            border-color: rgba(184, 115, 51, 0.24);
            background: rgba(255, 255, 255, 0.86);
        }

        .btn-danger {
            border-color: rgba(185, 28, 28, 0.14);
            background: rgba(185, 28, 28, 0.09);
            color: #b91c1c;
        }

        .btn-danger:hover {
            background: rgba(185, 28, 28, 0.13);
        }

        .documents-stats {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 1.25rem;
            margin-bottom: 1.75rem;
            max-width: none;
        }

        .stat-chip {
            --stat-accent: #9a5f27;
            --stat-soft: rgba(184, 115, 51, 0.1);
            --stat-muted: rgba(184, 115, 51, 0.48);
            position: relative;
            display: flex;
            min-height: 20.75rem;
            height: auto;
            flex-direction: column;
            gap: 0.8rem;
            padding: 1.55rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 28px;
            background: rgba(255, 255, 255, 0.86);
            color: #6b7078;
            backdrop-filter: blur(var(--glass-blur-md));
            -webkit-backdrop-filter: blur(var(--glass-blur-md));
            border-color: var(--glass-surface-border);
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.72) inset,
                0 28px 70px -42px rgba(11, 13, 16, 0.24),
                0 7px 24px -18px rgba(11, 13, 16, 0.14);
            overflow: hidden;
            min-width: 0;
        }

        .stat-chip::before {
            content: "";
            position: absolute;
            inset: 0;
            background:
                radial-gradient(circle at 18% 13%, rgba(255, 255, 255, 0.96), transparent 30%),
                radial-gradient(circle at 78% 25%, color-mix(in srgb, var(--stat-accent) 5%, transparent), transparent 34%),
                linear-gradient(135deg, rgba(255, 255, 255, 0.78), rgba(255, 255, 255, 0.42));
            pointer-events: none;
        }

        .stat-chip--review {
            --stat-accent: #4e58d6;
            --stat-soft: rgba(78, 88, 214, 0.11);
            --stat-muted: rgba(78, 88, 214, 0.48);
        }

        .stat-chip--approved {
            --stat-accent: #23a35b;
            --stat-soft: rgba(38, 142, 85, 0.11);
            --stat-muted: rgba(38, 142, 85, 0.5);
        }

        .stat-top,
        .stat-hero,
        .stat-body {
            position: relative;
            z-index: 1;
        }

        .stat-hero {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            align-items: start;
            gap: 1rem;
        }

        .stat-top {
            display: flex;
            align-items: start;
            gap: 1rem;
            min-width: 0;
        }

        .stat-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
            width: 2.35rem;
            height: 2.35rem;
            border-radius: 0.72rem;
            background: var(--stat-soft);
            color: var(--stat-accent);
        }

        .stat-icon svg {
            width: 1.18rem;
            height: 1.18rem;
        }

        .stat-copy {
            display: flex;
            min-width: 0;
            flex-direction: column;
            gap: 0.42rem;
            padding-top: 0.08rem;
        }

        .stat-label {
            color: #30343a;
            font-family: var(--font-ui);
            font-size: 18px;
            font-weight: 700;
            line-height: 1.08;
            letter-spacing: 0;
            text-transform: none;
            white-space: normal;
        }

        .stat-value {
            color: var(--stat-accent);
            font-family: var(--font-ui);
            font-size: 32px;
            font-weight: 700;
            line-height: 1.08;
            letter-spacing: 0;
            white-space: nowrap;
        }

        .stat-message {
            position: relative;
            z-index: 1;
            max-width: 42rem;
            margin: 0;
            color: #6b7078;
            font-family: var(--font-ui);
            font-size: var(--doc-control-font, var(--record-control-font));
            font-weight: 600;
            line-height: 1.35;
            letter-spacing: 0;
        }

        .stat-body {
            position: relative;
            z-index: 1;
            display: flex;
            min-height: 9.5rem;
            flex: 1 1 auto;
            align-items: stretch;
        }

        .stat-trend {
            position: relative;
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            gap: 0.8rem;
            width: 100%;
            min-width: 0;
            min-height: 9.5rem;
            padding: 1rem 1rem 0;
            border-radius: 18px;
            background: transparent;
            overflow: visible;
        }

        .stat-trend::before {
            content: "";
            position: absolute;
            inset: 0 0 1.65rem;
            z-index: 0;
            border-radius: 18px;
            background: #faf9f9;
            pointer-events: none;
        }

        .trend-day {
            position: relative;
            display: flex;
            flex: 1 1 0;
            min-width: 0;
            height: 100%;
            flex-direction: column;
            align-items: center;
            justify-content: flex-end;
            padding: 0;
            border: 0;
            border-radius: 1rem;
            background: transparent;
            color: inherit;
            font: inherit;
            cursor: pointer;
            isolation: isolate;
            gap: 0.55rem;
            z-index: 1;
        }

        .trend-day::before {
            content: "";
            position: absolute;
            left: 50%;
            bottom: 1.65rem;
            z-index: -1;
            width: 2.1rem;
            height: calc(var(--h) + 1.35rem);
            border-radius: 999px;
            background: transparent;
            transform: translateX(-50%);
            opacity: 0;
            transition: background 0.18s ease, box-shadow 0.18s ease, opacity 0.18s ease;
        }


        .trend-day:focus-visible {
            outline: 2px solid color-mix(in srgb, var(--stat-accent) 42%, transparent);
            outline-offset: 4px;
        }

        .trend-line {
            width: 0.85rem;
            height: var(--h);
            min-height: 2.35rem;
            border-radius: 999px;
            background: #d9dade;
        }

        .trend-label {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 1.25rem;
            height: 1rem;
            padding: 0;
            box-sizing: border-box;
            overflow: hidden;
            border-radius: 0;
            background: transparent;
            color: rgba(107, 112, 120, 0.84);
            font-size: var(--doc-control-font, var(--record-control-font));
            font-weight: 800;
            line-height: 1;
        }

        .trend-badge {
            position: absolute;
            bottom: var(--trend-badge-bottom, calc(1.85rem + var(--h) + 0.45rem));
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 50px;
            height: 25px;
            border-radius: 999px;
            background: linear-gradient(135deg, var(--stat-accent), color-mix(in srgb, var(--stat-accent) 78%, #ffffff 22%));
            color: #fff;
            font-family: var(--font-ui);
            font-size: var(--doc-control-font, var(--record-control-font));
            font-weight: 700;
            line-height: 1;
            box-shadow: 0 14px 24px -16px color-mix(in srgb, var(--stat-accent) 70%, transparent);
            white-space: nowrap;
        }

        .trend-day--active .trend-line {
            background: linear-gradient(180deg, color-mix(in srgb, var(--stat-accent) 86%, #ffffff 14%), var(--stat-accent));
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.32) inset,
                0 12px 24px -16px color-mix(in srgb, var(--stat-accent) 72%, transparent);
        }

        .trend-day--active .trend-label {
            color: var(--stat-accent);
        }

        .documents-table {
            position: relative;
            z-index: 5;
            overflow: visible;
            border: 1px solid var(--glass-surface-border);
            border-radius: 24px;
            background: var(--glass-elevated);
            backdrop-filter: blur(var(--glass-blur-md));
            -webkit-backdrop-filter: blur(var(--glass-blur-md));
            border-color: var(--glass-surface-border);
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.6) inset, 0 24px 60px -30px rgba(11, 13, 16, 0.14), 0 4px 16px -8px rgba(11, 13, 16, 0.06);
            font-size: var(--doc-control-font);
        }

        .table-toolbar {
            position: relative;
            z-index: 120;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
            padding: 0.8rem 1rem;
            border-bottom: 1px solid rgba(11, 13, 16, 0.08);
        }

        .search-field {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            min-width: min(24rem, 100%);
            height: var(--doc-control-size);
            padding: 0 0.875rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.7);
            color: #6b7078;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.6) inset;
        }

        .search-field svg {
            width: var(--doc-icon-size);
            height: var(--doc-icon-size);
            flex: 0 0 var(--doc-icon-size);
        }

        .search-field input {
            width: 100%;
            min-width: 0;
            border: 0;
            outline: 0;
            background: transparent;
            color: #6b7078;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 600;
        }

        .search-field input::placeholder {
            color: rgba(107, 112, 120, 0.7);
        }

        .table-toolbar-actions {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 0.75rem;
            flex-wrap: wrap;
        }

        .documents-actionbar {
            position: fixed;
            left: 50%;
            bottom: 1.55rem;
            z-index: 1200;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.75rem;
            width: max-content;
            max-width: min(100vw - 2rem, 54rem);
            margin: 0;
            padding: 0.72rem 0.85rem;
            border: 1px solid rgba(26, 21, 18, 0.08);
            border-radius: 999px;
            background: #fff;
            color: #6b7078;
            font-size: var(--doc-control-font);
            transform: translateX(-50%);
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.74) inset,
                0 28px 70px -34px rgba(31, 26, 20, 0.34),
                0 12px 30px -24px rgba(31, 26, 20, 0.18);
        }

        .documents-actionbar__summary {
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            flex: 0 0 auto;
            min-width: 0;
        }

        .documents-actionbar__mark {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
            width: 22px;
            height: 22px;
            border-radius: 50%;
            background: #f5f0ea;
            color: #6b7078;
        }

        .documents-actionbar__mark svg {
            width: 14px;
            height: 14px;
        }

        .documents-actionbar__label {
            color: #6b7078;
            font-family: var(--font-ui);
            font-size: inherit;
            font-weight: 650;
            line-height: 1;
            white-space: nowrap;
        }

        .documents-actionbar__label strong {
            font-weight: 750;
        }

        .documents-actionbar__divider {
            width: 1px;
            height: 1.8rem;
            flex: 0 0 auto;
            background: rgba(107, 112, 120, 0.13);
        }

        .documents-actionbar__actions {
            display: inline-flex;
            align-items: center;
            justify-content: flex-end;
            gap: 0.45rem;
            flex-wrap: wrap;
        }

        .documents-actionbar__button {
            min-width: 7.4rem;
            min-height: 2.75rem;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 0.45rem;
            padding: 0 1rem;
            border: 1px solid rgba(26, 21, 18, 0.09);
            border-radius: 9999px;
            background: #fff;
            color: #6b7078;
            font-family: var(--font-ui);
            font-size: inherit;
            font-weight: 800;
            white-space: nowrap;
            cursor: pointer;
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.74) inset,
                0 14px 30px -26px rgba(11, 13, 16, 0.28);
            transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease, color 0.18s ease;
        }

        .documents-actionbar__button svg {
            width: 0.95rem;
            height: 0.95rem;
            flex: 0 0 0.95rem;
        }

        .documents-actionbar__button:hover:not(:disabled) {
            border-color: rgba(107, 112, 120, 0.22);
            background: rgba(255, 255, 255, 0.92);
            color: #6b7078;
            transform: none;
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.82) inset,
                0 16px 32px -24px rgba(11, 13, 16, 0.32);
        }

        .documents-actionbar__button:disabled {
            cursor: not-allowed;
            opacity: 0.62;
            transform: none;
        }

        .documents-actionbar__button--danger {
            color: #6b7078;
            min-width: 6.4rem;
        }

        .documents-actionbar__button--danger:hover:not(:disabled) {
            border-color: rgba(185, 28, 28, 0.18);
            color: #b91c1c;
        }

        .documents-confirm-backdrop {
            position: fixed;
            inset: 0;
            z-index: 1300;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: clamp(1rem, 4vw, 3rem);
            background: rgba(28, 28, 27, 0.56);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
        }

        .documents-confirm-dialog {
            width: min(57.5rem, calc(100vw - 2rem));
            max-height: calc(100vh - 2rem);
            border: 1px solid rgba(255, 255, 255, 0.72);
            border-radius: 32px;
            background: rgba(255, 255, 255, 0.96);
            color: #30343a;
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.74) inset,
                0 36px 94px -42px rgba(31, 26, 20, 0.68);
            overflow: hidden;
        }

        .documents-confirm-dialog__header {
            position: relative;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1.5rem;
            min-height: 8.75rem;
            padding: clamp(2rem, 4vw, 3.75rem) clamp(2rem, 4vw, 3.75rem);
            border-bottom: 1px solid rgba(26, 21, 18, 0.1);
        }

        .documents-confirm-dialog__heading {
            display: flex;
            align-items: center;
            min-width: 0;
            gap: clamp(1.3rem, 2.8vw, 2.1rem);
            text-align: left;
        }

        .documents-confirm-dialog__icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: clamp(4rem, 6vw, 5.1rem);
            height: clamp(4rem, 6vw, 5.1rem);
            flex: 0 0 clamp(4rem, 6vw, 5.1rem);
            border-radius: 14px;
            background: rgba(211, 78, 62, 0.11);
            color: #cf4d3d;
        }

        .documents-confirm-dialog__icon svg {
            width: clamp(1.7rem, 2.5vw, 2.25rem);
            height: clamp(1.7rem, 2.5vw, 2.25rem);
        }

        .documents-confirm-dialog h2 {
            margin: 0;
            color: #30343a;
            font-size: clamp(1.85rem, 3vw, 2.45rem);
            font-weight: 800;
            line-height: 1.08;
            letter-spacing: 0;
        }

        .documents-confirm-dialog__body {
            padding: clamp(3.25rem, 5vw, 4.9rem) clamp(2.75rem, 6vw, 5.35rem);
            border-bottom: 1px solid rgba(26, 21, 18, 0.1);
            color: #6b7078;
            font-size: clamp(1.5rem, 2.5vw, 1.95rem);
            font-weight: 600;
            line-height: 1.55;
            text-align: left;
        }

        .documents-confirm-dialog__body p {
            margin: 0;
        }

        .documents-confirm-dialog__body p + p {
            margin-top: 0.35rem;
        }

        .documents-confirm-dialog__close {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: clamp(4.25rem, 5.4vw, 5rem);
            height: clamp(4.25rem, 5.4vw, 5rem);
            flex: 0 0 clamp(4.25rem, 5.4vw, 5rem);
            border: 1px solid rgba(26, 21, 18, 0.12);
            border-radius: 28px;
            background: rgba(255, 255, 255, 0.78);
            color: #1f232b;
            cursor: pointer;
            box-shadow: none;
            transition: background-color var(--duration-fast, 150ms) ease, border-color var(--duration-fast, 150ms) ease, transform var(--duration-fast, 150ms) ease;
        }

        .documents-confirm-dialog__close svg {
            width: 2rem;
            height: 2rem;
            stroke-width: 2.35;
        }

        .documents-confirm-dialog__close:hover {
            border-color: rgba(107, 112, 120, 0.2);
            background: rgba(255, 255, 255, 0.92);
        }

        .documents-confirm-dialog__actions {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: clamp(1rem, 2.4vw, 1.8rem);
            min-height: 8.75rem;
            padding: clamp(1.5rem, 3vw, 2.55rem) clamp(2rem, 4vw, 3.75rem);
        }

        .documents-confirm-dialog__actions .btn {
            min-height: clamp(4rem, 5.2vw, 4.75rem);
            padding: 0 clamp(2.2rem, 3.5vw, 3rem);
            border-radius: 9999px;
            font-size: clamp(1.15rem, 1.8vw, 1.45rem);
            font-weight: 800;
            line-height: 1;
        }

        .documents-confirm-dialog__actions .btn-danger {
            min-width: clamp(15.5rem, 26vw, 22rem);
            border: 0;
            background: linear-gradient(135deg, #d96957, #c94f41);
            color: #fff;
            box-shadow: 0 18px 42px -20px rgba(201, 79, 65, 0.78);
        }

        .documents-confirm-dialog__actions .btn-danger:hover:not(:disabled) {
            background: linear-gradient(135deg, #df715f, #c94f41);
            box-shadow: 0 22px 48px -20px rgba(201, 79, 65, 0.86);
        }

        .table-toolbar svg {
            stroke-linecap: round;
            stroke-linejoin: round;
        }

        .doc-table-head,
        .doc-row {
            display: grid;
            grid-template-columns: 2.25rem minmax(22rem, 1fr) minmax(8.5rem, 10rem) minmax(7rem, 8.5rem) minmax(6.5rem, 8rem);
            column-gap: 1.35rem;
            align-items: center;
        }

        .doc-table-head {
            min-height: 4rem;
            padding: 0 1.5rem;
            border-bottom: 1px solid rgba(11, 13, 16, 0.08);
            color: #6b7078;
            font-size: var(--doc-control-font);
            font-weight: 800;
            letter-spacing: 0.08em;
            text-transform: uppercase;
        }

        .doc-table-cell {
            min-width: 0;
        }

        .doc-table-cell--select {
            display: flex;
            align-items: center;
            justify-content: center;
        }

        .doc-table-cell--document {
            display: flex;
            align-items: center;
            gap: 1rem;
        }

        .doc-table-cell--uploaded {
            display: inline-flex;
            align-items: center;
            justify-content: flex-start;
            gap: 0.45rem;
        }

        .sort-header {
            display: inline-flex;
            align-items: center;
            gap: 0.45rem;
            min-width: 0;
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
            font: inherit;
            letter-spacing: inherit;
            text-transform: inherit;
            cursor: pointer;
        }

        .sort-header:hover,
        .sort-header--active {
            color: #17191a;
        }

        .sort-header:focus-visible {
            outline: 2px solid rgba(107, 112, 120, 0.34);
            outline-offset: 4px;
            border-radius: 7px;
        }

        .sort-indicator {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: var(--doc-icon-small);
            height: var(--doc-icon-small);
            color: rgba(107, 112, 120, 0.45);
            transition: color 0.18s ease, transform 0.18s ease;
        }

        .sort-indicator svg {
            width: var(--doc-icon-small);
            height: var(--doc-icon-small);
        }

        .sort-header--active .sort-indicator {
            color: #6b7078;
        }

        .sort-header--desc .sort-indicator {
            transform: rotate(180deg);
        }

        .doc-list {
            display: flex;
            flex-direction: column;
            min-height: 0;
        }

        .table-pagination {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
            padding: 0.8rem 1rem;
            border-top: 1px solid rgba(11, 13, 16, 0.08);
            color: #6b7078;
            font-size: var(--doc-control-font);
            font-weight: 700;
        }

        .pagination-summary {
            min-width: 8rem;
            white-space: nowrap;
        }

        .pagination-controls {
            display: inline-flex;
            align-items: center;
            gap: 0.4rem;
        }

        .pagination-btn,
        .pagination-page {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 2rem;
            height: 2rem;
            border: 0;
            border-radius: 999px;
            background: transparent;
            color: #6b7078;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 800;
            cursor: pointer;
            transition: background 0.18s ease, color 0.18s ease, transform 0.18s ease;
        }

        .pagination-btn:hover,
        .pagination-page:hover {
            background: rgba(107, 112, 120, 0.08);
        }

        .pagination-page--active {
            background: #6b7078;
            color: #fff;
        }

        .pagination-btn svg {
            width: var(--doc-icon-small);
            height: var(--doc-icon-small);
        }

        .pagination-btn:disabled {
            opacity: 0.35;
            cursor: not-allowed;
        }

        .pagination-btn:disabled:hover {
            background: transparent;
        }

        .doc-row {
            min-height: 4.75rem;
            padding: 0.75rem 1.5rem;
            border: 0;
            background: transparent;
            color: #6b7078;
            cursor: pointer;
            transition: background 0.18s ease;
        }

        .doc-row--selected {
            background: rgba(107, 112, 120, 0.06);
            box-shadow: none;
        }

        .doc-row + .doc-row {
            border-top: 1px solid rgba(11, 13, 16, 0.055);
        }

        .doc-row:hover {
            background: rgba(107, 112, 120, 0.06);
        }

        .doc-check {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: var(--doc-icon-size);
            height: var(--doc-icon-size);
            cursor: pointer;
        }

        .doc-check input {
            position: absolute;
            width: 1px;
            height: 1px;
            opacity: 0;
            pointer-events: none;
        }

        .doc-check span {
            position: relative;
            display: block;
            width: var(--doc-icon-size);
            height: var(--doc-icon-size);
            border: 1.5px solid rgba(107, 112, 120, 0.42);
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.62);
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.72) inset;
        }

        .doc-check input:checked + span,
        .doc-check input:indeterminate + span {
            border: 0 !important;
            background: #6b7078 !important;
            color: #ffffff !important;
            box-shadow: none !important;
        }

        .doc-check input:checked + span::after {
            content: "";
            position: absolute;
            left: 50%;
            top: 46%;
            width: 0.32rem;
            height: 0.62rem;
            border: solid #fff;
            border-width: 0 2px 2px 0;
            transform: translate(-50%, -50%) rotate(45deg);
        }

        .doc-check input:indeterminate + span::after {
            content: "";
            position: absolute;
            left: 50%;
            top: 50%;
            width: 0.68rem;
            height: 2px;
            border-radius: 999px;
            background: #fff;
            transform: translate(-50%, -50%);
        }

        .doc-file-mark {
            display: flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
            width: var(--doc-control-size);
            height: var(--doc-control-size);
            max-width: 48px;
            max-height: 48px;
            border-radius: 50%;
            background: rgba(23, 25, 26, 0.08);
            color: #6b7078;
        }

        .doc-file-mark svg {
            width: var(--doc-icon-size);
            height: var(--doc-icon-size);
        }

        .doc-info {
            min-width: 0;
        }

        .doc-name {
            display: block;
            overflow: hidden;
            color: #30343a;
            font-size: var(--doc-control-font);
            font-weight: 800;
            line-height: 1.35;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .doc-meta {
            display: flex;
            flex-wrap: wrap;
            gap: 0.35rem 0.7rem;
            margin-top: 0.35rem;
            color: #6b7078;
            font-size: var(--doc-control-font);
            font-weight: 600;
        }

        .doc-meta span + span {
            position: relative;
        }

        .doc-meta span + span::before {
            content: "";
            position: absolute;
            left: -0.42rem;
            top: 50%;
            width: 3px;
            height: 3px;
            border-radius: 50%;
            background: rgba(107, 112, 120, 0.6);
            transform: translateY(-50%);
        }

        .doc-status,
        .doc-format,
        .doc-date {
            display: flex;
            align-items: center;
        }

        .doc-status,
        .doc-format {
            justify-content: flex-start;
        }

        .doc-date {
            justify-content: flex-start;
        }

        .status-badge {
            display: inline-flex;
            align-items: center;
            gap: 0.38rem;
            min-height: 1.85rem;
            padding: 0 0.65rem;
            border-radius: 999px;
            background: rgba(107, 112, 120, 0.1);
            color: #6b7078;
            font-size: var(--doc-control-font);
            font-weight: 800;
            white-space: nowrap;
        }

        .status-dot {
            width: 0.38rem;
            height: 0.38rem;
            border-radius: 50%;
            background: currentColor;
        }

        .status-badge--uploaded,
        .status-badge--translated,
        .status-badge--approved {
            background: rgba(38, 142, 85, 0.12);
            color: #3f8f61;
        }

        .status-badge--translating,
        .status-badge--in_review {
            background: rgba(78, 88, 214, 0.12);
            color: #4e58d6;
        }

        .status-badge--archived {
            background: rgba(107, 112, 120, 0.1);
            color: #6b7078;
        }

        .doc-format {
            gap: 0.45rem;
            color: #6b7078;
            font-size: var(--doc-control-font);
            font-weight: 800;
        }

        .doc-format svg {
            width: var(--doc-icon-size);
            height: var(--doc-icon-size);
        }

        .doc-date {
            color: #6b7078;
            font-size: var(--doc-control-font);
            font-weight: 700;
            text-align: left;
            white-space: nowrap;
        }

        .state-panel {
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 16rem;
            padding: 1.75rem 1.75rem 1.25rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 24px;
            background: var(--glass-elevated);
            color: #6b7078;
            backdrop-filter: blur(var(--glass-blur-md));
            -webkit-backdrop-filter: blur(var(--glass-blur-md));
            border-color: var(--glass-surface-border);
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.6) inset, 0 24px 60px -30px rgba(11, 13, 16, 0.14), 0 4px 16px -8px rgba(11, 13, 16, 0.06);
        }

        .documents-table .state-panel {
            min-height: 15rem;
            border: 0;
            border-radius: 0;
            background: transparent;
            box-shadow: none;
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
        }

        .loading {
            gap: 0.7rem;
            font-weight: 600;
        }

        .loading-spinner {
            width: 1rem;
            height: 1rem;
            border: 2px solid rgba(23, 25, 26, 0.12);
            border-top-color: var(--copper-500, #9A5F27);
            border-radius: 50%;
            animation: spin 0.85s linear infinite;
        }

        .empty-state {
            flex-direction: column;
            gap: 0.8rem;
            text-align: center;
        }

        .empty-icon {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 3.75rem;
            height: 3.75rem;
            border-radius: 50%;
            background: rgba(239, 234, 227, 0.76);
            color: #6b7078;
        }

        .empty-state h2 {
            margin: 0;
            color: #6b7078;
            font-size: 1rem;
        }

        .empty-state p {
            max-width: 29rem;
            margin: 0;
            color: #6b7078;
            font-size: 0.9rem;
            line-height: 1.5;
        }

        .sr-only {
            position: absolute;
            width: 1px;
            height: 1px;
            padding: 0;
            margin: -1px;
            overflow: hidden;
            clip: rect(0, 0, 0, 0);
            white-space: nowrap;
            border: 0;
        }

        @keyframes spin {
            to { transform: rotate(360deg); }
        }

        @media (max-width: 1180px) {
            .doc-table-head,
            .doc-row {
                grid-template-columns: 2.25rem minmax(18rem, 1fr) minmax(8rem, 9rem) minmax(6.5rem, 8rem);
            }

            .doc-table-head .doc-table-cell:nth-child(4),
            .doc-format {
                display: none;
            }
        }

        @media (max-width: 960px) {
            .documents-stats {
                grid-template-columns: 1fr;
            }
        }

        @media (max-width: 820px) {
            .documents-card {
                min-height: auto;
                padding: 0;
            }

            .documents-header {
                flex-direction: column;
                align-items: stretch;
            }

            .header-actions {
                flex-wrap: wrap;
            }

            .table-toolbar {
                flex-direction: column;
                align-items: stretch;
            }

            .table-toolbar-actions {
                justify-content: stretch;
            }

            .table-pagination {
                flex-direction: column;
                align-items: stretch;
            }

            .pagination-summary,
            .pagination-controls {
                justify-content: center;
            }

            .table-toolbar-actions .btn {
                flex: 1 1 auto;
            }

            .search-field {
                min-width: 0;
                width: 100%;
            }

            .status-dropdown,
            .date-range-dropdown,
            .status-dropdown__trigger,
            .header-actions .btn,
            .table-toolbar-actions .status-dropdown,
            .table-toolbar-actions .date-range-dropdown {
                width: 100%;
            }

            .status-dropdown__menu,
            .date-range__menu {
                left: 0;
                right: 0;
                width: auto;
            }

            .date-range__presets {
                grid-template-columns: 1fr;
            }

            .documents-stats {
                grid-template-columns: 1fr;
                max-width: none;
            }

            .stat-chip {
                min-height: 19.5rem;
                padding: 1.35rem;
                gap: 0.8rem;
            }

            .stat-icon {
                width: 2.35rem;
                height: 2.35rem;
            }

            .stat-icon svg {
                width: 1.18rem;
                height: 1.18rem;
            }

            .stat-label {
                font-size: 18px;
                white-space: normal;
            }

            .stat-value {
                font-size: 18px;
            }

            .stat-message {
                font-size: var(--doc-control-font, var(--record-control-font));
            }

            .stat-body {
                min-height: 9.5rem;
            }

            .stat-trend {
                min-height: 9.5rem;
                padding: 1rem;
                gap: 0.8rem;
            }

            .trend-badge {
                min-width: 4.4rem;
            }

            .trend-label {
                font-size: 0.95rem;
            }

            .doc-table-head {
                display: none;
            }

            .doc-row {
                grid-template-columns: 2.25rem minmax(0, 1fr);
                gap: 0.85rem;
                align-items: start;
                min-height: auto;
                padding: 0.9rem;
            }

            .doc-document {
                grid-column: 2 / -1;
            }

            .doc-status,
            .doc-format {
                grid-column: 2 / -1;
                justify-content: flex-start;
            }

            .doc-date {
                grid-column: 2;
            }

        }

        @media (max-width: 640px) {
            .stat-chip {
                min-height: 0;
                overflow: visible;
                padding: 1rem;
                gap: 1rem;
                border-radius: 28px;
            }

            .stat-hero {
                grid-template-columns: 1fr;
                align-items: flex-start;
                gap: 0.9rem;
            }

            .stat-top {
                gap: 0.7rem;
            }

            .stat-icon {
                width: 2.2rem;
                height: 2.2rem;
                border-radius: 0.7rem;
            }

            .stat-icon svg {
                width: 1.1rem;
                height: 1.1rem;
            }

            .stat-label {
                font-size: 18px;
            }

            .stat-value {
                font-size: 18px;
            }

            .stat-message {
                font-size: var(--doc-control-font, var(--record-control-font));
            }

            .stat-body {
                min-height: 0;
            }

            .stat-trend {
                min-height: 8.75rem;
                gap: 0.35rem;
                padding: 1rem;
                border-radius: 1.35rem;
            }

            .trend-day {
                min-width: 0;
                gap: 0.45rem;
            }

            .trend-day::before {
                width: 1.65rem;
                bottom: 1.6rem;
            }

            .trend-line {
                width: 0.72rem;
                min-height: 2.35rem;
            }

            .trend-badge {
                min-width: 50px;
                height: 25px;
                font-size: 0.72rem;
            }

            .trend-label {
                height: 1rem;
                font-size: 0.78rem;
            }

            .table-toolbar-actions {
                width: 100%;
            }

            .status-dropdown__trigger {
                min-width: 0;
            }

            .documents-actionbar {
                bottom: 0.85rem;
                gap: 0.45rem;
                max-width: calc(100vw - 1rem);
                padding: 0.55rem;
                border-radius: 999px;
            }

            .documents-actionbar__summary {
                gap: 0.55rem;
            }

            .documents-actionbar__divider {
                height: 1.65rem;
            }

            .documents-actionbar__actions {
                gap: 0.35rem;
            }

            .documents-actionbar__button {
                min-width: 0;
                min-height: 2.5rem;
                gap: 0.35rem;
                padding: 0 0.6rem;
                border-radius: 9999px;
            }

            .documents-actionbar__button svg {
                width: 0.85rem;
                height: 0.85rem;
                flex-basis: 0.85rem;
            }
        }

        @media (max-width: 480px) {
            .documents-actionbar {
                left: 0.5rem;
                bottom: 0.75rem;
                flex-direction: column;
                align-items: stretch;
                width: calc(100vw - 1rem);
                padding: 0.65rem;
                border-radius: 1.25rem;
                transform: none;
            }

            .documents-confirm-dialog__header {
                padding: 1.35rem 1.25rem 1.1rem;
            }

            .documents-confirm-dialog__heading {
                padding-right: 3rem;
            }

            .documents-confirm-dialog__actions {
                flex-direction: column-reverse;
                align-items: stretch;
                padding: 1rem 1.25rem 1.25rem;
            }

            .documents-actionbar__summary,
            .documents-actionbar__actions {
                width: 100%;
            }

            .documents-actionbar__divider {
                width: 100%;
                height: 1px;
            }

            .documents-actionbar__actions {
                justify-content: stretch;
            }

            .documents-actionbar__button {
                flex: 1 1 auto;
            }
        }
    `],
})
export class DocumentListComponent implements OnInit, AfterViewInit, OnDestroy {
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private trendBadgeTimer: number | null = null;
    private readonly trendBadgeGapPx = 7;
    readonly docService = inject(DocumentService);
    readonly statusOptions: Array<{ label: string; value: DocumentStatus | null }> = [
        { label: 'All Status', value: null },
        { label: 'Uploaded', value: 'uploaded' },
        { label: 'Translating', value: 'translating' },
        { label: 'Translated', value: 'translated' },
        { label: 'In Review', value: 'in_review' },
        { label: 'Approved', value: 'approved' },
    ];
    readonly dateRangePresets: Array<{ label: string; value: DateRangePreset }> = [
        { label: 'All time', value: 'all' },
        { label: 'Today', value: 'today' },
        { label: 'Last 7 days', value: '7d' },
        { label: 'Last 30 days', value: '30d' },
    ];
    readonly calendarWeekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    readonly totalTrendDays: StatTrendDay[] = [
        { label: 'S', name: 'Sunday', height: '42%' },
        { label: 'M', name: 'Monday', height: '52%' },
        { label: 'T', name: 'Tuesday', height: '72%' },
        { label: 'W', name: 'Wednesday', height: '42%' },
        { label: 'T', name: 'Thursday', height: '70%' },
        { label: 'F', name: 'Friday', height: '50%' },
        { label: 'S', name: 'Saturday', height: '28%' },
    ];
    readonly reviewTrendDays: StatTrendDay[] = [
        { label: 'S', name: 'Sunday', height: '70%' },
        { label: 'M', name: 'Monday', height: '54%' },
        { label: 'T', name: 'Tuesday', height: '16%' },
        { label: 'W', name: 'Wednesday', height: '42%' },
        { label: 'T', name: 'Thursday', height: '62%' },
        { label: 'F', name: 'Friday', height: '44%' },
        { label: 'S', name: 'Saturday', height: '30%' },
    ];
    readonly approvedTrendDays: StatTrendDay[] = [
        { label: 'S', name: 'Sunday', height: '20%' },
        { label: 'M', name: 'Monday', height: '70%' },
        { label: 'T', name: 'Tuesday', height: '72%' },
        { label: 'W', name: 'Wednesday', height: '48%' },
        { label: 'T', name: 'Thursday', height: '68%' },
        { label: 'F', name: 'Friday', height: '36%' },
        { label: 'S', name: 'Saturday', height: '20%' },
    ];

    readonly searchQuery = signal('');
    readonly dateRangeStart = signal('');
    readonly dateRangeEnd = signal('');
    readonly calendarMonth = signal(this.toMonthStart(new Date()));
    readonly sortState = signal<SortState>({ key: 'uploaded', direction: 'desc' });
    readonly pageSize = signal(50);
    readonly pageIndex = signal(0);
    readonly activeTrendDays = signal<Record<StatTrendKey, number>>({
        total: 2,
        review: 2,
        approved: 2,
    });
    readonly selectedDocumentIds = signal<Set<string>>(new Set());
    readonly visibleDocuments = computed(() => {
        const query = this.searchQuery().trim().toLowerCase();
        const docs = this.docService.filteredDocuments();
        const searched = query
            ? docs.filter(doc => [
                doc.originalFilename,
                doc.sourceLanguage,
                doc.targetLanguage,
                doc.status,
                doc.format,
                doc.totalSegments.toString(),
                this.formatDate(doc.createdAt),
            ].some(value => value.toLowerCase().includes(query)))
            : docs;
        const filtered = searched.filter(doc => this.isWithinDateRange(doc.createdAt));

        const sort = this.sortState();
        return [...filtered].sort((left, right) => this.compareDocuments(left, right, sort));
    });
    readonly totalPages = computed(() => Math.max(1, Math.ceil(this.visibleDocuments().length / this.pageSize())));
    readonly currentPage = computed(() => Math.min(this.pageIndex(), this.totalPages() - 1));
    readonly paginatedDocuments = computed(() => {
        const start = this.currentPage() * this.pageSize();
        return this.visibleDocuments().slice(start, start + this.pageSize());
    });
    readonly paginationStart = computed(() => this.visibleDocuments().length === 0 ? 0 : this.currentPage() * this.pageSize() + 1);
    readonly paginationEnd = computed(() => {
        const total = this.visibleDocuments().length;
        if (total === 0) return 0;
        return Math.min(this.paginationStart() + this.paginatedDocuments().length - 1, total);
    });
    readonly paginationPages = computed(() => {
        const total = this.totalPages();
        const current = this.currentPage();
        const windowSize = Math.min(5, total);
        const start = Math.max(0, Math.min(current - 2, total - windowSize));
        return Array.from({ length: windowSize }, (_, index) => start + index);
    });
    readonly calendarDays = computed(() => this.buildCalendarDays(this.calendarMonth()));
    readonly selectedCount = computed(() => this.selectedDocumentIds().size);
    readonly showDeleteConfirm = signal(false);

    showUpload = false;
    showStatusDropdown = false;
    showDateRangeDropdown = false;
    isDeletingSelected = false;
    isRetranslatingSelected = false;

    @HostListener('document:click')
    closeStatusDropdown(): void {
        this.showStatusDropdown = false;
        this.showDateRangeDropdown = false;
    }

    @HostListener('window:resize')
    onWindowResize(): void {
        this.queueTrendBadgePositionUpdate();
    }

    @HostListener('document:keydown.escape')
    onEscapeKey(): void {
        if (this.showDeleteConfirm()) {
            this.closeDeleteSelectedDialog();
        }
    }

    ngOnInit(): void {
        this.docService.loadDocuments().finally(() => this.queueTrendBadgePositionUpdate());
    }

    ngAfterViewInit(): void {
        this.queueTrendBadgePositionUpdate();
    }

    ngOnDestroy(): void {
        if (this.trendBadgeTimer !== null && typeof window !== 'undefined') {
            window.clearTimeout(this.trendBadgeTimer);
        }
    }

    getStatusConfig(status: string) {
        return STATUS_CONFIG[status as DocumentStatus] ?? STATUS_CONFIG.uploaded;
    }

    formatFileSize(bytes: number): string {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    displayDocumentFormat(doc: Pick<Document, 'format' | 'originalFilename'>): string {
        const rawFormat = doc.format?.trim();
        const fallbackExtension = doc.originalFilename.split('.').pop()?.trim();
        const candidate = rawFormat || fallbackExtension || '';
        const normalized = candidate.includes('/')
            ? candidate.split('/').pop()
            : candidate.replace(/^\./, '');

        return normalized ? normalized.toUpperCase() : 'FILE';
    }

    formatDate(iso: string): string {
        return new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
    }

    countByStatus(status: DocumentStatus): number {
        return this.docService.documents().filter(doc => doc.status === status).length;
    }

    activeTrendDay(key: StatTrendKey): number {
        return this.activeTrendDays()[key];
    }

    selectTrendDay(key: StatTrendKey, index: number): void {
        this.activeTrendDays.update(current => ({ ...current, [key]: index }));
        this.queueTrendBadgePositionUpdate();
    }

    trendBadgeValue(key: StatTrendKey): number {
        if (key === 'total') return this.docService.documents().length;
        if (key === 'review') return this.countByStatus('in_review');
        return this.countByStatus('approved');
    }

    private queueTrendBadgePositionUpdate(): void {
        if (typeof window === 'undefined') return;
        if (this.trendBadgeTimer !== null) {
            window.clearTimeout(this.trendBadgeTimer);
        }

        this.trendBadgeTimer = window.setTimeout(() => {
            this.trendBadgeTimer = null;
            this.updateTrendBadgePositions();
        }, 0);
    }

    private updateTrendBadgePositions(): void {
        const activeTrendDays = this.host.nativeElement.querySelectorAll<HTMLElement>('.trend-day--active');

        activeTrendDays.forEach(day => {
            const badge = day.querySelector<HTMLElement>('.trend-badge');
            const line = day.querySelector<HTMLElement>('.trend-line');
            if (!badge || !line) return;

            const dayRect = day.getBoundingClientRect();
            const lineRect = line.getBoundingClientRect();
            const bottom = Math.max(0, dayRect.bottom - lineRect.top + this.trendBadgeGapPx);
            day.style.setProperty('--trend-badge-bottom', `${bottom}px`);
        });
    }

    selectedStatusLabel(): string {
        const selected = this.docService.statusFilter();
        return this.statusOptions.find(option => option.value === selected)?.label ?? 'All Status';
    }

    toggleStatusDropdown(): void {
        this.showStatusDropdown = !this.showStatusDropdown;
        this.showDateRangeDropdown = false;
    }

    selectStatusFilter(status: DocumentStatus | null): void {
        this.docService.statusFilter.set(status);
        this.showStatusDropdown = false;
        this.resetPagination();
    }

    onSearchInput(event: Event): void {
        this.searchQuery.set((event.target as HTMLInputElement).value);
        this.resetPagination();
    }

    toggleDateRangeDropdown(): void {
        this.showDateRangeDropdown = !this.showDateRangeDropdown;
        this.showStatusDropdown = false;
        if (this.showDateRangeDropdown) {
            this.syncCalendarMonthToSelection();
        }
    }

    calendarMonthLabel(): string {
        return this.calendarMonth().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }

    changeCalendarMonth(delta: number): void {
        const current = this.calendarMonth();
        this.calendarMonth.set(new Date(current.getFullYear(), current.getMonth() + delta, 1));
    }

    selectCalendarDate(value: string): void {
        const start = this.dateRangeStart();
        const end = this.dateRangeEnd();

        if (!start || end) {
            this.dateRangeStart.set(value);
            this.dateRangeEnd.set('');
        } else if (value < start) {
            this.dateRangeStart.set(value);
            this.dateRangeEnd.set('');
        } else {
            this.dateRangeEnd.set(value);
        }

        this.resetPagination();
    }

    isCalendarDateStart(value: string): boolean {
        return this.dateRangeStart() === value;
    }

    isCalendarDateEnd(value: string): boolean {
        return this.dateRangeEnd() === value;
    }

    isCalendarDateInRange(value: string): boolean {
        const start = this.dateRangeStart();
        const end = this.dateRangeEnd();
        if (!start) return false;
        if (!end) return value === start;
        return value >= start && value <= end;
    }

    dateRangeSelectionLabel(): string {
        const start = this.dateRangeStart();
        const end = this.dateRangeEnd();
        if (!start && !end) return 'Choose a start and end date.';
        if (start && !end) return `Start: ${this.formatDateInput(start)}. Choose an end date.`;
        return `Selected: ${this.formatDateInput(start)} - ${this.formatDateInput(end)}`;
    }

    selectDatePreset(preset: DateRangePreset): void {
        if (preset === 'all') {
            this.clearDateRange();
            return;
        }

        const today = new Date();
        const start = new Date(today);
        if (preset === '7d') {
            start.setDate(today.getDate() - 6);
        }
        if (preset === '30d') {
            start.setDate(today.getDate() - 29);
        }

        this.dateRangeStart.set(this.toDateInputValue(start));
        this.dateRangeEnd.set(this.toDateInputValue(today));
        this.calendarMonth.set(this.toMonthStart(today));
        this.resetPagination();
    }

    clearDateRange(): void {
        this.dateRangeStart.set('');
        this.dateRangeEnd.set('');
        this.calendarMonth.set(this.toMonthStart(new Date()));
        this.resetPagination();
    }

    activeDatePreset(): DateRangePreset | null {
        const start = this.dateRangeStart();
        const end = this.dateRangeEnd();
        if (!start && !end) return 'all';
        if (!start || !end) return null;

        const today = new Date();
        const todayValue = this.toDateInputValue(today);
        if (end !== todayValue) return null;

        const sevenDays = new Date(today);
        sevenDays.setDate(today.getDate() - 6);
        const thirtyDays = new Date(today);
        thirtyDays.setDate(today.getDate() - 29);

        if (start === todayValue) return 'today';
        if (start === this.toDateInputValue(sevenDays)) return '7d';
        if (start === this.toDateInputValue(thirtyDays)) return '30d';
        return null;
    }

    dateRangeLabel(): string {
        const start = this.dateRangeStart();
        const end = this.dateRangeEnd();
        if (!start && !end) return 'Date range';
        if (start && end) return `${this.formatDateInput(start)} - ${this.formatDateInput(end)}`;
        if (start) return `From ${this.formatDateInput(start)}`;
        return `Until ${this.formatDateInput(end)}`;
    }

    sortBy(key: SortKey): void {
        this.sortState.update(current => {
            if (current.key === key) {
                return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
            }

            return { key, direction: key === 'uploaded' ? 'desc' : 'asc' };
        });
        this.resetPagination();
    }

    goToPage(page: number): void {
        this.pageIndex.set(Math.max(0, Math.min(page, this.totalPages() - 1)));
    }

    previousPage(): void {
        this.goToPage(this.currentPage() - 1);
    }

    nextPage(): void {
        this.goToPage(this.currentPage() + 1);
    }

    private resetPagination(): void {
        this.pageIndex.set(0);
    }

    isSortedBy(key: SortKey): boolean {
        return this.sortState().key === key;
    }

    sortDirection(key: SortKey): SortDirection | null {
        const sort = this.sortState();
        return sort.key === key ? sort.direction : null;
    }

    sortAriaSort(key: SortKey): 'ascending' | 'descending' | 'none' {
        const direction = this.sortDirection(key);
        if (!direction) return 'none';
        return direction === 'asc' ? 'ascending' : 'descending';
    }

    private compareDocuments(left: Document, right: Document, sort: SortState): number {
        const direction = sort.direction === 'asc' ? 1 : -1;
        const leftValue = this.getSortValue(left, sort.key);
        const rightValue = this.getSortValue(right, sort.key);

        if (typeof leftValue === 'number' && typeof rightValue === 'number') {
            return (leftValue - rightValue) * direction;
        }

        return String(leftValue).localeCompare(String(rightValue), undefined, {
            numeric: true,
            sensitivity: 'base',
        }) * direction;
    }

    private getSortValue(doc: Document, key: SortKey): string | number {
        switch (key) {
            case 'document':
                return doc.originalFilename;
            case 'status':
                return this.getStatusConfig(doc.status).label;
            case 'format':
                return this.displayDocumentFormat(doc);
            case 'uploaded':
                return new Date(doc.createdAt).getTime();
        }

        return '';
    }

    private isWithinDateRange(iso: string): boolean {
        const start = this.dateRangeStart();
        const end = this.dateRangeEnd();
        if (!start && !end) return true;

        const timestamp = new Date(iso).getTime();
        const startTime = start ? this.parseDateInput(start).getTime() : Number.NEGATIVE_INFINITY;
        const endTime = end ? this.endOfDateInput(end).getTime() : Number.POSITIVE_INFINITY;
        return timestamp >= startTime && timestamp <= endTime;
    }

    private syncCalendarMonthToSelection(): void {
        const selected = this.dateRangeStart() || this.dateRangeEnd();
        this.calendarMonth.set(this.toMonthStart(selected ? this.parseDateInput(selected) : new Date()));
    }

    private buildCalendarDays(month: Date): CalendarDay[] {
        const monthStart = this.toMonthStart(month);
        const gridStart = new Date(monthStart);
        gridStart.setDate(monthStart.getDate() - monthStart.getDay());
        const today = this.toDateInputValue(new Date());

        return Array.from({ length: 42 }, (_, index) => {
            const date = new Date(gridStart);
            date.setDate(gridStart.getDate() + index);
            const value = this.toDateInputValue(date);
            return {
                value,
                label: date.getDate(),
                isCurrentMonth: date.getMonth() === monthStart.getMonth(),
                isToday: value === today,
            };
        });
    }

    private toMonthStart(date: Date): Date {
        return new Date(date.getFullYear(), date.getMonth(), 1);
    }

    private parseDateInput(value: string): Date {
        const [year, month, day] = value.split('-').map(Number);
        return new Date(year, month - 1, day);
    }

    private endOfDateInput(value: string): Date {
        const date = this.parseDateInput(value);
        date.setHours(23, 59, 59, 999);
        return date;
    }

    private toDateInputValue(date: Date): string {
        const year = date.getFullYear();
        const month = `${date.getMonth() + 1}`.padStart(2, '0');
        const day = `${date.getDate()}`.padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    private formatDateInput(value: string): string {
        return this.parseDateInput(value).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
    }

    isSelected(docId: string): boolean {
        return this.selectedDocumentIds().has(docId);
    }

    allVisibleSelected(): boolean {
        const visible = this.paginatedDocuments();
        return visible.length > 0 && visible.every(doc => this.selectedDocumentIds().has(doc.id));
    }

    someVisibleSelected(): boolean {
        return this.paginatedDocuments().some(doc => this.selectedDocumentIds().has(doc.id));
    }

    toggleDocumentSelection(docId: string, event: Event): void {
        event.stopPropagation();
        this.selectedDocumentIds.update(current => {
            const next = new Set(current);
            if (next.has(docId)) {
                next.delete(docId);
            } else {
                next.add(docId);
            }
            return next;
        });
    }

    toggleAllVisibleSelection(event: Event): void {
        event.stopPropagation();
        const visible = this.paginatedDocuments();
        const shouldSelectAll = !this.allVisibleSelected();

        this.selectedDocumentIds.update(current => {
            const next = new Set(current);
            for (const doc of visible) {
                if (shouldSelectAll) {
                    next.add(doc.id);
                } else {
                    next.delete(doc.id);
                }
            }
            return next;
        });
    }

    deleteSelectedDocuments(): void {
        if (this.selectedCount() === 0 || this.isDeletingSelected || this.isRetranslatingSelected) return;
        this.showDeleteConfirm.set(true);
    }

    closeDeleteSelectedDialog(): void {
        if (this.isDeletingSelected) return;
        this.showDeleteConfirm.set(false);
    }

    async confirmDeleteSelectedDocuments(): Promise<void> {
        const ids = Array.from(this.selectedDocumentIds());
        if (ids.length === 0 || this.isDeletingSelected) {
            this.showDeleteConfirm.set(false);
            return;
        }

        this.isDeletingSelected = true;
        try {
            await this.docService.deleteDocuments(ids);
            this.selectedDocumentIds.set(new Set());
            this.showDeleteConfirm.set(false);
        } catch (err) {
            console.error('[DocumentList] Delete failed:', err);
            this.docService.error.set('Failed to delete selected documents');
        } finally {
            this.isDeletingSelected = false;
        }
    }

    async retranslateSelectedDocuments(): Promise<void> {
        const ids = Array.from(this.selectedDocumentIds());
        if (ids.length === 0 || this.isRetranslatingSelected || this.isDeletingSelected) return;

        this.isRetranslatingSelected = true;
        try {
            await this.docService.retranslateDocuments(ids);
            this.selectedDocumentIds.set(new Set());
        } catch (err) {
            console.error('[DocumentList] Retranslate failed:', err);
            this.docService.error.set('Failed to retranslate selected documents');
        } finally {
            this.isRetranslatingSelected = false;
        }
    }

    async onTranslate(docId: string, event: Event): Promise<void> {
        event.stopPropagation();
        await this.docService.startTranslation(docId);
        this.docService.startPolling(docId);
    }

    async onSendToReview(docId: string, event: Event): Promise<void> {
        event.stopPropagation();
        await this.docService.sendToReview(docId);
    }

    async onDownload(doc: { id: string; originalFilename: string; targetLanguage: string }, event: Event): Promise<void> {
        event.stopPropagation();
        const name = doc.originalFilename.replace(/\.\w+$/, '') + `_${doc.targetLanguage}.docx`;
        await this.docService.downloadTranslated(doc.id, name);
    }

    onSelectDocument(docId: string): void {
        // Navigate to document review/detail
        this.docService.loadDocument(docId);
        this.docService.loadSegments(docId);
    }

    onUploaded(): void {
        this.showUpload = false;
        this.docService.loadDocuments();
    }
}
