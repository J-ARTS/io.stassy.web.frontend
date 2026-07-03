// ============================================================================
// HEALTH TRENDS — Record TM health score + tier distribution + growth
// ============================================================================

import { Component, input, signal, inject, effect, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { WorkspaceService } from '../workspace/workspace.service';

interface HealthTrendsData {
    healthScore: number;
    totalActive: number;
    tiers: Record<string, number>;
    scanCoverage: number;
    weeklyHistory: Array<{ week: string; created: number; disabled: number; deleted: number; netGrowth: number }>;
    days: number;
}

@Component({
    selector: 'app-health-trends',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (data(); as d) {
            <div class="health-card">
                <div class="health-header">
                    <h3 class="health-title">Translation Memory Health</h3>
                    <span class="health-meta">{{ d.totalActive }} active records</span>
                </div>

                <!-- Health Score Hero -->
                <div class="score-hero">
                    <div class="score-ring" [class]="scoreClass(d.healthScore)">
                        <span class="score-num">{{ d.healthScore }}</span>
                    </div>
                    <div class="score-info">
                        <span class="score-verdict" [class]="scoreClass(d.healthScore)">{{ scoreVerdict(d.healthScore) }}</span>
                        <span class="scan-coverage">{{ d.scanCoverage }}% scanned</span>
                    </div>
                </div>

                <!-- Tier Bars -->
                <div class="tier-stack">
                    @for (tier of tierList(d); track tier.name) {
                        <div class="tier-segment" [class]="'seg-' + tier.name"
                             [style.flex]="tier.count"
                             [title]="tier.label + ': ' + tier.count">
                        </div>
                    }
                </div>
                <div class="tier-legend">
                    @for (tier of tierList(d); track tier.name) {
                        <span class="legend-item">
                            <span class="legend-dot" [class]="'dot-' + tier.name"></span>
                            {{ tier.label }} {{ tier.count }}
                        </span>
                    }
                </div>

                <!-- Weekly Growth Sparkline -->
                @if (d.weeklyHistory.length > 1) {
                    <div class="growth-section">
                        <span class="growth-label">Weekly Growth</span>
                        <div class="growth-bars">
                            @for (w of d.weeklyHistory; track w.week) {
                                <div class="growth-col" [title]="w.week + ': +' + w.created + ' / -' + (w.disabled + w.deleted)">
                                    @if (w.created > 0) {
                                        <div class="bar-up" [style.height.px]="Math.min(w.created * 2, 24)"></div>
                                    }
                                    @if (w.disabled + w.deleted > 0) {
                                        <div class="bar-down" [style.height.px]="Math.min((w.disabled + w.deleted) * 2, 24)"></div>
                                    }
                                </div>
                            }
                        </div>
                    </div>
                }
            </div>
        }
    `,
    styles: [`
        .health-card {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 10px;
            padding: var(--space-5);
        }
        .health-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: var(--space-4);
        }
        .health-title { font-size: var(--text-base); font-weight: 600; color: var(--charcoal); margin: 0; }
        .health-meta { font-size: var(--text-xs); color: var(--muted); }

        .score-hero {
            display: flex;
            align-items: center;
            gap: var(--space-3);
            margin-bottom: var(--space-4);
        }
        .score-ring {
            width: 56px; height: 56px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 3px solid currentColor;
        }
        .score-num { font-family: var(--font-display); font-size: 1.25rem; font-weight: 600; }
        .score-info { display: flex; flex-direction: column; gap: 2px; }
        .score-verdict { font-size: var(--text-sm); font-weight: 600; }
        .scan-coverage { font-size: var(--text-xs); color: var(--muted); }
        .sc-high { color: #10b981; }
        .sc-mid { color: #f59e0b; }
        .sc-low { color: #ef4444; }

        .tier-stack {
            display: flex;
            height: 8px;
            border-radius: 4px;
            overflow: hidden;
            margin-bottom: var(--space-2);
        }
        .seg-gold { background: #f59e0b; }
        .seg-silver { background: #94a3b8; }
        .seg-bronze { background: #ef4444; }
        .seg-unclassified, .seg-unscanned { background: #d4d4d4; }

        .tier-legend {
            display: flex;
            gap: var(--space-3);
            flex-wrap: wrap;
            margin-bottom: var(--space-3);
        }
        .legend-item { font-size: var(--text-xs); color: var(--muted); display: flex; align-items: center; gap: 4px; }
        .legend-dot { width: 8px; height: 8px; border-radius: 2px; }
        .dot-gold { background: #f59e0b; }
        .dot-silver { background: #94a3b8; }
        .dot-bronze { background: #ef4444; }
        .dot-unclassified, .dot-unscanned { background: #d4d4d4; }

        .growth-section {
            border-top: 1px solid var(--border, #e5e2dc);
            padding-top: var(--space-2);
        }
        .growth-label { font-size: var(--text-xs); color: var(--muted); }
        .growth-bars {
            display: flex;
            align-items: center;
            gap: 2px;
            height: 48px;
            margin-top: var(--space-1);
        }
        .growth-col {
            flex: 1;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 1px;
        }
        .bar-up { width: 100%; background: #10b981; border-radius: 2px 2px 0 0; min-height: 2px; }
        .bar-down { width: 100%; background: #ef4444; border-radius: 0 0 2px 2px; min-height: 2px; }
    `],
})
export class HealthTrendsComponent {
    days = input(90);

    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);
    private platformId = inject(PLATFORM_ID);

    data = signal<HealthTrendsData | null>(null);
    protected readonly Math = Math;

    constructor() {
        effect(() => {
            const d = this.days();
            if (isPlatformBrowser(this.platformId)) this.loadData(d);
        });
    }

    private loadData(days: number): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        this.http.get<{ data: HealthTrendsData }>(`/v1/workspaces/${encodeURIComponent(wsId)}/analytics/health-trends?days=${days}`).subscribe({
            next: (res) => this.data.set(res.data),
            error: () => this.data.set(null),
        });
    }

    scoreClass(score: number): string {
        if (score >= 70) return 'sc-high';
        if (score >= 45) return 'sc-mid';
        return 'sc-low';
    }

    scoreVerdict(score: number): string {
        if (score >= 80) return 'Excellent';
        if (score >= 60) return 'Good';
        if (score >= 40) return 'Fair';
        return 'Needs Attention';
    }

    tierList(d: HealthTrendsData): Array<{ name: string; label: string; count: number }> {
        return [
            { name: 'gold', label: 'Gold', count: d.tiers['gold'] ?? 0 },
            { name: 'silver', label: 'Silver', count: d.tiers['silver'] ?? 0 },
            { name: 'bronze', label: 'Bronze', count: d.tiers['bronze'] ?? 0 },
            { name: 'unclassified', label: 'Other', count: (d.tiers['unclassified'] ?? 0) + (d.tiers['unscanned'] ?? 0) },
        ];
    }
}
