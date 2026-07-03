// ============================================================================
// OVERRIDE HINT — Inline intelligence about AI override patterns
// ============================================================================
// Shows in the Review Editor when AI score is below threshold:
// "When reviewers approved despite AI warnings like this, they were right 82% of the time."
// Helps the reviewer make an informed approve/reject decision.

import { Component, input, signal, inject, effect, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { WorkspaceService } from '../../workspace/workspace.service';

interface OverrideStats {
    totalReviews: number;
    totalOverrides: number;
    reviewerWasRight: number;
    reviewerWasWrong: number;
    avgOverrideScore: number;
    reviewerAccuracyPct: number;
    threshold: number;
    days: number;
}

@Component({
    selector: 'app-override-hint',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (visible() && stats(); as s) {
            <div class="override-hint" [class.hint-positive]="s.reviewerAccuracyPct >= 75">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>
                </svg>
                <span>
                    @if (s.totalOverrides >= 5) {
                        Reviewers approved despite similar AI warnings {{ s.totalOverrides }} times.
                        They were right {{ s.reviewerAccuracyPct }}% of the time
                        @if (s.reviewerWasWrong > 0) {
                            ({{ s.reviewerWasWrong }} later needed revision).
                        } @else {
                            — no revisions needed.
                        }
                    } @else {
                        Not enough data yet to assess override patterns ({{ s.totalOverrides }}/5 needed).
                    }
                </span>
            </div>
        }
    `,
    styles: [`
        .override-hint {
            display: flex;
            align-items: flex-start;
            gap: var(--space-2);
            padding: var(--space-2) var(--space-3);
            border-radius: 6px;
            font-size: var(--text-xs);
            color: var(--muted);
            background: var(--surface-secondary, #f5f5f0);
            margin-bottom: var(--space-3);
            line-height: 1.4;
        }
        .override-hint svg {
            flex-shrink: 0;
            margin-top: 1px;
        }
        .hint-positive {
            background: #ecfdf5;
            color: #065f46;
        }
    `],
})
export class OverrideHintComponent {
    /** Current AI score for the translation being reviewed. */
    aiScore = input<number | null>(null);
    /** Playbook key for scoped stats. */
    playbookKey = input<string | null>(null);

    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);
    private platformId = inject(PLATFORM_ID);

    stats = signal<OverrideStats | null>(null);

    /** Only show when AI score is below warning threshold. */
    visible = signal(false);

    private readonly THRESHOLD = 70;

    constructor() {
        effect(() => {
            const score = this.aiScore();
            if (!isPlatformBrowser(this.platformId) || score === null || score === undefined) {
                this.visible.set(false);
                return;
            }
            if (score >= this.THRESHOLD) {
                this.visible.set(false);
                return;
            }
            // Score is below threshold — load override stats
            this.visible.set(true);
            this.loadStats();
        });
    }

    private loadStats(): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        const pb = this.playbookKey();
        let url = `/v1/workspaces/${encodeURIComponent(wsId)}/analytics/override-stats?threshold=${this.THRESHOLD}`;
        if (pb) url += `&playbookKey=${encodeURIComponent(pb)}`;

        this.http.get<{ data: OverrideStats }>(url).subscribe({
            next: (res) => this.stats.set(res.data),
            error: () => this.stats.set(null),
        });
    }
}
