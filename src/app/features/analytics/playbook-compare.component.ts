// ============================================================================
// PLAYBOOK COMPARE COMPONENT — Side-by-side quality comparison
// ============================================================================
// Compares dimension scores and record coverage across multiple playbooks.
// Uses Chart.js radar chart for visual comparison.

import {
    Component, signal, inject, OnDestroy, DestroyRef,
    PLATFORM_ID, ElementRef, AfterViewInit, ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, takeUntil } from 'rxjs';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AnalyticsService, PlaybookComparisonData } from './analytics.service';
import { ApiService } from '../../core/services/api.service';

type ChartType = import('chart.js').Chart;

interface PlaybookOption {
    id: string;
    name: string;
    selected: boolean;
}

@Component({
    selector: 'app-playbook-compare',
    standalone: true,
    imports: [CommonModule, FormsModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="compare-page">
        <header class="compare-header">
            <div>
                <h1 class="compare-title">Playbook Comparison</h1>
                <p class="compare-subtitle">Compare quality dimensions and record coverage across playbooks</p>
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

        <!-- Playbook Selector -->
        <div class="selector-card">
            <h3 class="selector-title">Select Playbooks (2-5)</h3>
            @if (playbooksLoadError()) {
                <p class="load-error">Could not load playbooks.</p>
                <button class="retry-btn" (click)="retryLoadPlaybooks()">Retry</button>
            } @else if (playbooksLoading()) {
                <p class="selector-hint">Loading playbooks...</p>
            } @else if (playbooks().length === 0) {
                <p class="selector-hint">No active playbooks found in this workspace.</p>
            } @else {
                <div class="playbook-chips">
                    @for (pb of playbooks(); track pb.id) {
                        <label class="playbook-chip" [class.selected]="pb.selected">
                            <input type="checkbox" [checked]="pb.selected" (change)="togglePlaybook(pb.id)">
                            <span>{{ pb.name }}</span>
                        </label>
                    }
                </div>
                @if (selectedCount() >= 2) {
                    <button class="compare-btn" [disabled]="isLoading()" (click)="loadComparison()">
                        {{ isLoading() ? 'Loading...' : 'Compare' }}
                    </button>
                } @else {
                    <p class="selector-hint">Select at least 2 playbooks to compare</p>
                }
            }
            @if (comparisonError()) {
                <p class="load-error" style="margin-top: 0.75rem">Comparison failed. Please try again.</p>
            }
        </div>

        @if (comparisonData()) {
            <!-- Radar Chart -->
            <div class="chart-card">
                <h3 class="chart-title">Dimension Scores</h3>
                <div class="chart-container">
                    <canvas id="radarChart"></canvas>
                </div>
            </div>

            <!-- Record Coverage Comparison -->
            <div class="table-card">
                <h3 class="table-title">Record Coverage</h3>
                <div class="table-scroll">
                    <table class="compare-table">
                        <thead>
                            <tr>
                                <th>Playbook</th>
                                <th class="num-col">Match Rate</th>
                                <th class="num-col">Translations</th>
                                <th class="num-col">Record Matches</th>
                            </tr>
                        </thead>
                        <tbody>
                            @for (entry of comparisonEntries(); track entry.key) {
                                <tr>
                                    <td>
                                        <span class="pb-dot" [style.background]="entry.color"></span>
                                        {{ entry.name }}
                                    </td>
                                    <td class="num-col">{{ entry.coverage.rate }}%</td>
                                    <td class="num-col">{{ entry.coverage.totalTranslations | number }}</td>
                                    <td class="num-col">{{ entry.coverage.recordMatches | number }}</td>
                                </tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Dimension Detail Table -->
            <div class="table-card">
                <h3 class="table-title">Dimension Breakdown</h3>
                <div class="table-scroll">
                    <table class="compare-table">
                        <thead>
                            <tr>
                                <th>Dimension</th>
                                @for (entry of comparisonEntries(); track entry.key) {
                                    <th class="num-col">
                                        <span class="pb-dot" [style.background]="entry.color"></span>
                                        {{ entry.name }}
                                    </th>
                                }
                            </tr>
                        </thead>
                        <tbody>
                            @for (dim of allDimensions(); track dim) {
                                <tr>
                                    <td>{{ formatDimension(dim) }}</td>
                                    @for (entry of comparisonEntries(); track entry.key) {
                                        <td class="num-col" [class]="scoreClass(getDimScore(entry.key, dim))">
                                            {{ getDimScore(entry.key, dim) ?? '--' }}
                                        </td>
                                    }
                                </tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        }
    </div>
    `,
    styles: [`
        .compare-page { max-width: 1200px; margin: 0 auto; padding: 2rem; }
        .compare-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 2rem; gap: 1rem; flex-wrap: wrap; }
        .compare-title { font-size: 1.5rem; font-weight: 700; color: var(--charcoal); margin: 0; }
        .compare-subtitle { font-size: 0.875rem; color: var(--muted); margin: 0.25rem 0 0; }
        .header-controls { display: flex; gap: 0.75rem; }
        .period-select, .back-btn {
            padding: 0.5rem 0.75rem; border: 1px solid var(--border-subtle); border-radius: 8px;
            background: var(--white); font-size: 0.875rem; color: var(--charcoal); cursor: pointer;
        }
        .back-btn:hover { border-color: var(--copper); color: var(--copper); }

        .selector-card, .chart-card, .table-card {
            background: var(--white); border: 1px solid var(--border-subtle);
            border-radius: 12px; padding: 1.25rem; margin-bottom: 1.5rem;
        }
        .selector-title, .chart-title, .table-title {
            font-size: 0.875rem; font-weight: 600; color: var(--charcoal); margin: 0 0 1rem;
        }
        .playbook-chips { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
        .playbook-chip {
            display: inline-flex; align-items: center; gap: 0.375rem;
            padding: 0.375rem 0.75rem; border: 1px solid var(--border-subtle); border-radius: 8px;
            font-size: 0.8125rem; cursor: pointer; transition: border-color 0.15s, background 0.15s;
        }
        .playbook-chip input { display: none; }
        .playbook-chip.selected { border-color: var(--copper); background: rgba(184, 115, 51, 0.06); color: var(--copper-text); }
        .playbook-chip:hover { border-color: var(--copper-light); }
        .compare-btn {
            padding: 0.5rem 1.25rem; border: none; border-radius: 8px;
            background: var(--copper); color: var(--white); font-size: 0.875rem; font-weight: 500;
            cursor: pointer; transition: opacity 0.15s;
        }
        .compare-btn:hover { opacity: 0.9; }
        .compare-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .selector-hint { font-size: 0.8125rem; color: var(--muted); margin: 0; }
        .load-error { font-size: 0.8125rem; color: var(--status-error, #C45B47); margin: 0 0 0.5rem; }
        .retry-btn {
            padding: 0.375rem 0.875rem; border: 1px solid var(--border-subtle); border-radius: 6px;
            background: var(--white); font-size: 0.8125rem; color: var(--charcoal); cursor: pointer;
            transition: border-color 0.15s;
        }
        .retry-btn:hover { border-color: var(--copper); color: var(--copper); }

        .chart-container { position: relative; height: 400px; }
        .chart-container canvas { width: 100% !important; height: 100% !important; }

        .table-scroll { overflow-x: auto; }
        .compare-table { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
        .compare-table th {
            text-align: left; padding: 0.625rem 0.75rem; font-weight: 600; font-size: 0.6875rem;
            text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); border-bottom: 1px solid var(--border-subtle);
        }
        .compare-table td { padding: 0.625rem 0.75rem; border-bottom: 1px solid var(--border-subtle); color: var(--charcoal); }
        .compare-table tr:last-child td { border-bottom: none; }
        .num-col { text-align: right; font-variant-numeric: tabular-nums; }
        .pb-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 0.375rem; vertical-align: middle; }
        .score-high { color: var(--status-success, #5E8C6A); }
        .score-medium { color: var(--copper); }
        .score-low { color: var(--status-error, #C45B47); }
    `],
})
export class PlaybookCompareComponent implements AfterViewInit, OnDestroy {
    private analyticsService = inject(AnalyticsService);
    private apiService = inject(ApiService);
    private platformId = inject(PLATFORM_ID);
    private elementRef = inject(ElementRef);
    private destroyRef = inject(DestroyRef);

    playbooks = signal<PlaybookOption[]>([]);
    selectedDays = signal(30);
    isLoading = signal(false);
    playbooksLoading = signal(true);
    playbooksLoadError = signal(false);
    comparisonError = signal(false);
    comparisonData = signal<Record<string, PlaybookComparisonData> | null>(null);

    private radarChart: ChartType | null = null;
    private chartReady = false;
    private readonly fetchCancel$ = new Subject<void>();
    private readonly comparisonCancel$ = new Subject<void>();

    private readonly COLORS = ['#B87333', '#5E8C6A', '#6B8DD6', '#C45B47', '#94A3B8', '#D4A017', '#9B59B6', '#E67E22', '#1ABC9C', '#E74C3C'];

    selectedCount = signal(0);

    constructor() {
        this.fetchPlaybooks();
    }

    private fetchPlaybooks(): void {
        this.fetchCancel$.next();
        this.playbooksLoading.set(true);
        this.playbooksLoadError.set(false);
        this.apiService.get<Array<{ id: string; name: string }>>('/playbooks').pipe(
            takeUntil(this.fetchCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (pbs) => {
                this.playbooks.set(pbs.map(pb => ({ ...pb, selected: false })));
                this.playbooksLoading.set(false);
            },
            error: (err) => {
                console.error('[PlaybookCompare] Failed to load playbooks:', err.message);
                this.playbooksLoadError.set(true);
                this.playbooksLoading.set(false);
            },
        });
    }

    retryLoadPlaybooks(): void {
        this.fetchPlaybooks();
    }

    ngAfterViewInit(): void { this.chartReady = true; }
    ngOnDestroy(): void {
        this.radarChart?.destroy();
        this.fetchCancel$.complete();
        this.comparisonCancel$.complete();
    }

    togglePlaybook(id: string): void {
        const pbs = this.playbooks().map(pb => pb.id === id ? { ...pb, selected: !pb.selected } : pb);
        this.playbooks.set(pbs);
        this.selectedCount.set(pbs.filter(p => p.selected).length);
    }

    onPeriodChange(days: string | number): void {
        this.selectedDays.set(Number(days));
        if (this.comparisonData()) this.loadComparison();
    }


    comparisonEntries = () => {
        const data = this.comparisonData();
        if (!data) return [];
        return Object.entries(data).map(([key, value], i) => ({
            key,
            name: this.playbooks().find(p => p.id === key)?.name ?? key,
            color: this.COLORS[i % this.COLORS.length],
            dimensions: value.dimensions,
            coverage: value.recordCoverage,
        }));
    };

    allDimensions = () => {
        const data = this.comparisonData();
        if (!data) return [];
        const dims = new Set<string>();
        for (const value of Object.values(data)) {
            for (const d of value.dimensions) dims.add(d.dimension);
        }
        return [...dims].sort();
    };

    getDimScore(key: string, dim: string): number | null {
        const data = this.comparisonData();
        if (!data?.[key]) return null;
        return data[key].dimensions.find(d => d.dimension === dim)?.avgScore ?? null;
    }

    scoreClass(score: number | null): string {
        if (score == null) return '';
        if (score >= 80) return 'score-high';
        if (score >= 60) return 'score-medium';
        return 'score-low';
    }

    formatDimension(key: string): string {
        return key.replace(/([A-Z])/g, ' $1').replace(/^\w/, c => c.toUpperCase()).trim();
    }

    loadComparison(): void {
        const keys = this.playbooks().filter(p => p.selected).map(p => p.id);
        if (keys.length < 2) return;

        this.comparisonCancel$.next();
        this.isLoading.set(true);
        this.comparisonError.set(false);
        this.analyticsService.comparePlaybooks(keys, this.selectedDays()).pipe(
            takeUntil(this.comparisonCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (data) => {
                this.comparisonData.set(data);
                this.isLoading.set(false);
                this.renderRadarChart();
            },
            error: (err) => {
                console.error('[PlaybookCompare] Comparison failed:', err.message);
                this.comparisonError.set(true);
                this.isLoading.set(false);
            },
        });
    }

    private async renderRadarChart(): Promise<void> {
        if (!isPlatformBrowser(this.platformId) || !this.chartReady) return;

        const canvas = this.elementRef.nativeElement.querySelector('#radarChart') as HTMLCanvasElement | null;
        if (!canvas) return;

        const { Chart, RadarController, RadialLinearScale, LineElement, PointElement, Filler, Tooltip, Legend } = await import('chart.js');
        Chart.register(RadarController, RadialLinearScale, LineElement, PointElement, Filler, Tooltip, Legend);

        this.radarChart?.destroy();

        const entries = this.comparisonEntries();
        const dims = this.allDimensions();

        this.radarChart = new Chart(canvas, {
            type: 'radar',
            data: {
                labels: dims.map(d => this.formatDimension(d)),
                datasets: entries.map((entry, i) => ({
                    label: entry.name,
                    data: dims.map(dim => this.getDimScore(entry.key, dim) ?? 0),
                    borderColor: this.COLORS[i % this.COLORS.length],
                    backgroundColor: this.COLORS[i % this.COLORS.length] + '20',
                    pointRadius: 3,
                    pointHoverRadius: 5,
                })),
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    r: {
                        min: 0,
                        max: 100,
                        ticks: { stepSize: 20, font: { size: 10 } },
                        pointLabels: { font: { size: 11 } },
                    },
                },
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { padding: 16, usePointStyle: true, pointStyle: 'circle', font: { size: 12 } },
                    },
                    tooltip: { backgroundColor: '#1A1512', cornerRadius: 8, padding: 10 },
                },
            },
        });
    }
}
