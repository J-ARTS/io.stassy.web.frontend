// ============================================================================
// CALIBRATION DRIFT — Reviewer agreement trend over time
// ============================================================================

import { Component, signal, inject, OnInit, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { WorkspaceService } from '../workspace/workspace.service';

interface CalibrationDriftData {
    current: number;
    drift: number;
    points: Array<{ month: string; calibration: number }>;
    months: number;
}

@Component({
    selector: 'app-calibration-drift',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (data(); as d) {
            <div class="cal-card">
                <div class="cal-header">
                    <h3 class="cal-title">Team Calibration</h3>
                    @if (d.drift !== 0) {
                        <span class="drift-badge" [class.drift-up]="d.drift > 0" [class.drift-down]="d.drift < 0">
                            {{ d.drift > 0 ? '+' : '' }}{{ d.drift }}pp
                        </span>
                    }
                </div>
                <div class="cal-hero">
                    <span class="cal-value" [class]="calClass(d.current)">{{ d.current }}%</span>
                    <span class="cal-label">{{ calVerdict(d.current) }}</span>
                </div>
                @if (d.points.length > 1) {
                    <div class="cal-sparkline">
                        @for (p of d.points; track p.month) {
                            <div class="spark-bar" [class]="calClass(p.calibration)"
                                 [style.height.%]="p.calibration"
                                 [title]="p.month + ': ' + p.calibration + '%'"></div>
                        }
                    </div>
                    <div class="spark-labels">
                        <span>{{ d.points[0].month }}</span>
                        <span>{{ d.points[d.points.length - 1].month }}</span>
                    </div>
                }
            </div>
        }
    `,
    styles: [`
        .cal-card {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 10px;
            padding: var(--space-4);
        }
        .cal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--space-2); }
        .cal-title { font-size: var(--text-sm); font-weight: 600; color: var(--charcoal); margin: 0; }
        .drift-badge { font-size: var(--text-xs); font-weight: 600; padding: 1px 6px; border-radius: 4px; }
        .drift-up { background: #ecfdf5; color: #10b981; }
        .drift-down { background: #fef2f2; color: #ef4444; }
        .cal-hero { margin-bottom: var(--space-3); }
        .cal-value { font-family: var(--font-display); font-size: 1.5rem; font-weight: 600; }
        .cal-label { font-size: var(--text-xs); color: var(--muted); margin-left: var(--space-2); }
        .cal-high { color: #10b981; }
        .cal-mid { color: #f59e0b; }
        .cal-low { color: #ef4444; }
        .cal-sparkline { display: flex; align-items: flex-end; gap: 3px; height: 40px; }
        .spark-bar { flex: 1; border-radius: 2px 2px 0 0; min-height: 2px; }
        .spark-bar.cal-high { background: #10b981; }
        .spark-bar.cal-mid { background: #f59e0b; }
        .spark-bar.cal-low { background: #ef4444; }
        .spark-labels { display: flex; justify-content: space-between; font-size: 10px; color: var(--muted); margin-top: 2px; }
    `],
})
export class CalibrationDriftComponent implements OnInit {
    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);
    private platformId = inject(PLATFORM_ID);

    data = signal<CalibrationDriftData | null>(null);

    ngOnInit(): void {
        if (!isPlatformBrowser(this.platformId)) return;
        const wsId = this.workspaceService.workspace().id || 'default';
        this.http.get<{ data: CalibrationDriftData }>(`/v1/workspaces/${encodeURIComponent(wsId)}/analytics/calibration-drift?months=6`).subscribe({
            next: (res) => this.data.set(res.data),
            error: () => {},
        });
    }

    calClass(score: number): string {
        if (score >= 70) return 'cal-high';
        if (score >= 50) return 'cal-mid';
        return 'cal-low';
    }

    calVerdict(score: number): string {
        if (score >= 80) return 'Strong agreement';
        if (score >= 60) return 'Moderate agreement';
        if (score >= 40) return 'Needs calibration session';
        return 'Poor agreement';
    }
}
