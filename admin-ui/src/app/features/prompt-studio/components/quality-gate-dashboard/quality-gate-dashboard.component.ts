import { Component, signal, computed, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';

interface QualityGateStats {
    total: number;
    hallucinations: number;
    repaired: number;
    retranslated: number;
    humanReview: number;
    avgDurationMs: number;
    byAction: Record<string, number>;
    byLangPair: Record<string, { total: number; hallucinations: number }>;
}

interface QualityGateEvent {
    id: string;
    workspaceId: string;
    sourceLang: string;
    targetLang: string;
    action: string;
    flagsFound: number;
    repairsCount: number;
    durationMs: number;
    wordCount: number;
    details: Record<string, unknown> | null;
    createdAt: string;
}

@Component({
    selector: 'app-quality-gate-dashboard',
    standalone: true,
    imports: [CommonModule],
    styleUrl: './quality-gate-dashboard.component.css',
    template: `
        <div class="qg-dashboard">
            <div class="qg-header">
                <h2 class="qg-title">Quality Gate</h2>
                <div class="qg-controls">
                    <select class="qg-select" (change)="onWorkspaceChange($event)">
                        <option value="default">default</option>
                    </select>
                    <button class="qg-btn-refresh" (click)="refresh()">Refresh</button>
                </div>
            </div>

            @if (loading()) {
                <div class="qg-loading">
                    <div class="qg-spinner"></div>
                    <span>Loading stats...</span>
                </div>
            } @else if (stats(); as s) {
                <!-- Summary Cards -->
                <div class="qg-cards">
                    <div class="qg-card">
                        <span class="qg-card-label">Total Translations</span>
                        <span class="qg-card-value">{{ s.total }}</span>
                    </div>
                    <div class="qg-card">
                        <span class="qg-card-label">Hallucination Rate</span>
                        <span class="qg-card-value" [class.warn]="hallRate() > 5" [class.ok]="hallRate() <= 5">
                            {{ hallRate() }}%
                        </span>
                    </div>
                    <div class="qg-card">
                        <span class="qg-card-label">Repaired</span>
                        <span class="qg-card-value">{{ s.repaired + s.retranslated }}</span>
                    </div>
                    <div class="qg-card">
                        <span class="qg-card-label">Avg Latency</span>
                        <span class="qg-card-value">{{ s.avgDurationMs }}ms</span>
                    </div>
                </div>

                <!-- Language Pair Breakdown -->
                @if (langPairEntries().length > 0) {
                    <div class="qg-section">
                        <h3 class="qg-section-title">By Language Pair</h3>
                        <div class="qg-bar-chart">
                            @for (entry of langPairEntries(); track entry.pair) {
                                <div class="qg-bar-row">
                                    <span class="qg-bar-label">{{ entry.pair }}</span>
                                    <div class="qg-bar-track">
                                        <div class="qg-bar-fill pass"
                                             [style.width.%]="entry.passRate"></div>
                                    </div>
                                    <span class="qg-bar-value">{{ entry.hallRate }}% issues</span>
                                </div>
                            }
                        </div>
                    </div>
                }

                <!-- Recent Events -->
                <div class="qg-section">
                    <h3 class="qg-section-title">Recent Events</h3>
                    @if (events().length > 0) {
                        <div class="qg-table-container">
                            <table class="qg-table">
                                <thead>
                                    <tr>
                                        <th>Action</th>
                                        <th>Languages</th>
                                        <th>Flags</th>
                                        <th>Repairs</th>
                                        <th>Latency</th>
                                        <th>Words</th>
                                        <th>Time</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    @for (e of events(); track e.id) {
                                        <tr>
                                            <td>
                                                <span class="qg-action-badge" [ngClass]="e.action">
                                                    {{ e.action }}
                                                </span>
                                            </td>
                                            <td>{{ e.sourceLang }} → {{ e.targetLang }}</td>
                                            <td>{{ e.flagsFound }}</td>
                                            <td>{{ e.repairsCount }}</td>
                                            <td>{{ e.durationMs }}ms</td>
                                            <td>{{ e.wordCount }}</td>
                                            <td>{{ formatTime(e.createdAt) }}</td>
                                        </tr>
                                    }
                                </tbody>
                            </table>
                        </div>
                    } @else {
                        <div class="qg-empty">No quality gate events yet.</div>
                    }
                </div>
            } @else {
                <div class="qg-empty">No data available. Run some translations first.</div>
            }
        </div>
    `,
})
export class QualityGateDashboardComponent implements OnInit {
    private http = inject(HttpClient);

    loading = signal(false);
    stats = signal<QualityGateStats | null>(null);
    events = signal<QualityGateEvent[]>([]);
    workspaceId = signal('default');

    hallRate = computed(() => {
        const s = this.stats();
        if (!s || s.total === 0) return 0;
        return Math.round((s.hallucinations / s.total) * 100 * 10) / 10;
    });

    langPairEntries = computed(() => {
        const s = this.stats();
        if (!s) return [];
        return Object.entries(s.byLangPair).map(([pair, data]) => ({
            pair,
            total: data.total,
            hallRate: data.total > 0 ? Math.round((data.hallucinations / data.total) * 100) : 0,
            passRate: data.total > 0 ? Math.round(((data.total - data.hallucinations) / data.total) * 100) : 100,
        })).sort((a, b) => b.total - a.total);
    });

    ngOnInit() {
        this.refresh();
    }

    onWorkspaceChange(event: Event) {
        const select = event.target as HTMLSelectElement;
        this.workspaceId.set(select.value);
        this.refresh();
    }

    refresh() {
        this.loading.set(true);
        const wsId = this.workspaceId();

        this.http.get<{ data: { stats: QualityGateStats; recent: QualityGateEvent[] } }>(
            `/v1/admin/prompts/quality-gate/stats?workspaceId=${encodeURIComponent(wsId)}`,
        ).subscribe({
            next: (res) => {
                this.stats.set(res.data.stats);
                this.events.set(res.data.recent);
                this.loading.set(false);
            },
            error: () => {
                this.stats.set(null);
                this.events.set([]);
                this.loading.set(false);
            },
        });
    }

    formatTime(iso: string): string {
        try {
            const d = new Date(iso);
            return d.toLocaleString('de-DE', {
                day: '2-digit', month: '2-digit',
                hour: '2-digit', minute: '2-digit',
            });
        } catch {
            return iso;
        }
    }
}
