// ============================================================================
// PLAYBOOK TREND COMPONENT — Per-dimension quality trend over time
// ============================================================================
// Multi-line chart showing weekly dimension score trends for a selected
// playbook, with optional language pair filtering.

import {
    Component, signal, inject, OnDestroy, DestroyRef,
    PLATFORM_ID, ElementRef, AfterViewInit, ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, takeUntil } from 'rxjs';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AnalyticsService } from './analytics.service';
import { ApiService } from '../../core/services/api.service';
import type { DimensionTrendPoint } from './analytics.models';

type ChartType = import('chart.js').Chart;

interface PlaybookOption {
    id: string;
    name: string;
}

interface LangPair {
    sourceLang: string;
    targetLang: string;
}

@Component({
    selector: 'app-playbook-trend',
    standalone: true,
    imports: [CommonModule, FormsModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="trend-page">
        <header class="page-header">
            <div>
                <h1 class="page-title">Playbook Dimension Trend</h1>
                <p class="page-subtitle">Weekly quality dimension scores over time per playbook</p>
            </div>
            <div class="header-controls">
                <select class="playbook-select" [ngModel]="selectedPlaybookKey()" (ngModelChange)="onPlaybookChange($event)">
                    <option value="">Select Playbook</option>
                    @for (pb of playbooks(); track pb.id) {
                        <option [value]="pb.id">{{ pb.name }}</option>
                    }
                </select>
                <select class="period-select" [ngModel]="selectedDays()" (ngModelChange)="onPeriodChange($event)">
                    <option [value]="30">30 days</option>
                    <option [value]="60">60 days</option>
                    <option [value]="90">90 days</option>
                </select>
                @if (langPairs().length > 1) {
                    <select class="lang-pair-select" [ngModel]="selectedLangPair()" (ngModelChange)="onLangPairChange($event)">
                        <option value="">All language pairs</option>
                        @for (pair of langPairs(); track pair.sourceLang + pair.targetLang) {
                            <option [value]="pair.sourceLang + '-' + pair.targetLang">
                                {{ pair.sourceLang }} / {{ pair.targetLang }}
                            </option>
                        }
                    </select>
                }
            </div>
        </header>

        @if (!selectedPlaybookKey()) {
            <div class="empty-state">
                <div class="empty-icon">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
                    </svg>
                </div>
                <h2>Select a Playbook</h2>
                <p>Choose a playbook to view dimension score trends over time.</p>
            </div>
        } @else if (playbooksLoadError()) {
            <div class="empty-state">
                <p>Could not load playbooks.</p>
                <button class="retry-btn" (click)="retryLoadPlaybooks()">Retry</button>
            </div>
        } @else if (isLoading()) {
            <div class="loading-state">
                <div class="loading-spinner"></div>
                <p>Loading dimension trends...</p>
            </div>
        } @else if (hasError()) {
            <div class="empty-state">
                <p>Failed to load trend data.</p>
                <button class="retry-btn" (click)="loadTrend()">Retry</button>
            </div>
        } @else if (trendData().length === 0) {
            <div class="empty-state">
                <p>No dimension trend data available for this playbook and period.</p>
            </div>
        } @else {
            <div class="chart-card">
                <h3 class="chart-title">Dimension Scores by Week</h3>
                <div class="chart-container">
                    <canvas id="dimensionTrendChart"></canvas>
                </div>
                <!-- Legend supplement: sample sizes -->
                <div class="sample-info">
                    @for (dim of dimensionNames(); track dim) {
                        <span class="dim-tag">
                            <span class="dim-dot" [style.background]="dimensionColor(dim)"></span>
                            {{ formatDimension(dim) }}
                        </span>
                    }
                </div>
            </div>
        }
    </div>
    `,
    styles: [`
        .trend-page { max-width: 1200px; margin: 0 auto; padding: 2rem; }
        .page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 2rem; gap: 1rem; flex-wrap: wrap; }
        .page-title { font-size: 1.5rem; font-weight: 700; color: var(--charcoal); margin: 0; }
        .page-subtitle { font-size: 0.875rem; color: var(--muted); margin: 0.25rem 0 0; }
        .header-controls { display: flex; gap: 0.75rem; flex-wrap: wrap; }
        .playbook-select, .period-select, .lang-pair-select {
            padding: 0.5rem 0.75rem; border: 1px solid var(--border-subtle); border-radius: 8px;
            background: var(--white); font-size: 0.875rem; color: var(--charcoal); cursor: pointer;
        }

        .loading-state, .empty-state {
            display: flex; flex-direction: column; align-items: center; justify-content: center;
            min-height: 300px; color: var(--muted); text-align: center;
        }
        .empty-icon { margin-bottom: 1rem; opacity: 0.4; }
        .empty-state h2 { font-size: 1.125rem; font-weight: 600; color: var(--charcoal); margin: 0 0 0.5rem; }
        .empty-state p { font-size: 0.875rem; color: var(--muted); margin: 0; }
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

        .chart-card {
            background: var(--white); border: 1px solid var(--border-subtle);
            border-radius: 12px; padding: 1.25rem; margin-bottom: 1.5rem;
        }
        .chart-title { font-size: 0.875rem; font-weight: 600; color: var(--charcoal); margin: 0 0 1rem; }
        .chart-container { position: relative; height: 400px; }
        .chart-container canvas { width: 100% !important; height: 100% !important; }

        .sample-info { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1rem; padding-top: 0.75rem; border-top: 1px solid var(--border-subtle); }
        .dim-tag { display: inline-flex; align-items: center; gap: 0.375rem; font-size: 0.75rem; color: var(--muted); }
        .dim-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; }

        @media (max-width: 700px) {
            .trend-page { padding: 1rem; }
            .chart-container { height: 280px; }
        }
    `],
})
export class PlaybookTrendComponent implements AfterViewInit, OnDestroy {
    private analyticsService = inject(AnalyticsService);
    private apiService = inject(ApiService);
    private platformId = inject(PLATFORM_ID);
    private elementRef = inject(ElementRef);
    private destroyRef = inject(DestroyRef);

    playbooks = signal<PlaybookOption[]>([]);
    selectedPlaybookKey = signal('');
    selectedDays = signal(90);
    selectedLangPair = signal('');
    langPairs = signal<LangPair[]>([]);
    isLoading = signal(false);
    hasError = signal(false);
    playbooksLoadError = signal(false);
    trendData = signal<DimensionTrendPoint[]>([]);

    private trendChart: ChartType | null = null;
    private chartReady = false;
    private readonly fetchCancel$ = new Subject<void>();
    private readonly trendCancel$ = new Subject<void>();

    private readonly COLORS = ['#B87333', '#5E8C6A', '#6B8DD6', '#C45B47', '#94A3B8', '#D4A017', '#9B59B6', '#E67E22', '#1ABC9C', '#E74C3C'];

    constructor() {
        this.fetchPlaybooks();
    }

    ngAfterViewInit(): void { this.chartReady = true; }
    ngOnDestroy(): void {
        this.trendChart?.destroy();
        this.fetchCancel$.complete();
        this.trendCancel$.complete();
    }

    /** Unique dimension names extracted from trend data. */
    dimensionNames(): string[] {
        const dims = new Set<string>();
        for (const pt of this.trendData()) dims.add(pt.dimension);
        return [...dims].sort();
    }

    dimensionColor(dim: string): string {
        const idx = this.dimensionNames().indexOf(dim);
        return this.COLORS[idx % this.COLORS.length];
    }

    formatDimension(key: string): string {
        return key.replace(/([A-Z])/g, ' $1').replace(/^\w/, c => c.toUpperCase()).trim();
    }

    onPlaybookChange(key: string): void {
        this.selectedPlaybookKey.set(key);
        if (key) {
            this.loadLangPairs(key);
            this.loadTrend();
        } else {
            this.trendData.set([]);
            this.langPairs.set([]);
        }
    }

    onPeriodChange(days: string | number): void {
        this.selectedDays.set(Number(days));
        if (this.selectedPlaybookKey()) this.loadTrend();
    }

    onLangPairChange(value: string): void {
        this.selectedLangPair.set(value);
        if (this.selectedPlaybookKey()) this.loadTrend();
    }

    retryLoadPlaybooks(): void { this.fetchPlaybooks(); }

    private fetchPlaybooks(): void {
        this.fetchCancel$.next();
        this.playbooksLoadError.set(false);
        this.apiService.get<Array<{ id: string; name: string }>>('/playbooks').pipe(
            takeUntil(this.fetchCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (pbs) => this.playbooks.set(pbs),
            error: (err) => {
                console.error('[PlaybookTrend] Failed to load playbooks:', err.message);
                this.playbooksLoadError.set(true);
            },
        });
    }

    private loadLangPairs(key: string): void {
        this.analyticsService.getLanguagePairs(key).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (pairs) => this.langPairs.set(pairs),
            error: () => this.langPairs.set([]),
        });
    }

    loadTrend(): void {
        const key = this.selectedPlaybookKey();
        if (!key) return;

        this.trendCancel$.next();
        this.isLoading.set(true);
        this.hasError.set(false);

        const pair = this.selectedLangPair();
        let sourceLang: string | undefined;
        let targetLang: string | undefined;
        if (pair) {
            const parts = pair.split('-');
            sourceLang = parts[0];
            targetLang = parts[1];
        }

        this.analyticsService.getDimensionTrend(key, this.selectedDays(), sourceLang, targetLang).pipe(
            takeUntil(this.trendCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (data) => {
                this.trendData.set(data);
                this.isLoading.set(false);
                this.renderChart();
            },
            error: (err) => {
                console.error('[PlaybookTrend] Failed to load dimension trend:', err.message);
                this.hasError.set(true);
                this.isLoading.set(false);
            },
        });
    }

    private async renderChart(): Promise<void> {
        if (!isPlatformBrowser(this.platformId) || !this.chartReady) return;

        const canvas = this.elementRef.nativeElement.querySelector('#dimensionTrendChart') as HTMLCanvasElement | null;
        if (!canvas) return;

        const {
            Chart, LineController, LineElement, PointElement,
            CategoryScale, LinearScale, Tooltip, Legend,
        } = await import('chart.js');
        Chart.register(LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend);

        this.trendChart?.destroy();

        const data = this.trendData();
        const dims = this.dimensionNames();

        // Extract unique weeks in order
        const weeks: string[] = [];
        const weekSet = new Set<string>();
        for (const pt of data) {
            if (!weekSet.has(pt.week)) {
                weekSet.add(pt.week);
                weeks.push(pt.week);
            }
        }

        // Build a lookup: dimension -> week -> avgScore
        const lookup = new Map<string, Map<string, number>>();
        for (const pt of data) {
            if (!lookup.has(pt.dimension)) lookup.set(pt.dimension, new Map());
            lookup.get(pt.dimension)!.set(pt.week, pt.avgScore);
        }

        const datasets = dims.map((dim, i) => {
            const dimMap = lookup.get(dim) ?? new Map<string, number>();
            return {
                label: this.formatDimension(dim),
                data: weeks.map(w => dimMap.get(w) ?? null) as (number | null)[],
                borderColor: this.COLORS[i % this.COLORS.length],
                backgroundColor: this.COLORS[i % this.COLORS.length] + '15',
                tension: 0.3,
                pointRadius: 3,
                pointHoverRadius: 6,
                spanGaps: true,
            };
        });

        this.trendChart = new Chart(canvas, {
            type: 'line',
            data: { labels: weeks, datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { font: { size: 10 } },
                    },
                    y: {
                        min: 0,
                        max: 100,
                        ticks: { stepSize: 20, font: { size: 10 } },
                        grid: { color: 'rgba(0,0,0,0.04)' },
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
