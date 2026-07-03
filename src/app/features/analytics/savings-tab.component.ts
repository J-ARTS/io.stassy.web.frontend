// ============================================================================
// SAVINGS TAB COMPONENT — Cost savings analytics dashboard
// ============================================================================
// Displays AI vs. agency cost comparison, savings KPIs, trend chart,
// and per-playbook breakdown table.

import {
    Component, signal, inject, OnInit, OnDestroy, DestroyRef,
    PLATFORM_ID, ElementRef, AfterViewInit, ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { AnalyticsService } from './analytics.service';
import type { SavingsSummary, PlaybookSavings, SavingsTrendPoint } from './analytics.models';

type ChartType = import('chart.js').Chart;

@Component({
    selector: 'app-savings-tab',
    standalone: true,
    imports: [CommonModule, FormsModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="savings-page">
        <header class="page-header">
            <div>
                <h1 class="page-title">Cost Savings</h1>
                <p class="page-subtitle">AI translation cost vs. agency equivalent — track your ROI</p>
            </div>
            <div class="header-controls">
                <select class="period-select" [ngModel]="selectedDays()" (ngModelChange)="onPeriodChange($event)">
                    <option [value]="7">7 days</option>
                    <option [value]="14">14 days</option>
                    <option [value]="30">30 days</option>
                    <option [value]="60">60 days</option>
                    <option [value]="90">90 days</option>
                </select>
            </div>
        </header>

        @if (isLoading()) {
            <div class="loading-state">
                <div class="loading-spinner"></div>
                <p>Loading savings data...</p>
            </div>
        } @else if (hasError()) {
            <div class="empty-state">
                <p>Failed to load savings data.</p>
                <button class="retry-btn" (click)="loadData()">Retry</button>
            </div>
        } @else if (!summary()) {
            <div class="empty-state">
                <p>No savings data available for this period.</p>
            </div>
        } @else {
            <!-- KPI Cards -->
            <div class="kpi-grid">
                <div class="kpi-card kpi-highlight">
                    <div class="kpi-label">Total Savings</div>
                    <div class="kpi-value">&euro;{{ summary()!.savingsEur | number:'1.2-2' }}</div>
                    @if (summary()!.matchedDomain) {
                        <div class="kpi-hint">{{ summary()!.domainLabel }} domain</div>
                    }
                </div>
                <div class="kpi-card">
                    <div class="kpi-label">Savings %</div>
                    <div class="kpi-value">{{ summary()!.savingsPercent | number:'1.1-1' }}%</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-label">AI Cost</div>
                    <div class="kpi-value">\${{ summary()!.aiCostUsd | number:'1.2-2' }}</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-label">Agency Equivalent</div>
                    <div class="kpi-value">&euro;{{ summary()!.agencyCostEur | number:'1.2-2' }}</div>
                    <div class="kpi-hint">{{ summary()!.totalWords | number }} words</div>
                </div>
            </div>

            <!-- Trend Chart -->
            @if (trend().length > 0) {
                <div class="chart-card">
                    <h3 class="chart-title">Daily Savings Trend</h3>
                    <div class="chart-container">
                        <canvas id="savingsTrendChart"></canvas>
                    </div>
                </div>
            }

            <!-- Per-Playbook Table -->
            @if (byPlaybook().length > 0) {
                <div class="table-card">
                    <h3 class="table-title">Per-Playbook Breakdown</h3>
                    <div class="table-scroll">
                        <table class="savings-table">
                            <thead>
                                <tr>
                                    <th>Playbook</th>
                                    <th>Domain</th>
                                    <th class="num-col">Words</th>
                                    <th class="num-col">AI Cost</th>
                                    <th class="num-col">Agency Cost</th>
                                    <th class="num-col">Savings</th>
                                    <th class="num-col">Savings %</th>
                                </tr>
                            </thead>
                            <tbody>
                                @for (row of byPlaybook(); track row.playbookKey) {
                                    <tr>
                                        <td class="playbook-cell">{{ row.playbookName }}</td>
                                        <td><span class="domain-badge">{{ row.domain }}</span></td>
                                        <td class="num-col">{{ row.words | number }}</td>
                                        <td class="num-col cost-cell">\${{ row.aiCostUsd | number:'1.2-2' }}</td>
                                        <td class="num-col">&euro;{{ row.agencyCostEur | number:'1.2-2' }}</td>
                                        <td class="num-col savings-cell">&euro;{{ row.savingsEur | number:'1.2-2' }}</td>
                                        <td class="num-col" [class]="savingsClass(row.savingsPercent)">
                                            {{ row.savingsPercent | number:'1.1-1' }}%
                                        </td>
                                    </tr>
                                }
                            </tbody>
                        </table>
                    </div>
                </div>
            }
        }
    </div>
    `,
    styles: [`
        .savings-page { max-width: 1200px; margin: 0 auto; padding: 2rem; }
        .page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 2rem; gap: 1rem; flex-wrap: wrap; }
        .page-title { font-size: 1.5rem; font-weight: 700; color: var(--charcoal); margin: 0; }
        .page-subtitle { font-size: 0.875rem; color: var(--muted); margin: 0.25rem 0 0; }
        .header-controls { display: flex; gap: 0.75rem; }
        .period-select {
            padding: 0.5rem 0.75rem; border: 1px solid var(--border-subtle); border-radius: 8px;
            background: var(--white); font-size: 0.875rem; color: var(--charcoal); cursor: pointer;
        }

        .loading-state, .empty-state {
            display: flex; flex-direction: column; align-items: center; justify-content: center;
            min-height: 300px; color: var(--muted); text-align: center;
        }
        .loading-spinner {
            width: 32px; height: 32px; border: 3px solid var(--border-subtle); border-top-color: var(--copper);
            border-radius: 50%; animation: spin 0.8s linear infinite; margin-bottom: 1rem;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        .retry-btn {
            margin-top: 0.75rem; padding: 0.375rem 0.875rem; border: 1px solid var(--border-subtle); border-radius: 6px;
            background: var(--white); font-size: 0.8125rem; color: var(--charcoal); cursor: pointer;
        }
        .retry-btn:hover { border-color: var(--copper); color: var(--copper); }

        /* KPI Grid */
        .kpi-grid {
            display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 1rem; margin-bottom: 1.5rem;
        }
        .kpi-card {
            background: var(--white); border: 1px solid var(--border-subtle);
            border-radius: 12px; padding: 1.25rem;
        }
        .kpi-highlight { border-color: var(--copper); background: rgba(184, 115, 51, 0.04); }
        .kpi-label { font-size: 0.6875rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); font-weight: 600; margin-bottom: 0.375rem; }
        .kpi-value { font-size: 1.75rem; font-weight: 700; color: var(--charcoal); font-variant-numeric: tabular-nums; }
        .kpi-highlight .kpi-value { color: var(--copper); }
        .kpi-hint { font-size: 0.75rem; color: var(--muted); margin-top: 0.25rem; }

        /* Chart */
        .chart-card, .table-card {
            background: var(--white); border: 1px solid var(--border-subtle);
            border-radius: 12px; padding: 1.25rem; margin-bottom: 1.5rem;
        }
        .chart-title, .table-title {
            font-size: 0.875rem; font-weight: 600; color: var(--charcoal); margin: 0 0 1rem;
        }
        .chart-container { position: relative; height: 320px; }
        .chart-container canvas { width: 100% !important; height: 100% !important; }

        /* Table */
        .table-scroll { overflow-x: auto; }
        .savings-table { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
        .savings-table th {
            text-align: left; padding: 0.625rem 0.75rem; font-weight: 600; font-size: 0.6875rem;
            text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); border-bottom: 1px solid var(--border-subtle);
        }
        .savings-table td { padding: 0.625rem 0.75rem; border-bottom: 1px solid var(--border-subtle); color: var(--charcoal); }
        .savings-table tr:last-child td { border-bottom: none; }
        .num-col { text-align: right; font-variant-numeric: tabular-nums; }
        .playbook-cell { font-weight: 500; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .cost-cell { color: var(--muted); }
        .savings-cell { color: var(--status-success, #5E8C6A); font-weight: 600; }
        .domain-badge {
            display: inline-block; padding: 0.125rem 0.5rem; border-radius: 4px;
            font-size: 0.6875rem; font-weight: 500; background: rgba(184, 115, 51, 0.08); color: var(--copper);
        }
        .savings-high { color: var(--status-success, #5E8C6A); font-weight: 600; }
        .savings-medium { color: var(--copper); font-weight: 500; }
        .savings-low { color: var(--muted); }

        @media (max-width: 700px) {
            .savings-page { padding: 1rem; }
            .kpi-grid { grid-template-columns: 1fr 1fr; }
        }
    `],
})
export class SavingsTabComponent implements OnInit, AfterViewInit, OnDestroy {
    private analyticsService = inject(AnalyticsService);
    private platformId = inject(PLATFORM_ID);
    private elementRef = inject(ElementRef);
    private destroyRef = inject(DestroyRef);

    selectedDays = signal(30);
    isLoading = signal(false);
    hasError = signal(false);
    summary = signal<SavingsSummary | null>(null);
    byPlaybook = signal<PlaybookSavings[]>([]);
    trend = signal<SavingsTrendPoint[]>([]);

    private trendChart: ChartType | null = null;
    private chartReady = false;

    ngOnInit(): void { this.loadData(); }
    ngAfterViewInit(): void { this.chartReady = true; }
    ngOnDestroy(): void { this.trendChart?.destroy(); }

    onPeriodChange(days: string | number): void {
        this.selectedDays.set(Number(days));
        this.loadData();
    }

    savingsClass(percent: number): string {
        if (percent >= 70) return 'savings-high';
        if (percent >= 40) return 'savings-medium';
        return 'savings-low';
    }

    loadData(): void {
        this.isLoading.set(true);
        this.hasError.set(false);
        const days = this.selectedDays();

        forkJoin({
            summary: this.analyticsService.getSavingsSummary(days),
            byPlaybook: this.analyticsService.getSavingsByPlaybook(days),
            trend: this.analyticsService.getSavingsTrend(days),
        }).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (result) => {
                this.summary.set(result.summary);
                this.byPlaybook.set(result.byPlaybook);
                this.trend.set(result.trend);
                this.isLoading.set(false);
                this.renderTrendChart();
            },
            error: (err) => {
                console.error('[SavingsTab] Failed to load savings data:', err.message);
                this.hasError.set(true);
                this.isLoading.set(false);
            },
        });
    }

    private async renderTrendChart(): Promise<void> {
        if (!isPlatformBrowser(this.platformId) || !this.chartReady) return;

        const canvas = this.elementRef.nativeElement.querySelector('#savingsTrendChart') as HTMLCanvasElement | null;
        if (!canvas) return;

        const {
            Chart, LineController, LineElement, PointElement, Filler,
            CategoryScale, LinearScale, Tooltip, Legend,
        } = await import('chart.js');
        Chart.register(LineController, LineElement, PointElement, Filler, CategoryScale, LinearScale, Tooltip, Legend);

        this.trendChart?.destroy();

        const points = this.trend();
        const labels = points.map(p => p.date);

        this.trendChart = new Chart(canvas, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Agency Equivalent (EUR)',
                        data: points.map(p => p.agencyCostEur),
                        borderColor: '#94A3B8',
                        backgroundColor: 'rgba(148, 163, 184, 0.08)',
                        fill: '+1',
                        tension: 0.3,
                        pointRadius: 2,
                        pointHoverRadius: 5,
                    },
                    {
                        label: 'AI Cost (USD)',
                        data: points.map(p => p.aiCostUsd),
                        borderColor: '#B87333',
                        backgroundColor: 'rgba(184, 115, 51, 0.08)',
                        fill: false,
                        tension: 0.3,
                        pointRadius: 2,
                        pointHoverRadius: 5,
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { font: { size: 10 }, maxTicksLimit: 15 },
                    },
                    y: {
                        beginAtZero: true,
                        ticks: { font: { size: 10 } },
                        grid: { color: 'rgba(0,0,0,0.04)' },
                    },
                },
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { padding: 16, usePointStyle: true, pointStyle: 'circle', font: { size: 12 } },
                    },
                    tooltip: {
                        backgroundColor: '#1A1512',
                        cornerRadius: 8,
                        padding: 10,
                        callbacks: {
                            afterBody: (items) => {
                                if (items.length >= 2) {
                                    const agency = Number(items[0]?.parsed?.y ?? 0);
                                    const ai = Number(items[1]?.parsed?.y ?? 0);
                                    const savings = agency - ai;
                                    return `Savings: ${savings >= 0 ? '+' : ''}${savings.toFixed(2)}`;
                                }
                                return '';
                            },
                        },
                    },
                },
            },
        });
    }
}
