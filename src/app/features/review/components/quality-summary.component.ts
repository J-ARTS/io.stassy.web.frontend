// ============================================================================
// QUALITY SUMMARY — Inline SQF score breakdown for the Review Editor
// ============================================================================
// Always-visible quality summary showing overall score, dimension bars,
// error count by severity, and layer indicators. Replaces the need to
// expand the full insights panel for quick decision-making.
//
// Data source: InsightsStageResult.assessment (SqfAssessmentDetail)
// No new API calls — uses data already loaded by the review flow.

import { Component, input, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import type { InsightsStageResult, SqfAssessmentDetail, SqfDetectedError } from '../workflow-runtime.models';

@Component({
    selector: 'app-quality-summary',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (assessment(); as a) {
            <div class="quality-summary">
                <!-- Overall Score -->
                <div class="score-hero">
                    <div class="score-circle" [class]="scoreClass(a.overallScore)">
                        <span class="score-value">{{ a.overallScore }}</span>
                        <span class="score-max">/100</span>
                    </div>
                    <div class="score-meta">
                        <span class="score-label">Quality Score</span>
                        <span class="score-verdict" [class]="scoreClass(a.overallScore)">{{ scoreVerdict(a.overallScore) }}</span>
                    </div>

                    <!-- Layer Indicators -->
                    <div class="layer-pills">
                        <span class="layer-pill" [class]="scoreClass(a.layers.deterministic.score)"
                              title="Layer 1: Automated Checks (100% accurate)">
                            L1 {{ a.layers.deterministic.score }}
                        </span>
                        <span class="layer-pill" [class]="scoreClass(a.layers.errorDetection.score)"
                              title="Layer 2: Error Detection (AI)">
                            L2 {{ a.layers.errorDetection.score }}
                        </span>
                        <span class="layer-pill" [class]="scoreClass(a.layers.qualityRubric.score)"
                              title="Layer 3: Quality Assessment (AI)">
                            L3 {{ a.layers.qualityRubric.score }}
                        </span>
                    </div>
                </div>

                <!-- Dimension Bars -->
                <div class="dimension-bars">
                    @for (dim of dimensions(); track dim.key) {
                        <div class="dimension-row">
                            <span class="dim-label">{{ dim.label }}</span>
                            <div class="dim-bar-track">
                                <div class="dim-bar-fill" [class]="scoreClass(dim.score)"
                                     [style.width.%]="dim.score"></div>
                            </div>
                            <span class="dim-score" [class]="scoreClass(dim.score)">{{ dim.score }}</span>
                        </div>
                    }
                </div>

                <!-- Error Summary -->
                @if (errorSummary(); as errors) {
                    @if (errors.total > 0) {
                        <div class="error-summary">
                            @if (errors.critical > 0) {
                                <span class="error-chip critical">{{ errors.critical }} critical</span>
                            }
                            @if (errors.major > 0) {
                                <span class="error-chip major">{{ errors.major }} major</span>
                            }
                            @if (errors.minor > 0) {
                                <span class="error-chip minor">{{ errors.minor }} minor</span>
                            }
                        </div>
                    } @else {
                        <div class="error-summary clean">
                            <span class="error-chip clean">No errors detected</span>
                        </div>
                    }
                }

                <!-- Explanation Summary (one line) -->
                @if (explanationSummary()) {
                    <div class="explanation-line">{{ explanationSummary() }}</div>
                }
            </div>
        }
    `,
    styles: [`
        .quality-summary {
            background: var(--surface, #fff);
            border: 1px solid var(--border, #e5e2dc);
            border-radius: 10px;
            padding: var(--space-4);
            margin-bottom: var(--space-4);
        }

        /* Score Hero */
        .score-hero {
            display: flex;
            align-items: center;
            gap: var(--space-4);
            margin-bottom: var(--space-4);
        }
        .score-circle {
            display: flex;
            align-items: baseline;
            gap: 2px;
        }
        .score-value {
            font-family: var(--font-display);
            font-size: 32px;
            font-weight: 600;
            line-height: 1;
        }
        .score-max {
            font-size: var(--text-sm);
            color: var(--muted);
        }
        .score-meta {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .score-label {
            font-size: var(--text-xs);
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .score-verdict {
            font-size: var(--text-sm);
            font-weight: 600;
        }
        .layer-pills {
            margin-left: auto;
            display: flex;
            gap: var(--space-1);
        }
        .layer-pill {
            font-size: 10px;
            font-weight: 600;
            padding: 2px 6px;
            border-radius: 4px;
            font-family: var(--font-mono, monospace);
        }

        /* Color classes */
        .score-high { color: #10b981; }
        .score-mid { color: #f59e0b; }
        .score-low { color: #ef4444; }
        .layer-pill.score-high { background: #ecfdf5; color: #10b981; }
        .layer-pill.score-mid { background: #fffbeb; color: #f59e0b; }
        .layer-pill.score-low { background: #fef2f2; color: #ef4444; }

        /* Dimension Bars */
        .dimension-bars {
            display: flex;
            flex-direction: column;
            gap: 6px;
            margin-bottom: var(--space-3);
        }
        .dimension-row {
            display: flex;
            align-items: center;
            gap: var(--space-2);
        }
        .dim-label {
            font-size: var(--text-xs);
            color: var(--muted);
            min-width: 110px;
            text-align: right;
        }
        .dim-bar-track {
            flex: 1;
            height: 6px;
            background: var(--surface-secondary, #f5f5f0);
            border-radius: 3px;
            overflow: hidden;
        }
        .dim-bar-fill {
            height: 100%;
            border-radius: 3px;
            transition: width 0.3s ease;
        }
        .dim-bar-fill.score-high { background: #10b981; }
        .dim-bar-fill.score-mid { background: #f59e0b; }
        .dim-bar-fill.score-low { background: #ef4444; }
        .dim-score {
            font-size: var(--text-xs);
            font-weight: 600;
            min-width: 24px;
            text-align: right;
            font-family: var(--font-mono, monospace);
        }

        /* Error Summary */
        .error-summary {
            display: flex;
            gap: var(--space-1);
            flex-wrap: wrap;
            margin-bottom: var(--space-2);
        }
        .error-chip {
            font-size: 11px;
            font-weight: 500;
            padding: 2px 8px;
            border-radius: 4px;
        }
        .error-chip.critical { background: #fef2f2; color: #dc2626; }
        .error-chip.major { background: #fffbeb; color: #d97706; }
        .error-chip.minor { background: #f5f5f0; color: #737373; }
        .error-chip.clean { background: #ecfdf5; color: #10b981; }

        /* Explanation */
        .explanation-line {
            font-size: var(--text-sm);
            color: var(--muted);
            line-height: 1.4;
            border-top: 1px solid var(--border, #e5e2dc);
            padding-top: var(--space-2);
        }
    `],
})
export class QualitySummaryComponent {
    /** The insights results to display (first one used for summary). */
    results = input.required<readonly InsightsStageResult[]>();

    /** Extract the SQF assessment from the first result. */
    assessment = computed((): SqfAssessmentDetail | null => {
        const r = this.results();
        if (!r.length) return null;
        return r[0].assessment ?? null;
    });

    /** Dimension scores sorted by weight/importance. */
    dimensions = computed((): Array<{ key: string; label: string; score: number }> => {
        const a = this.assessment();
        if (!a?.dimensionScores) return [];

        const labelMap: Record<string, string> = {
            playbookAccuracy: 'Playbook Accuracy',
            grammar: 'Grammar & Fluency',
            contentFit: 'Content Fit',
            culturalFit: 'Cultural Fit',
        };

        return Object.entries(a.dimensionScores)
            .map(([key, score]) => ({
                key,
                label: labelMap[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()),
                score: Math.round(score as number),
            }))
            .sort((a, b) => b.score - a.score);
    });

    /** Aggregate error counts by severity. */
    errorSummary = computed(() => {
        const a = this.assessment();
        if (!a?.layers?.errorDetection?.errors) return { critical: 0, major: 0, minor: 0, total: 0 };

        let critical = 0, major = 0, minor = 0;
        for (const err of a.layers.errorDetection.errors) {
            if (err.severity === 'critical') critical++;
            else if (err.severity === 'major') major++;
            else minor++;
        }
        return { critical, major, minor, total: critical + major + minor };
    });

    /** One-line explanation summary. */
    explanationSummary = computed((): string | null => {
        const a = this.assessment();
        return a?.explanation?.summary ?? null;
    });

    /** CSS class based on score range. */
    scoreClass(score: number): string {
        if (score >= 80) return 'score-high';
        if (score >= 60) return 'score-mid';
        return 'score-low';
    }

    /** Human verdict based on score. */
    scoreVerdict(score: number): string {
        if (score >= 90) return 'Excellent';
        if (score >= 80) return 'Good';
        if (score >= 70) return 'Acceptable';
        if (score >= 60) return 'Needs Review';
        return 'Poor';
    }
}
