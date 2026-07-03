// ============================================================================
// WEEKLY DIGEST TAB COMPONENT — Summary stats for the past week
// ============================================================================
// Displays 6 stat cards with key metrics: approvals, rejections,
// records created, avg quality score, quality drift, translations scored.

import {
    Component, signal, inject, OnInit, DestroyRef, ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { AnalyticsService } from './analytics.service';
import type { WeeklyDigest } from './analytics.models';

@Component({
    selector: 'app-weekly-digest-tab',
    standalone: true,
    imports: [CommonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="digest-page">
        <header class="page-header">
            <div>
                <h1 class="page-title">Weekly Digest</h1>
                <p class="page-subtitle">Key activity and quality metrics from the past 7 days</p>
            </div>
        </header>

        @if (isLoading()) {
            <div class="loading-state">
                <div class="loading-spinner"></div>
                <p>Loading weekly digest...</p>
            </div>
        } @else if (hasError()) {
            <div class="empty-state">
                <p>Failed to load weekly digest.</p>
                <button class="retry-btn" (click)="loadData()">Retry</button>
            </div>
        } @else if (!digest()) {
            <div class="empty-state">
                <p>No digest data available yet.</p>
            </div>
        } @else {
            <div class="stat-grid">
                <div class="stat-card">
                    <div class="stat-label">Approvals</div>
                    <div class="stat-value">{{ digest()!.approvals | number }}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">Rejections</div>
                    <div class="stat-value">{{ digest()!.rejections | number }}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">Records Created</div>
                    <div class="stat-value">{{ digest()!.recordsCreated | number }}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">Avg Quality Score</div>
                    <div class="stat-value" [class]="scoreClass(digest()!.avgQualityScore)">
                        {{ digest()!.avgQualityScore | number:'1.1-1' }}
                    </div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">Quality Drift</div>
                    <div class="stat-value drift-value">
                        <span [class]="driftClass(digest()!.qualityDrift)">
                            {{ driftArrow(digest()!.qualityDrift) }}{{ digest()!.qualityDrift | number:'1.1-1' }}
                        </span>
                    </div>
                    <div class="stat-hint">vs. previous week</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">Translations Scored</div>
                    <div class="stat-value">{{ digest()!.translationsScored | number }}</div>
                </div>
            </div>
        }
    </div>
    `,
    styles: [`
        .digest-page { max-width: 1200px; margin: 0 auto; padding: 2rem; }
        .page-header { margin-bottom: 2rem; }
        .page-title { font-size: 1.5rem; font-weight: 700; color: var(--charcoal); margin: 0; }
        .page-subtitle { font-size: 0.875rem; color: var(--muted); margin: 0.25rem 0 0; }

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

        /* Stat Grid — 3x2 on desktop, 2x3 on tablet, 1-col on mobile */
        .stat-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 1rem;
        }
        .stat-card {
            background: var(--white); border: 1px solid var(--border-subtle);
            border-radius: 12px; padding: 1.5rem;
            display: flex; flex-direction: column; align-items: center; text-align: center;
        }
        .stat-label {
            font-size: 0.6875rem; text-transform: uppercase; letter-spacing: 0.08em;
            color: var(--muted); font-weight: 600; margin-bottom: 0.5rem;
        }
        .stat-value {
            font-size: 2rem; font-weight: 700; color: var(--charcoal);
            font-variant-numeric: tabular-nums;
        }
        .stat-hint {
            font-size: 0.75rem; color: var(--muted); margin-top: 0.25rem;
        }

        /* Score coloring */
        .score-high { color: var(--status-success, #5E8C6A); }
        .score-medium { color: var(--copper); }
        .score-low { color: var(--status-error, #C45B47); }

        /* Drift coloring */
        .drift-positive { color: var(--status-success, #5E8C6A); }
        .drift-negative { color: var(--status-error, #C45B47); }
        .drift-neutral { color: var(--muted); }

        @media (max-width: 900px) {
            .stat-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 500px) {
            .digest-page { padding: 1rem; }
            .stat-grid { grid-template-columns: 1fr; }
        }
    `],
})
export class WeeklyDigestTabComponent implements OnInit {
    private analyticsService = inject(AnalyticsService);
    private destroyRef = inject(DestroyRef);

    isLoading = signal(false);
    hasError = signal(false);
    digest = signal<WeeklyDigest | null>(null);

    ngOnInit(): void { this.loadData(); }

    scoreClass(score: number): string {
        if (score >= 80) return 'score-high';
        if (score >= 60) return 'score-medium';
        return 'score-low';
    }

    driftClass(drift: number): string {
        if (drift > 0.5) return 'drift-positive';
        if (drift < -0.5) return 'drift-negative';
        return 'drift-neutral';
    }

    driftArrow(drift: number): string {
        if (drift > 0.5) return '\u2191 ';
        if (drift < -0.5) return '\u2193 ';
        return '';
    }

    loadData(): void {
        this.isLoading.set(true);
        this.hasError.set(false);
        this.analyticsService.getWeeklyDigest().pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (data) => {
                this.digest.set(data);
                this.isLoading.set(false);
            },
            error: (err) => {
                console.error('[WeeklyDigest] Failed to load digest:', err.message);
                this.hasError.set(true);
                this.isLoading.set(false);
            },
        });
    }
}
