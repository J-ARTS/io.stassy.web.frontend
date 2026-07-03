// ============================================================================
// ANALYTICS COMPONENT — Unified Analytics Dashboard (Tab Shell)
// ============================================================================
// Single entry point for all analytics in STASSY.
// Tabs: Quality | Translation Memory | Team | Compare
//
// Tab state is reflected in ?tab= query param for shareable URLs.
// Each tab is lazy-rendered via @defer to avoid loading all chart libraries
// at once on initial page load.

import {
    Component, signal, inject, OnInit, ChangeDetectionStrategy, PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { AnalyticsQualityComponent } from './analytics-quality.component';
import { RecordAnalyticsComponent } from '../records/record-analytics/record-analytics.component';
import { UserAnalyticsComponent } from './user-analytics.component';
import { PlaybookCompareComponent } from './playbook-compare.component';
import { HealthTrendsComponent } from './health-trends.component';
import { MemoryEffectivenessComponent } from './memory-effectiveness.component';
import { SavingsTabComponent } from './savings-tab.component';
import { PlaybookTrendComponent } from './playbook-trend.component';
import { WeeklyDigestTabComponent } from './weekly-digest-tab.component';

type TabId = 'quality' | 'memory' | 'team' | 'compare' | 'savings' | 'playbook-trend' | 'digest';

const VALID_TABS: TabId[] = ['quality', 'memory', 'team', 'compare', 'savings', 'playbook-trend', 'digest'];

@Component({
    selector: 'app-analytics',
    standalone: true,
    imports: [AnalyticsQualityComponent, RecordAnalyticsComponent, UserAnalyticsComponent, PlaybookCompareComponent, HealthTrendsComponent, MemoryEffectivenessComponent, SavingsTabComponent, PlaybookTrendComponent, WeeklyDigestTabComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="page">

        <!-- Editorial header -->
        <header class="analytics-header">
            <h1 class="analytics-title">Analytics</h1>
            <p class="analytics-subtitle">Translation quality, memory health, and team performance</p>
        </header>

        <!-- Shell: tab nav + panels -->
        <div class="analytics-shell">
            <nav class="analytics-tabs-bar" role="tablist">
                <div class="tab-group">
                    @for (tab of tabs; track tab.id) {
                        <button
                            class="tab-btn"
                            [class.active]="activeTab() === tab.id"
                            (click)="setTab(tab.id)"
                            role="tab"
                            [attr.aria-selected]="activeTab() === tab.id">
                            <span class="tab-label">{{ tab.label }}</span>
                        </button>
                    }
                </div>
            </nav>

            <!-- Tab panels — deferred for lazy chart loading -->
            <div class="tab-content">
                @if (activeTab() === 'quality') {
                    @defer (on immediate) {
                        <app-analytics-quality />
                    } @placeholder {
                        <div class="tab-loading"><div class="spinner"></div></div>
                    }
                }
                @if (activeTab() === 'memory') {
                    @defer (on immediate) {
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4);margin-bottom:var(--space-4)">
                            <app-health-trends [days]="90" />
                            <app-memory-effectiveness [days]="30" />
                        </div>
                        <app-record-analytics />
                    } @placeholder {
                        <div class="tab-loading"><div class="spinner"></div></div>
                    }
                }
                @if (activeTab() === 'team') {
                    @defer (on immediate) {
                        <app-user-analytics />
                    } @placeholder {
                        <div class="tab-loading"><div class="spinner"></div></div>
                    }
                }
                @if (activeTab() === 'compare') {
                    @defer (on immediate) {
                        <app-playbook-compare />
                    } @placeholder {
                        <div class="tab-loading"><div class="spinner"></div></div>
                    }
                }
                @if (activeTab() === 'savings') {
                    @defer (on immediate) {
                        <app-savings-tab />
                    } @placeholder {
                        <div class="tab-loading"><div class="spinner"></div></div>
                    }
                }
                @if (activeTab() === 'playbook-trend') {
                    @defer (on immediate) {
                        <app-playbook-trend />
                    } @placeholder {
                        <div class="tab-loading"><div class="spinner"></div></div>
                    }
                }
                @if (activeTab() === 'digest') {
                    @defer (on immediate) {
                        <app-weekly-digest-tab />
                    } @placeholder {
                        <div class="tab-loading"><div class="spinner"></div></div>
                    }
                }
            </div>
        </div>
    </div>
    `,
    styles: [`
        .page {
            max-width: 1400px;
            padding: var(--space-6) var(--space-8);
        }

        /* ── Editorial header ── */
        .analytics-header {
            margin-bottom: 1.5rem;
        }
        .analytics-title {
            font-family: var(--font-editorial);
            font-size: var(--text-h2);
            font-weight: 600;
            letter-spacing: -0.01em;
            line-height: 1.1;
            color: var(--ink);
            margin: 0;
        }
        .analytics-subtitle {
            font-size: 0.95rem;
            color: var(--muted);
            margin: 0.45rem 0 0;
        }

        /* ── Shell ── */
        .analytics-shell {
            position: relative;
            border: 1px solid var(--glass-surface-border);
            border-radius: 24px;
            background: rgba(255, 255, 255, 0.92);
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.64) inset,
                0 30px 70px -42px rgba(11, 13, 16, 0.18),
                0 6px 20px -14px rgba(11, 13, 16, 0.08);
            backdrop-filter: blur(var(--glass-blur-md));
            -webkit-backdrop-filter: blur(var(--glass-blur-md));
            overflow: hidden;
        }

        /* ── Tab Navigation ── */
        .analytics-tabs-bar {
            display: flex;
            align-items: stretch;
            min-height: 74px;
            padding: 0 1.5rem;
            box-shadow: inset 0 -1px 0 rgba(11, 13, 16, 0.08);
        }
        .tab-group {
            display: flex;
            align-items: stretch;
            gap: 1.5rem;
            flex: 1 1 auto;
            min-width: 0;
            overflow-x: auto;
            scrollbar-width: none;
        }
        .tab-group::-webkit-scrollbar { display: none; }
        .tab-btn {
            position: relative;
            display: inline-flex;
            align-items: center;
            gap: 0;
            min-height: 74px;
            padding: 0 0.25rem;
            background: none;
            border: 0;
            font-family: var(--font-ui);
            font-size: 0.95rem;
            font-weight: 750;
            color: #686d78;
            white-space: nowrap;
            cursor: pointer;
            transition: color var(--duration-fast, 150ms) ease;
        }
        .tab-btn::after {
            content: '';
            position: absolute;
            left: 0;
            right: 0;
            bottom: -1px;
            height: 3px;
            border-radius: 999px 999px 0 0;
            background: transparent;
            transition: background-color var(--duration-fast, 150ms) ease;
        }
        .tab-btn:hover:not(.active) { color: #11151c; }
        .tab-btn.active { color: var(--copper, #B87333); }
        .tab-btn.active::after { background: var(--copper, #B87333); }
        .tab-icon { display: none; }

        /* ── Tab Content ── */
        .tab-content {
            padding: 1.25rem 1.5rem 1.5rem;
            min-height: 320px;
        }

        /* ── Loading ── */
        .tab-loading {
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 300px;
        }
        .spinner {
            width: 28px;
            height: 28px;
            border: 3px solid var(--border-subtle);
            border-top-color: var(--copper);
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        /* ── Responsive ── */
        @media (max-width: 768px) {
            .page { padding: var(--space-4); }
            .analytics-tabs-bar { padding: 0 1rem; }
            .tab-btn { font-size: 0.875rem; }
            .tab-content { padding: 1rem; }
        }
    `],
})
export class AnalyticsComponent implements OnInit {
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private platformId = inject(PLATFORM_ID);

    activeTab = signal<TabId>('quality');

    readonly tabs: { id: TabId; label: string }[] = [
        {
            id: 'quality',
            label: 'Playbook Quality',
        },
        {
            id: 'memory',
            label: 'Translation Memory',
        },
        {
            id: 'team',
            label: 'Team',
        },
        {
            id: 'compare',
            label: 'Compare',
        },
        {
            id: 'savings',
            label: 'Savings',
        },
        {
            id: 'playbook-trend',
            label: 'Playbook Trend',
        },
        {
            id: 'digest',
            label: 'Weekly Digest',
        },
    ];

    ngOnInit(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        this.route.queryParams.subscribe(params => {
            const tab = params['tab'] as string;
            if (VALID_TABS.includes(tab as TabId)) {
                this.activeTab.set(tab as TabId);
            }
        });
    }

    setTab(tab: TabId): void {
        this.activeTab.set(tab);
        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { tab },
            replaceUrl: true,
        });
    }
}
