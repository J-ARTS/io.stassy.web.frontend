// ============================================================================
// USER ANALYTICS COMPONENT — Per-user activity leaderboard
// ============================================================================

import {
    Component, signal, inject, OnInit, DestroyRef, ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';

interface UserActivity {
    userId: string;
    translationsScored: number;
    reviewsCompleted: number;
    avgQualityScore: number | null;
    wordsTranslated: number;
    aiCostUsd: number;
}

@Component({
    selector: 'app-user-analytics',
    standalone: true,
    imports: [CommonModule, FormsModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="user-analytics-page">
        <header class="page-header">
            <div>
                <h1 class="page-title">User Activity</h1>
                <p class="page-subtitle">Per-user translation volume, reviews, and quality metrics</p>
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
                <p>Loading user activity...</p>
            </div>
        } @else if (users().length === 0) {
            <div class="empty-state">
                <p>No user activity found for this period.</p>
            </div>
        } @else {
            <div class="table-card">
                <div class="table-scroll">
                    <table class="activity-table">
                        <thead>
                            <tr>
                                <th>User</th>
                                <th class="num-col">Words</th>
                                <th class="num-col">Reviews</th>
                                <th class="num-col">Scored</th>
                                <th class="num-col">Avg Score</th>
                                <th class="num-col">AI Cost</th>
                            </tr>
                        </thead>
                        <tbody>
                            @for (user of users(); track user.userId) {
                                <tr>
                                    <td class="user-cell">{{ user.userId }}</td>
                                    <td class="num-col">{{ user.wordsTranslated | number }}</td>
                                    <td class="num-col">{{ user.reviewsCompleted | number }}</td>
                                    <td class="num-col">{{ user.translationsScored | number }}</td>
                                    <td class="num-col" [class]="scoreClass(user.avgQualityScore)">
                                        {{ user.avgQualityScore ?? '--' }}
                                    </td>
                                    <td class="num-col cost-cell">\${{ user.aiCostUsd | number:'1.2-2' }}</td>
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
        .user-analytics-page { max-width: 1200px; margin: 0 auto; padding: 2rem; }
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

        .table-card {
            background: var(--white); border: 1px solid var(--border-subtle);
            border-radius: 12px; padding: 1.25rem;
        }
        .table-scroll { overflow-x: auto; }
        .activity-table { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
        .activity-table th {
            text-align: left; padding: 0.625rem 0.75rem; font-weight: 600; font-size: 0.6875rem;
            text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); border-bottom: 1px solid var(--border-subtle);
        }
        .activity-table td { padding: 0.625rem 0.75rem; border-bottom: 1px solid var(--border-subtle); color: var(--charcoal); }
        .activity-table tr:last-child td { border-bottom: none; }
        .num-col { text-align: right; font-variant-numeric: tabular-nums; }
        .user-cell { font-weight: 500; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .cost-cell { color: var(--muted); }
        .score-high { color: var(--status-success, #5E8C6A); }
        .score-medium { color: var(--copper); }
        .score-low { color: var(--status-error, #C45B47); }
    `],
})
export class UserAnalyticsComponent implements OnInit {
    private api = inject(ApiService);
    private destroyRef = inject(DestroyRef);

    selectedDays = signal(30);
    isLoading = signal(false);
    users = signal<UserActivity[]>([]);

    ngOnInit(): void { this.loadData(); }

    onPeriodChange(days: string | number): void {
        this.selectedDays.set(Number(days));
        this.loadData();
    }

    scoreClass(score: number | null): string {
        if (score == null) return '';
        if (score >= 80) return 'score-high';
        if (score >= 60) return 'score-medium';
        return 'score-low';
    }

    private loadData(): void {
        this.isLoading.set(true);
        this.api.get<UserActivity[]>(
            `/analytics/users/summary`,
            { params: { days: this.selectedDays() } },
        ).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (users) => { this.users.set(users); this.isLoading.set(false); },
            error: () => { this.users.set([]); this.isLoading.set(false); },
        });
    }
}
