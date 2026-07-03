// ============================================================================
// TERMINOLOGY COMPLIANCE — Gold/Silver record match rate KPI
// ============================================================================
// "Gold/Silver Match Rate: 90% (↓5pp vs. last period)"
// Shows what % of translation matches used high-quality records.

import { Component, input, signal, inject, effect, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { WorkspaceService } from '../workspace/workspace.service';

interface ComplianceData {
    complianceRate: number;
    drift: number;
    totalMatches: number;
    tiers: Record<string, number>;
    weeklyTrend: Array<{ week: string; rate: number }>;
    days: number;
}

@Component({
    selector: 'app-terminology-compliance',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (data(); as d) {
            <div class="compliance-card">
                <div class="compliance-header">
                    <h3 class="compliance-title">Terminology Compliance</h3>
                    <span class="compliance-period">Last {{ d.days }} days</span>
                </div>

                <div class="compliance-hero">
                    <span class="rate-value" [class]="rateClass(d.complianceRate)">{{ d.complianceRate }}%</span>
                    <span class="rate-label">Gold/Silver Match Rate</span>
                    @if (d.drift !== 0) {
                        <span class="drift" [class.drift-up]="d.drift > 0" [class.drift-down]="d.drift < 0">
                            {{ d.drift > 0 ? '↑' : '↓' }}{{ Math.abs(d.drift) }}pp
                        </span>
                    }
                </div>

                <!-- Tier breakdown -->
                <div class="tier-bars">
                    @for (tier of tierList(d); track tier.name) {
                        <div class="tier-row">
                            <span class="tier-badge" [class]="'tier-' + tier.name">{{ tier.label }}</span>
                            <div class="tier-bar-track">
                                <div class="tier-bar-fill" [class]="'fill-' + tier.name"
                                     [style.width.%]="d.totalMatches > 0 ? (tier.count / d.totalMatches * 100) : 0"></div>
                            </div>
                            <span class="tier-count">{{ tier.count }}</span>
                        </div>
                    }
                </div>

                <!-- Weekly sparkline (text-based) -->
                @if (d.weeklyTrend.length > 1) {
                    <div class="trend-row">
                        @for (w of d.weeklyTrend; track w.week) {
                            <div class="trend-bar" [style.height.%]="w.rate" [class]="rateClass(w.rate)"
                                 [title]="w.week + ': ' + w.rate + '%'"></div>
                        }
                    </div>
                }
            </div>
        }
    `,
    styles: [`
        .compliance-card {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 10px;
            padding: var(--space-5);
        }
        .compliance-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: var(--space-3);
        }
        .compliance-title {
            font-size: var(--text-base);
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }
        .compliance-period {
            font-size: var(--text-xs);
            color: var(--muted);
        }

        .compliance-hero {
            display: flex;
            align-items: baseline;
            gap: var(--space-2);
            margin-bottom: var(--space-4);
        }
        .rate-value {
            font-family: var(--font-display);
            font-size: 2rem;
            font-weight: 600;
        }
        .rate-label {
            font-size: var(--text-sm);
            color: var(--muted);
        }
        .drift {
            font-size: var(--text-sm);
            font-weight: 600;
            padding: 1px 6px;
            border-radius: 4px;
        }
        .drift-up { background: #ecfdf5; color: #10b981; }
        .drift-down { background: #fef2f2; color: #ef4444; }

        .rate-high { color: #10b981; }
        .rate-mid { color: #f59e0b; }
        .rate-low { color: #ef4444; }

        /* Tier bars */
        .tier-bars {
            display: flex;
            flex-direction: column;
            gap: 6px;
            margin-bottom: var(--space-3);
        }
        .tier-row {
            display: flex;
            align-items: center;
            gap: var(--space-2);
        }
        .tier-badge {
            font-size: 10px;
            font-weight: 600;
            min-width: 70px;
            text-align: center;
            padding: 1px 6px;
            border-radius: 3px;
        }
        .tier-gold { background: #fffbeb; color: #b45309; }
        .tier-silver { background: #f5f5f0; color: #525252; }
        .tier-bronze { background: #fef2f2; color: #dc2626; }
        .tier-unclassified, .tier-unscanned { background: #f5f5f0; color: #a3a3a3; }

        .tier-bar-track {
            flex: 1;
            height: 6px;
            background: var(--surface-secondary, #f5f5f0);
            border-radius: 3px;
            overflow: hidden;
        }
        .tier-bar-fill {
            height: 100%;
            border-radius: 3px;
        }
        .fill-gold { background: #f59e0b; }
        .fill-silver { background: #94a3b8; }
        .fill-bronze { background: #ef4444; }
        .fill-unclassified, .fill-unscanned { background: #d4d4d4; }

        .tier-count {
            font-size: var(--text-xs);
            font-family: var(--font-mono, monospace);
            color: var(--muted);
            min-width: 30px;
            text-align: right;
        }

        /* Weekly sparkline */
        .trend-row {
            display: flex;
            align-items: flex-end;
            gap: 2px;
            height: 32px;
            border-top: 1px solid var(--border, #e5e2dc);
            padding-top: var(--space-2);
        }
        .trend-bar {
            flex: 1;
            min-height: 2px;
            border-radius: 2px 2px 0 0;
            cursor: help;
        }
        .trend-bar.rate-high { background: #10b981; }
        .trend-bar.rate-mid { background: #f59e0b; }
        .trend-bar.rate-low { background: #ef4444; }
    `],
})
export class TerminologyComplianceComponent {
    playbookKey = input<string | null>(null);
    days = input(30);

    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);
    private platformId = inject(PLATFORM_ID);

    data = signal<ComplianceData | null>(null);
    protected readonly Math = Math;

    constructor() {
        effect(() => {
            const pk = this.playbookKey();
            const d = this.days();
            if (isPlatformBrowser(this.platformId)) this.loadData(pk, d);
        });
    }

    private loadData(playbookKey: string | null, days: number): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        let url = `/v1/workspaces/${encodeURIComponent(wsId)}/analytics/terminology-compliance?days=${days}`;
        if (playbookKey) url += `&playbookKey=${encodeURIComponent(playbookKey)}`;

        this.http.get<{ data: ComplianceData }>(url).subscribe({
            next: (res) => this.data.set(res.data),
            error: () => this.data.set(null),
        });
    }

    rateClass(rate: number): string {
        if (rate >= 85) return 'rate-high';
        if (rate >= 70) return 'rate-mid';
        return 'rate-low';
    }

    tierList(d: ComplianceData): Array<{ name: string; label: string; count: number }> {
        return [
            { name: 'gold', label: 'Gold', count: d.tiers['gold'] ?? 0 },
            { name: 'silver', label: 'Silver', count: d.tiers['silver'] ?? 0 },
            { name: 'bronze', label: 'Bronze', count: d.tiers['bronze'] ?? 0 },
            { name: 'unclassified', label: 'Unclassified', count: (d.tiers['unclassified'] ?? 0) + (d.tiers['unscanned'] ?? 0) },
        ];
    }
}
