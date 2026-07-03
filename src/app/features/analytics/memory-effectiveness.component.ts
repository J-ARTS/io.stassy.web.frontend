// ============================================================================
// MEMORY EFFECTIVENESS — How well does the TM work?
// ============================================================================
// "1,240 matches. 95% accepted unchanged. 5% edited."

import { Component, input, signal, inject, effect, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { WorkspaceService } from '../workspace/workspace.service';

interface MemoryEffectivenessData {
    totalTranslations: number;
    withMatch: number;
    unchangedCount: number;
    editedCount: number;
    matchRate: number;
    acceptanceRate: number;
    weeklyTrend: Array<{ week: string; matchRate: number }>;
    days: number;
}

@Component({
    selector: 'app-memory-effectiveness',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (data(); as d) {
            <div class="mem-card">
                <div class="mem-header">
                    <h3 class="mem-title">Memory Effectiveness</h3>
                    <span class="mem-period">Last {{ d.days }} days</span>
                </div>

                <!-- Match Rate Hero -->
                <div class="hero-row">
                    <div class="hero-stat">
                        <span class="hero-value" [class]="rateClass(d.matchRate)">{{ d.matchRate }}%</span>
                        <span class="hero-label">Match Rate</span>
                        <span class="hero-detail">{{ d.withMatch }} of {{ d.totalTranslations }} translations</span>
                    </div>
                    <div class="hero-stat">
                        <span class="hero-value" [class]="rateClass(d.acceptanceRate)">{{ d.acceptanceRate }}%</span>
                        <span class="hero-label">Accepted Unchanged</span>
                        <span class="hero-detail">{{ d.unchangedCount }} of {{ d.withMatch }} matches</span>
                    </div>
                </div>

                <!-- Visual breakdown bar -->
                @if (d.withMatch > 0) {
                    <div class="breakdown-bar">
                        <div class="bar-unchanged" [style.flex]="d.unchangedCount"
                             title="Accepted unchanged: {{ d.unchangedCount }}"></div>
                        <div class="bar-edited" [style.flex]="d.editedCount"
                             title="Edited by reviewer: {{ d.editedCount }}"></div>
                    </div>
                    <div class="breakdown-legend">
                        <span class="legend-item"><span class="dot dot-unchanged"></span> Unchanged {{ d.unchangedCount }}</span>
                        <span class="legend-item"><span class="dot dot-edited"></span> Edited {{ d.editedCount }}</span>
                    </div>
                }

                <!-- Weekly sparkline -->
                @if (d.weeklyTrend.length > 1) {
                    <div class="trend-section">
                        <span class="trend-label">Weekly Match Rate</span>
                        <div class="trend-bars">
                            @for (w of d.weeklyTrend; track w.week) {
                                <div class="trend-bar" [class]="rateClass(w.matchRate)"
                                     [style.height.%]="w.matchRate"
                                     [title]="w.week + ': ' + w.matchRate + '%'"></div>
                            }
                        </div>
                    </div>
                }
            </div>
        }
    `,
    styles: [`
        .mem-card {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 10px;
            padding: var(--space-5);
        }
        .mem-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--space-4); }
        .mem-title { font-size: var(--text-base); font-weight: 600; color: var(--charcoal); margin: 0; }
        .mem-period { font-size: var(--text-xs); color: var(--muted); }

        .hero-row { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4); margin-bottom: var(--space-4); }
        .hero-stat { text-align: center; }
        .hero-value { display: block; font-family: var(--font-display); font-size: 1.75rem; font-weight: 600; }
        .hero-label { display: block; font-size: var(--text-xs); color: var(--muted); text-transform: uppercase; letter-spacing: 0.5px; }
        .hero-detail { display: block; font-size: var(--text-xs); color: var(--muted); margin-top: 2px; }
        .rate-high { color: #10b981; }
        .rate-mid { color: #f59e0b; }
        .rate-low { color: #ef4444; }

        .breakdown-bar { display: flex; height: 10px; border-radius: 5px; overflow: hidden; margin-bottom: var(--space-2); }
        .bar-unchanged { background: #10b981; }
        .bar-edited { background: var(--copper, #B87333); }
        .breakdown-legend { display: flex; gap: var(--space-3); margin-bottom: var(--space-3); }
        .legend-item { font-size: var(--text-xs); color: var(--muted); display: flex; align-items: center; gap: 4px; }
        .dot { width: 8px; height: 8px; border-radius: 2px; }
        .dot-unchanged { background: #10b981; }
        .dot-edited { background: var(--copper, #B87333); }

        .trend-section { border-top: 1px solid var(--border, #e5e2dc); padding-top: var(--space-2); }
        .trend-label { font-size: var(--text-xs); color: var(--muted); }
        .trend-bars { display: flex; align-items: flex-end; gap: 2px; height: 32px; margin-top: var(--space-1); }
        .trend-bar { flex: 1; min-height: 2px; border-radius: 2px 2px 0 0; cursor: help; }
        .trend-bar.rate-high { background: #10b981; }
        .trend-bar.rate-mid { background: #f59e0b; }
        .trend-bar.rate-low { background: #ef4444; }
    `],
})
export class MemoryEffectivenessComponent {
    days = input(30);

    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);
    private platformId = inject(PLATFORM_ID);

    data = signal<MemoryEffectivenessData | null>(null);

    constructor() {
        effect(() => {
            const d = this.days();
            if (isPlatformBrowser(this.platformId)) this.loadData(d);
        });
    }

    private loadData(days: number): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        this.http.get<{ data: MemoryEffectivenessData }>(`/v1/workspaces/${encodeURIComponent(wsId)}/analytics/memory-effectiveness?days=${days}`).subscribe({
            next: (res) => this.data.set(res.data),
            error: () => this.data.set(null),
        });
    }

    rateClass(rate: number): string {
        if (rate >= 80) return 'rate-high';
        if (rate >= 60) return 'rate-mid';
        return 'rate-low';
    }
}
