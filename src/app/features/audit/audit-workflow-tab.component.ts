// ============================================================================
// AUDIT WORKFLOW TAB — Workflow pipeline event log with server-side pagination
// ============================================================================
// Displays workflow audit events (stage transitions, review submissions,
// Stassy Analysis runs, gate approvals/rejections) fetched from the backend
// API. Supports filtering by event type and stage type, and provides
// expandable detail views for each event row. SSR-safe via platform checks.

import { Component, ChangeDetectionStrategy, signal, computed, inject, PLATFORM_ID, HostListener } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
    WorkflowAuditEvent,
    WorkflowEventType,
    WORKFLOW_EVENT_LABELS,
} from './audit.models';
import { WorkflowRuntimeService } from '../review/workflow-runtime.service';
import { formatRelativeTime } from '../../shared/utils/formatting.utils';
@Component({
    selector: 'app-audit-workflow-tab',
    standalone: true,
    imports: [CommonModule, FormsModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <!-- Filters -->
        <div class="filters">
            <div class="filter-dropdown" [class.filter-dropdown--open]="showEventTypeDropdown()">
                <button
                    type="button"
                    class="filter-dropdown__trigger"
                    aria-haspopup="listbox"
                    [attr.aria-expanded]="showEventTypeDropdown()"
                    (click)="toggleEventTypeDropdown(); $event.stopPropagation()"
                >
                    <span>{{ selectedEventTypeLabel() }}</span>
                    <svg class="filter-dropdown__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="m6 9 6 6 6-6"/>
                    </svg>
                </button>
                @if (showEventTypeDropdown()) {
                    <div class="filter-dropdown__menu" role="listbox" aria-label="Workflow event type filter" (click)="$event.stopPropagation()">
                        @for (option of eventTypeOptions(); track option.value) {
                            <button
                                type="button"
                                class="filter-dropdown__option"
                                [class.filter-dropdown__option--active]="selectedEventType() === option.value"
                                role="option"
                                [attr.aria-selected]="selectedEventType() === option.value"
                                (click)="selectEventType(option.value)"
                            >
                                <span>{{ option.label }}</span>
                                @if (selectedEventType() === option.value) {
                                    <svg class="filter-dropdown__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M20 6 9 17l-5-5"/>
                                    </svg>
                                }
                            </button>
                        }
                    </div>
                }
            </div>

            <div class="filter-dropdown" [class.filter-dropdown--open]="showStageTypeDropdown()">
                <button
                    type="button"
                    class="filter-dropdown__trigger"
                    aria-haspopup="listbox"
                    [attr.aria-expanded]="showStageTypeDropdown()"
                    (click)="toggleStageTypeDropdown(); $event.stopPropagation()"
                >
                    <span>{{ selectedStageTypeLabel() }}</span>
                    <svg class="filter-dropdown__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="m6 9 6 6 6-6"/>
                    </svg>
                </button>
                @if (showStageTypeDropdown()) {
                    <div class="filter-dropdown__menu" role="listbox" aria-label="Workflow stage type filter" (click)="$event.stopPropagation()">
                        @for (option of stageTypeOptions; track option.value) {
                            <button
                                type="button"
                                class="filter-dropdown__option"
                                [class.filter-dropdown__option--active]="selectedStageType() === option.value"
                                role="option"
                                [attr.aria-selected]="selectedStageType() === option.value"
                                (click)="selectStageType(option.value)"
                            >
                                <span>{{ option.label }}</span>
                                @if (selectedStageType() === option.value) {
                                    <svg class="filter-dropdown__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M20 6 9 17l-5-5"/>
                                    </svg>
                                }
                            </button>
                        }
                    </div>
                }
            </div>
        </div>

        <!-- Loading -->
        @if (isLoading()) {
            <div class="loading-state">
                <div class="spinner"></div>
                <span>Loading workflow events...</span>
            </div>
        }

        <!-- Empty State -->
        @if (!isLoading() && events().length === 0) {
            <div class="empty-state">
                <div class="empty-icon">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M13 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V9z"/>
                        <polyline points="13 2 13 9 20 9"/>
                    </svg>
                </div>
                <h3>No workflow events recorded</h3>
                <p>Workflow events will appear here when translations move through review pipelines.</p>
            </div>
        }

        <!-- Events List -->
        @if (!isLoading() && events().length > 0) {
            <div class="events-list">
                @for (event of events(); track event.id) {
                    <div class="event-row" (click)="toggleExpanded(event.id)">
                        <div class="event-main">
                            <!-- Event type badge -->
                            <span class="event-type-badge" [style.background]="eventColor(event.eventType)">
                                {{ eventLabel(event.eventType) }}
                            </span>

                            <!-- Stage type badge -->
                            <span class="stage-type-badge" [class]="'stage-' + event.stageType">
                                {{ event.stageType | titlecase }}
                            </span>

                            <!-- Actor -->
                            @if (event.actorName) {
                                <span class="event-actor">
                                    <span class="actor-avatar">{{ getInitials(event.actorName) }}</span>
                                    {{ event.actorName }}
                                </span>
                            }

                            <!-- Timestamp -->
                            <time class="event-time" [title]="formatFullDate(event.occurredAt)">
                                {{ formatTime(event.occurredAt) }}
                            </time>

                            <!-- Expand indicator -->
                            <span class="expand-icon" [class.expanded]="expandedEventId() === event.id">
                                &#9660;
                            </span>
                        </div>

                        <!-- Expanded Details -->
                        @if (expandedEventId() === event.id) {
                            <div class="event-details" (click)="$event.stopPropagation()">
                                <div class="detail-grid">
                                    <div class="detail-item">
                                        <span class="detail-label">Translation ID</span>
                                        <span class="detail-value mono">{{ event.translationId }}</span>
                                    </div>
                                    <div class="detail-item">
                                        <span class="detail-label">Stage ID</span>
                                        <span class="detail-value mono">{{ event.stageId }}</span>
                                    </div>
                                    <div class="detail-item">
                                        <span class="detail-label">Playbook</span>
                                        <span class="detail-value">{{ event.playbookKey }}</span>
                                    </div>
                                    @if (event.actorUserId) {
                                        <div class="detail-item">
                                            <span class="detail-label">Actor ID</span>
                                            <span class="detail-value mono">{{ event.actorUserId }}</span>
                                        </div>
                                    }
                                </div>
                                @if (event.details && hasDetailKeys(event.details)) {
                                    <div class="detail-section">
                                        <span class="detail-section-title">Event Details</span>
                                        <div class="detail-json">
                                            @for (key of getDetailKeys(event.details); track key) {
                                                <div class="detail-kv">
                                                    <span class="kv-key">{{ key }}:</span>
                                                    <span class="kv-value">{{ formatDetailValue(event.details[key]) }}</span>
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
            @if (totalPages() > 1) {
                <div class="pagination">
                    <button class="page-btn" [disabled]="currentPage() <= 1" (click)="goToPage(currentPage() - 1)">
                        &laquo; Prev
                    </button>
                    <span class="page-info">Page {{ currentPage() }} of {{ totalPages() }}</span>
                    <button class="page-btn" [disabled]="currentPage() >= totalPages()" (click)="goToPage(currentPage() + 1)">
                        Next &raquo;
                    </button>
                </div>
            }
        }
    `,
    styles: [`
        :host { display: block; }

        .filters {
            display: flex;
            gap: 0.75rem;
            margin-bottom: 1rem;
            flex-wrap: wrap;
        }

        .filter-select {
            padding: 0.375rem 0.75rem;
            font-size: 0.8125rem;
            font-family: var(--font-ui);
            border: 1px solid var(--border-light);
            border-radius: 6px;
            background: white;
            color: var(--charcoal);
            cursor: pointer;
        }
        .filter-select:focus {
            outline: none;
            border-color: var(--slate-400);
        }

        .loading-state {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 2rem;
            color: var(--muted);
            font-size: 0.875rem;
        }

        .spinner {
            width: 18px;
            height: 18px;
            border: 2px solid var(--border-light);
            border-top-color: var(--copper);
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        .empty-state {
            padding: 3rem 0;
            text-align: left;
        }
        .empty-icon {
            width: 64px;
            height: 64px;
            background: var(--warm-100);
            border-radius: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: var(--muted);
            margin-bottom: 1rem;
        }
        .empty-state h3 {
            font-family: var(--font-display);
            font-size: 1.125rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0 0 0.5rem;
        }
        .empty-state p {
            font-size: 0.875rem;
            color: var(--muted);
            margin: 0;
        }

        .events-list {
            display: flex;
            flex-direction: column;
            gap: 0;
            border: 1px solid var(--border-light);
            border-radius: 8px;
            overflow: hidden;
        }

        .event-row {
            border-bottom: 1px solid var(--border-light);
            cursor: pointer;
            transition: background 0.15s;
        }
        .event-row:last-child { border-bottom: none; }
        .event-row:hover { background: var(--warm-50); }

        .event-main {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            padding: 0.75rem 1rem;
            font-size: 0.8125rem;
        }

        .event-type-badge {
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 0.6875rem;
            font-weight: 600;
            color: white;
            white-space: nowrap;
        }

        .stage-type-badge {
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 0.6875rem;
            font-weight: 500;
            white-space: nowrap;
        }
        .stage-type-badge.stage-review { background: #ede9fe; color: #6d28d9; }
        .stage-type-badge.stage-insights { background: #e0f2fe; color: #0369a1; }
        .stage-type-badge.stage-gate { background: #fef3c7; color: #b45309; }

        .event-actor {
            display: flex;
            align-items: center;
            gap: 4px;
            color: var(--charcoal);
            font-weight: 500;
        }

        .actor-avatar {
            width: 20px;
            height: 20px;
            border-radius: 50%;
            background: var(--slate-200);
            color: var(--slate-600);
            font-size: 0.5625rem;
            font-weight: 600;
            display: flex;
            align-items: center;
            justify-content: center;
        }

        .event-time {
            margin-left: auto;
            color: var(--muted);
            font-size: 0.75rem;
            white-space: nowrap;
        }

        .expand-icon {
            font-size: 0.625rem;
            color: var(--muted);
            transition: transform 0.2s;
        }
        .expand-icon.expanded { transform: rotate(180deg); }

        .event-details {
            padding: 0 1rem 0.75rem;
            cursor: default;
        }

        .detail-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 0.5rem;
            margin-bottom: 0.75rem;
        }

        .detail-item {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .detail-label {
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }

        .detail-value {
            font-size: 0.8125rem;
            color: var(--charcoal);
        }
        .detail-value.mono {
            font-family: var(--font-mono, monospace);
            font-size: 0.75rem;
        }

        .detail-section {
            border-top: 1px solid var(--border-light);
            padding-top: 0.5rem;
        }

        .detail-section-title {
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.03em;
            margin-bottom: 0.375rem;
            display: block;
        }

        .detail-json {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .detail-kv {
            font-size: 0.8125rem;
            display: flex;
            gap: 4px;
        }
        .kv-key { color: var(--muted); font-weight: 500; }
        .kv-value { color: var(--charcoal); }

        .pagination {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 1rem;
            padding: 1rem 0;
        }

        .page-btn {
            padding: 0.375rem 0.75rem;
            font-size: 0.8125rem;
            font-family: var(--font-ui);
            border: 1px solid var(--border-light);
            border-radius: 6px;
            background: white;
            color: var(--charcoal);
            cursor: pointer;
            transition: all 0.15s;
        }
        .page-btn:hover:not(:disabled) { border-color: var(--slate-400); }
        .page-btn:disabled { opacity: 0.5; cursor: default; }

        .page-info {
            font-size: 0.8125rem;
            color: var(--muted);
        }

        :host {
            display: block;
            --audit-control-size: var(--control-size, 2.75rem);
            --audit-icon-size: var(--control-icon-size, 1.2rem);
            --audit-control-font: var(--doc-control-font, var(--record-control-font, var(--control-font, 12px)));
            color: var(--text-secondary, #6b7078);
        }

        .filters {
            gap: 0.75rem;
            align-items: center;
            padding: 0.8rem 0;
            margin: 0 0 1rem;
            border-bottom: 1px solid rgba(11, 13, 16, 0.08);
        }

        .filter-select {
            min-height: var(--audit-control-size);
            min-width: 12rem;
            padding: 0 0.875rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 9999px;
            background: rgba(255, 255, 255, 0.72);
            color: #6b7078;
            font: inherit;
            font-size: var(--audit-control-font);
            font-weight: 800;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.6) inset;
        }

        .filter-select:hover,
        .filter-select:focus {
            border-color: rgba(184, 115, 51, 0.22);
            background: rgba(255, 255, 255, 0.9);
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

        .loading-state,
        .empty-state {
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .empty-icon {
            width: 4rem;
            height: 4rem;
            border-radius: 1rem;
            background: rgba(184, 115, 51, 0.1);
            color: var(--copper, #B87333);
        }

        .empty-state h3 {
            color: #30343a;
            font-size: 18px;
            font-weight: 700;
        }

        .empty-state p {
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .events-list {
            gap: 0.75rem;
            border: 0;
            border-radius: 0;
            overflow: visible;
        }

        .event-row {
            border: 1px solid var(--glass-surface-border);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.74);
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.62) inset;
            overflow: hidden;
        }

        .event-row:last-child {
            border-bottom: 1px solid var(--glass-surface-border);
        }

        .event-row:hover {
            border-color: rgba(184, 115, 51, 0.18);
            background: rgba(255, 255, 255, 0.9);
            box-shadow: 0 18px 44px -34px rgba(11, 13, 16, 0.22);
        }

        .event-main {
            gap: 0.65rem;
            min-height: 4.5rem;
            padding: 1rem;
            font-size: var(--audit-control-font);
        }

        .event-type-badge,
        .stage-type-badge {
            min-height: 1.5rem;
            display: inline-flex;
            align-items: center;
            padding: 0 0.55rem;
            border-radius: 9999px;
            font-size: 0.75rem;
            font-weight: 800;
        }

        .event-actor,
        .detail-value,
        .kv-value {
            color: #30343a;
            font-size: var(--audit-control-font);
            font-weight: 800;
        }

        .actor-avatar {
            width: 1.75rem;
            height: 1.75rem;
            background: rgba(107, 112, 120, 0.12);
            color: #6b7078;
            font-size: 0.75rem;
            font-weight: 800;
        }

        .event-time,
        .expand-icon,
        .detail-label,
        .detail-section-title,
        .detail-kv,
        .kv-key,
        .page-info {
            color: #6b7078;
            font-size: var(--audit-control-font);
            font-weight: 600;
        }

        .expand-icon {
            width: 2rem;
            height: 2rem;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            border-radius: 9999px;
        }

        .event-row:hover .expand-icon {
            background: rgba(184, 115, 51, 0.08);
            color: var(--copper, #B87333);
        }

        .event-details {
            padding: 0 1rem 1rem;
            border-top: 1px solid rgba(11, 13, 16, 0.08);
        }

        .detail-grid {
            margin-top: 1rem;
            gap: 0.75rem;
        }

        .detail-section {
            border-top: 1px solid rgba(11, 13, 16, 0.08);
        }

        .pagination {
            justify-content: flex-end;
            gap: 0.55rem;
            padding: 1.25rem 0 0;
        }

        .page-btn {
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

        .page-btn:hover:not(:disabled) {
            border-color: rgba(184, 115, 51, 0.22);
            background: rgba(255, 255, 255, 0.9);
        }

        @media (max-width: 640px) {
            .filter-select {
                flex: 1 1 100%;
                min-width: 0;
            }

            .filter-dropdown,
            .filter-dropdown__trigger {
                flex: 1 1 100%;
                min-width: 0;
            }

            .event-main { flex-wrap: wrap; gap: 0.5rem; }
            .detail-grid { grid-template-columns: 1fr; }
        }
    `],
})
/**
 * AuditWorkflowTabComponent — Server-loaded workflow event audit log.
 *
 * - Fetches paginated workflow audit events from the backend API.
 * - Supports filtering by event type and stage type via dropdown selects.
 * - Each row is expandable to reveal translation ID, stage ID, playbook, and event details.
 * - Skips data loading during SSR to avoid server-side HTTP calls.
 * - Uses OnPush change detection for optimal performance.
 */
export class AuditWorkflowTabComponent {
    private platformId = inject(PLATFORM_ID);
    private workflowRuntime = inject(WorkflowRuntimeService);

    /** List of workflow audit events for the current page. */
    events = signal<WorkflowAuditEvent[]>([]);

    /** Whether an API request is in-flight. */
    isLoading = signal(false);

    /** Total number of events matching the current filters (from API response). */
    totalEvents = signal(0);

    /** Current page number for server-side pagination (1-based). */
    currentPage = signal(1);

    /** ID of the currently expanded event row, or null if none is expanded. */
    expandedEventId = signal<string | null>(null);

    /** Selected event type filter value; empty string means "All Event Types". */
    selectedEventType = signal<string>('');

    /** Selected stage type filter value; empty string means "All Stage Types". */
    selectedStageType = signal<string>('');

    showEventTypeDropdown = signal(false);
    showStageTypeDropdown = signal(false);

    /** Number of events displayed per page. */
    readonly pageSize = 20;

    /** Total number of pages derived from totalEvents and pageSize. */
    readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalEvents() / this.pageSize)));

    /** All possible workflow event types available in the filter dropdown. */
    readonly eventTypes: WorkflowEventType[] = [
        'STAGE_ENTERED', 'REVIEW_SUBMITTED', 'INSIGHTS_RUN_STARTED',
        'INSIGHTS_RUN_COMPLETED', 'GATE_APPROVED', 'GATE_REJECTED', 'STAGE_COMPLETED',
        'RECORD_LEARNED',
    ];

    readonly eventTypeOptions = computed(() => [
        { value: '', label: 'All Event Types' },
        ...this.eventTypes.map(type => ({ value: type, label: this.eventLabel(type) })),
    ]);

    readonly stageTypeOptions = [
        { value: '', label: 'All Stage Types' },
        { value: 'review', label: 'Review' },
        { value: 'insights', label: 'Stassy Analysis' },
        { value: 'gate', label: 'Gate' },
    ];

    /** Maps each event type to a background colour hex for the event badge. */
    private readonly eventColorMap: Record<string, string> = {
        STAGE_ENTERED: '#3b82f6',
        REVIEW_SUBMITTED: '#8b5cf6',
        INSIGHTS_RUN_STARTED: '#06b6d4',
        INSIGHTS_RUN_COMPLETED: '#0891b2',
        GATE_APPROVED: '#22c55e',
        GATE_REJECTED: '#ef4444',
        STAGE_COMPLETED: '#b87333',
        RECORD_LEARNED: '#10b981',
    };

    /** Triggers the initial event load if running in the browser (skips during SSR). */
    constructor() {
        if (!isPlatformBrowser(this.platformId)) return;
        this.loadEvents();
    }

    @HostListener('document:click')
    closeDropdowns(): void {
        this.showEventTypeDropdown.set(false);
        this.showStageTypeDropdown.set(false);
    }

    toggleEventTypeDropdown(): void {
        this.showEventTypeDropdown.update(open => !open);
        this.showStageTypeDropdown.set(false);
    }

    toggleStageTypeDropdown(): void {
        this.showStageTypeDropdown.update(open => !open);
        this.showEventTypeDropdown.set(false);
    }

    selectEventType(value: string): void {
        this.selectedEventType.set(value);
        this.showEventTypeDropdown.set(false);
        this.loadEvents();
    }

    selectStageType(value: string): void {
        this.selectedStageType.set(value);
        this.showStageTypeDropdown.set(false);
        this.loadEvents();
    }

    selectedEventTypeLabel(): string {
        return this.eventTypeOptions().find(option => option.value === this.selectedEventType())?.label ?? 'All Event Types';
    }

    selectedStageTypeLabel(): string {
        return this.stageTypeOptions.find(option => option.value === this.selectedStageType())?.label ?? 'All Stage Types';
    }

    /**
     * Fetches workflow audit events from the backend API using the current
     * filter selections. Resets pagination to page 1 on each invocation.
     * No-op during SSR.
     */
    loadEvents(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        this.isLoading.set(true);
        this.currentPage.set(1);

        const filters: Record<string, string | number> = {
            page: this.currentPage(),
            limit: this.pageSize,
        };
        if (this.selectedEventType()) filters['eventType'] = this.selectedEventType();
        if (this.selectedStageType()) filters['stageType'] = this.selectedStageType();

        this.workflowRuntime.getWorkspaceAuditEvents(filters).subscribe({
            next: (result) => {
                this.events.set([...result.data]);
                this.totalEvents.set(result.total);
                this.isLoading.set(false);
            },
            error: (err) => {
                console.error('[AuditWorkflowTab] Failed to load events:', err);
                this.isLoading.set(false);
            },
        });
    }

    /**
     * Navigates to a specific page by fetching the corresponding events from the API.
     * No-op if the page is out of valid bounds.
     *
     * @param page — 1-based page number to navigate to
     */
    goToPage(page: number): void {
        if (page < 1 || page > this.totalPages()) return;
        this.currentPage.set(page);

        this.isLoading.set(true);
        const filters: Record<string, string | number> = {
            page,
            limit: this.pageSize,
        };
        if (this.selectedEventType()) filters['eventType'] = this.selectedEventType();
        if (this.selectedStageType()) filters['stageType'] = this.selectedStageType();

        this.workflowRuntime.getWorkspaceAuditEvents(filters).subscribe({
            next: (result) => {
                this.events.set([...result.data]);
                this.totalEvents.set(result.total);
                this.isLoading.set(false);
            },
            error: (err) => {
                console.error('[AuditWorkflowTab] Failed to load page:', err);
                this.isLoading.set(false);
            },
        });
    }

    /**
     * Toggles the expanded/collapsed state of an event detail row.
     *
     * @param eventId — ID of the event to toggle
     */
    toggleExpanded(eventId: string): void {
        this.expandedEventId.update(current => current === eventId ? null : eventId);
    }

    /**
     * Returns a human-readable label for a workflow event type.
     *
     * @param type — Event type code (e.g. 'STAGE_ENTERED')
     * @returns Friendly label from WORKFLOW_EVENT_LABELS, or the raw type as fallback
     */
    eventLabel(type: WorkflowEventType | string): string {
        return WORKFLOW_EVENT_LABELS[type as WorkflowEventType] ?? type;
    }

    /**
     * Returns the badge background colour hex for a given event type.
     *
     * @param type — Event type code
     * @returns CSS colour hex string, defaulting to grey for unknown types
     */
    eventColor(type: string): string {
        return this.eventColorMap[type] ?? '#6b7280';
    }

    /**
     * Formats an ISO timestamp as a relative time string (e.g. "5m ago").
     *
     * @param isoString — ISO 8601 timestamp
     * @returns Human-readable relative time
     */
    formatTime(isoString: string): string {
        return formatRelativeTime(isoString);
    }

    /**
     * Formats an ISO timestamp as a full locale date (e.g. "Mar 14, 2026, 2:30 PM").
     *
     * @param isoString — ISO 8601 timestamp
     * @returns Locale-formatted date string
     */
    formatFullDate(isoString: string): string {
        return new Date(isoString).toLocaleString('en-US', {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: 'numeric', minute: '2-digit',
        });
    }

    /**
     * Extracts up to two uppercase initials from a person's name for the avatar badge.
     *
     * @param name — Full name (e.g. "Jane Smith")
     * @returns 1-2 character initials string (e.g. "JS")
     */
    getInitials(name: string): string {
        return name
            .split(' ')
            .map(part => part.charAt(0).toUpperCase())
            .slice(0, 2)
            .join('');
    }

    /**
     * Checks whether a details object has any key-value pairs to display.
     *
     * @param details — Arbitrary key-value map from the event payload
     * @returns true if at least one key exists
     */
    hasDetailKeys(details: Record<string, unknown>): boolean {
        return Object.keys(details).length > 0;
    }

    /**
     * Returns the keys of a details object for template iteration.
     *
     * @param details — Arbitrary key-value map from the event payload
     * @returns Array of key strings
     */
    getDetailKeys(details: Record<string, unknown>): string[] {
        return Object.keys(details);
    }

    /**
     * Converts an arbitrary detail value to a display string.
     * Objects are JSON-stringified; nulls become a dash placeholder.
     *
     * @param value — The value to format (string, number, object, null, etc.)
     * @returns String representation suitable for the UI
     */
    formatDetailValue(value: unknown): string {
        if (value == null) return '-';
        if (typeof value === 'object') return JSON.stringify(value);
        return String(value);
    }
}
