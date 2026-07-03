// ============================================================================
// DECISION HISTORY PANEL — Slide-out timeline of decision change events
// ============================================================================
// Right-side drawer that displays the full change history for a single
// translation memory decision. Shows a vertical timeline with event cards
// for CREATED, UPDATED, SCOPE_CHANGED, and DISABLED events. Each card
// can be expanded to reveal before/after diffs and contextual details.

import { Component, input, output, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslationRecord } from './record.models';
import { RecordEventService } from '../audit/record-event.service';
import { RecordEvent, RecordEventType } from '../audit/audit.models';

@Component({
    selector: 'app-record-history-panel',
    standalone: true,
    imports: [CommonModule],
    template: `
        <!-- Backdrop -->
        <div class="backdrop" (click)="close.emit()" [class.visible]="isOpen()"></div>

        <!-- Drawer -->
        <div class="drawer" [class.open]="isOpen()">
            <!-- Header -->
            <header class="drawer-header">
                <div class="header-content">
                    <h2 class="drawer-title">Record History</h2>
                    <span class="event-count">{{ events().length }} event{{ events().length === 1 ? '' : 's' }}</span>
                </div>
                <button class="close-btn" (click)="close.emit()" aria-label="Close history panel">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path d="M18 6L6 18M6 6l12 12"/>
                    </svg>
                </button>
            </header>

            <!-- Decision Info -->
            @if (record(); as dec) {
                <div class="decision-info">
                    <div class="decision-texts">
                        <span class="source-text">{{ dec.sourceText }}</span>
                        <span class="arrow">→</span>
                        <span class="target-text">{{ dec.targetText }}</span>
                    </div>
                    <div class="decision-meta">
                        <span class="lang-pair">{{ dec.sourceLang }} → {{ dec.targetLang }}</span>
                        <span class="dot">·</span>
                        <span class="scope">{{ getScopeLabel(dec.scope) }}</span>
                    </div>
                </div>
            }

            <!-- Content -->
            <div class="drawer-content">
                @if (events().length === 0) {
                    <div class="empty-state">
                        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                            <path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
                        </svg>
                        <p>No history yet</p>
                        <span class="empty-hint">Changes to this decision will appear here</span>
                    </div>
                } @else {
                    <div class="timeline">
                        @for (event of events(); track event.id; let i = $index) {
                            <div class="timeline-item" [class.expanded]="expandedEventId === event.id">
                                <!-- Timeline connector -->
                                <div class="timeline-connector">
                                    <div class="timeline-dot" [class]="'type-' + event.type.toLowerCase()"></div>
                                    @if (i < events().length - 1) {
                                        <div class="timeline-line"></div>
                                    }
                                </div>

                                <!-- Event content -->
                                <div class="event-card">
                                    <button class="event-header" (click)="toggleEvent(event.id)">
                                        <div class="event-type-row">
                                            <span class="event-type-badge" [class]="'type-' + event.type.toLowerCase()">
                                                {{ getEventLabel(event.type) }}
                                            </span>
                                            @if (event.batchId) {
                                                <span class="batch-badge">Batch Import</span>
                                            }
                                        </div>
                                        <div class="event-meta">
                                            <span class="actor">{{ event.actorName || 'System' }}</span>
                                            <span class="dot">·</span>
                                            <span class="time">{{ formatRelativeTime(event.occurredAt) }}</span>
                                        </div>
                                        @if (event.changeDescription) {
                                            <p class="change-description">{{ event.changeDescription }}</p>
                                        }
                                        @if (hasDetails(event)) {
                                            <svg class="expand-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                <path d="M6 9l6 6 6-6"/>
                                            </svg>
                                        }
                                    </button>

                                    <!-- Expanded details -->
                                    @if (expandedEventId === event.id && hasDetails(event)) {
                                        <div class="event-details">
                                            @if (event.type === 'UPDATED' || event.type === 'SCOPE_CHANGED') {
                                                <div class="diff-section">
                                                    @if (event.before && event.after) {
                                                        @for (change of getChanges(event); track change.field) {
                                                            <div class="diff-row">
                                                                <span class="diff-field">{{ change.field }}</span>
                                                                <div class="diff-values">
                                                                    <span class="before">{{ change.before }}</span>
                                                                    <span class="arrow">→</span>
                                                                    <span class="after">{{ change.after }}</span>
                                                                </div>
                                                            </div>
                                                        }
                                                    }
                                                </div>
                                            }
                                            @if (event.type === 'CREATED' && event.after) {
                                                <div class="created-details">
                                                    <div class="detail-row">
                                                        <span class="label">Source</span>
                                                        <span class="value">{{ event.after['sourceText'] }}</span>
                                                    </div>
                                                    <div class="detail-row">
                                                        <span class="label">Target</span>
                                                        <span class="value">{{ event.after['targetText'] }}</span>
                                                    </div>
                                                    @if (event.after['reason']) {
                                                        <div class="detail-row">
                                                            <span class="label">Reason</span>
                                                            <span class="value">{{ event.after['reason'] }}</span>
                                                        </div>
                                                    }
                                                </div>
                                            }
                                            @if (event.type === 'DISABLED' && event.before) {
                                                <div class="disabled-details">
                                                    <p class="warning-text">This decision was disabled and removed from translations.</p>
                                                </div>
                                            }
                                        </div>
                                    }
                                </div>
                            </div>
                        }
                    </div>
                }
            </div>
        </div>
    `,
    styles: [`
        :host {
            position: fixed;
            inset: 0;
            z-index: 998;
            overflow: clip;
            pointer-events: none;
        }

        /* Backdrop */
        .backdrop {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.3);
            opacity: 0;
            visibility: hidden;
            transition: opacity 0.2s, visibility 0.2s;
            z-index: 998;
            pointer-events: none;
        }
        .backdrop.visible {
            opacity: 1;
            visibility: visible;
            pointer-events: auto;
        }

        /* Drawer */
        .drawer {
            position: fixed;
            top: 0;
            right: 0;
            bottom: 0;
            width: 480px;
            max-width: 100%;
            background: white;
            box-shadow: -4px 0 24px rgba(0, 0, 0, 0.1);
            transform: translateX(0);
            transition: transform 0.3s ease;
            z-index: 999;
            display: flex;
            flex-direction: column;
            opacity: 0;
            visibility: hidden;
            pointer-events: none;
        }
        .drawer.open {
            opacity: 1;
            visibility: visible;
            transform: translateX(0);
            pointer-events: auto;
        }

        /* Header */
        .drawer-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: var(--space-5) var(--space-6);
            border-bottom: 1px solid var(--border-light);
        }
        .header-content {
            display: flex;
            align-items: baseline;
            gap: var(--space-3);
        }
        .drawer-title {
            font-family: var(--font-display);
            font-size: var(--text-xl);
            font-weight: 500;
            color: var(--charcoal);
            margin: 0;
        }
        .event-count {
            font-size: var(--text-sm);
            color: var(--muted);
        }
        .close-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 48px;
            height: 48px;
            flex: 0 0 48px;
            border: 1px solid rgba(26, 21, 18, 0.09);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.72);
            color: #1f232b;
            cursor: pointer;
            box-shadow: 0 8px 22px rgba(31, 26, 20, 0.06);
            transition: background-color var(--duration-fast, 150ms) ease, border-color var(--duration-fast, 150ms) ease, transform var(--duration-fast, 150ms) ease;
        }
        .close-btn svg {
            width: 22px;
            height: 22px;
        }
        .close-btn:hover {
            background: var(--white, #fff);
            border-color: rgba(26, 21, 18, 0.16);
            transform: translateY(-1px);
        }

        /* Decision Info */
        .decision-info {
            padding: var(--space-4) var(--space-6);
            background: var(--warm-50);
            border-bottom: 1px solid var(--border-light);
        }
        .decision-texts {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            margin-bottom: var(--space-2);
        }
        .source-text {
            font-size: var(--text-sm);
            font-weight: 500;
            color: var(--charcoal);
            max-width: 180px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .arrow {
            color: var(--muted);
            font-size: var(--text-xs);
        }
        .target-text {
            font-size: var(--text-sm);
            color: var(--stone);
            max-width: 180px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .decision-meta {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            font-size: var(--text-xs);
            color: var(--muted);
        }
        .dot { opacity: 0.5; }
        .lang-pair {
            font-family: var(--font-mono);
            font-weight: 500;
        }

        /* Content */
        .drawer-content {
            flex: 1;
            overflow-y: auto;
            padding: var(--space-4) var(--space-6);
        }

        /* Empty State */
        .empty-state {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            height: 300px;
            text-align: center;
            color: var(--muted);
        }
        .empty-state svg {
            margin-bottom: var(--space-4);
            opacity: 0.5;
        }
        .empty-state p {
            font-size: var(--text-base);
            font-weight: 500;
            margin: 0 0 var(--space-2) 0;
        }
        .empty-hint {
            font-size: var(--text-sm);
        }

        /* Timeline */
        .timeline {
            display: flex;
            flex-direction: column;
        }

        .timeline-item {
            display: flex;
            gap: var(--space-4);
        }

        .timeline-connector {
            display: flex;
            flex-direction: column;
            align-items: center;
            width: 20px;
            flex-shrink: 0;
        }

        .timeline-dot {
            width: 12px;
            height: 12px;
            border-radius: 50%;
            border: 2px solid var(--muted);
            background: white;
            flex-shrink: 0;
        }
        .timeline-dot.type-created {
            border-color: var(--status-success);
            background: var(--status-success-bg);
        }
        .timeline-dot.type-updated {
            border-color: var(--copper);
            background: rgba(184, 115, 51, 0.2);
        }
        .timeline-dot.type-scope_changed {
            border-color: var(--activity-blue);
            background: var(--status-info-bg);
        }
        .timeline-dot.type-disabled {
            border-color: var(--status-error);
            background: var(--status-error-bg);
        }

        .timeline-line {
            width: 2px;
            flex: 1;
            background: var(--border-light);
            min-height: 20px;
        }

        /* Event Card */
        .event-card {
            flex: 1;
            margin-bottom: var(--space-4);
            background: var(--warm-50);
            border: 1px solid var(--border-light);
            border-radius: 8px;
            overflow: hidden;
        }

        .event-header {
            width: 100%;
            padding: var(--space-3) var(--space-4);
            background: none;
            border: none;
            cursor: pointer;
            text-align: left;
            transition: background 0.15s;
            position: relative;
        }
        .event-header:hover {
            background: var(--warm-100);
        }

        .event-type-row {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            margin-bottom: var(--space-2);
        }

        .event-type-badge {
            font-size: var(--text-xs);
            font-weight: 600;
            padding: 2px 8px;
            border-radius: 4px;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }
        .event-type-badge.type-created {
            background: var(--status-success-bg);
            color: var(--status-success);
        }
        .event-type-badge.type-updated {
            background: rgba(184, 115, 51, 0.15);
            color: var(--copper);
        }
        .event-type-badge.type-scope_changed {
            background: var(--status-info-bg);
            color: var(--status-info);
        }
        .event-type-badge.type-disabled {
            background: var(--status-error-bg);
            color: var(--status-error);
        }

        .batch-badge {
            font-size: var(--text-xs);
            font-weight: 500;
            padding: 2px 6px;
            background: var(--warm-200);
            color: var(--stone);
            border-radius: 4px;
        }

        .event-meta {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            font-size: var(--text-sm);
            color: var(--muted);
            margin-bottom: var(--space-1);
        }
        .actor { font-weight: 500; }

        .change-description {
            font-size: var(--text-sm);
            color: var(--stone);
            margin: 0;
            line-height: 1.4;
        }

        .expand-icon {
            position: absolute;
            right: var(--space-3);
            top: 50%;
            transform: translateY(-50%);
            color: var(--muted);
            transition: transform 0.2s;
        }
        .timeline-item.expanded .expand-icon {
            transform: translateY(-50%) rotate(180deg);
        }

        /* Event Details */
        .event-details {
            padding: var(--space-3) var(--space-4);
            border-top: 1px solid var(--border-light);
            background: white;
        }

        .diff-section {
            display: flex;
            flex-direction: column;
            gap: var(--space-2);
        }

        .diff-row {
            display: flex;
            flex-direction: column;
            gap: var(--space-1);
        }

        .diff-field {
            font-size: var(--text-xs);
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            color: var(--muted);
        }

        .diff-values {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            font-size: var(--text-sm);
        }
        .diff-values .before {
            color: var(--muted);
            text-decoration: line-through;
        }
        .diff-values .arrow {
            color: var(--muted);
            font-size: var(--text-xs);
        }
        .diff-values .after {
            color: var(--charcoal);
            font-weight: 500;
        }

        .created-details, .disabled-details {
            display: flex;
            flex-direction: column;
            gap: var(--space-2);
        }

        .detail-row {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .detail-row .label {
            font-size: var(--text-xs);
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            color: var(--muted);
        }
        .detail-row .value {
            font-size: var(--text-sm);
            color: var(--charcoal);
        }

        .warning-text {
            font-size: var(--text-sm);
            color: var(--status-error);
            margin: 0;
            font-style: italic;
        }

        /* Responsive */
        @media (max-width: 520px) {
            .drawer {
                width: 100%;
            }
        }
    `]
})
/**
 * RecordHistoryPanelComponent — Slide-out drawer showing a decision's change timeline.
 *
 * - Accepts a Decision via input signal and loads its audit events from RecordEventService.
 * - Renders a vertical timeline with colour-coded dots per event type.
 * - Supports expandable event cards with before/after field diffs.
 * - Emits a `close` output event when the backdrop or close button is clicked.
 */
export class RecordHistoryPanelComponent {
    /** The decision whose history is being displayed, or null if no decision is selected. */
    readonly record = input<TranslationRecord | null>(null);

    /** Whether the drawer is currently visible (slides in from the right). */
    readonly isOpen = input<boolean>(false);

    /** Emitted when the user requests to close the panel (backdrop click or close button). */
    readonly close = output<void>();

    private decisionEventService = inject(RecordEventService);

    /** ID of the currently expanded event card, or null if none is expanded. */
    expandedEventId: string | null = null;

    /**
     * All audit events for the current decision, sorted newest-first.
     * Re-evaluates whenever the decision input changes.
     */
    events = computed(() => {
        const dec = this.record();
        if (!dec) return [];
        return this.decisionEventService.getEventsForRecord(dec.id)
            .sort((a: RecordEvent, b: RecordEvent) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
    });

    /**
     * Toggles the expanded/collapsed state of an event card in the timeline.
     *
     * @param eventId — ID of the event to toggle
     */
    toggleEvent(eventId: string): void {
        this.expandedEventId = this.expandedEventId === eventId ? null : eventId;
    }

    /**
     * Returns a human-readable label for a decision event type.
     *
     * @param type — Event type code (e.g. 'CREATED', 'UPDATED')
     * @returns Friendly label such as "Scope Changed"
     */
    getEventLabel(type: RecordEventType): string {
        const labels: Record<RecordEventType, string> = {
            'CREATED': 'Created',
            'UPDATED': 'Updated',
            'DISABLED': 'Disabled',
            'SCOPE_CHANGED': 'Scope Changed'
        };
        return labels[type] || type;
    }

    /**
     * Converts a scope code to a human-readable label.
     *
     * @param scope — Scope code (e.g. 'ALL', 'SELECTED', 'THIS')
     * @returns Friendly label such as "All Playbooks"
     */
    getScopeLabel(scope: string): string {
        const labels: Record<string, string> = {
            'ALL': 'All Playbooks',
            'SELECTED': 'Selected Playbooks',
            'THIS': 'This Playbook'
        };
        return labels[scope] || scope;
    }

    /**
     * Formats an ISO timestamp as a relative time string.
     * Returns "Just now" for < 60 seconds, "Xm ago", "Xh ago", "Yesterday",
     * "Xd ago", or a formatted date for older timestamps.
     *
     * @param isoString — ISO 8601 timestamp
     * @returns Human-readable relative or absolute date string
     */
    formatRelativeTime(isoString: string): string {
        const date = new Date(isoString);
        const now = new Date();
        const diffMs = now.getTime() - date.getTime();
        const diffSecs = Math.floor(diffMs / 1000);
        const diffMins = Math.floor(diffSecs / 60);
        const diffHours = Math.floor(diffMins / 60);
        const diffDays = Math.floor(diffHours / 24);

        if (diffSecs < 60) return 'Just now';
        if (diffMins < 60) return `${diffMins}m ago`;
        if (diffHours < 24) return `${diffHours}h ago`;
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays}d ago`;

        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }

    /**
     * Determines whether an event has expandable detail content to show.
     * CREATED events need an `after` snapshot, UPDATED/SCOPE_CHANGED need
     * both `before` and `after`, and DISABLED always has details.
     *
     * @param event — The decision event to check
     * @returns true if the event has detail data worth displaying
     */
    hasDetails(event: RecordEvent): boolean {
        if (event.type === 'CREATED' && event.after) return true;
        if (event.type === 'UPDATED' && event.before && event.after) return true;
        if (event.type === 'SCOPE_CHANGED' && event.before && event.after) return true;
        if (event.type === 'DISABLED') return true;
        return false;
    }

    /**
     * Computes a list of field-level changes by diffing the event's before/after
     * snapshots. Only includes fields that actually changed. Used to render the
     * before/after diff rows in the expanded event details.
     *
     * @param event — The decision event containing before and after snapshots
     * @returns Array of changed fields with human-readable before/after values
     */
    getChanges(event: RecordEvent): Array<{ field: string; before: string; after: string }> {
        const changes: Array<{ field: string; before: string; after: string }> = [];
        if (!event.before || !event.after) return changes;

        const fields = ['sourceText', 'targetText', 'reason', 'scope', 'playbookKeys'];
        for (const field of fields) {
            const before = (event.before as Record<string, unknown>)[field];
            const after = (event.after as Record<string, unknown>)[field];

            if (before !== undefined || after !== undefined) {
                const beforeStr = this.formatFieldValue(field, before);
                const afterStr = this.formatFieldValue(field, after);

                if (beforeStr !== afterStr) {
                    changes.push({
                        field: this.formatFieldName(field),
                        before: beforeStr,
                        after: afterStr
                    });
                }
            }
        }

        return changes;
    }

    /**
     * Converts a camelCase field key to a human-readable label for the diff display.
     *
     * @param field — Internal field name (e.g. 'sourceText')
     * @returns Display label (e.g. "Source")
     */
    private formatFieldName(field: string): string {
        const names: Record<string, string> = {
            'sourceText': 'Source',
            'targetText': 'Target',
            'reason': 'Reason',
            'scope': 'Scope',
            'playbookKeys': 'Playbooks'
        };
        return names[field] || field;
    }

    /**
     * Formats a field value for display in the diff view. Handles special cases
     * for arrays (playbookKeys) and scope codes, and truncates long strings.
     *
     * @param field — Field name used to determine formatting rules
     * @param value — Raw value to format
     * @returns Formatted string for UI display; "---" for null/undefined
     */
    private formatFieldValue(field: string, value: unknown): string {
        if (value === undefined || value === null) return '—';

        if (field === 'playbookKeys' && Array.isArray(value)) {
            return value.length === 0 ? 'None' : value.join(', ');
        }

        if (field === 'scope') {
            return this.getScopeLabel(String(value));
        }

        const str = String(value);
        return str.length > 50 ? str.substring(0, 47) + '...' : str;
    }
}

// Backwards compatibility alias (deprecated - will be removed)
/** @deprecated Use RecordHistoryPanelComponent instead */
export { RecordHistoryPanelComponent as MemoryHistoryPanelComponent };
