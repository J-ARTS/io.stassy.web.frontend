// ============================================================================
// WEEKLY DIGEST — This-week summary for workspace dashboard
// ============================================================================

import { Component, signal, inject, OnInit, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { WorkspaceService } from './workspace.service';

interface DigestData {
    approvals: number;
    rejections: number;
    recordsCreated: number;
    recordsUpdated: number;
    recordsDisabled: number;
    avgQualityScore: number;
    qualityDrift: number;
    translationsScored: number;
}

@Component({
    selector: 'app-weekly-digest',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (data(); as d) {
            <div class="digest-card">
                <div class="digest-header">
                    <h3 class="digest-title">This Week</h3>
                </div>
                <div class="digest-grid">
                    <div class="digest-stat">
                        <span class="stat-value good">{{ d.approvals }}</span>
                        <span class="stat-label">Approvals</span>
                    </div>
                    <div class="digest-stat">
                        <span class="stat-value" [class.bad]="d.rejections > 0">{{ d.rejections }}</span>
                        <span class="stat-label">Rejections</span>
                    </div>
                    <div class="digest-stat">
                        <span class="stat-value">{{ d.recordsCreated }}</span>
                        <span class="stat-label">New Records</span>
                    </div>
                    <div class="digest-stat">
                        <span class="stat-value">
                            {{ d.avgQualityScore || '—' }}
                            @if (d.qualityDrift !== 0) {
                                <span class="drift" [class.drift-up]="d.qualityDrift > 0" [class.drift-down]="d.qualityDrift < 0">
                                    {{ d.qualityDrift > 0 ? '↑' : '↓' }}{{ abs(d.qualityDrift) }}
                                </span>
                            }
                        </span>
                        <span class="stat-label">Avg Quality</span>
                    </div>
                </div>
            </div>
        }
    `,
    styles: [`
        .digest-card {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 10px;
            padding: var(--space-4);
        }
        .digest-header { margin-bottom: var(--space-3); }
        .digest-title { font-size: var(--text-sm); font-weight: 600; color: var(--charcoal); margin: 0; }
        .digest-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-2); }
        .digest-stat { text-align: center; }
        .stat-value {
            display: block;
            font-family: var(--font-display);
            font-size: 1.25rem;
            font-weight: 600;
            color: var(--charcoal);
        }
        .stat-value.good { color: #10b981; }
        .stat-value.bad { color: #ef4444; }
        .stat-label { font-size: var(--text-xs); color: var(--muted); }
        .drift { font-size: var(--text-xs); font-weight: 600; margin-left: 2px; }
        .drift-up { color: #10b981; }
        .drift-down { color: #ef4444; }
    `],
})
export class WeeklyDigestComponent implements OnInit {
    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);
    private platformId = inject(PLATFORM_ID);

    data = signal<DigestData | null>(null);

    ngOnInit(): void {
        if (!isPlatformBrowser(this.platformId)) return;
        const wsId = this.workspaceService.workspace().id || 'default';
        this.http.get<{ data: DigestData }>(`/v1/workspaces/${encodeURIComponent(wsId)}/analytics/weekly-digest`).subscribe({
            next: (res) => this.data.set(res.data),
            error: () => {},
        });
    }

    abs(n: number): number { return Math.abs(n); }
}
