// ============================================================================
// RECORD ANALYTICS COMPONENT — Translation Memory Analytics Dashboard
// ============================================================================
// Displays workspace-wide TM health, growth, utilization, and language coverage.
// Uses Chart.js for visualizations with STASSY Copper-Theming.

import {
    Component, signal, inject, OnInit, OnDestroy, DestroyRef,
    PLATFORM_ID, ElementRef, AfterViewInit, ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RecordAnalyticsService } from './record-analytics.service';
import { ApiService } from '../../../core/services/api.service';
import type {
    RecordAnalyticsSummary,
    GrowthDataPoint,
    OriginBreakdownItem,
    LanguageCoverageItem,
} from './record-analytics.models';

type ChartType = import('chart.js').Chart;

@Component({
    selector: 'app-record-analytics',
    standalone: true,
    imports: [CommonModule, FormsModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './record-analytics.component.html',
    styleUrl: './record-analytics.component.css',
})
export class RecordAnalyticsComponent implements OnInit, OnDestroy, AfterViewInit {
    private service = inject(RecordAnalyticsService);
    private api = inject(ApiService);
    private router = inject(Router);
    private platformId = inject(PLATFORM_ID);
    private elementRef = inject(ElementRef);
    private destroyRef = inject(DestroyRef);

    // ── State ──
    selectedDays = signal(30);
    isLoading = signal(false);

    summary = signal<RecordAnalyticsSummary | null>(null);
    growth = signal<GrowthDataPoint[]>([]);
    originBreakdown = signal<OriginBreakdownItem[]>([]);
    languageCoverage = signal<LanguageCoverageItem[]>([]);

    // ── Charts ──
    private healthChart: ChartType | null = null;
    private growthChart: ChartType | null = null;
    private originChart: ChartType | null = null;
    private chartReady = false;

    ngOnInit(): void {
        this.loadData();
    }

    ngAfterViewInit(): void {
        this.chartReady = true;
    }

    ngOnDestroy(): void {
        this.healthChart?.destroy();
        this.growthChart?.destroy();
        this.originChart?.destroy();
    }

    onPeriodChange(days: string | number): void {
        this.selectedDays.set(Number(days));
        this.loadData();
    }

    navigateToRecords(): void {
        this.router.navigate(['/records']);
    }

    // ── Health tier helpers ──

    tierCount(tier: string): number {
        return this.summary()?.healthDistribution.find(h => h.tier === tier)?.count ?? 0;
    }

    tierPercent(tier: string): number {
        const total = this.summary()?.totalActive ?? 0;
        if (total === 0) return 0;
        return Math.round((this.tierCount(tier) / total) * 100);
    }

    // ── Data Loading ──

    private loadData(): void {
        const days = this.selectedDays();
        this.isLoading.set(true);

        let loaded = 0;
        const checkDone = () => { if (++loaded >= 4) this.isLoading.set(false); };

        this.service.getSummary(days).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (s) => { this.summary.set(s); this.renderHealthChart(); checkDone(); },
            error: () => checkDone(),
        });

        this.service.getGrowth(days).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (g) => { this.growth.set(g); this.renderGrowthChart(); checkDone(); },
            error: () => checkDone(),
        });

        this.service.getOriginBreakdown().pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (o) => { this.originBreakdown.set(o); this.renderOriginChart(); checkDone(); },
            error: () => checkDone(),
        });

        this.service.getLanguageCoverage().pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (c) => { this.languageCoverage.set(c); checkDone(); },
            error: () => checkDone(),
        });
    }

    // ── Export ──

    exportSummary(): void {
        this.api.getBlob('/analytics/export/records-summary').pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (blob) => {
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'records-summary.csv';
                a.click();
                URL.revokeObjectURL(url);
            },
            error: (err) => console.error('[RecordAnalytics] Export failed:', err),
        });
    }

    // ── Chart Rendering ──

    private async renderHealthChart(): Promise<void> {
        if (!isPlatformBrowser(this.platformId) || !this.chartReady) return;

        const canvas = this.elementRef.nativeElement.querySelector('#healthChart') as HTMLCanvasElement | null;
        if (!canvas) return;

        const { Chart, DoughnutController, ArcElement, Tooltip, Legend } = await import('chart.js');
        Chart.register(DoughnutController, ArcElement, Tooltip, Legend);

        this.healthChart?.destroy();

        const dist = this.summary()?.healthDistribution ?? [];
        const tierColors: Record<string, string> = {
            gold: '#D4A017',
            silver: '#94A3B8',
            bronze: '#CD7F32',
            stale: '#F59E0B',
            unclassified: '#E2E8F0',
        };
        const order = ['gold', 'silver', 'bronze', 'stale', 'unclassified'];
        const sorted = order.map(t => dist.find(d => d.tier === t)).filter(Boolean) as typeof dist;

        this.healthChart = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: sorted.map(d => d.tier.charAt(0).toUpperCase() + d.tier.slice(1)),
                datasets: [{
                    data: sorted.map(d => d.count),
                    backgroundColor: sorted.map(d => tierColors[d.tier] ?? '#E2E8F0'),
                    borderWidth: 0,
                    hoverOffset: 4,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '65%',
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { padding: 16, usePointStyle: true, pointStyle: 'circle', font: { size: 12 } },
                    },
                    tooltip: {
                        backgroundColor: '#1A1512',
                        cornerRadius: 8,
                        padding: 10,
                    },
                },
            },
        });
    }

    private async renderGrowthChart(): Promise<void> {
        if (!isPlatformBrowser(this.platformId) || !this.chartReady) return;

        const canvas = this.elementRef.nativeElement.querySelector('#growthChart') as HTMLCanvasElement | null;
        if (!canvas) return;

        const { Chart, LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend, Filler } = await import('chart.js');
        Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend, Filler);

        this.growthChart?.destroy();

        const data = this.growth();
        const dates = [...new Set(data.map(d => d.date))].sort();
        const origins = ['CURATED', 'LEARNED', 'AUTO'];
        const originColors: Record<string, { border: string; bg: string }> = {
            CURATED: { border: '#B87333', bg: 'rgba(184, 115, 51, 0.15)' },
            LEARNED: { border: '#5E8C6A', bg: 'rgba(94, 140, 106, 0.15)' },
            AUTO: { border: '#94A3B8', bg: 'rgba(148, 163, 184, 0.15)' },
        };

        this.growthChart = new Chart(canvas, {
            type: 'line',
            data: {
                labels: dates.map(d => d.substring(5)),
                datasets: origins.map(origin => ({
                    label: origin.charAt(0) + origin.slice(1).toLowerCase(),
                    data: dates.map(date => {
                        const point = data.find(d => d.date === date && d.origin === origin);
                        return point?.count ?? 0;
                    }),
                    borderColor: originColors[origin]?.border ?? '#94A3B8',
                    backgroundColor: originColors[origin]?.bg ?? 'rgba(148, 163, 184, 0.15)',
                    fill: true,
                    tension: 0.3,
                    pointRadius: 2,
                    pointHoverRadius: 4,
                })),
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.04)' } },
                    x: { grid: { display: false } },
                },
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { padding: 16, usePointStyle: true, pointStyle: 'circle', font: { size: 12 } },
                    },
                    tooltip: {
                        backgroundColor: '#1A1512',
                        titleColor: '#fff',
                        bodyColor: '#fff',
                        cornerRadius: 8,
                        padding: 10,
                    },
                },
            },
        });
    }

    private async renderOriginChart(): Promise<void> {
        if (!isPlatformBrowser(this.platformId) || !this.chartReady) return;

        const canvas = this.elementRef.nativeElement.querySelector('#originChart') as HTMLCanvasElement | null;
        if (!canvas) return;

        const { Chart, BarController, BarElement, LinearScale, CategoryScale, Tooltip } = await import('chart.js');
        Chart.register(BarController, BarElement, LinearScale, CategoryScale, Tooltip);

        this.originChart?.destroy();

        const data = this.originBreakdown();
        const originColors: Record<string, string> = {
            CURATED: '#B87333',
            LEARNED: '#5E8C6A',
            AUTO: '#94A3B8',
        };

        this.originChart = new Chart(canvas, {
            type: 'bar',
            data: {
                labels: data.map(d => d.origin.charAt(0) + d.origin.slice(1).toLowerCase()),
                datasets: [{
                    label: 'Records',
                    data: data.map(d => d.count),
                    backgroundColor: data.map(d => originColors[d.origin] ?? '#94A3B8'),
                    borderRadius: 6,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                indexAxis: 'y',
                scales: {
                    x: { grid: { color: 'rgba(0,0,0,0.04)' } },
                    y: { grid: { display: false } },
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: '#1A1512',
                        cornerRadius: 8,
                        padding: 10,
                    },
                },
            },
        });
    }
}
