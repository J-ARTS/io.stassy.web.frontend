// ============================================================================
// WASTE RATE COMPONENT — Pipeline efficiency metrics
// ============================================================================
// Shows gate rejection rates, wasted AI costs, and top rejection reasons.
// "12% of translations are rejected at gates — €340/month wasted."

import { Component, input, signal, inject, effect, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { WorkspaceService } from '../workspace/workspace.service';

interface WasteRateData {
    totalReviews: number;
    gateApproved: number;
    gateRejected: number;
    rejectionRate: number;
    wastedCostUsd: number;
    topReasons: Array<{ reason: string; count: number }>;
    byPlaybook: Array<{ playbookKey: string; rejected: number; total: number; rate: number }>;
    days: number;
}

@Component({
    selector: 'app-waste-rate',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (data(); as d) {
            <div class="waste-card">
                <div class="waste-header">
                    <h3 class="waste-title">Pipeline Efficiency</h3>
                    <span class="waste-period">Last {{ d.days }} days</span>
                </div>

                <!-- KPI Row -->
                <div class="kpi-row">
                    <div class="kpi">
                        <span class="kpi-value" [class.kpi-danger]="d.rejectionRate > 15">{{ d.rejectionRate }}%</span>
                        <span class="kpi-label">Rejection Rate</span>
                    </div>
                    <div class="kpi">
                        <span class="kpi-value kpi-danger">{{ formatCost(d.wastedCostUsd) }}</span>
                        <span class="kpi-label">Wasted AI Cost</span>
                    </div>
                    <div class="kpi">
                        <span class="kpi-value">{{ d.gateRejected }}</span>
                        <span class="kpi-label">Rejected</span>
                    </div>
                    <div class="kpi">
                        <span class="kpi-value kpi-good">{{ d.gateApproved }}</span>
                        <span class="kpi-label">Approved</span>
                    </div>
                </div>

                <!-- Top Rejection Reasons -->
                @if (d.topReasons.length > 0) {
                    <div class="reasons-section">
                        <h4 class="section-label">Top Rejection Reasons</h4>
                        @for (reason of d.topReasons.slice(0, 5); track reason.reason) {
                            <div class="reason-row">
                                <span class="reason-text">{{ reason.reason }}</span>
                                <span class="reason-count">{{ reason.count }}x</span>
                            </div>
                        }
                    </div>
                }

                <!-- By Playbook (only when not filtered to single playbook) -->
                @if (d.byPlaybook.length > 0) {
                    <div class="playbook-section">
                        <h4 class="section-label">Rejection Rate by Playbook</h4>
                        @for (pb of d.byPlaybook.slice(0, 5); track pb.playbookKey) {
                            <div class="playbook-row">
                                <span class="pb-name">{{ pb.playbookKey }}</span>
                                <div class="pb-bar-track">
                                    <div class="pb-bar-fill"
                                         [class.bar-danger]="pb.rate > 15"
                                         [class.bar-warn]="pb.rate > 8 && pb.rate <= 15"
                                         [style.width.%]="Math.min(pb.rate, 100)"></div>
                                </div>
                                <span class="pb-rate">{{ pb.rate }}%</span>
                            </div>
                        }
                    </div>
                }
            </div>
        }
    `,
    styles: [`
        .waste-card {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 10px;
            padding: var(--space-5);
        }
        .waste-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: var(--space-4);
        }
        .waste-title {
            font-size: var(--text-base);
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }
        .waste-period {
            font-size: var(--text-xs);
            color: var(--muted);
        }

        /* KPIs */
        .kpi-row {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: var(--space-3);
            margin-bottom: var(--space-4);
        }
        .kpi {
            text-align: center;
        }
        .kpi-value {
            display: block;
            font-family: var(--font-display);
            font-size: 1.5rem;
            font-weight: 600;
            color: var(--charcoal);
        }
        .kpi-danger { color: #ef4444; }
        .kpi-good { color: #10b981; }
        .kpi-label {
            font-size: var(--text-xs);
            color: var(--muted);
        }

        /* Reasons */
        .reasons-section, .playbook-section {
            border-top: 1px solid var(--border, #e5e2dc);
            padding-top: var(--space-3);
            margin-top: var(--space-3);
        }
        .section-label {
            font-size: var(--text-xs);
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin: 0 0 var(--space-2);
        }
        .reason-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 4px 0;
            font-size: var(--text-sm);
        }
        .reason-text {
            color: var(--charcoal);
            flex: 1;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            margin-right: var(--space-2);
        }
        .reason-count {
            font-family: var(--font-mono, monospace);
            font-size: var(--text-xs);
            color: #ef4444;
            font-weight: 600;
        }

        /* Playbook bars */
        .playbook-row {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            padding: 3px 0;
        }
        .pb-name {
            font-size: var(--text-xs);
            color: var(--muted);
            min-width: 100px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .pb-bar-track {
            flex: 1;
            height: 6px;
            background: var(--surface-secondary, #f5f5f0);
            border-radius: 3px;
            overflow: hidden;
        }
        .pb-bar-fill {
            height: 100%;
            border-radius: 3px;
            background: #f59e0b;
        }
        .bar-danger { background: #ef4444; }
        .bar-warn { background: #f59e0b; }
        .pb-rate {
            font-size: var(--text-xs);
            font-weight: 600;
            min-width: 30px;
            text-align: right;
            font-family: var(--font-mono, monospace);
        }
    `],
})
export class WasteRateComponent {
    playbookKey = input<string | null>(null);
    days = input(90);

    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);
    private platformId = inject(PLATFORM_ID);

    data = signal<WasteRateData | null>(null);

    protected readonly Math = Math;

    constructor() {
        effect(() => {
            // Re-fetch when inputs change
            const pk = this.playbookKey();
            const d = this.days();
            if (isPlatformBrowser(this.platformId)) {
                this.loadData(pk, d);
            }
        });
    }

    private loadData(playbookKey: string | null, days: number): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        let url = `/v1/workspaces/${encodeURIComponent(wsId)}/analytics/waste-rate?days=${days}`;
        if (playbookKey) url += `&playbookKey=${encodeURIComponent(playbookKey)}`;

        this.http.get<{ data: WasteRateData }>(url).subscribe({
            next: (res) => this.data.set(res.data),
            error: () => this.data.set(null),
        });
    }

    formatCost(usd: number): string {
        if (usd < 0.01) return '$0.00';
        return `$${usd.toFixed(2)}`;
    }
}
