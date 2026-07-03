import { Component, ChangeDetectionStrategy, input, output, signal, computed, effect } from '@angular/core';
import type { InsightsStageResult, SqfAssessmentDetail, DeterministicCheck, SqfDetectedError, DiscoverySuggestion, InsightIssue } from '../workflow-runtime.models';
import { INSIGHT_CHECK_TYPES } from '../../playbooks/playbook.models';

/**
 * Displays LLM insights analysis results with support for both legacy
 * (holistic 4-dimension) and SQF (3-layer) assessment modes.
 *
 * SQF mode shows:
 *   - Layer 1: Deterministic check pass/fail results
 *   - Layer 2: Error list with MQM severity badges + text spans
 *   - Layer 3: Rubric scores as 5-point level indicators
 *   - Per-dimension score bars (dynamic, not just 4 fixed)
 *   - Layer score breakdown (L1/L2/L3)
 *
 * Reused in:
 * - Review editor (collapsible, shows prior column insights)
 * - Standalone insights panel
 */
@Component({
    selector: 'app-insights-results',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="insights-section" [class.stale]="stale()">
            <!-- Header toggle -->
            <button class="insights-header" (click)="toggleCollapse()" type="button">
                <span class="header-label">
                    <span class="header-icon">&#x1F50D;</span>
                    Stassy Analysis
                </span>
                @if (averageScore() !== null) {
                    <span class="score-summary" [class]="scoreClass(averageScore()!)">
                        {{ averageScore() }}/100
                    </span>
                }
                @if (stale()) {
                    <span class="stale-badge">outdated</span>
                }
                <span class="chevron" [class.rotated]="!isCollapsed()">&#9660;</span>
            </button>

            <!-- Loading state -->
            @if (isLoading()) {
                <div class="insights-loading">
                    <div class="spinner"></div>
                    <span>Running analysis...</span>
                </div>
            }

            <!-- Results (when expanded) -->
            @if (!isCollapsed() && results().length > 0) {
                <div class="insights-body">
                    @for (result of results(); track $index) {
                        <div class="result-block">
                            @if (stageNames()[$index]) {
                                <h5 class="stage-name">{{ stageNames()[$index] }}</h5>
                            }

                            <!-- Skipped state (record match) -->
                            @if (result.skipped) {
                                <div class="skipped-notice">
                                    <span class="skipped-icon">&#x2714;</span>
                                    Record-matched translation — insights skipped
                                </div>
                            } @else {
                                <div class="result-header">
                                    <span class="score-badge" [class]="scoreClass(result.overallScore)">
                                        Score: {{ result.overallScore }}/100
                                    </span>
                                    <span class="check-count">
                                        {{ result.passedChecks.length }} passed, {{ result.failedChecks.length }} failed
                                    </span>
                                </div>

                                @if (result.error) {
                                    <div class="insights-error">
                                        Analysis failed: {{ result.error }}
                                    </div>
                                }

                                <!-- SQF 3-Layer Mode -->
                                @if (result.assessment) {
                                    <!-- Layer Score Summary -->
                                    <div class="layer-summary">
                                        <div class="layer-pill" [class]="scoreClass(result.assessment.layers.deterministic.score)">
                                            <span class="layer-label">L1 Checks</span>
                                            <span class="layer-score">{{ result.assessment.layers.deterministic.score }}</span>
                                        </div>
                                        <div class="layer-pill" [class]="scoreClass(result.assessment.layers.errorDetection.score)">
                                            <span class="layer-label">L2 Errors</span>
                                            <span class="layer-score">{{ result.assessment.layers.errorDetection.score }}</span>
                                        </div>
                                        <div class="layer-pill" [class]="scoreClass(result.assessment.layers.qualityRubric.score)">
                                            <span class="layer-label">L3 Rubric</span>
                                            <span class="layer-score">{{ result.assessment.layers.qualityRubric.score }}</span>
                                        </div>
                                    </div>

                                    <!-- Dimension score bars (dynamic) -->
                                    @if (getDimensionEntries(result).length > 0) {
                                        <div class="check-scores-grid">
                                            @for (entry of getDimensionEntries(result); track entry.key) {
                                                <div class="check-score-row">
                                                    <span class="check-label">{{ entry.label }}</span>
                                                    <div class="score-bar-track">
                                                        <div
                                                            class="score-bar-fill"
                                                            [class]="scoreBarClass(entry.score)"
                                                            [style.width.%]="entry.score"
                                                        ></div>
                                                    </div>
                                                    <span class="check-score-value" [class]="scoreClass(entry.score)">
                                                        {{ entry.score }}
                                                    </span>
                                                </div>
                                            }
                                        </div>
                                    }

                                    <!-- Layer 1: Deterministic Checks -->
                                    @if (result.assessment.layers.deterministic.checks.length > 0) {
                                        <div class="layer-section">
                                            <button class="layer-toggle" (click)="toggleLayer('deterministic')" type="button">
                                                <span class="layer-section-title">Deterministic Checks</span>
                                                <span class="layer-section-chevron" [class.rotated]="!expandedLayers().has('deterministic')">&#9660;</span>
                                            </button>
                                            @if (expandedLayers().has('deterministic')) {
                                                <div class="det-checks">
                                                    @for (check of result.assessment.layers.deterministic.checks; track check.name) {
                                                        <div class="det-check-row">
                                                            <span class="det-icon" [class.pass]="check.passed" [class.fail]="!check.passed">
                                                                {{ check.passed ? '\u2713' : '\u2717' }}
                                                            </span>
                                                            <span class="det-name">{{ formatCheckName(check.name) }}</span>
                                                            @if (!check.passed) {
                                                                <span class="det-severity" [class]="'sev-' + check.severity">{{ check.severity }}</span>
                                                            }
                                                            @if (check.details) {
                                                                <span class="det-details">{{ check.details }}</span>
                                                            }
                                                        </div>
                                                    }
                                                </div>
                                            }
                                        </div>
                                    }

                                    <!-- Layer 2: Detected Errors (MQM) -->
                                    @if (result.assessment.layers.errorDetection.errors.length > 0) {
                                        <div class="layer-section">
                                            <button class="layer-toggle" (click)="toggleLayer('errors')" type="button">
                                                <span class="layer-section-title">
                                                    Detected Errors
                                                    <span class="error-count-badge">{{ result.assessment.layers.errorDetection.errors.length }}</span>
                                                </span>
                                                <span class="layer-section-chevron" [class.rotated]="!expandedLayers().has('errors')">&#9660;</span>
                                            </button>
                                            @if (expandedLayers().has('errors')) {
                                                <div class="errors-list">
                                                    @for (error of result.assessment.layers.errorDetection.errors; track $index) {
                                                        <div class="error-row">
                                                            <div class="error-header">
                                                                <span class="error-severity" [class]="'sev-' + error.severity">
                                                                    {{ severityLabel(error.severity) }}
                                                                </span>
                                                                <span class="error-type-key">{{ error.errorType }}</span>
                                                            </div>
                                                            @if (error.span) {
                                                                <div class="error-span">"{{ error.span }}"</div>
                                                            }
                                                            <div class="error-message">{{ error.message }}</div>
                                                            @if (error.suggestion) {
                                                                <div class="error-suggestion">&rarr; {{ error.suggestion }}</div>
                                                            }
                                                        </div>
                                                    }
                                                </div>
                                            }
                                        </div>
                                    }

                                    <!-- Layer 3: Rubric Scores -->
                                    @if (getRubricEntries(result.assessment).length > 0) {
                                        <div class="layer-section">
                                            <button class="layer-toggle" (click)="toggleLayer('rubrics')" type="button">
                                                <span class="layer-section-title">Quality Rubrics</span>
                                                <span class="layer-section-chevron" [class.rotated]="!expandedLayers().has('rubrics')">&#9660;</span>
                                            </button>
                                            @if (expandedLayers().has('rubrics')) {
                                                <div class="rubric-list">
                                                    @for (rubric of getRubricEntries(result.assessment); track rubric.key) {
                                                        <div class="rubric-row">
                                                            <span class="rubric-label">{{ rubric.label }}</span>
                                                            <div class="rubric-dots">
                                                                @for (level of [1, 2, 3, 4, 5]; track level) {
                                                                    <span
                                                                        [class]="'rubric-dot ' + (level <= rubric.score ? 'active ' + rubricDotClass(rubric.score) : '')"
                                                                    ></span>
                                                                }
                                                            </div>
                                                            <span class="rubric-score-label">{{ rubric.score }}/5</span>
                                                        </div>
                                                    }
                                                </div>
                                            }
                                        </div>
                                    }

                                    <!-- Explanation -->
                                    @if (result.assessment.explanation?.summary) {
                                        <div class="explanation-block">
                                            <span class="explanation-label">Assessment Summary</span>
                                            <p class="explanation-text">{{ result.assessment.explanation?.summary }}</p>
                                        </div>
                                    }

                                    <!-- Comprehension: Explanation Segments -->
                                    @if (hasExplanationSegments(result.assessment)) {
                                        <div class="layer-section">
                                            <button class="layer-toggle" (click)="toggleLayer('explanations')" type="button">
                                                <span class="layer-section-title">
                                                    Comprehension
                                                    <span class="segment-count-badge">{{ (result.assessment.explanation?.segments ?? []).length }}</span>
                                                </span>
                                                <span class="layer-section-chevron" [class.rotated]="!expandedLayers().has('explanations')">&#9660;</span>
                                            </button>
                                            @if (expandedLayers().has('explanations')) {
                                                <div class="segments-list">
                                                    @for (seg of result.assessment.explanation?.segments ?? []; track $index) {
                                                        <div class="segment-card">
                                                            <div class="segment-tag-row">
                                                                <span class="segment-tag" [class]="sourceTagMeta(seg.sourceTag).cssClass">
                                                                    {{ sourceTagMeta(seg.sourceTag).label }}
                                                                </span>
                                                                <span class="confidence-badge" [class]="'confidence-' + (seg.confidence || 'medium')">
                                                                    {{ seg.confidence }}
                                                                </span>
                                                                @if (seg.meaningShift) {
                                                                    <span class="meaning-shift-badge" title="Meaning intentionally adapted">⚠ Adapted</span>
                                                                }
                                                            </div>
                                                            <div class="segment-texts">
                                                                <div class="segment-text-box">
                                                                    <span class="segment-text-label">Source</span>
                                                                    <span class="segment-text-value">{{ seg.source }}</span>
                                                                </div>
                                                                <div class="segment-text-box">
                                                                    <span class="segment-text-label">Translation</span>
                                                                    <span class="segment-text-value">{{ seg.translation }}</span>
                                                                </div>
                                                            </div>
                                                            @if (seg.backTranslation) {
                                                                <div class="back-translation-row">
                                                                    <span class="segment-text-label">↩ Back-Translation</span>
                                                                    <span class="segment-text-value">{{ seg.backTranslation }}</span>
                                                                </div>
                                                            }
                                                            <div class="segment-reasoning">{{ seg.reasoning }}</div>
                                                        </div>
                                                    }
                                                </div>
                                            }
                                        </div>
                                    }

                                    <!-- Suggestions (grouped by dimension) -->
                                    @if (hasSuggestions(result.assessment)) {
                                        <div class="layer-section">
                                            <button class="layer-toggle" (click)="toggleLayer('suggestions')" type="button">
                                                <span class="layer-section-title">Improvement Suggestions</span>
                                                <span class="layer-section-chevron" [class.rotated]="!expandedLayers().has('suggestions')">&#9660;</span>
                                            </button>
                                            @if (expandedLayers().has('suggestions')) {
                                                <div class="suggestions-list">
                                                    @for (group of getSuggestionsByDimension(result.assessment); track group.dimension) {
                                                        <div class="suggestion-dimension-group">
                                                            <span class="suggestion-dimension-label">{{ group.label }}</span>
                                                            @for (s of group.sentences; track $index) {
                                                                <div class="suggestion-row">
                                                                    <div class="suggestion-content">
                                                                        <span class="suggestion-original">{{ s.original }}</span>
                                                                        <span class="suggestion-arrow">&rarr;</span>
                                                                        <span class="suggestion-improved">{{ s.suggested }}</span>
                                                                        <span class="suggestion-reason">{{ s.reason }}</span>
                                                                    </div>
                                                                    <button class="apply-btn" type="button" title="Apply this suggestion"
                                                                        (click)="applySuggestion.emit({ original: s.original, suggested: s.suggested, reason: s.reason, dimension: s.dimension, type: 'sentence' })">Apply</button>
                                                                </div>
                                                            }
                                                            @for (w of group.words; track $index) {
                                                                <div class="suggestion-row word-suggestion">
                                                                    <div class="suggestion-content">
                                                                        <span class="suggestion-original">{{ w.original }}</span>
                                                                        <span class="suggestion-arrow">&rarr;</span>
                                                                        <span class="suggestion-improved">{{ w.suggested }}</span>
                                                                        <span class="suggestion-reason">{{ w.reason }}</span>
                                                                    </div>
                                                                    <button class="apply-btn" type="button" title="Apply this suggestion"
                                                                        (click)="applySuggestion.emit({ original: w.original, suggested: w.suggested, reason: w.reason, dimension: w.dimension, type: 'word' })">Apply</button>
                                                                </div>
                                                            }
                                                        </div>
                                                    }
                                                </div>
                                            }
                                        </div>
                                    }

                                } @else {
                                    <!-- Legacy Mode (no SQF assessment) -->

                                    <!-- Per-check score bars -->
                                    @if (result.checkScores && getCheckScoreEntries(result).length > 0) {
                                        <div class="check-scores-grid">
                                            @for (entry of getCheckScoreEntries(result); track entry.type) {
                                                <div class="check-score-row">
                                                    <span class="check-label">{{ entry.label }}</span>
                                                    <div class="score-bar-track">
                                                        <div
                                                            class="score-bar-fill"
                                                            [class]="scoreBarClass(entry.score)"
                                                            [style.width.%]="entry.score"
                                                        ></div>
                                                    </div>
                                                    <span class="check-score-value" [class]="scoreClass(entry.score)">
                                                        {{ entry.score }}
                                                    </span>
                                                </div>
                                            }
                                        </div>
                                    }

                                    <!-- Issues list (legacy) -->
                                    @if (result.issues.length > 0) {
                                        <div class="issues-list">
                                            @for (issue of result.issues; track $index) {
                                                <div class="issue-row" [class]="'severity-' + issue.severity">
                                                    <span class="issue-severity-icon">{{ severityIcon(issue.severity) }}</span>
                                                    <span class="issue-type-badge">{{ checkTypeLabel(issue.type) }}</span>
                                                    <span class="issue-message">{{ issue.message }}</span>
                                                    @if (issue.suggestion) {
                                                        <div class="issue-suggestion">&rarr; {{ issue.suggestion }}</div>
                                                    }
                                                </div>
                                            }
                                        </div>
                                    }

                                    @if (result.issues.length === 0 && !result.error) {
                                        <div class="all-passed">All checks passed</div>
                                    }

                                    <!-- Check summary (legacy) -->
                                    <div class="check-summary">
                                        @if (result.passedChecks.length > 0) {
                                            <span class="passed-checks">&#10003; {{ result.passedChecks.map(checkTypeLabel).join(', ') }}</span>
                                        }
                                        @if (result.failedChecks.length > 0) {
                                            <span class="failed-checks">&#10005; {{ result.failedChecks.map(checkTypeLabel).join(', ') }}</span>
                                        }
                                    </div>
                                }
                            }
                        </div>
                    }
                </div>
            }

            @if (!isCollapsed() && discoveries().length > 0) {
                <div class="discoveries-section">
                    <button class="layer-toggle" (click)="toggleLayer('discoveries')" type="button">
                        <span class="layer-section-title">
                            Detected Terms
                            <span class="discovery-count">{{ discoveries().length }}</span>
                        </span>
                        <span class="layer-section-chevron" [class.rotated]="!expandedLayers().has('discoveries')">&#9660;</span>
                    </button>
                    @if (expandedLayers().has('discoveries')) {
                        <div class="discoveries-list">
                            <p class="section-context">These terms appear in your text and are not yet captured as Records.</p>
                            @for (d of discoveries(); track d.id) {
                                <div class="discovery-card" [class.accepted]="acceptedIds().has(d.id)">
                                    <div class="discovery-terms">
                                        <span class="discovery-source">{{ d.sourceTerm }}</span>
                                        <span class="discovery-arrow">&rarr;</span>
                                        <span class="discovery-target">{{ d.targetTerm }}</span>
                                    </div>
                                    @if (d.reason) {
                                        <div class="discovery-reason">{{ d.reason }}</div>
                                    }
                                    @if (d.confidence != null) {
                                        <span class="discovery-confidence"
                                              [class.high]="d.confidence >= 0.8"
                                              [class.medium]="d.confidence >= 0.5 && d.confidence < 0.8">
                                            {{ (d.confidence * 100).toFixed(0) }}%
                                        </span>
                                    }
                                    @if (matchingIssue(d); as issue) {
                                        <div class="discovery-issue-link">
                                            <span class="issue-link-icon">&#9888;</span>
                                            <span class="issue-link-text">Add as Record to prevent this issue in future translations</span>
                                        </div>
                                    }
                                    <div class="discovery-actions">
                                        <button class="apply-btn" (click)="onAccept(d.id)">Accept</button>
                                        <button class="dismiss-btn" (click)="dismissDiscovery.emit(d.id)">Dismiss</button>
                                    </div>
                                </div>
                            }
                        </div>
                    }
                </div>
            }

            @if (toastMessage()) {
                <div class="toast-notification">{{ toastMessage() }}</div>
            }

            @if (!isCollapsed() && results().length === 0 && !isLoading() && discoveries().length === 0) {
                <div class="no-results">No analysis results available</div>
            }
        </div>
    `,
    styles: [`
        :host { display: block; }

        .insights-section {
            border: 1px solid #e5e7eb;
            border-radius: 8px;
            overflow: hidden;
        }

        .insights-header {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            padding: 10px 14px;
            background: #f9fafb;
            border: none;
            cursor: pointer;
            font-size: 13px;
            font-weight: 600;
            color: #374151;
            text-align: left;
        }
        .insights-header:hover {
            background: #f3f4f6;
        }

        .header-label {
            display: flex;
            align-items: center;
            gap: 6px;
            flex: 1;
        }
        .header-icon { font-size: 14px; }

        .score-summary {
            padding: 2px 8px;
            border-radius: 12px;
            font-size: 12px;
            font-weight: 600;
        }

        .chevron {
            font-size: 10px;
            color: #9ca3af;
            transition: transform 0.2s ease;
        }
        .chevron.rotated { transform: rotate(-90deg); }

        .insights-loading {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 12px 14px;
            color: #6b7280;
            font-size: 13px;
        }

        .spinner {
            width: 16px;
            height: 16px;
            border: 2px solid #e5e7eb;
            border-top-color: var(--copper, #b87333);
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        .insights-body {
            padding: 12px 14px;
            display: flex;
            flex-direction: column;
            gap: 16px;
        }

        .result-block {
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .stage-name {
            margin: 0;
            font-size: 12px;
            font-weight: 600;
            color: #6b7280;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }

        /* ── Skipped state ── */
        .skipped-notice {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 10px 12px;
            background: #f0fdf4;
            border: 1px solid #bbf7d0;
            border-radius: 6px;
            color: #166534;
            font-size: 13px;
            font-weight: 500;
        }
        .skipped-icon { font-size: 16px; }

        .result-header {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .score-badge {
            display: inline-flex;
            padding: 2px 8px;
            border-radius: 12px;
            font-size: 12px;
            font-weight: 600;
        }
        .score-high { background: #dcfce7; color: #166534; }
        .score-medium { background: #fef9c3; color: #854d0e; }
        .score-low { background: #fecaca; color: #991b1b; }

        .check-count {
            font-size: 11px;
            color: #9ca3af;
        }

        /* ── Layer Summary Pills ── */
        .layer-summary {
            display: flex;
            gap: 6px;
            flex-wrap: wrap;
        }

        .layer-pill {
            display: flex;
            align-items: center;
            gap: 4px;
            padding: 3px 8px;
            border-radius: 10px;
            font-size: 11px;
            font-weight: 600;
        }
        .layer-label {
            opacity: 0.85;
            font-weight: 500;
        }

        /* ── Dimension Score Bars ── */
        .check-scores-grid {
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 4px 0;
        }

        .check-score-row {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .check-label {
            font-size: 12px;
            font-weight: 500;
            color: #374151;
            min-width: 100px;
            flex-shrink: 0;
        }

        .score-bar-track {
            flex: 1;
            height: 8px;
            background: #f3f4f6;
            border-radius: 4px;
            overflow: hidden;
        }

        .score-bar-fill {
            height: 100%;
            border-radius: 4px;
            transition: width 0.4s ease;
        }
        .score-bar-fill.bar-high { background: #22c55e; }
        .score-bar-fill.bar-medium { background: #eab308; }
        .score-bar-fill.bar-low { background: #ef4444; }

        .check-score-value {
            font-size: 12px;
            font-weight: 600;
            min-width: 28px;
            text-align: right;
        }

        /* ── Layer Sections (collapsible) ── */
        .layer-section {
            border: 1px solid #f0f0f0;
            border-radius: 6px;
            overflow: hidden;
        }

        .layer-toggle {
            display: flex;
            align-items: center;
            width: 100%;
            padding: 6px 10px;
            background: #fafafa;
            border: none;
            cursor: pointer;
            font-size: 12px;
            font-weight: 600;
            color: #4b5563;
            text-align: left;
        }
        .layer-toggle:hover { background: #f5f5f5; }

        .layer-section-title {
            flex: 1;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .layer-section-chevron {
            font-size: 9px;
            color: #9ca3af;
            transition: transform 0.2s ease;
        }
        .layer-section-chevron.rotated { transform: rotate(-90deg); }

        .error-count-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 18px;
            height: 18px;
            padding: 0 5px;
            border-radius: 9px;
            background: #fecaca;
            color: #991b1b;
            font-size: 10px;
            font-weight: 700;
        }

        /* ── Layer 1: Deterministic Checks ── */
        .det-checks {
            padding: 6px 10px;
            display: flex;
            flex-direction: column;
            gap: 3px;
        }

        .det-check-row {
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 12px;
            padding: 2px 0;
        }

        .det-icon {
            font-size: 13px;
            font-weight: 700;
            flex-shrink: 0;
            width: 16px;
            text-align: center;
        }
        .det-icon.pass { color: #16a34a; }
        .det-icon.fail { color: #dc2626; }

        .det-name {
            font-weight: 500;
            color: #374151;
        }

        .det-severity {
            font-size: 10px;
            padding: 0 5px;
            border-radius: 3px;
            font-weight: 600;
            text-transform: uppercase;
        }

        .det-details {
            color: #6b7280;
            font-size: 11px;
        }

        /* ── Layer 2: Error List (MQM) ── */
        .errors-list {
            padding: 6px 10px;
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .error-row {
            padding: 6px 8px;
            background: #fefefe;
            border: 1px solid #f0f0f0;
            border-radius: 4px;
        }

        .error-header {
            display: flex;
            align-items: center;
            gap: 6px;
            margin-bottom: 3px;
        }

        .error-severity {
            display: inline-flex;
            padding: 1px 6px;
            border-radius: 3px;
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
        }

        .sev-critical { background: #fecaca; color: #991b1b; }
        .sev-major { background: #fed7aa; color: #9a3412; }
        .sev-minor { background: #fef9c3; color: #854d0e; }

        .error-type-key {
            font-size: 11px;
            color: #6b7280;
            font-family: monospace;
        }

        .error-span {
            font-size: 12px;
            color: #7c3aed;
            font-style: italic;
            padding: 2px 0;
        }

        .error-message {
            font-size: 12px;
            color: #374151;
        }

        .error-suggestion {
            font-size: 12px;
            color: #059669;
            margin-top: 2px;
        }

        /* ── Layer 3: Rubric Scores ── */
        .rubric-list {
            padding: 8px 10px;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }

        .rubric-row {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .rubric-label {
            font-size: 12px;
            font-weight: 500;
            color: #374151;
            min-width: 100px;
            flex-shrink: 0;
        }

        .rubric-dots {
            display: flex;
            gap: 4px;
        }

        .rubric-dot {
            width: 14px;
            height: 14px;
            border-radius: 50%;
            background: #e5e7eb;
            transition: background 0.2s ease;
        }
        .rubric-dot.active { background: #d1d5db; }
        .rubric-dot.dot-high { background: #22c55e; }
        .rubric-dot.dot-medium { background: #eab308; }
        .rubric-dot.dot-low { background: #ef4444; }

        .rubric-score-label {
            font-size: 11px;
            font-weight: 600;
            color: #6b7280;
            min-width: 28px;
        }

        /* ── Explanation ── */
        .explanation-block {
            padding: 8px 10px;
            background: #f8fafc;
            border-radius: 6px;
            border: 1px solid #e2e8f0;
        }

        .explanation-label {
            font-size: 11px;
            font-weight: 600;
            color: #6b7280;
            text-transform: uppercase;
            letter-spacing: 0.3px;
        }

        .explanation-text {
            font-size: 12px;
            color: #374151;
            line-height: 1.5;
            margin: 4px 0 0 0;
        }

        /* ── Comprehension Segments ── */
        .segment-count-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 18px;
            height: 18px;
            padding: 0 5px;
            border-radius: 9px;
            background: #e0e7ff;
            color: #3730a3;
            font-size: 10px;
            font-weight: 700;
        }

        .segments-list {
            padding: 6px 10px;
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .segment-card {
            padding: 8px 10px;
            background: #fefefe;
            border: 1px solid #f0f0f0;
            border-radius: 6px;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }

        .segment-tag-row {
            display: flex;
            align-items: center;
            gap: 6px;
        }

        .segment-tag {
            display: inline-flex;
            padding: 1px 8px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.3px;
        }

        /* Tag Colors (STASSY palette) */
        .tag-tone     { background: #f5e6d3; color: #92541e; }
        .tag-rule     { background: #dbeafe; color: #1e40af; }
        .tag-vocab    { background: #dcfce7; color: #166534; }
        .tag-example  { background: #ede9fe; color: #5b21b6; }
        .tag-decision { background: #fef3c7; color: #92400e; }
        .tag-mode     { background: #ccfbf1; color: #115e59; }
        .tag-general  { background: #f3f4f6; color: #4b5563; }

        .segment-texts {
            display: flex;
            gap: 8px;
        }

        .segment-text-box {
            flex: 1;
            padding: 6px 8px;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            min-width: 0;
        }

        .segment-text-label {
            display: block;
            font-size: 10px;
            font-weight: 600;
            color: #9ca3af;
            text-transform: uppercase;
            letter-spacing: 0.3px;
            margin-bottom: 2px;
        }

        .segment-text-value {
            font-size: 12px;
            color: #374151;
            line-height: 1.4;
            word-break: break-word;
        }

        .segment-reasoning {
            font-size: 12px;
            color: #374151;
            line-height: 1.5;
            padding: 0 2px;
        }

        /* Back-Translation row */
        .back-translation-row {
            padding: 5px 8px;
            background: #fffbeb;
            border: 1px solid #fde68a;
            border-radius: 4px;
        }

        /* Confidence badge */
        .confidence-badge {
            display: inline-flex;
            padding: 1px 6px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.3px;
        }
        .confidence-high   { background: #dcfce7; color: #166534; }
        .confidence-medium { background: #fef3c7; color: #92400e; }
        .confidence-low    { background: #fee2e2; color: #991b1b; }

        /* Meaning-shift badge */
        .meaning-shift-badge {
            display: inline-flex;
            padding: 1px 6px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 600;
            background: #fef3c7;
            color: #92400e;
        }

        @media (max-width: 400px) {
            .segment-texts { flex-direction: column; }
        }

        /* ── Suggestions ── */
        .suggestions-list {
            padding: 6px 10px;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }

        .suggestion-row {
            display: flex;
            align-items: baseline;
            gap: 8px;
            font-size: 12px;
            padding: 4px 0;
            border-bottom: 1px solid #f5f5f5;
        }
        .suggestion-row:last-child { border-bottom: none; }

        .suggestion-content {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
            align-items: baseline;
            flex: 1;
            min-width: 0;
        }

        .apply-btn {
            flex-shrink: 0;
            padding: 2px 8px;
            font-size: 11px;
            font-weight: 500;
            color: #B87333;
            background: transparent;
            border: 1px solid #B87333;
            border-radius: 4px;
            cursor: pointer;
            transition: background 0.15s, color 0.15s;
            white-space: nowrap;
        }
        .apply-btn:hover {
            background: #B87333;
            color: #fff;
        }

        .suggestion-original {
            color: #991b1b;
            text-decoration: line-through;
        }

        .suggestion-arrow {
            color: #9ca3af;
        }

        .suggestion-improved {
            color: #166534;
            font-weight: 500;
        }

        .suggestion-reason {
            width: 100%;
            font-size: 11px;
            color: #6b7280;
            margin-left: 20px;
        }

        .word-suggestion {
            font-size: 11px;
        }

        /* ── Legacy styles ── */
        .insights-error {
            padding: 8px 12px;
            background: #fef2f2;
            border: 1px solid #fecaca;
            border-radius: 6px;
            color: #991b1b;
            font-size: 13px;
        }

        .issues-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }

        .issue-row {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            padding: 6px 0;
            border-bottom: 1px solid #f0f0f0;
            align-items: baseline;
            font-size: 13px;
        }
        .issue-row:last-child { border-bottom: none; }

        .issue-severity-icon { flex-shrink: 0; }
        .severity-error .issue-severity-icon { color: var(--status-error, #ef4444); }
        .severity-warning .issue-severity-icon { color: var(--copper, #b87333); }
        .severity-info .issue-severity-icon { color: #3b82f6; }

        .issue-type-badge {
            font-size: 11px;
            padding: 1px 6px;
            border-radius: 4px;
            background: #f3f4f6;
            color: #374151;
            text-transform: capitalize;
            flex-shrink: 0;
        }

        .issue-message {
            color: #374151;
        }

        .issue-suggestion {
            width: 100%;
            font-size: 12px;
            color: #6b7280;
            margin-left: 24px;
        }

        .all-passed {
            padding: 8px 12px;
            background: #f0fdf4;
            border-radius: 6px;
            color: #166534;
            font-size: 13px;
        }

        .check-summary {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            font-size: 11px;
        }
        .passed-checks { color: #166534; }
        .failed-checks { color: #991b1b; }

        .no-results {
            padding: 12px 14px;
            color: #9ca3af;
            font-size: 13px;
        }

        /* Dimension group labels for suggestions */
        .suggestion-dimension-group { margin-bottom: 8px; }
        .suggestion-dimension-label {
            display: inline-block;
            font-size: 11px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: #6b7280;
            padding: 2px 8px;
            background: #f3f4f6;
            border-radius: 4px;
            margin-bottom: 6px;
        }

        /* Stale indicator — scores are based on previous text */
        .insights-section.stale { opacity: 0.6; }
        .stale-badge {
            font-size: 10px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            padding: 2px 6px;
            border-radius: 4px;
            background: #fef3c7;
            color: #92400e;
        }

        /* ── Discoveries Section ── */

        .discoveries-section {
            border-top: 1px solid #e5e7eb;
            padding: 0;
        }

        .discoveries-list {
            display: flex;
            flex-direction: column;
            gap: 8px;
            padding: 10px 14px;
        }

        .discovery-card {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            padding: 8px 12px;
            border: 1px solid #e5e7eb;
            border-radius: 6px;
            background: #fafafa;
            font-size: 13px;
            transition: opacity 0.2s ease;
        }

        .discovery-terms {
            display: flex;
            align-items: center;
            gap: 6px;
            flex: 1;
            min-width: 0;
        }

        .discovery-source {
            font-weight: 600;
            color: #1f2937;
        }

        .discovery-arrow {
            color: #9ca3af;
            flex-shrink: 0;
        }

        .discovery-target {
            color: #374151;
        }

        .discovery-reason {
            width: 100%;
            font-size: 12px;
            color: #6b7280;
            font-style: italic;
        }

        .discovery-confidence {
            font-size: 11px;
            font-weight: 600;
            padding: 1px 6px;
            border-radius: 4px;
            background: #fee2e2;
            color: #991b1b;
        }
        .discovery-confidence.high {
            background: #dcfce7;
            color: #166534;
        }
        .discovery-confidence.medium {
            background: #fef3c7;
            color: #92400e;
        }

        .discovery-count {
            font-size: 11px;
            font-weight: 600;
            padding: 1px 6px;
            border-radius: 10px;
            background: #B87333;
            color: white;
            margin-left: 4px;
        }

        .discovery-actions {
            display: flex;
            gap: 6px;
            margin-left: auto;
        }

        .dismiss-btn {
            padding: 3px 10px;
            border: 1px solid #d1d5db;
            border-radius: 4px;
            background: transparent;
            font-size: 12px;
            color: #6b7280;
            cursor: pointer;
            transition: all 0.15s ease;
        }
        .dismiss-btn:hover {
            background: #f3f4f6;
            color: #374151;
        }

        .section-context {
            font-size: 0.75rem;
            color: #888;
            margin: 0 0 0.5rem 0;
            font-style: italic;
        }

        .discovery-card.accepted {
            opacity: 0.4;
            pointer-events: none;
            transition: opacity 0.3s ease;
        }

        .discovery-issue-link {
            width: 100%;
            display: flex;
            align-items: center;
            gap: 4px;
            font-size: 11px;
            color: #92400e;
            background: #fef3c7;
            padding: 3px 8px;
            border-radius: 4px;
        }

        .issue-link-icon {
            font-size: 12px;
        }

        .toast-notification {
            position: fixed;
            bottom: 24px;
            left: 50%;
            transform: translateX(-50%);
            background: #166534;
            color: white;
            min-height: 2.75rem;
    padding: 0 1rem;
            border-radius: 8px;
            font-size: 13px;
            font-weight: 500;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            z-index: 9999;
            animation: toast-in 0.3s ease, toast-out 0.3s ease 2.2s forwards;
        }

        @keyframes toast-in {
            from { opacity: 0; transform: translateX(-50%) translateY(10px); }
            to { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
        @keyframes toast-out {
            from { opacity: 1; }
            to { opacity: 0; }
        }
    `],
})
/**
 * Collapsible panel displaying LLM insights analysis results.
 * Supports both legacy (holistic) and SQF (3-layer) assessment modes.
 * Used inside the ReviewEditorComponent modal for pipeline translations.
 */
export class InsightsResultsComponent {
    /** Insights analysis results — one entry per completed insights stage. */
    results = input<readonly InsightsStageResult[]>([]);
    /** Stage names for section headers, indexed by position in `results`. */
    stageNames = input<readonly string[]>([]);
    /** True while an insights stage is running (shows loading indicator). */
    isLoading = input<boolean>(false);
    /** Initial collapsed state from parent (user can override via toggle). */
    collapsed = input<boolean>(true);
    /** True when the displayed text has been edited since this assessment ran. */
    stale = input<boolean>(false);
    /** Record suggestions relevant to the current translation, surfaced inline. */
    discoveries = input<readonly DiscoverySuggestion[]>([]);

    /** Emitted when the user clicks "Apply" on a suggestion. Parent replaces text. */
    applySuggestion = output<{ original: string; suggested: string; reason: string; dimension: string; type: 'word' | 'sentence' }>();
    /** Emitted when the user accepts a discovery suggestion (creates Record). */
    acceptDiscovery = output<string>();
    /** Emitted when the user dismisses a discovery suggestion. */
    dismissDiscovery = output<string>();

    /** Local mutable collapse state — synced from input on change, toggled by user click. */
    isCollapsed = signal(true);

    /** Tracks which layer sections are expanded (SQF mode). */
    expandedLayers = signal<Set<string>>(new Set(['errors', 'discoveries']));

    constructor() {
        // Sync collapsed input to isCollapsed signal
        effect(() => this.isCollapsed.set(this.collapsed()));
    }

    /** Arithmetic mean of all result overallScores, or null if no results. */
    averageScore = computed(() => {
        const r = this.results();
        if (r.length === 0) return null;
        const scored = r.filter(res => !res.skipped);
        if (scored.length === 0) return 100; // All skipped = perfect
        const total = scored.reduce((sum, res) => sum + res.overallScore, 0);
        return Math.round(total / scored.length);
    });

    /** Toggles the collapsed/expanded state of the insights panel. */
    toggleCollapse(): void {
        this.isCollapsed.update(v => !v);
    }

    /** Toggle a layer section open/closed. */
    toggleLayer(layerKey: string): void {
        this.expandedLayers.update(set => {
            const next = new Set(set);
            if (next.has(layerKey)) {
                next.delete(layerKey);
            } else {
                next.add(layerKey);
            }
            return next;
        });
    }

    /** Returns a CSS class based on score thresholds (high >= 80, medium >= 50, low < 50). */
    scoreClass(score: number): string {
        if (score >= 80) return 'score-high';
        if (score >= 50) return 'score-medium';
        return 'score-low';
    }

    /** Maps an issue severity to its unicode icon. */
    severityIcon(severity: string): string {
        switch (severity) {
            case 'error': return '\u26D4';
            case 'warning': return '\u26A0';
            case 'info': return '\u2139';
            default: return '\u2022';
        }
    }

    /** Maps MQM severity to a display label. */
    severityLabel(severity: string): string {
        switch (severity) {
            case 'critical': return 'CRITICAL';
            case 'major': return 'MAJOR';
            case 'minor': return 'MINOR';
            default: return severity.toUpperCase();
        }
    }

    /** Returns a CSS class for the score progress bar. */
    scoreBarClass(score: number): string {
        if (score >= 80) return 'bar-high';
        if (score >= 50) return 'bar-medium';
        return 'bar-low';
    }

    /** CSS class for rubric dots based on score level. */
    rubricDotClass(score: number): string {
        if (score >= 4) return 'dot-high';
        if (score >= 3) return 'dot-medium';
        return 'dot-low';
    }

    /** Format a check name from snake_case to readable form. */
    formatCheckName(name: string): string {
        return name
            .replace(/^custom_/, '')
            .replace(/_/g, ' ')
            .replace(/\b\w/g, c => c.toUpperCase());
    }

    /**
     * User-facing labels for known quality dimensions.
     * Dynamic dimensions use their key as fallback (title-cased).
     */
    private readonly DIMENSION_LABELS: Record<string, string> = {
        // Static dimensions (always present)
        playbookAccuracy: 'Playbook',
        grammar: 'Grammar',
        contentFit: 'Content Fit',
        culturalFit: 'Cultural Fit',
        // Scaffold mandatory rubric dimensions
        legalPrecision: 'Legal Precision',
        emotionalResonance: 'Emotional Resonance',
        displayFit: 'Display Fit',
        supportClarity: 'Support Clarity',
        instructionPrecision: 'Instruction Precision',
        uiConsistency: 'UI Consistency',
        // Dimension Catalog v2 — 17 dynamic dimensions
        voiceAlignment: 'Voice Alignment',
        brandConsistency: 'Brand Consistency',
        emotionalImpact: 'Emotional Impact',
        creativeAdaptation: 'Creative Adaptation',
        literalFidelity: 'Literal Fidelity',
        readabilitySimplicity: 'Readability & Simplicity',
        conciseness: 'Conciseness',
        formalityRegister: 'Formality Register',
        technicalAccuracy: 'Technical Accuracy',
        regulatoryCompliance: 'Regulatory Compliance',
        safetyCriticality: 'Safety Criticality',
        resolutionClarity: 'Resolution Clarity',
        actionOrientation: 'Action Orientation',
        instructionalClarity: 'Instructional Clarity',
        audienceAppropriateness: 'Audience Appropriateness',
        accessibilityInclusivity: 'Accessibility & Inclusivity',
        layoutAwareness: 'Layout Awareness',
        // Legacy (deprecated, kept for backward compat with old scores)
        terminologyConsistency: 'Terminology Consistency',
        ctaEffectiveness: 'CTA Effectiveness',
    };

    /**
     * Map internal InsightCheckType key to user-facing label.
     */
    checkTypeLabel = (type: string): string => {
        const entry = INSIGHT_CHECK_TYPES.find(ct => ct.type === type);
        return entry?.label ?? this.DIMENSION_LABELS[type] ?? this.titleCase(type);
    };

    /** Title-case a camelCase or snake_case key. */
    private titleCase(key: string): string {
        return key
            .replace(/([A-Z])/g, ' $1')
            .replace(/_/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/^\w/, c => c.toUpperCase());
    }

    /**
     * Static dimension display order — these are shown first.
     * Dynamic dimensions (from playbook quality profile) follow alphabetically.
     */
    private readonly STATIC_DIMENSION_ORDER = ['playbookAccuracy', 'grammar', 'contentFit', 'culturalFit'];

    /**
     * Get dimension entries for SQF mode — uses assessment.dimensionScores
     * which contains both static and dynamic dimensions.
     * Static dims are shown first in a fixed order, dynamic dims follow alphabetically.
     */
    getDimensionEntries(result: InsightsStageResult): { key: string; label: string; score: number }[] {
        if (result.assessment?.dimensionScores) {
            const scores = result.assessment.dimensionScores;
            const entries: { key: string; label: string; score: number }[] = [];

            // Static dimensions first (fixed order)
            for (const key of this.STATIC_DIMENSION_ORDER) {
                if (key in scores) {
                    entries.push({ key, label: this.DIMENSION_LABELS[key] ?? key, score: scores[key] });
                }
            }

            // Dynamic dimensions alphabetically
            const dynamicKeys = Object.keys(scores)
                .filter(k => !this.STATIC_DIMENSION_ORDER.includes(k))
                .sort();
            for (const key of dynamicKeys) {
                entries.push({ key, label: this.DIMENSION_LABELS[key] ?? this.titleCase(key), score: scores[key] });
            }

            return entries;
        }
        // Fallback to legacy checkScores (map type→key for compatibility)
        return this.getCheckScoreEntries(result).map(e => ({
            key: e.type,
            label: e.label,
            score: e.score,
        }));
    }

    /** Get rubric entries from the assessment for display. */
    getRubricEntries(assessment: SqfAssessmentDetail): { key: string; label: string; score: number }[] {
        if (!assessment.layers.qualityRubric.rubricScores) return [];
        return Object.entries(assessment.layers.qualityRubric.rubricScores)
            .map(([key, score]) => ({
                key,
                label: this.DIMENSION_LABELS[key] ?? this.titleCase(key),
                score,
            }));
    }

    /** Group suggestions by their dimension tag for display. */
    getSuggestionsByDimension(assessment: SqfAssessmentDetail): {
        dimension: string;
        label: string;
        sentences: readonly { original: string; suggested: string; reason: string; dimension: string }[];
        words: readonly { original: string; suggested: string; context: string; reason: string; dimension: string }[];
    }[] {
        const s = assessment.suggestions;
        if (!s) return [];

        const groups = new Map<string, {
            sentences: { original: string; suggested: string; reason: string; dimension: string }[];
            words: { original: string; suggested: string; context: string; reason: string; dimension: string }[];
        }>();

        const ensure = (dim: string) => {
            if (!groups.has(dim)) groups.set(dim, { sentences: [], words: [] });
            return groups.get(dim)!;
        };

        for (const sent of s.sentences ?? []) {
            ensure(sent.dimension ?? 'general').sentences.push(sent as any);
        }
        for (const w of s.words ?? []) {
            ensure(w.dimension ?? 'general').words.push(w as any);
        }

        return [...groups.entries()].map(([dimension, data]) => ({
            dimension,
            label: this.DIMENSION_LABELS[dimension] ?? this.titleCase(dimension),
            sentences: data.sentences,
            words: data.words,
        }));
    }

    /** Check if the assessment has any suggestions. */
    hasSuggestions(assessment: SqfAssessmentDetail): boolean {
        const s = assessment.suggestions;
        if (!s) return false;
        return (s.sentences?.length ?? 0) > 0 || (s.words?.length ?? 0) > 0;
    }

    /** Check if the assessment has explanation segments to display. */
    hasExplanationSegments(assessment: SqfAssessmentDetail): boolean {
        return (assessment.explanation?.segments?.length ?? 0) > 0;
    }

    /** Map source_tag to human-readable label and badge CSS class. */
    sourceTagMeta(tag: string): { label: string; cssClass: string } {
        switch (tag) {
            case 'playbook-tone':    return { label: 'Tone',       cssClass: 'tag-tone' };
            case 'playbook-rule':    return { label: 'Rule',       cssClass: 'tag-rule' };
            case 'playbook-vocab':   return { label: 'Vocabulary', cssClass: 'tag-vocab' };
            case 'playbook-example': return { label: 'Example',    cssClass: 'tag-example' };
            case 'decision':         return { label: 'Decision',   cssClass: 'tag-decision' };
            case 'mode':             return { label: 'Mode',       cssClass: 'tag-mode' };
            default:                 return { label: 'General',    cssClass: 'tag-general' };
        }
    }

    /**
     * Legacy mode: Extract score dimension entries in a fixed display order.
     * Order: playbookAccuracy -> grammar -> contentFit -> culturalFit.
     */
    getCheckScoreEntries(result: InsightsStageResult): { type: string; label: string; score: number }[] {
        if (!result.checkScores) return [];
        const dimensionOrder = ['playbookAccuracy', 'grammar', 'contentFit', 'culturalFit'];
        return dimensionOrder
            .filter(dim => dim in result.checkScores!)
            .map(dim => ({
                type: dim,
                label: this.DIMENSION_LABELS[dim] ?? dim,
                score: result.checkScores![dim],
            }));
    }

    // ── Discovery UX Enhancements ───────────────────────────────────────────

    /** IDs of recently accepted discoveries — used for fade-out animation. */
    acceptedIds = signal<Set<string>>(new Set());

    /** Toast message shown after accept — auto-clears after 2.5s. */
    toastMessage = signal<string>('');

    private toastTimer: ReturnType<typeof setTimeout> | null = null;

    /** Accept a discovery: emit to parent, show toast, fade card out. */
    onAccept(id: string): void {
        const d = this.discoveries().find(disc => disc.id === id);
        this.acceptedIds.update(set => { const next = new Set(set); next.add(id); return next; });

        // Show toast
        const label = d ? `Record created: ${d.sourceTerm} → ${d.targetTerm}` : 'Record created';
        this.toastMessage.set(label);
        if (this.toastTimer) clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => this.toastMessage.set(''), 2500);

        // Emit to parent after short delay (let fade-out animation play)
        setTimeout(() => this.acceptDiscovery.emit(id), 300);
    }

    /**
     * Check if a discovery's sourceTerm matches any terminology/consistency issue.
     * Returns the first matching issue, or null.
     */
    matchingIssue(d: DiscoverySuggestion): InsightIssue | null {
        const term = d.sourceTerm.toLowerCase();
        for (const result of this.results()) {
            for (const issue of result.issues) {
                if (issue.type !== 'terminology' && issue.type !== 'tone-consistency') continue;
                if (issue.message.toLowerCase().includes(term)) return issue;
            }
        }
        return null;
    }
}
