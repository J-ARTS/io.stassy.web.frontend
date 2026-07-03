// ============================================================================
// ERROR RECURRENCE — Track persistent error types
// ============================================================================
// "Terminology Inconsistency appears in 31% of translations — unchanged for 4 weeks."

import { Component, input, signal, inject, effect, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { WorkspaceService } from '../workspace/workspace.service';

interface RecurringError {
    errorType: string;
    severity: string;
    dimension: string;
    totalCount: number;
    langPairCount: number;
    firstSeen: string;
    lastSeen: string;
}

interface ErrorRecurrenceData {
    recurringErrors: RecurringError[];
    overview: { totalScored: number; totalErrors: number; withErrors: number; errorRate: number };
    days: number;
}

@Component({
    selector: 'app-error-recurrence',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (data(); as d) {
            <div class="recurrence-card">
                <div class="recurrence-header">
                    <h3 class="recurrence-title">Recurring Errors</h3>
                    <span class="recurrence-meta">
                        {{ d.overview.errorRate }}% error rate ({{ d.overview.withErrors }}/{{ d.overview.totalScored }})
                    </span>
                </div>

                @if (d.recurringErrors.length === 0) {
                    <div class="empty-hint">No recurring error patterns detected (min 3 occurrences).</div>
                } @else {
                    <div class="error-list">
                        @for (err of d.recurringErrors.slice(0, 8); track err.errorType + err.dimension) {
                            <div class="error-row">
                                <div class="error-info">
                                    <span class="error-type">{{ formatErrorType(err.errorType) }}</span>
                                    <span class="error-dim">{{ err.dimension }}</span>
                                    <span class="severity-badge" [class]="'sev-' + err.severity">{{ err.severity }}</span>
                                </div>
                                <div class="error-stats">
                                    <span class="error-count">{{ err.totalCount }}x</span>
                                    @if (err.langPairCount > 1) {
                                        <span class="lang-count">{{ err.langPairCount }} lang pairs</span>
                                    }
                                </div>
                            </div>
                        }
                    </div>
                }
            </div>
        }
    `,
    styles: [`
        .recurrence-card {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 10px;
            padding: var(--space-5);
            margin-bottom: var(--space-4);
        }
        .recurrence-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: var(--space-4);
        }
        .recurrence-title {
            font-size: var(--text-base);
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }
        .recurrence-meta {
            font-size: var(--text-xs);
            color: var(--muted);
        }
        .empty-hint {
            font-size: var(--text-sm);
            color: var(--muted);
            text-align: center;
            padding: var(--space-4);
        }
        .error-list {
            display: flex;
            flex-direction: column;
            gap: 8px;
        }
        .error-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: var(--space-2) var(--space-3);
            border-radius: 6px;
            background: var(--surface-secondary, #f5f5f0);
        }
        .error-info {
            display: flex;
            align-items: center;
            gap: var(--space-2);
        }
        .error-type {
            font-size: var(--text-sm);
            font-weight: 500;
            color: var(--charcoal);
        }
        .error-dim {
            font-size: var(--text-xs);
            color: var(--muted);
        }
        .severity-badge {
            font-size: 10px;
            font-weight: 600;
            padding: 1px 5px;
            border-radius: 3px;
        }
        .sev-critical { background: #fef2f2; color: #dc2626; }
        .sev-major { background: #fffbeb; color: #d97706; }
        .sev-minor { background: #f5f5f0; color: #737373; }
        .sev-unknown { background: #f5f5f0; color: #a3a3a3; }
        .error-stats {
            display: flex;
            align-items: center;
            gap: var(--space-2);
        }
        .error-count {
            font-size: var(--text-sm);
            font-weight: 600;
            color: #ef4444;
            font-family: var(--font-mono, monospace);
        }
        .lang-count {
            font-size: var(--text-xs);
            color: var(--muted);
        }
    `],
})
export class ErrorRecurrenceComponent {
    playbookKey = input<string | null>(null);
    days = input(30);

    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);
    private platformId = inject(PLATFORM_ID);

    data = signal<ErrorRecurrenceData | null>(null);

    constructor() {
        effect(() => {
            const pk = this.playbookKey();
            const d = this.days();
            if (isPlatformBrowser(this.platformId)) this.loadData(pk, d);
        });
    }

    private loadData(playbookKey: string | null, days: number): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        let url = `/v1/workspaces/${encodeURIComponent(wsId)}/analytics/error-recurrence?days=${days}`;
        if (playbookKey) url += `&playbookKey=${encodeURIComponent(playbookKey)}`;

        this.http.get<{ data: ErrorRecurrenceData }>(url).subscribe({
            next: (res) => this.data.set(res.data),
            error: () => this.data.set(null),
        });
    }

    formatErrorType(type: string): string {
        return type
            .replace(/([A-Z])/g, ' $1')
            .replace(/[-_]/g, ' ')
            .replace(/^\s/, '')
            .replace(/^./, c => c.toUpperCase());
    }
}
