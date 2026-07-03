import { Component, signal, computed, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';

interface TrendRow {
    date: string;
    translationCount: number;
    recordMatchCount: number;
    avgOverallScore: number;
    dimensionAvgs: Record<string, number>;
    errorTypeCounts: Record<string, number>;
    totalErrors: number;
    playbookVersion: string;
}

interface DimensionItem {
    dimension: string;
    avgScore: number;
}

interface RecordCoverage {
    rate: number;
    totalTranslations: number;
    recordMatches: number;
}

interface ErrorEntry {
    errorType: string;
    count: number;
}

interface CalibrationResult {
    calibrationScore: number;
    reviewerCount: number;
    totalReviews: number;
    dimensionCalibration: Array<{ dimension: string; calibration: number; teamAvg: number; reviewerSpread: number }>;
}

@Component({
    selector: 'app-playbook-health',
    standalone: true,
    imports: [CommonModule],
    styleUrl: './playbook-health.component.css',
    template: `
        <div class="ph-dashboard">
            <div class="ph-header">
                <h2 class="ph-title">Playbook Health</h2>
                <div class="ph-controls">
                    <input class="ph-input"
                           type="text"
                           placeholder="Playbook key..."
                           [value]="playbookKey()"
                           (change)="onPlaybookChange($event)" />
                    <select class="ph-select" (change)="onDaysChange($event)">
                        <option value="7">7 days</option>
                        <option value="30" selected>30 days</option>
                        <option value="90">90 days</option>
                    </select>
                    <button class="ph-btn-refresh" (click)="refresh()">Refresh</button>
                </div>
            </div>

            @if (loading()) {
                <div class="ph-loading">
                    <div class="ph-spinner"></div>
                    <span>Loading health data...</span>
                </div>
            } @else if (hasData()) {
                <!-- Summary Cards -->
                <div class="ph-cards">
                    <div class="ph-card">
                        <span class="ph-card-label">Avg Score</span>
                        <span class="ph-card-value" [ngClass]="scoreClass(avgScore())">
                            {{ avgScore() }}
                        </span>
                    </div>
                    <div class="ph-card">
                        <span class="ph-card-label">Translations</span>
                        <span class="ph-card-value">{{ totalTranslations() }}</span>
                    </div>
                    <div class="ph-card">
                        <span class="ph-card-label">Record Match Rate</span>
                        <span class="ph-card-value" [ngClass]="coverageClass(recordCoverage()?.rate ?? 0)">
                            {{ recordCoverage()?.rate ?? 0 }}%
                        </span>
                    </div>
                    <div class="ph-card">
                        <span class="ph-card-label">Total Errors</span>
                        <span class="ph-card-value" [ngClass]="errorCountClass(totalErrors())">
                            {{ totalErrors() }}
                        </span>
                    </div>
                    @if (calibration(); as cal) {
                        <div class="ph-card">
                            <span class="ph-card-label">Team Calibration</span>
                            <span class="ph-card-value" [ngClass]="calibrationClass(cal.calibrationScore)">
                                {{ cal.calibrationScore }}%
                            </span>
                            <span class="ph-card-sub">{{ cal.reviewerCount }} reviewers · {{ cal.totalReviews }} reviews</span>
                        </div>
                    }
                </div>

                <!-- Dimension Breakdown -->
                @if (dimensions().length > 0) {
                    <div class="ph-section">
                        <h3 class="ph-section-title">Dimension Breakdown</h3>
                        <div class="ph-bar-chart">
                            @for (dim of dimensions(); track dim.dimension) {
                                <div class="ph-bar-row">
                                    <span class="ph-bar-label">{{ dim.dimension }}</span>
                                    <div class="ph-bar-track">
                                        <div class="ph-bar-fill"
                                             [ngClass]="barClass(dim.avgScore)"
                                             [style.width.%]="dim.avgScore"></div>
                                    </div>
                                    <span class="ph-bar-value">{{ dim.avgScore }}</span>
                                </div>
                            }
                        </div>
                    </div>
                }

                <!-- Reviewer Calibration per Dimension -->
                @if (calibration()?.dimensionCalibration?.length) {
                    <div class="ph-section">
                        <h3 class="ph-section-title">Reviewer Calibration per Dimension</h3>
                        <div class="ph-bar-chart">
                            @for (dim of calibration()!.dimensionCalibration; track dim.dimension) {
                                <div class="ph-bar-row">
                                    <span class="ph-bar-label">{{ dim.dimension }}</span>
                                    <div class="ph-bar-track">
                                        <div class="ph-bar-fill"
                                             [ngClass]="calibrationBarClass(dim.calibration)"
                                             [style.width.%]="dim.calibration"></div>
                                    </div>
                                    <span class="ph-bar-value" [title]="'Team avg: ' + dim.teamAvg + ', Spread: ±' + dim.reviewerSpread">
                                        {{ dim.calibration }}%
                                    </span>
                                </div>
                            }
                        </div>
                    </div>
                }

                <!-- Time Series -->
                @if (trends().length > 0) {
                    <div class="ph-section">
                        <h3 class="ph-section-title">Score Trend</h3>
                        <div class="ph-timeseries">
                            @for (day of trends(); track day.date) {
                                <div class="ph-ts-bar"
                                     [ngClass]="tsBarClass(day.avgOverallScore)"
                                     [style.height.%]="day.avgOverallScore"
                                     [title]="day.date + ': ' + day.avgOverallScore + ' avg, ' + day.translationCount + ' translations'">
                                </div>
                            }
                        </div>
                        <div class="ph-ts-legend">
                            <span>{{ trends()[0]?.date }}</span>
                            <span>{{ trends()[trends().length - 1]?.date }}</span>
                        </div>
                    </div>
                }

                <!-- Error Type Frequency -->
                @if (errorBreakdown().length > 0) {
                    <div class="ph-section">
                        <h3 class="ph-section-title">Error Types</h3>
                        <div class="ph-table-container">
                            <table class="ph-table">
                                <thead>
                                    <tr>
                                        <th>Error Type</th>
                                        <th>Count</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    @for (err of errorBreakdown(); track err.errorType) {
                                        <tr>
                                            <td>{{ err.errorType }}</td>
                                            <td><span class="ph-error-count">{{ err.count }}</span></td>
                                        </tr>
                                    }
                                </tbody>
                            </table>
                        </div>
                    </div>
                }
            } @else {
                <div class="ph-empty">No data available. Enter a playbook key and click Refresh.</div>
            }
        </div>
    `,
})
export class PlaybookHealthComponent implements OnInit {
    private http = inject(HttpClient);

    loading = signal(false);
    playbookKey = signal('');
    days = signal(30);
    workspaceId = signal('default');

    trends = signal<TrendRow[]>([]);
    dimensions = signal<DimensionItem[]>([]);
    recordCoverage = signal<RecordCoverage | null>(null);
    errorBreakdown = signal<ErrorEntry[]>([]);
    calibration = signal<CalibrationResult | null>(null);

    hasData = computed(() => this.trends().length > 0 || this.dimensions().length > 0);

    avgScore = computed(() => {
        const t = this.trends();
        if (t.length === 0) return 0;
        const weighted = t.reduce((acc, d) => acc + d.avgOverallScore * d.translationCount, 0);
        const total = t.reduce((acc, d) => acc + d.translationCount, 0);
        return total > 0 ? Math.round(weighted / total) : 0;
    });

    totalTranslations = computed(() =>
        this.trends().reduce((acc, d) => acc + d.translationCount, 0),
    );

    totalErrors = computed(() =>
        this.trends().reduce((acc, d) => acc + d.totalErrors, 0),
    );

    ngOnInit() {
        // No auto-load — user must enter a playbook key first
    }

    onPlaybookChange(event: Event) {
        const input = event.target as HTMLInputElement;
        this.playbookKey.set(input.value.trim());
    }

    onDaysChange(event: Event) {
        const select = event.target as HTMLSelectElement;
        this.days.set(Number(select.value) || 30);
    }

    refresh() {
        const key = this.playbookKey();
        if (!key) return;

        this.loading.set(true);
        const wsId = this.workspaceId();
        const days = this.days();
        const base = `/v1/workspaces/${encodeURIComponent(wsId)}/analytics/playbooks/${encodeURIComponent(key)}`;

        let pending = 5;
        const done = () => { if (--pending === 0) this.loading.set(false); };

        this.http.get<{ data: TrendRow[] }>(`${base}/trends?days=${days}`).subscribe({
            next: (res) => { this.trends.set(res.data); done(); },
            error: () => { this.trends.set([]); done(); },
        });

        this.http.get<{ data: DimensionItem[] }>(`${base}/dimension-breakdown?days=${days}`).subscribe({
            next: (res) => { this.dimensions.set(res.data); done(); },
            error: () => { this.dimensions.set([]); done(); },
        });

        this.http.get<{ data: RecordCoverage }>(`${base}/record-coverage?days=${days}`).subscribe({
            next: (res) => { this.recordCoverage.set(res.data); done(); },
            error: () => { this.recordCoverage.set(null); done(); },
        });

        this.http.get<{ data: ErrorEntry[] }>(`${base}/error-breakdown?days=${days}`).subscribe({
            next: (res) => { this.errorBreakdown.set(res.data); done(); },
            error: () => { this.errorBreakdown.set([]); done(); },
        });

        this.http.get<{ data: CalibrationResult }>(`${base}/calibration?days=${days}`).subscribe({
            next: (res) => { this.calibration.set(res.data); done(); },
            error: () => { this.calibration.set(null); done(); },
        });
    }

    scoreClass(score: number): string {
        if (score >= 80) return 'good';
        if (score >= 60) return 'warn';
        return 'bad';
    }

    coverageClass(rate: number): string {
        if (rate >= 50) return 'good';
        if (rate >= 20) return 'warn';
        return 'bad';
    }

    errorCountClass(count: number): string {
        if (count === 0) return 'good';
        if (count <= 10) return 'warn';
        return 'bad';
    }

    barClass(score: number): string {
        if (score >= 80) return 'score-high';
        if (score >= 60) return 'score-mid';
        return 'score-low';
    }

    tsBarClass(score: number): string {
        if (score >= 80) return 'score-high';
        if (score >= 60) return 'score-mid';
        return 'score-low';
    }

    calibrationClass(score: number): string {
        if (score >= 80) return 'good';
        if (score >= 60) return 'warn';
        return 'bad';
    }

    calibrationBarClass(score: number): string {
        if (score >= 80) return 'score-high';
        if (score >= 60) return 'score-mid';
        return 'score-low';
    }
}
