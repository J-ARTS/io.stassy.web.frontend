// ============================================================================
// AUDIT UNIFIED TAB — Chronological timeline across all audit sources
// ============================================================================

import { Component, signal, computed, inject, OnInit, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuditApiService, UnifiedAuditEvent, UnifiedAuditFilters } from './audit-api.service';
import { AuditService } from './audit.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { firstValueFrom } from 'rxjs';

@Component({
    selector: 'app-audit-unified-tab',
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        <div class="unified-tab">
            <!-- Filters -->
            <div class="filters-bar">
                <label class="search-box">
                    <svg class="search-box__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <circle cx="11" cy="11" r="7"/>
                        <path d="m20 20-3.5-3.5"/>
                    </svg>
                    <input
                        type="text"
                        class="search-box__input"
                        placeholder="Search events..."
                        [ngModel]="searchQuery()"
                        (ngModelChange)="searchQuery.set($event)"
                        (keyup.enter)="loadPage(1)"
                    />
                </label>
                <div class="audit-filter-actions">
                    <div class="filter-dropdown" [class.filter-dropdown--open]="showSourceDropdown()">
                        <button
                            type="button"
                            class="filter-dropdown__trigger"
                            aria-haspopup="listbox"
                            [attr.aria-expanded]="showSourceDropdown()"
                            (click)="toggleSourceDropdown(); $event.stopPropagation()"
                        >
                            <span>{{ selectedSourceLabel() }}</span>
                            <svg class="filter-dropdown__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="m6 9 6 6 6-6"/>
                            </svg>
                        </button>
                        @if (showSourceDropdown()) {
                            <div class="filter-dropdown__menu" role="listbox" aria-label="Audit source filter" (click)="$event.stopPropagation()">
                                @for (option of sourceOptions; track option.value) {
                                    <button
                                        type="button"
                                        class="filter-dropdown__option"
                                        [class.filter-dropdown__option--active]="sourceFilter() === option.value"
                                        role="option"
                                        [attr.aria-selected]="sourceFilter() === option.value"
                                        (click)="selectSource(option.value)"
                                    >
                                        <span>{{ option.label }}</span>
                                        @if (sourceFilter() === option.value) {
                                            <svg class="filter-dropdown__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                                <path d="M20 6 9 17l-5-5"/>
                                            </svg>
                                        }
                                    </button>
                                }
                            </div>
                        }
                    </div>
                    @if (auditService.auditScope() === 'self') {
                        <div class="scope-hint">Your activity</div>
                    }
                </div>
            </div>

            <!-- Loading -->
            @if (loading()) {
                <div class="loading-state">Loading events...</div>
            }

            <!-- Events table -->
            @if (!loading() && events().length > 0) {
                <section class="audit-event-table" aria-label="Audit events">
                    <div class="audit-table-header" role="row">
                        <span>Source</span>
                        <span>Event</span>
                        <span>Actor</span>
                        <span>Time</span>
                    </div>
                    <div class="audit-table-body">
                        @for (event of events(); track event.id; let i = $index) {
                            <article
                                class="audit-table-row"
                                [ngClass]="sourceClass(event.source)"
                                [class.expanded]="expandedId() === event.id"
                                [class.focused]="focusedIndex() === i"
                                tabindex="0"
                            >
                                <div class="audit-source-cell">
                                    <span class="source-badge" [ngClass]="badgeClass(event.source)">
                                        {{ sourceLabel(event.source) }}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    class="audit-event-cell"
                                    [class.content-reject]="isRejection(event)"
                                    [class.content-approve]="isApproval(event)"
                                    (click)="toggleExpand(event.id)"
                                >
                                    <span class="event-summary">{{ event.summary }}</span>
                                    <span class="event-meta">
                                        @if (isRejection(event)) {
                                            <span class="action-badge reject">Rejected</span>
                                        } @else if (isApproval(event)) {
                                            <span class="action-badge approve">Approved</span>
                                        }
                                        @if (getSnippet(event)) {
                                            <span class="entity-snippet">{{ getSnippet(event) }}</span>
                                        }
                                    </span>
                                </button>
                                <div class="audit-actor-cell">{{ event.actor_name || event.actor_user_id }}</div>
                                <time class="audit-time-cell" [attr.datetime]="event.occurred_at">{{ formatTime(event.occurred_at) }}</time>

                                @if (expandedId() === event.id && hasDetails(event)) {
                                    <div class="event-details">
                                        @for (d of getDetailRows(event); track d.label) {
                                            <div class="detail-row" [class.reason]="d.label === 'Reason'">
                                                <span class="detail-label">{{ d.label }}</span>
                                                <span class="detail-value" [class.mono]="d.mono">{{ d.value }}</span>
                                            </div>
                                        }
                                    </div>
                                }
                            </article>
                        }
                    </div>
                </section>

                <div class="audit-table-footer">
                    <span class="table-range">{{ pageStart() }}-{{ pageEnd() }} of {{ total() }}</span>
                    <div class="audit-pagination" aria-label="Audit pagination">
                        <button
                            type="button"
                            class="pagination-chevron"
                            aria-label="Previous page"
                            (click)="loadPage(currentPage() - 1)"
                            [disabled]="currentPage() <= 1"
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="m15 18-6-6 6-6"/>
                            </svg>
                        </button>
                        <span class="pagination-current">{{ currentPage() }}</span>
                        <button
                            type="button"
                            class="pagination-chevron"
                            aria-label="Next page"
                            (click)="loadPage(currentPage() + 1)"
                            [disabled]="currentPage() >= totalPages()"
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="m9 18 6-6-6-6"/>
                            </svg>
                        </button>
                    </div>
                </div>
            }

            <!-- Empty state -->
            @if (!loading() && events().length === 0) {
                <div class="empty-state">
                    <p>No audit events found.</p>
                </div>
            }
        </div>
    `,
    styles: [`
        .unified-tab {
            padding: var(--space-4) 0;
        }
        .filters-bar {
            display: flex;
            gap: var(--space-3);
            align-items: center;
            margin-bottom: var(--space-6);
        }
        .filter-group select,
        .filter-group input {
            padding: 6px 12px;
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 6px;
            font-size: var(--text-sm);
            background: var(--surface, #fff);
            color: var(--charcoal);
        }
        .filter-group.search {
            flex: 1;
        }
        .filter-group.search input {
            width: 100%;
        }
        .scope-hint {
            font-size: var(--text-xs);
            color: var(--copper, #B87333);
            white-space: nowrap;
        }
        .loading-state, .empty-state {
            text-align: center;
            padding: var(--space-12) 0;
            color: var(--muted);
        }

        /* Timeline */
        .timeline {
            position: relative;
            padding-left: 24px;
        }
        .timeline::before {
            content: '';
            position: absolute;
            left: 7px;
            top: 0;
            bottom: 0;
            width: 2px;
            background: var(--border, #e5e2dc);
        }
        .timeline-item {
            position: relative;
            padding-bottom: var(--space-4);
        }
        .timeline-dot {
            position: absolute;
            left: -20px;
            top: 4px;
            width: 12px;
            height: 12px;
            border-radius: 50%;
            border: 2px solid var(--surface, #fff);
        }
        .dot-record { background: var(--copper, #B87333); }
        .dot-workflow { background: #3b82f6; }
        .dot-document { background: #8b5cf6; }
        .dot-approval { background: #10b981; }
        .dot-playbook_version { background: #f59e0b; }
        .dot-playbook_team { background: #f59e0b; }
        .dot-auth { background: #64748b; }
        .dot-import { background: #0ea5e9; }
        .dot-member { background: #a855f7; }
        .dot-reject { background: #ef4444 !important; }

        .timeline-content {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 8px;
            padding: var(--space-3) var(--space-4);
            cursor: pointer;
            transition: border-color 0.15s;
        }
        .timeline-content:hover {
            border-color: var(--copper, #B87333);
        }
        .content-reject {
            border-left: 3px solid #ef4444;
        }
        .content-approve {
            border-left: 3px solid #10b981;
        }
        .event-header {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            margin-bottom: var(--space-1);
        }
        .source-badge {
            font-size: 10px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            padding: 1px 6px;
            border-radius: 3px;
        }
        .badge-record { background: #fdf4ee; color: var(--copper, #B87333); }
        .badge-workflow { background: #eff6ff; color: #3b82f6; }
        .badge-document { background: #f5f3ff; color: #8b5cf6; }
        .badge-approval { background: #ecfdf5; color: #10b981; }
        .badge-playbook_version { background: #fffbeb; color: #f59e0b; }
        .badge-playbook_team { background: #fffbeb; color: #f59e0b; }
        .badge-auth { background: #f1f5f9; color: #64748b; }
        .badge-import { background: #f0f9ff; color: #0ea5e9; }
        .badge-member { background: #faf5ff; color: #a855f7; }

        .action-badge {
            font-size: 10px;
            font-weight: 600;
            padding: 1px 6px;
            border-radius: 3px;
        }
        .action-badge.reject { background: #fef2f2; color: #ef4444; }
        .action-badge.approve { background: #ecfdf5; color: #10b981; }
        .event-time {
            margin-left: auto;
            font-size: var(--text-xs);
            color: var(--muted);
        }
        .event-summary {
            font-size: var(--text-sm);
            color: var(--charcoal);
            line-height: 1.4;
        }
        .event-meta {
            display: flex;
            gap: var(--space-3);
            margin-top: var(--space-1);
            font-size: var(--text-xs);
            color: var(--muted);
        }

        .timeline-item.focused > .timeline-content {
            outline: 2px solid var(--copper, #B87333);
            outline-offset: 1px;
        }
        .entity-snippet {
            font-family: var(--font-mono, monospace);
            font-size: 11px;
            color: var(--muted);
            max-width: 280px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        /* Expanded details */
        .event-details {
            margin-top: var(--space-3);
            padding-top: var(--space-3);
            border-top: 1px solid var(--border, #e5e2dc);
        }
        .detail-row {
            display: flex;
            gap: var(--space-3);
            padding: 3px 0;
            font-size: var(--text-sm);
        }
        .detail-row.reason {
            background: #fef2f2;
            padding: var(--space-2) var(--space-3);
            border-radius: 4px;
            margin-bottom: var(--space-1);
        }
        .detail-label {
            color: var(--muted);
            min-width: 80px;
            font-size: var(--text-xs);
            font-weight: 500;
            text-transform: uppercase;
            letter-spacing: 0.3px;
        }
        .detail-value {
            color: var(--charcoal);
            flex: 1;
            word-break: break-word;
        }
        .detail-value.mono {
            font-family: var(--font-mono, monospace);
            font-size: var(--text-xs);
        }

        /* Pagination */
        .pagination {
            display: flex;
            justify-content: center;
            align-items: center;
            gap: var(--space-3);
            margin-top: var(--space-6);
        }
        .pagination button {
            padding: 6px 14px;
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 6px;
            background: var(--surface, #fff);
            color: var(--charcoal);
            font-size: var(--text-sm);
            cursor: pointer;
        }
        .pagination button:disabled {
            opacity: 0.4;
            cursor: not-allowed;
        }
        .page-info {
            font-size: var(--text-sm);
            color: var(--muted);
        }

        :host {
            display: block;
            --audit-control-size: var(--control-size, 2.75rem);
            --audit-icon-size: var(--control-icon-size, 1.2rem);
            --audit-control-font: var(--doc-control-font, var(--record-control-font, var(--control-font, 12px)));
            color: var(--text-secondary, #6b7078);
        }

        .unified-tab {
            padding: 0;
        }

        .filters-bar {
            gap: 0.75rem;
            align-items: center;
            padding: 0.8rem 0;
            margin: 0 0 1rem;
            border-bottom: 1px solid rgba(11, 13, 16, 0.08);
        }

        .filter-group {
            min-width: 11rem;
        }

        .filter-group.search {
            flex: 1 1 22rem;
            min-width: min(20rem, 100%);
        }

        .filter-group select,
        .filter-group input {
            width: 100%;
            min-height: var(--audit-control-size);
            padding: 0 0.875rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 9999px;
            background-color: rgba(255, 255, 255, 0.72);
            color: #6b7078;
            font: inherit;
            font-size: var(--audit-control-font);
            font-weight: 700;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.6) inset;
            outline: none;
        }

        .filter-group select {
            cursor: pointer;
        }

        .filter-group input::placeholder {
            color: rgba(107, 112, 120, 0.68);
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .filter-group select:hover,
        .filter-group input:hover,
        .filter-group select:focus,
        .filter-group input:focus {
            border-color: rgba(184, 115, 51, 0.22);
            background-color: rgba(255, 255, 255, 0.9);
            box-shadow: 0 0 0 3px rgba(184, 115, 51, 0.08), 0 1px 0 rgba(255, 255, 255, 0.62) inset;
        }

        .filter-dropdown {
            position: relative;
            z-index: 40;
            display: inline-flex;
            align-items: center;
            flex: 0 0 auto;
        }

        .filter-dropdown--open {
            z-index: 500;
        }

        .filter-dropdown__trigger {
            min-width: 13rem;
            min-height: var(--audit-control-size);
            display: inline-flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.7rem;
            padding: 0 1rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 9999px;
            background: rgba(255, 255, 255, 0.72);
            color: #6b7078;
            font: inherit;
            font-size: var(--audit-control-font);
            font-weight: 800;
            cursor: pointer;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.6) inset;
            transition: background-color var(--duration-fast, 150ms) ease, border-color var(--duration-fast, 150ms) ease, box-shadow var(--duration-fast, 150ms) ease;
        }

        .filter-dropdown__trigger:hover,
        .filter-dropdown--open .filter-dropdown__trigger {
            border-color: rgba(184, 115, 51, 0.22);
            background: rgba(255, 255, 255, 0.9);
            box-shadow: 0 0 0 3px rgba(184, 115, 51, 0.08), 0 1px 0 rgba(255, 255, 255, 0.62) inset;
        }

        .filter-dropdown__chevron,
        .filter-dropdown__check {
            width: 1rem;
            height: 1rem;
            flex: 0 0 1rem;
        }

        .filter-dropdown__chevron {
            transition: transform var(--duration-fast, 150ms) ease;
        }

        .filter-dropdown--open .filter-dropdown__chevron {
            transform: rotate(180deg);
        }

        .filter-dropdown__menu {
            position: absolute;
            top: calc(100% + 0.45rem);
            left: 0;
            width: min(18rem, calc(100vw - 3rem));
            padding: 0.35rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.94);
            color: #6b7078;
            backdrop-filter: blur(var(--glass-blur-md));
            -webkit-backdrop-filter: blur(var(--glass-blur-md));
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.68) inset,
                0 18px 44px -24px rgba(11, 13, 16, 0.28),
                0 6px 18px -12px rgba(11, 13, 16, 0.16);
            z-index: 600;
        }

        .filter-dropdown__option {
            width: 100%;
            min-height: var(--audit-control-size);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.75rem;
            padding: 0 0.875rem;
            border: 0;
            border-radius: 9999px;
            background: transparent;
            color: #6b7078;
            font: inherit;
            font-size: var(--audit-control-font);
            font-weight: 600;
            text-align: left;
            cursor: pointer;
        }

        .filter-dropdown__option:hover,
        .filter-dropdown__option--active {
            background: rgba(184, 115, 51, 0.1);
            color: #6b7078;
        }

        .search-box {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            flex: 1 1 22rem;
            min-width: min(20rem, 100%);
            max-width: 30rem;
            min-height: var(--audit-control-size);
            height: var(--audit-control-size);
            padding: 0 0.875rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 9999px;
            background: rgba(255, 255, 255, 0.72);
            color: #6b7078;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.6) inset;
            transition: background-color var(--duration-fast, 150ms) ease, border-color var(--duration-fast, 150ms) ease, box-shadow var(--duration-fast, 150ms) ease;
        }

        .search-box:hover,
        .search-box:focus-within {
            border-color: rgba(184, 115, 51, 0.22);
            background: rgba(255, 255, 255, 0.9);
            box-shadow: 0 0 0 3px rgba(184, 115, 51, 0.08), 0 1px 0 rgba(255, 255, 255, 0.62) inset;
        }

        .search-box__icon {
            width: var(--audit-icon-size);
            height: var(--audit-icon-size);
            flex: 0 0 var(--audit-icon-size);
        }

        .search-box__input {
            width: 100%;
            min-width: 0;
            border: 0;
            outline: 0;
            background: transparent;
            color: #6b7078;
            font: inherit;
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .search-box__input::placeholder {
            color: rgba(107, 112, 120, 0.68);
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .scope-hint {
            display: inline-flex;
            align-items: center;
            min-height: var(--audit-control-size);
            padding: 0 0.875rem;
            border-radius: 9999px;
            background: rgba(184, 115, 51, 0.1);
            color: var(--copper, #B87333);
            font-size: var(--audit-control-font);
            font-weight: 800;
        }

        .loading-state,
        .empty-state {
            padding: 4rem 1rem;
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .timeline {
            padding-left: 2rem;
        }

        .timeline::before {
            left: 0.55rem;
            width: 1px;
            background: rgba(107, 112, 120, 0.18);
        }

        .timeline-item {
            padding-bottom: 0.75rem;
        }

        .timeline-dot {
            left: -1.77rem;
            top: 1.15rem;
            width: 0.9rem;
            height: 0.9rem;
            border: 3px solid rgba(255, 255, 255, 0.92);
            box-shadow: 0 8px 18px -12px rgba(11, 13, 16, 0.35);
        }

        .timeline-content {
            border: 1px solid var(--glass-surface-border);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.74);
            padding: 1rem;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.62) inset;
            transition: border-color var(--duration-fast, 150ms) ease, background-color var(--duration-fast, 150ms) ease, box-shadow var(--duration-fast, 150ms) ease;
        }

        .timeline-content:hover,
        .timeline-item.expanded .timeline-content,
        .timeline-item.focused > .timeline-content {
            border-color: rgba(184, 115, 51, 0.18);
            background: rgba(255, 255, 255, 0.92);
            box-shadow: 0 18px 44px -34px rgba(11, 13, 16, 0.22);
            outline: none;
        }

        .content-reject {
            border-left: 3px solid #ef4444;
        }

        .content-approve {
            border-left: 3px solid #10b981;
        }

        .event-header {
            gap: 0.5rem;
            margin-bottom: 0.45rem;
        }

        .source-badge,
        .action-badge {
            min-height: 1.5rem;
            display: inline-flex;
            align-items: center;
            padding: 0 0.55rem;
            border-radius: 9999px;
            font-size: 0.75rem;
            font-weight: 800;
            letter-spacing: 0;
        }

        .event-time,
        .event-meta,
        .entity-snippet,
        .detail-label,
        .detail-value,
        .detail-value.mono,
        .page-info {
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .event-summary {
            color: #30343a;
            font-size: var(--audit-control-font);
            font-weight: 800;
            line-height: 1.45;
        }

        .event-meta {
            gap: 0.75rem;
            margin-top: 0.35rem;
        }

        .actor,
        .detail-value {
            color: #30343a;
            font-weight: 800;
        }

        .event-details {
            margin-top: 0.85rem;
            padding-top: 0.85rem;
            border-top: 1px solid rgba(11, 13, 16, 0.08);
        }

        .detail-row {
            gap: 0.75rem;
            padding: 0.25rem 0;
            font-size: var(--audit-control-font);
        }

        .detail-row.reason {
            padding: 0.75rem 0.85rem;
            border: 1px solid rgba(239, 68, 68, 0.12);
            border-radius: 14px;
            background: rgba(239, 68, 68, 0.06);
        }

        .detail-label {
            min-width: 7rem;
            font-weight: 800;
            letter-spacing: 0;
        }

        .pagination {
            justify-content: flex-end;
            gap: 0.55rem;
            margin-top: 1.25rem;
        }

        .pagination button {
            min-height: var(--audit-control-size);
            padding: 0 1rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 9999px;
            background: rgba(255, 255, 255, 0.72);
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 800;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
        }

        .pagination button:hover:not(:disabled) {
            background: rgba(255, 255, 255, 0.9);
            border-color: rgba(184, 115, 51, 0.22);
        }

        .filters-bar {
            min-height: 70.5px;
            height: 70.5px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
            padding: 0 1.75rem;
            margin: 0;
            border-bottom: 1px solid rgba(11, 13, 16, 0.08);
        }

        .audit-filter-actions {
            display: inline-flex;
            align-items: center;
            justify-content: flex-end;
            gap: 0.75rem;
            flex: 0 0 auto;
            min-width: 0;
        }

        .search-box {
            flex: 1 1 16rem;
            min-width: min(16rem, 100%);
            max-width: 24rem;
        }

        .filter-dropdown__trigger {
            min-width: 12.5rem;
        }

        .filter-dropdown {
            z-index: 90;
        }

        .filter-dropdown--open {
            z-index: 1200;
        }

        .filter-dropdown__menu {
            z-index: 1300;
        }

        .audit-event-table {
            display: block;
            width: 100%;
        }

        .audit-table-header,
        .audit-table-row {
            display: grid;
            grid-template-columns: 9rem minmax(16rem, 1fr) minmax(10rem, 13rem) 9rem;
            column-gap: 1.5rem;
            align-items: center;
        }

        .audit-table-header {
            min-height: 70px;
            padding: 0 1.75rem;
            border-bottom: 1px solid rgba(11, 13, 16, 0.08);
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 800;
            letter-spacing: 0.08em;
            text-transform: uppercase;
        }

        .audit-table-row {
            position: relative;
            min-height: 80px;
            padding: 0 1.75rem;
            border-bottom: 1px solid rgba(11, 13, 16, 0.08);
            background: transparent;
            transition:
                background-color var(--duration-fast, 150ms) ease,
                box-shadow var(--duration-fast, 150ms) ease;
        }

        .audit-table-row:hover,
        .audit-table-row.focused,
        .audit-table-row.expanded {
            background: rgba(107, 112, 120, 0.06);
            outline: none;
        }

        .audit-source-cell,
        .audit-actor-cell,
        .audit-time-cell {
            min-width: 0;
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 750;
        }

        .audit-actor-cell,
        .audit-time-cell {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .audit-event-cell {
            display: flex;
            min-width: 0;
            flex-direction: column;
            align-items: flex-start;
            justify-content: center;
            gap: 0.35rem;
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
            font: inherit;
            text-align: left;
            cursor: pointer;
        }

        .audit-event-cell:hover {
            color: inherit;
        }

        .source-badge {
            min-height: 1.7rem;
            padding: 0 0.65rem;
            border-radius: 9999px;
            font-size: var(--audit-control-font);
            font-weight: 850;
            letter-spacing: 0;
            text-transform: none;
        }

        .badge-record,
        .badge-import {
            background: rgba(184, 115, 51, 0.12);
            color: var(--copper-500, #9A5F27);
        }

        .badge-document {
            background: rgba(107, 112, 120, 0.1);
            color: #6b7078;
        }

        .badge-workflow {
            background: rgba(93, 67, 239, 0.1);
            color: #5d43ef;
        }

        .badge-approval {
            background: rgba(94, 140, 106, 0.14);
            color: #2f8f58;
        }

        .badge-playbook,
        .badge-team {
            background: rgba(184, 115, 51, 0.1);
            color: var(--copper, #B87333);
        }

        .badge-auth,
        .badge-member {
            background: rgba(107, 112, 120, 0.12);
            color: #686d78;
        }

        .event-summary {
            max-width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: #30343a;
            font-size: var(--audit-control-font);
            font-weight: 800;
            line-height: 1.35;
        }

        .event-meta {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            max-width: 100%;
            margin: 0;
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .action-badge {
            min-height: 1.55rem;
            padding: 0 0.55rem;
            border-radius: 9999px;
            font-size: var(--audit-control-font);
            font-weight: 800;
        }

        .action-badge.reject {
            background: rgba(210, 82, 67, 0.12);
            color: #c94d40;
        }

        .action-badge.approve {
            background: rgba(94, 140, 106, 0.14);
            color: #2f8f58;
        }

        .entity-snippet {
            max-width: min(32rem, 100%);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: #6b7078;
            font-family: inherit;
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .event-details {
            grid-column: 1 / -1;
            margin: 0 0 1rem;
            padding: 1rem 1.1rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.76);
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
        }

        .detail-row {
            display: grid;
            grid-template-columns: minmax(7rem, 10rem) minmax(0, 1fr);
            gap: 1rem;
            padding: 0.35rem 0;
            font-size: var(--audit-control-font);
        }

        .detail-row.reason {
            padding: 0.75rem 0.85rem;
            border: 1px solid rgba(210, 82, 67, 0.12);
            border-radius: 14px;
            background: rgba(210, 82, 67, 0.06);
        }

        .detail-label {
            min-width: 0;
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 800;
            letter-spacing: 0.08em;
            text-transform: uppercase;
        }

        .detail-value {
            min-width: 0;
            color: #30343a;
            font-size: var(--audit-control-font);
            font-weight: 700;
            overflow-wrap: anywhere;
        }

        .detail-value.mono {
            font-family: inherit;
            font-size: var(--audit-control-font);
        }

        .audit-table-footer {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
            min-height: 64px;
            padding: 0 1.75rem;
        }

        .table-range {
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 700;
        }

        .audit-pagination {
            display: inline-flex;
            align-items: center;
            gap: 0.65rem;
        }

        .pagination-chevron {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 2rem;
            height: 2rem;
            border: 0;
            border-radius: 9999px;
            background: transparent;
            color: rgba(107, 112, 120, 0.52);
            cursor: pointer;
            transition: color var(--duration-fast, 150ms) ease, background-color var(--duration-fast, 150ms) ease;
        }

        .pagination-chevron:hover:not(:disabled) {
            background: rgba(107, 112, 120, 0.08);
            color: #686d78;
        }

        .pagination-chevron:disabled {
            opacity: 0.45;
            cursor: not-allowed;
        }

        .pagination-chevron svg {
            width: 1rem;
            height: 1rem;
        }

        .pagination-current {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 2.35rem;
            height: 2.35rem;
            border-radius: 9999px;
            background: var(--copper, #B87333);
            color: #fff;
            font-size: var(--audit-control-font);
            font-weight: 800;
        }

        @media (max-width: 768px) {
            .filters-bar {
                align-items: stretch;
                height: auto;
                min-height: 0;
                flex-direction: column;
                padding: 1rem;
            }

            .filter-group,
            .filter-group.search,
            .filter-dropdown,
            .filter-dropdown__trigger,
            .search-box {
                flex: 1 1 100%;
                min-width: 0;
                max-width: none;
            }

            .audit-filter-actions {
                width: 100%;
                align-items: stretch;
                flex-direction: column;
            }

            .audit-table-header {
                display: none;
            }

            .audit-table-row {
                grid-template-columns: 1fr;
                gap: 0.5rem;
                min-height: 0;
                padding: 1rem;
            }

            .audit-source-cell,
            .audit-actor-cell,
            .audit-time-cell {
                white-space: normal;
            }

            .event-summary {
                white-space: normal;
            }

            .detail-row {
                grid-template-columns: 1fr;
                gap: 0.25rem;
            }

            .audit-table-footer {
                padding: 0 1rem;
            }
        }
    `],
})
export class AuditUnifiedTabComponent implements OnInit {
    auditService = inject(AuditService);
    private api = inject(AuditApiService);
    private workspaceService = inject(WorkspaceService);

    // State
    events = signal<UnifiedAuditEvent[]>([]);
    total = signal(0);
    currentPage = signal(1);
    loading = signal(false);
    sourceFilter = signal('');
    searchQuery = signal('');
    expandedId = signal<string | null>(null);
    focusedIndex = signal(-1);
    showSourceDropdown = signal(false);

    readonly sourceOptions = [
        { value: '', label: 'All Sources' },
        { value: 'reviews', label: 'Reviews' },
        { value: 'record', label: 'Records' },
        { value: 'workflow', label: 'Workflow' },
        { value: 'document', label: 'Documents' },
        { value: 'approval', label: 'Approvals' },
        { value: 'playbook_version', label: 'Playbooks' },
        { value: 'playbook_team', label: 'Team Changes' },
        { value: 'api_translations', label: 'API Translations' },
        { value: 'auth', label: 'Login / Auth' },
        { value: 'import', label: 'Imports' },
        { value: 'member', label: 'Member Changes' },
    ];

    /** Parsed details_json cache to avoid re-parsing on every method call. */
    private detailsCache = new Map<string, Record<string, unknown>>();

    private readonly pageSize = 50;
    readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize)));
    readonly pageStart = computed(() => this.total() === 0 ? 0 : ((this.currentPage() - 1) * this.pageSize) + 1);
    readonly pageEnd = computed(() => Math.min(this.currentPage() * this.pageSize, this.total()));

    ngOnInit(): void {
        this.loadPage(1);
    }

    // ── Keyboard Navigation ─────────────────────────────────────────────

    @HostListener('keydown', ['$event'])
    onKeydown(e: KeyboardEvent): void {
        const evts = this.events();
        if (!evts.length) return;

        switch (e.key) {
            case 'ArrowDown':
            case 'j':
                e.preventDefault();
                this.focusedIndex.update(i => Math.min(i + 1, evts.length - 1));
                this.scrollToFocused();
                break;
            case 'ArrowUp':
            case 'k':
                e.preventDefault();
                this.focusedIndex.update(i => Math.max(i - 1, 0));
                this.scrollToFocused();
                break;
            case 'Enter':
                e.preventDefault();
                const idx = this.focusedIndex();
                if (idx >= 0 && idx < evts.length) {
                    this.toggleExpand(evts[idx].id);
                }
                break;
            case 'Escape':
                e.preventDefault();
                this.expandedId.set(null);
                break;
        }
    }

    @HostListener('document:click')
    closeDropdowns(): void {
        this.showSourceDropdown.set(false);
    }

    toggleSourceDropdown(): void {
        this.showSourceDropdown.update(open => !open);
    }

    selectSource(value: string): void {
        this.sourceFilter.set(value);
        this.showSourceDropdown.set(false);
        void this.loadPage(1);
    }

    selectedSourceLabel(): string {
        return this.sourceOptions.find(option => option.value === this.sourceFilter())?.label ?? 'All Sources';
    }

    private scrollToFocused(): void {
        const idx = this.focusedIndex();
        const el = document.querySelector(`.audit-table-row:nth-child(${idx + 1})`);
        el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    async loadPage(page: number): Promise<void> {
        if (page < 1) return;
        this.loading.set(true);
        this.currentPage.set(page);

        const filters: UnifiedAuditFilters = {};
        if (this.sourceFilter()) filters.source = this.sourceFilter();
        if (this.searchQuery()) filters.search = this.searchQuery();

        // Scope: members only see their own events
        if (this.auditService.auditScope() === 'self') {
            const userId = this.workspaceService.currentMember()?.userId;
            if (userId) filters.actorUserId = userId;
        }

        try {
            const result = await firstValueFrom(this.api.getUnifiedTimeline(filters, page, this.pageSize));
            this.events.set(this.groupBatchEvents(result.data));
            this.total.set(result.total);
        } catch {
            this.events.set([]);
        } finally {
            this.loading.set(false);
        }
    }

    // ── Display helpers ──────────────────────────────────────────────────

    sourceLabel(source: string): string {
        const labels: Record<string, string> = {
            record: 'Record',
            workflow: 'Workflow',
            document: 'Document',
            approval: 'Approval',
            playbook_version: 'Playbook',
            playbook_team: 'Team',
            auth: 'Auth',
            import: 'Import',
            member: 'Member',
        };
        return labels[source] || source;
    }

    sourceClass(source: string): string {
        return `source-${source.replace(/_/g, '-')}`;
    }

    badgeClass(source: string): string {
        if (source === 'playbook_version') return 'badge-playbook';
        if (source === 'playbook_team') return 'badge-team';
        return `badge-${source.replace(/_/g, '-')}`;
    }

    formatTime(iso: string): string {
        const d = new Date(iso);
        const now = new Date();
        const diffMs = now.getTime() - d.getTime();
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins}m ago`;
        if (diffHours < 24) return `${diffHours}h ago`;
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays}d ago`;
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }

    // ── Expand/Collapse + Detail Extraction ─────────────────────────────

    toggleExpand(id: string): void {
        this.expandedId.set(this.expandedId() === id ? null : id);
    }

    /**
     * F9: Group consecutive batch events into single summary rows.
     * Events with same actor + event_type within 60 seconds → grouped.
     */
    private groupBatchEvents(events: UnifiedAuditEvent[]): UnifiedAuditEvent[] {
        if (events.length < 3) return events;

        const result: UnifiedAuditEvent[] = [];
        let i = 0;

        while (i < events.length) {
            const current = events[i];
            // Only group CREATED record events (imports)
            if (current.source !== 'record' || current.event_type !== 'CREATED') {
                result.push(current);
                i++;
                continue;
            }

            // Collect consecutive same-type events from same actor within 60s
            const group = [current];
            let j = i + 1;
            while (j < events.length) {
                const next = events[j];
                if (next.source !== 'record' || next.event_type !== 'CREATED') break;
                if (next.actor_user_id !== current.actor_user_id) break;
                const timeDiff = Math.abs(new Date(current.occurred_at).getTime() - new Date(next.occurred_at).getTime());
                if (timeDiff > 60_000) break;
                group.push(next);
                j++;
            }

            if (group.length >= 3) {
                // Create grouped summary event
                result.push({
                    ...current,
                    id: `group-${current.id}`,
                    summary: `${current.actor_name || current.actor_user_id} created ${group.length} records (batch import)`,
                    details_json: JSON.stringify({ batchCount: group.length, firstId: current.entity_id }),
                });
            } else {
                result.push(...group);
            }
            i = j;
        }

        return result;
    }

    /** Extract a human-readable snippet from details (source/target text, playbook, etc.) */
    getSnippet(event: UnifiedAuditEvent): string | null {
        const d = this.parseDetails(event);
        // Record events: show source → target
        if (d['sourceText'] && d['targetText']) {
            const src = String(d['sourceText']).slice(0, 30);
            const tgt = String(d['targetText']).slice(0, 30);
            return `"${src}" → "${tgt}"`;
        }
        if (d['sourceTerm'] && d['targetTerm']) {
            return `"${d['sourceTerm']}" → "${d['targetTerm']}"`;
        }
        // Workflow/approval: show playbook
        if (d['playbookKey']) return String(d['playbookKey']);
        // Playbook version: entity_id is already the playbook key
        if (event.source === 'playbook_version' || event.source === 'playbook_team') {
            return event.entity_id;
        }
        return null;
    }

    isRejection(event: UnifiedAuditEvent): boolean {
        return event.event_type === 'GATE_REJECTED'
            || (event.event_type === 'REVIEW_SUBMITTED' && this.parseDetails(event)['action'] === 'reject');
    }

    isApproval(event: UnifiedAuditEvent): boolean {
        return event.event_type === 'GATE_APPROVED'
            || event.event_type === 'TRANSLATION_APPROVED'
            || (event.event_type === 'REVIEW_SUBMITTED' && this.parseDetails(event)['action'] === 'approve');
    }

    hasDetails(event: UnifiedAuditEvent): boolean {
        const d = this.parseDetails(event);
        return Object.keys(d).length > 0;
    }

    /** Build displayable key-value rows from parsed details_json. */
    getDetailRows(event: UnifiedAuditEvent): Array<{ label: string; value: string; mono?: boolean }> {
        const d = this.parseDetails(event);
        const rows: Array<{ label: string; value: string; mono?: boolean }> = [];

        // Prioritize the most important fields for Translation Managers
        if (d['reason']) rows.push({ label: 'Reason', value: String(d['reason']) });
        if (d['comment']) rows.push({ label: 'Comment', value: String(d['comment']) });
        if (d['action']) rows.push({ label: 'Action', value: String(d['action']) });
        if (d['approvalCount'] != null) rows.push({ label: 'Approvals', value: `${d['approvalCount']} / ${d['requiredApprovals'] ?? '?'}` });
        if (d['playbookKey']) rows.push({ label: 'Playbook', value: String(d['playbookKey']) });
        if (d['stageName']) rows.push({ label: 'Stage', value: String(d['stageName']) });
        if (d['stageType']) rows.push({ label: 'Stage Type', value: String(d['stageType']) });
        if (d['previousRole'] && d['newRole']) rows.push({ label: 'Role Change', value: `${d['previousRole']} → ${d['newRole']}` });
        if (d['role']) rows.push({ label: 'Role', value: String(d['role']) });
        if (d['sourceText']) rows.push({ label: 'Source', value: String(d['sourceText']), mono: true });
        if (d['targetText']) rows.push({ label: 'Target', value: String(d['targetText']), mono: true });
        if (d['sourceTerm']) rows.push({ label: 'Source Term', value: String(d['sourceTerm']), mono: true });
        if (d['targetTerm']) rows.push({ label: 'Target Term', value: String(d['targetTerm']), mono: true });
        if (d['format']) rows.push({ label: 'Format', value: String(d['format']) });
        if (d['totalExported'] != null) rows.push({ label: 'Records Exported', value: String(d['totalExported']) });
        if (d['sourceLang'] && d['targetLang']) rows.push({ label: 'Language Pair', value: `${d['sourceLang']} → ${d['targetLang']}` });

        return rows;
    }

    private parseDetails(event: UnifiedAuditEvent): Record<string, unknown> {
        if (this.detailsCache.has(event.id)) return this.detailsCache.get(event.id)!;
        let parsed: Record<string, unknown> = {};
        try { parsed = JSON.parse(event.details_json || '{}'); } catch { /* keep empty */ }
        this.detailsCache.set(event.id, parsed);
        return parsed;
    }
}
