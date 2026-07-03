// ============================================================================
// EDIT PATTERNS — Aggregated reviewer edit classifications
// ============================================================================
// "85% of edits are terminology — add these 12 terms to avoid 85% of corrections."

import { Component, input, signal, inject, effect, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { WorkspaceService } from '../workspace/workspace.service';

interface EditPatternsData {
    totalEdits: number;
    categories: Array<{ category: string; count: number }>;
    topMissingTerms: Array<{ source: string; target: string; frequency: number; category: string }>;
    minConfidence: number;
    days: number;
}

const CATEGORY_LABELS: Record<string, string> = {
    terminology: 'Terminology',
    style: 'Style',
    grammar: 'Grammar',
    accuracy: 'Accuracy',
    omission: 'Omission',
};

const CATEGORY_COLORS: Record<string, string> = {
    terminology: '#6366f1',
    style: '#f59e0b',
    grammar: '#10b981',
    accuracy: '#ef4444',
    omission: '#8b5cf6',
};

@Component({
    selector: 'app-edit-patterns',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (data(); as d) {
            <div class="patterns-card">
                <div class="patterns-header">
                    <h3 class="patterns-title">Edit Pattern Library</h3>
                    <span class="patterns-meta">{{ d.totalEdits }} edits (confidence >= {{ d.minConfidence * 100 | number:'1.0-0' }}%)</span>
                </div>

                @if (d.totalEdits === 0) {
                    <div class="empty-hint">No high-confidence edit classifications yet.</div>
                } @else {
                    <!-- Category breakdown -->
                    <div class="category-bars">
                        @for (cat of d.categories; track cat.category) {
                            <div class="cat-row">
                                <span class="cat-label">{{ categoryLabel(cat.category) }}</span>
                                <div class="cat-bar-track">
                                    <div class="cat-bar-fill"
                                         [style.width.%]="d.totalEdits > 0 ? (cat.count / d.totalEdits * 100) : 0"
                                         [style.background]="categoryColor(cat.category)"></div>
                                </div>
                                <span class="cat-count">{{ cat.count }}</span>
                                <span class="cat-pct">{{ d.totalEdits > 0 ? (cat.count / d.totalEdits * 100 | number:'1.0-0') : 0 }}%</span>
                            </div>
                        }
                    </div>

                    <!-- Top missing terms -->
                    @if (d.topMissingTerms.length > 0) {
                        <div class="terms-section">
                            <h4 class="section-label">Top Missing Terms (add to TM to reduce edits)</h4>
                            @for (term of d.topMissingTerms.slice(0, 5); track term.source) {
                                <div class="term-row">
                                    <span class="term-pair">
                                        <span class="term-source">{{ term.source }}</span>
                                        <span class="term-arrow">→</span>
                                        <span class="term-target">{{ term.target }}</span>
                                    </span>
                                    <span class="term-freq">{{ term.frequency }}x</span>
                                </div>
                            }
                        </div>
                    }
                }
            </div>
        }
    `,
    styles: [`
        .patterns-card {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 10px;
            padding: var(--space-5);
            margin-bottom: var(--space-4);
        }
        .patterns-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: var(--space-4);
        }
        .patterns-title {
            font-size: var(--text-base);
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }
        .patterns-meta {
            font-size: var(--text-xs);
            color: var(--muted);
        }
        .empty-hint {
            font-size: var(--text-sm);
            color: var(--muted);
            text-align: center;
            padding: var(--space-4);
        }

        .category-bars {
            display: flex;
            flex-direction: column;
            gap: 8px;
            margin-bottom: var(--space-4);
        }
        .cat-row {
            display: flex;
            align-items: center;
            gap: var(--space-2);
        }
        .cat-label {
            font-size: var(--text-xs);
            color: var(--charcoal);
            font-weight: 500;
            min-width: 80px;
        }
        .cat-bar-track {
            flex: 1;
            height: 8px;
            background: var(--surface-secondary, #f5f5f0);
            border-radius: 4px;
            overflow: hidden;
        }
        .cat-bar-fill {
            height: 100%;
            border-radius: 4px;
            transition: width 0.3s ease;
        }
        .cat-count {
            font-size: var(--text-xs);
            font-family: var(--font-mono, monospace);
            color: var(--muted);
            min-width: 30px;
            text-align: right;
        }
        .cat-pct {
            font-size: var(--text-xs);
            font-weight: 600;
            color: var(--charcoal);
            min-width: 30px;
            text-align: right;
        }

        .terms-section {
            border-top: 1px solid var(--border, #e5e2dc);
            padding-top: var(--space-3);
        }
        .section-label {
            font-size: var(--text-xs);
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin: 0 0 var(--space-2);
        }
        .term-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 4px 0;
        }
        .term-pair {
            font-size: var(--text-sm);
            font-family: var(--font-mono, monospace);
        }
        .term-source { color: var(--charcoal); }
        .term-arrow { color: var(--muted); margin: 0 4px; }
        .term-target { color: var(--copper, #B87333); }
        .term-freq {
            font-size: var(--text-xs);
            font-weight: 600;
            color: var(--copper, #B87333);
        }
    `],
})
export class EditPatternsComponent {
    playbookKey = input<string | null>(null);
    days = input(30);

    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);
    private platformId = inject(PLATFORM_ID);

    data = signal<EditPatternsData | null>(null);

    constructor() {
        effect(() => {
            const pk = this.playbookKey();
            const d = this.days();
            if (isPlatformBrowser(this.platformId)) this.loadData(pk, d);
        });
    }

    private loadData(playbookKey: string | null, days: number): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        let url = `/v1/workspaces/${encodeURIComponent(wsId)}/analytics/edit-patterns?days=${days}&minConfidence=0.8`;
        if (playbookKey) url += `&playbookKey=${encodeURIComponent(playbookKey)}`;

        this.http.get<{ data: EditPatternsData }>(url).subscribe({
            next: (res) => this.data.set(res.data),
            error: () => this.data.set(null),
        });
    }

    categoryLabel(cat: string): string { return CATEGORY_LABELS[cat] || cat; }
    categoryColor(cat: string): string { return CATEGORY_COLORS[cat] || '#94a3b8'; }
}
