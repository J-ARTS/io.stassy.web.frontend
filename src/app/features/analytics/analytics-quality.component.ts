// ============================================================================
// ANALYTICS COMPONENT — Playbook Quality Analytics Dashboard
// ============================================================================
// Displays quality trends, error breakdowns, and recent scores per playbook.
// Uses Chart.js for visualizations with STASSY Copper-Theming.

import {
    Component, signal, computed, inject, OnInit, OnDestroy, DestroyRef,
    PLATFORM_ID, ElementRef, AfterViewInit, ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, takeUntil, forkJoin } from 'rxjs';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AnalyticsService } from './analytics.service';
import { ApiService } from '../../core/services/api.service';
import type { DailyTrend, ErrorBreakdownItem, ScoreRecord, ScoreDetail, AnalyticsSummary, CalibrationResult } from './analytics.models';
import type { BrandVoice } from '../translate/translate.models';
import { WasteRateComponent } from './waste-rate.component';
import { TerminologyComplianceComponent } from './terminology-compliance.component';
import { EditPatternsComponent } from './edit-patterns.component';
import { ErrorRecurrenceComponent } from './error-recurrence.component';
import { CalibrationDriftComponent } from './calibration-drift.component';

// Chart.js lazy import (SSR-safe)
type ChartType = import('chart.js').Chart;

@Component({
    selector: 'app-analytics-quality',
    standalone: true,
    imports: [CommonModule, FormsModule, WasteRateComponent, TerminologyComplianceComponent, EditPatternsComponent, ErrorRecurrenceComponent, CalibrationDriftComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="analytics-page">
        <!-- Header -->
        <header class="analytics-header">
            <div>
                <h1 class="analytics-title">Quality Analytics</h1>
                <p class="analytics-subtitle">Track translation quality trends and identify improvement areas</p>
            </div>
            <div class="header-controls">
                <select class="playbook-select" [ngModel]="selectedPlaybookKey()" (ngModelChange)="onPlaybookChange($event)">
                    <option value="">Select Playbook</option>
                    @for (pb of playbooks(); track pb.id) {
                        <option [value]="pb.id">{{ pb.name }}</option>
                    }
                </select>
                <select class="period-select" [ngModel]="selectedDays()" (ngModelChange)="onPeriodChange($event)">
                    <option [value]="7">7 days</option>
                    <option [value]="14">14 days</option>
                    <option [value]="30">30 days</option>
                    <option [value]="60">60 days</option>
                    <option [value]="90">90 days</option>
                </select>
                @if (availableLangPairs().length > 1) {
                    <select class="lang-pair-select" [ngModel]="selectedLangPair()" (ngModelChange)="onLangPairChange($event)">
                        <option value="">All language pairs</option>
                        @for (pair of availableLangPairs(); track pair.sourceLang + pair.targetLang) {
                            <option [value]="pair.sourceLang + '→' + pair.targetLang">
                                {{ pair.sourceLang }} → {{ pair.targetLang }}
                            </option>
                        }
                    </select>
                }
                @if (selectedPlaybookKey()) {
                    <div class="export-dropdown">
                        <button class="action-btn-outline" (click)="toggleExportMenu()">Export</button>
                        @if (showExportMenu()) {
                            <div class="export-menu">
                                <button class="export-option" (click)="exportTrends()">Trends CSV</button>
                                <button class="export-option" (click)="exportScores()">Scores CSV</button>
                            </div>
                        }
                    </div>
                }
            </div>
        </header>

        @if (!selectedPlaybookKey()) {
            <!-- Empty state -->
            <div class="empty-state">
                <div class="empty-icon">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>
                    </svg>
                </div>
                <h2>Select a Playbook</h2>
                <p>Choose a playbook to view its quality analytics and score trends.</p>
            </div>
        } @else if (isLoading()) {
            <div class="loading-state">
                <div class="loading-spinner"></div>
                <p>Loading analytics...</p>
            </div>
        } @else {
            <!-- KPI Cards -->
            <div class="kpi-grid">
                <div class="kpi-card">
                    <div class="kpi-label">Avg. Score</div>
                    <div class="kpi-value" [class]="scoreClass(summary()?.avgOverallScore)">
                        {{ summary()?.avgOverallScore ?? '--' }}
                    </div>
                    <div class="kpi-detail">Last {{ selectedDays() }} days</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-label">Translations</div>
                    <div class="kpi-value">{{ summary()?.totalTranslations ?? 0 }}</div>
                    <div class="kpi-detail">Last {{ selectedDays() }} days</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-label">Record Match Rate</div>
                    <div class="kpi-value">{{ summary()?.recordMatchRate ?? 0 }}%</div>
                    <div class="kpi-detail">{{ summary()?.recordMatchCount ?? 0 }} matches</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-label">Avg. Errors</div>
                    <div class="kpi-value">{{ summary()?.avgErrorsPerTranslation ?? '--' }}</div>
                    <div class="kpi-detail">per translation</div>
                </div>
                @if (calibration(); as cal) {
                    <div class="kpi-card">
                        <div class="kpi-label">Team Calibration</div>
                        <div class="kpi-value" [class]="calClass(cal.calibrationScore)">
                            {{ cal.calibrationScore }}%
                        </div>
                        <div class="kpi-detail">{{ cal.reviewerCount }} reviewers</div>
                    </div>
                }
                @if (apiUsageTotal() > 0) {
                    <div class="kpi-card">
                        <div class="kpi-label">API Requests</div>
                        <div class="kpi-value">{{ apiUsageTotal() }}</div>
                        <div class="kpi-detail">this month</div>
                    </div>
                }
            </div>

            <!-- Charts Row -->
            <div class="charts-row">
                <div class="chart-card chart-wide">
                    <div class="chart-header">
                        <h3 class="chart-title">Score Trend</h3>
                        <label class="dimension-toggle">
                            <input type="checkbox" [checked]="showDimensions()" (change)="toggleDimensions()">
                            <span>Brand Voice Dimensions</span>
                        </label>
                    </div>
                    <div class="chart-container">
                        <canvas #trendChart></canvas>
                    </div>
                </div>
                <div class="chart-card">
                    <h3 class="chart-title">Error Types</h3>
                    @if (errorBreakdownTruncated()) {
                        <div class="truncation-warning">
                            ⚠️ Based on the last 10,000 assessments — breakdown is approximate.
                        </div>
                    }
                    <div class="chart-container">
                        <canvas #errorChart></canvas>
                    </div>
                </div>
            </div>

            <!-- F4: Terminology Compliance + F10: Waste Rate -->
            <div class="metrics-row">
                <app-terminology-compliance [playbookKey]="selectedPlaybookKey() || null" [days]="selectedDays()" />
                <app-waste-rate [playbookKey]="selectedPlaybookKey() || null" [days]="selectedDays()" />
            </div>

            <!-- F5: Edit Pattern Library + F11: Error Recurrence -->
            <div class="metrics-row">
                <app-edit-patterns [playbookKey]="selectedPlaybookKey() || null" [days]="selectedDays()" />
                <app-error-recurrence [playbookKey]="selectedPlaybookKey() || null" [days]="selectedDays()" />
            </div>

            <!-- F12: Calibration Drift + Team Calibration -->
            <app-calibration-drift />
            @if (calibration(); as cal) {
                <div class="table-card">
                    <h3 class="table-title">Team Calibration</h3>
                    @if (cal.reviewerCount < 2) {
                        <div class="calibration-empty">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
                                <circle cx="9" cy="7" r="4"/>
                                <path d="M23 21v-2a4 4 0 00-3-3.87"/>
                                <path d="M16 3.13a4 4 0 010 7.75"/>
                            </svg>
                            <p>Calibration requires at least 2 reviewers with 10+ reviews each.
                               Currently: {{ cal.reviewerCount }} reviewer{{ cal.reviewerCount === 1 ? '' : 's' }}.</p>
                        </div>
                    } @else if (cal.dimensionCalibration.length === 0) {
                        <div class="calibration-empty">
                            <p>Not enough review data yet. Calibration will appear after more reviews are completed.</p>
                        </div>
                    } @else {
                        <p class="calibration-subtitle">
                            Inter-reviewer agreement based on {{ cal.totalReviews }} reviews
                            by {{ cal.reviewerCount }} reviewers (Krippendorff's Alpha)
                        </p>
                        <div class="calibration-grid">
                            @for (dim of cal.dimensionCalibration; track dim.dimension) {
                                <div class="calibration-row">
                                    <span class="dim-name">{{ formatDimension(dim.dimension) }}</span>
                                    <div class="calibration-bar-track">
                                        <div class="calibration-bar-fill"
                                             [style.width.%]="dim.calibration"
                                             [class.cal-good]="dim.calibration >= 80"
                                             [class.cal-moderate]="dim.calibration >= 60 && dim.calibration < 80"
                                             [class.cal-weak]="dim.calibration < 60">
                                        </div>
                                    </div>
                                    <span class="cal-value" [class]="calClass(dim.calibration)">
                                        {{ dim.calibration }}%
                                    </span>
                                    <span class="cal-detail">
                                        Avg {{ dim.teamAvg }} · Spread {{ dim.reviewerSpread.toFixed(1) }}
                                    </span>
                                </div>
                            }
                        </div>
                    }
                </div>
            }

            <!-- API Usage Table -->
            @if (apiKeyUsageRows().length > 0) {
                <div class="table-card">
                    <h3 class="table-title">API Usage (this month)</h3>
                    <div class="table-scroll">
                        <table class="scores-table">
                            <thead>
                                <tr>
                                    <th>Key</th>
                                    <th>Label</th>
                                    <th>Requests</th>
                                </tr>
                            </thead>
                            <tbody>
                                @for (row of apiKeyUsageRows(); track row.keyPrefix) {
                                    <tr>
                                        <td><code class="key-prefix-mono">{{ row.keyPrefix }}…</code></td>
                                        <td>{{ row.name }}</td>
                                        <td class="text-right">{{ row.requests }}</td>
                                    </tr>
                                }
                            </tbody>
                        </table>
                    </div>
                </div>
            }

            <!-- Recent Scores Table -->
            <div class="table-card">
                <h3 class="table-title">Recent Assessments</h3>
                @if (recentScores().length === 0) {
                    <div class="table-empty">No assessments recorded yet.</div>
                } @else {
                    <div class="table-scroll">
                        <table class="scores-table">
                            <thead>
                                <tr>
                                    <th>Source</th>
                                    <th>Overall</th>
                                    <th>L1</th>
                                    <th>L2</th>
                                    <th>L3</th>
                                    <th>Errors</th>
                                    <th>Date</th>
                                </tr>
                            </thead>
                            <tbody>
                                @for (score of recentScores(); track score.id) {
                                    <tr [class.record-match]="score.isRecordMatch"
                                        [class.selected]="selectedScoreId() === score.id"
                                        class="clickable-row"
                                        (click)="onScoreClick(score)">
                                        <td class="text-cell" [title]="score.sourceTextPreview">
                                            {{ score.sourceTextPreview | slice:0:60 }}{{ score.sourceTextPreview.length > 60 ? '...' : '' }}
                                        </td>
                                        <td>
                                            <span class="score-badge" [class]="scoreClass(score.overallScore)">
                                                {{ score.overallScore }}
                                            </span>
                                        </td>
                                        <td class="layer-score">{{ score.layerScores.deterministic }}</td>
                                        <td class="layer-score">{{ score.layerScores.errorDetection }}</td>
                                        <td class="layer-score">{{ score.layerScores.qualityRubric }}</td>
                                        <td>{{ score.errorCount }}</td>
                                        <td class="date-cell">{{ formatDate(score.scoredAt) }}</td>
                                    </tr>
                                }
                            </tbody>
                        </table>
                    </div>
                }
            </div>

            <!-- Score Detail Panel (drill-down) -->
            @if (scoreDetail()) {
                <div class="score-detail-panel">
                    <div class="detail-header">
                        <h3>Assessment Detail</h3>
                        <button class="close-btn" (click)="closeDetail()">✕</button>
                    </div>
                    <div class="detail-body">
                        <div class="detail-texts">
                            <div class="detail-text-block">
                                <label>Source ({{ scoreDetail()!.sourceLang }})</label>
                                <p>{{ scoreDetail()!.sourceTextFull || scoreDetail()!.sourceTextPreview }}</p>
                            </div>
                            <div class="detail-text-block">
                                <label>Target ({{ scoreDetail()!.targetLang }})</label>
                                <p>{{ scoreDetail()!.targetTextFull || scoreDetail()!.targetTextPreview }}</p>
                            </div>
                        </div>
                        <div class="detail-scores">
                            <div class="detail-overall">
                                <span class="score-badge large" [class]="scoreClass(scoreDetail()!.overallScore)">
                                    {{ scoreDetail()!.overallScore }}
                                </span>
                                <span class="score-label">Overall Score</span>
                            </div>
                            <div class="detail-layers">
                                <div class="layer-item">
                                    <span class="layer-name">Deterministic</span>
                                    <span class="layer-value">{{ scoreDetail()!.layerScores.deterministic }}</span>
                                </div>
                                <div class="layer-item">
                                    <span class="layer-name">Error Detection</span>
                                    <span class="layer-value">{{ scoreDetail()!.layerScores.errorDetection }}</span>
                                </div>
                                <div class="layer-item">
                                    <span class="layer-name">Quality Rubric</span>
                                    <span class="layer-value">{{ scoreDetail()!.layerScores.qualityRubric }}</span>
                                </div>
                            </div>
                        </div>
                        <div class="detail-dimensions">
                            <h4>Dimension Scores</h4>
                            @for (entry of dimensionEntries(); track entry.key) {
                                <div class="dim-row">
                                    <span class="dim-name">{{ entry.label }}</span>
                                    <div class="dim-bar-bg">
                                        <div class="dim-bar" [style.width.%]="entry.score" [class]="scoreClass(entry.score)"></div>
                                    </div>
                                    <span class="dim-value">{{ entry.score }}</span>
                                </div>
                            }
                        </div>
                        @if (scoreDetail()!.errorCount > 0) {
                            <div class="detail-errors">
                                <h4>Error Types ({{ scoreDetail()!.errorCount }})</h4>
                                <div class="error-tags">
                                    @for (err of scoreDetail()!.errorTypes; track err) {
                                        <span class="error-tag">{{ err }}</span>
                                    }
                                </div>
                            </div>
                        }
                        <!-- P5: Disagree / P7: Open in Review -->
                        <div class="detail-actions">
                            @if (scoreDetail()!.disputed) {
                                <span class="disputed-badge">Disputed</span>
                                <button class="action-btn undispute" (click)="onToggleDispute(false)">Undo Dispute</button>
                            } @else {
                                <button class="action-btn dispute" (click)="onToggleDispute(true)">Disagree with Score</button>
                            }
                            <button class="action-btn open-review" (click)="onOpenInReview()">Open in Review</button>
                        </div>
                    </div>
                </div>
            }
        }
    </div>
    `,
    styles: [`
        .analytics-page {
            max-width: 1200px;
            margin: 0 auto;
            padding: 2rem;
        }

        /* ── Header ── */
        .analytics-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            margin-bottom: 2rem;
            gap: 1rem;
            flex-wrap: wrap;
        }
        .analytics-title {
            font-size: 1.5rem;
            font-weight: 700;
            color: var(--charcoal);
            margin: 0;
        }
        .analytics-subtitle {
            font-size: 0.875rem;
            color: var(--muted);
            margin: 0.25rem 0 0;
        }
        .header-controls {
            display: flex;
            gap: 0.75rem;
            align-items: center;
            flex-wrap: wrap;
        }
        .action-btn-outline {
            padding: 0.5rem 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            background: var(--white);
            font-size: 0.875rem;
            color: var(--charcoal);
            cursor: pointer;
            transition: border-color 0.15s;
        }
        .action-btn-outline:hover { border-color: var(--copper); color: var(--copper); }
        .export-dropdown { position: relative; }
        .export-menu {
            position: absolute;
            top: 100%;
            right: 0;
            margin-top: 0.25rem;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            box-shadow: var(--shadow-md);
            z-index: 10;
            min-width: 140px;
        }
        .export-option {
            display: block;
            width: 100%;
            padding: 0.5rem 0.75rem;
            border: none;
            background: none;
            font-size: 0.8125rem;
            color: var(--charcoal);
            text-align: left;
            cursor: pointer;
        }
        .export-option:hover { background: rgba(184, 115, 51, 0.04); }
        .export-option:first-child { border-radius: 8px 8px 0 0; }
        .export-option:last-child { border-radius: 0 0 8px 8px; }
        .playbook-select, .period-select, .lang-pair-select {
            padding: 0.5rem 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            background: var(--white);
            font-size: 0.875rem;
            color: var(--charcoal);
            cursor: pointer;
        }
        .playbook-select:focus, .period-select:focus, .lang-pair-select:focus {
            outline: none;
            border-color: var(--copper);
        }
        .playbook-select { min-width: 200px; }

        /* ── Empty / Loading ── */
        .empty-state, .loading-state {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            min-height: 400px;
            color: var(--muted);
            text-align: center;
        }
        .empty-icon { margin-bottom: 1rem; opacity: 0.4; }
        .empty-state h2 { font-size: 1.25rem; font-weight: 600; color: var(--charcoal); margin: 0 0 0.5rem; }
        .empty-state p { font-size: 0.875rem; }
        .loading-spinner {
            width: 32px; height: 32px;
            border: 3px solid var(--border-subtle);
            border-top-color: var(--copper);
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
            margin-bottom: 1rem;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        /* ── KPI Cards ── */
        .kpi-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 1rem;
            margin-bottom: 2rem;
        }
        .kpi-card {
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 1.25rem;
        }
        .kpi-label {
            font-size: 0.6875rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.1em;
            color: var(--muted);
            margin-bottom: 0.5rem;
        }
        .kpi-value {
            font-size: 2rem;
            font-weight: 700;
            color: var(--charcoal);
            line-height: 1;
        }
        .kpi-detail {
            font-size: 0.75rem;
            color: var(--muted);
            margin-top: 0.375rem;
        }

        /* ── Score Colors ── */
        .score-high { color: var(--status-success, #5E8C6A); }
        .score-medium { color: var(--copper); }
        .score-low { color: var(--status-error, #C45B47); }

        /* ── Charts ── */
        .charts-row {
            display: grid;
            grid-template-columns: 2fr 1fr;
            gap: 1rem;
            margin-bottom: 2rem;
        }
        @media (max-width: 900px) {
            .charts-row { grid-template-columns: 1fr; }
        }
        .chart-card {
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 1.25rem;
        }
        .chart-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 1rem;
        }
        .chart-title {
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }
        .truncation-warning {
            font-size: 0.75rem;
            color: #92400e;
            background: #fef3c7;
            border: 1px solid #fde68a;
            border-radius: 4px;
            padding: 4px 8px;
            margin: 6px 0 0;
        }
        .metrics-row {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: var(--space-4);
            margin-bottom: var(--space-4);
        }
        .dimension-toggle {
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 0.75rem;
            color: var(--muted);
            cursor: pointer;
        }
        .dimension-toggle input {
            accent-color: var(--copper, #B87333);
        }
        .chart-container {
            position: relative;
            height: 280px;
        }
        .chart-container canvas {
            width: 100% !important;
            height: 100% !important;
        }

        /* ── Table ── */
        .table-card {
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 1.25rem;
        }
        .table-title {
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0 0 1rem;
        }
        .table-empty {
            padding: 2rem;
            text-align: center;
            color: var(--muted);
            font-size: 0.875rem;
        }
        .table-scroll { overflow-x: auto; }
        .scores-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 0.8125rem;
        }
        .scores-table th {
            text-align: left;
            padding: 0.625rem 0.75rem;
            font-weight: 600;
            font-size: 0.6875rem;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--muted);
            border-bottom: 1px solid var(--border-subtle);
        }
        .scores-table td {
            padding: 0.625rem 0.75rem;
            border-bottom: 1px solid var(--border-subtle);
            color: var(--charcoal);
        }
        .scores-table tr:last-child td { border-bottom: none; }
        .scores-table tr.record-match { opacity: 0.5; }
        .key-prefix-mono { font-family: var(--font-mono); font-size: var(--text-xs); background: var(--warm-100); padding: 0.15em 0.4em; border-radius: 4px; }
        .text-right { text-align: right; }
        .text-cell {
            max-width: 300px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .layer-score { font-variant-numeric: tabular-nums; }
        .date-cell { white-space: nowrap; color: var(--muted); font-size: 0.75rem; }
        .score-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 36px;
            padding: 0.125rem 0.5rem;
            border-radius: 6px;
            font-weight: 600;
            font-size: 0.8125rem;
            font-variant-numeric: tabular-nums;
        }
        .score-badge.score-high { background: var(--status-success-bg, rgba(94, 140, 106, 0.08)); }
        .score-badge.score-medium { background: rgba(184,115,51,0.1); }
        .score-badge.score-low { background: var(--status-error-bg, rgba(196, 91, 71, 0.06)); }

        /* ── Clickable Rows ── */
        .clickable-row { cursor: pointer; transition: background 0.15s; }
        .clickable-row:hover { background: rgba(184,115,51,0.04); }
        .clickable-row.selected { background: rgba(184,115,51,0.08); }

        /* ── Score Detail Panel ── */
        .score-detail-panel {
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 1.5rem;
            margin-top: 1rem;
            animation: slideDown 0.2s ease-out;
        }
        @keyframes slideDown {
            from { opacity: 0; transform: translateY(-8px); }
            to { opacity: 1; transform: translateY(0); }
        }
        .detail-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 1.25rem;
        }
        .detail-header h3 {
            font-size: 1rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }
        .close-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 48px;
            height: 48px;
            flex: 0 0 48px;
            border: 1px solid rgba(26, 21, 18, 0.09);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.72);
            color: #1f232b;
            cursor: pointer;
            box-shadow: 0 8px 22px rgba(31, 26, 20, 0.06);
            transition: background-color var(--duration-fast, 150ms) ease, border-color var(--duration-fast, 150ms) ease, transform var(--duration-fast, 150ms) ease;
        }
        .close-btn svg {
            width: 22px;
            height: 22px;
        }
        .close-btn:hover {
            background: var(--white, #fff);
            border-color: rgba(26, 21, 18, 0.16);
            transform: translateY(-1px);
        }

        .detail-body { display: flex; flex-direction: column; gap: 1.25rem; }

        .detail-texts {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 1rem;
        }
        @media (max-width: 700px) { .detail-texts { grid-template-columns: 1fr; } }
        .detail-text-block label {
            display: block;
            font-size: 0.6875rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--muted);
            margin-bottom: 0.375rem;
        }
        .detail-text-block p {
            font-size: 0.8125rem;
            color: var(--charcoal);
            line-height: 1.6;
            margin: 0;
            background: rgba(0,0,0,0.02);
            border-radius: 8px;
            padding: 0.75rem;
            max-height: 200px;
            overflow-y: auto;
        }

        .detail-scores {
            display: flex;
            align-items: center;
            gap: 2rem;
            flex-wrap: wrap;
        }
        .detail-overall {
            display: flex;
            align-items: center;
            gap: 0.75rem;
        }
        .score-badge.large {
            font-size: 1.5rem;
            min-width: 52px;
            padding: 0.375rem 0.75rem;
            border-radius: 10px;
        }
        .score-label {
            font-size: 0.75rem;
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.08em;
        }
        .detail-layers {
            display: flex;
            gap: 1.25rem;
        }
        .layer-item {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 0.25rem;
        }
        .layer-name {
            font-size: 0.625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--muted);
        }
        .layer-value {
            font-size: 1.125rem;
            font-weight: 700;
            color: var(--charcoal);
            font-variant-numeric: tabular-nums;
        }

        .detail-dimensions h4, .detail-errors h4 {
            font-size: 0.75rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--muted);
            margin: 0 0 0.75rem;
        }
        .dim-row {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            margin-bottom: 0.5rem;
        }
        .dim-name {
            font-size: 0.8125rem;
            color: var(--charcoal);
            min-width: 100px;
            text-transform: capitalize;
        }
        .dim-bar-bg {
            flex: 1;
            height: 8px;
            background: rgba(0,0,0,0.06);
            border-radius: 4px;
            overflow: hidden;
        }
        .dim-bar {
            height: 100%;
            border-radius: 4px;
            transition: width 0.4s ease-out;
        }
        .dim-bar.score-high { background: var(--status-success, #5E8C6A); }
        .dim-bar.score-medium { background: var(--copper); }
        .dim-bar.score-low { background: var(--status-error, #C45B47); }
        .dim-value {
            font-size: 0.8125rem;
            font-weight: 600;
            font-variant-numeric: tabular-nums;
            color: var(--charcoal);
            min-width: 28px;
            text-align: right;
        }

        .error-tags {
            display: flex;
            flex-wrap: wrap;
            gap: 0.5rem;
        }
        .error-tag {
            display: inline-block;
            padding: 0.25rem 0.625rem;
            background: var(--status-error-bg, rgba(196, 91, 71, 0.06));
            color: var(--status-error, #C45B47);
            border-radius: 6px;
            font-size: 0.75rem;
            font-weight: 500;
        }

        /* Detail Actions (P5 Disagree + P7 Open in Review) */
        .detail-actions {
            display: flex;
            align-items: center;
            gap: 8px;
            padding-top: 12px;
            border-top: 1px solid var(--border-subtle);
            margin-top: 12px;
        }
        .action-btn {
            padding: 6px 12px;
            font-size: 0.75rem;
            font-weight: 600;
            border-radius: 6px;
            border: 1px solid var(--border-subtle);
            cursor: pointer;
            background: var(--white);
            color: var(--text-primary);
            transition: background 0.15s;
        }
        .action-btn:hover { background: var(--warm-50, #FDFBF7); }
        .action-btn.dispute { color: var(--status-error, #C45B47); border-color: rgba(196, 91, 71, 0.3); }
        .action-btn.dispute:hover { background: var(--status-error-bg, rgba(196, 91, 71, 0.06)); }
        .action-btn.undispute { color: #6b7280; }
        .action-btn.open-review { color: #B87333; border-color: #B87333; }
        .action-btn.open-review:hover { background: #fdf6ef; }
        .disputed-badge {
            font-size: 0.6875rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            padding: 2px 8px;
            border-radius: 4px;
            background: var(--status-warning-bg, rgba(201, 147, 58, 0.08));
            color: var(--status-warning, #C9933A);
        }

        /* Team Calibration */
        .calibration-subtitle {
            font-size: 0.8125rem;
            color: var(--muted, #8A827A);
            margin: 0 0 1rem;
        }
        .calibration-grid {
            display: flex;
            flex-direction: column;
            gap: 0.625rem;
        }
        .calibration-row {
            display: grid;
            grid-template-columns: 140px 1fr 56px 120px;
            align-items: center;
            gap: 0.75rem;
        }
        .dim-name {
            font-size: 0.8125rem;
            font-weight: 500;
            color: var(--charcoal, #1A1512);
        }
        .calibration-bar-track {
            height: 8px;
            background: var(--warm-200, #EBE8E4);
            border-radius: 4px;
            overflow: hidden;
        }
        .calibration-bar-fill {
            height: 100%;
            border-radius: 4px;
            transition: width 0.3s ease;
        }
        .cal-good { background: var(--status-success, #5E8C6A); color: var(--status-success, #5E8C6A); }
        .cal-moderate { background: var(--status-warning, #C9933A); color: var(--status-warning, #C9933A); }
        .cal-weak { background: var(--status-error, #C45B47); color: var(--status-error, #C45B47); }
        .cal-value {
            font-size: 0.8125rem;
            font-weight: 600;
            text-align: right;
        }
        .cal-detail {
            font-size: 0.75rem;
            color: var(--muted, #8A827A);
        }
        .calibration-empty {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            padding: 1rem;
            background: var(--warm-50, #FDFBF7);
            border-radius: 8px;
            color: var(--muted, #8A827A);
            font-size: 0.8125rem;
        }
        .calibration-empty svg {
            flex-shrink: 0;
            color: var(--copper, #B87333);
        }
        .calibration-empty p {
            margin: 0;
        }
    `],
})
export class AnalyticsQualityComponent implements OnInit, OnDestroy, AfterViewInit {
    private analyticsService = inject(AnalyticsService);
    private apiService = inject(ApiService);
    private router = inject(Router);
    private platformId = inject(PLATFORM_ID);
    private elementRef = inject(ElementRef);
    private destroyRef = inject(DestroyRef);

    // ── State ──
    playbooks = signal<BrandVoice[]>([]);
    selectedPlaybookKey = signal('');
    selectedDays = signal(30);
    isLoading = signal(false);

    // P6: Language pair filter
    availableLangPairs = signal<{ sourceLang: string; targetLang: string }[]>([]);
    selectedLangPair = signal<string>(''); // '' = all pairs, or 'de→en' format

    showDimensions = signal(false);

    summary = signal<AnalyticsSummary | null>(null);
    trends = signal<DailyTrend[]>([]);
    errorBreakdown = signal<ErrorBreakdownItem[]>([]);
    errorBreakdownTruncated = signal(false);
    recentScores = signal<ScoreRecord[]>([]);

    // Cancels previous in-flight loadData requests on new load (race condition guard)
    private readonly loadCancel$ = new Subject<void>();

    // Export menu
    showExportMenu = signal(false);

    // ── Score Detail Drill-Down ──
    selectedScoreId = signal<string | null>(null);
    scoreDetail = signal<ScoreDetail | null>(null);

    // API key usage for selected playbook
    apiUsageTotal = signal(0);
    apiKeyUsageRows = signal<Array<{ name: string; keyPrefix: string; requests: number }>>([]);

    // Team calibration
    calibration = signal<CalibrationResult | null>(null);
    private readonly STATIC_DIMENSION_ORDER = ['playbookAccuracy', 'grammar', 'contentFit', 'culturalFit'];
    private readonly DIM_LABELS: Record<string, string> = {
        // Static
        playbookAccuracy: 'Playbook', grammar: 'Grammar',
        contentFit: 'Content Fit', culturalFit: 'Cultural Fit',
        // Scaffold rubrics
        legalPrecision: 'Legal Precision', emotionalResonance: 'Emotional Resonance',
        displayFit: 'Display Fit', supportClarity: 'Support Clarity',
        instructionPrecision: 'Instruction Precision', uiConsistency: 'UI Consistency',
        // Catalog v2 dimensions
        voiceAlignment: 'Voice Alignment', brandConsistency: 'Brand Consistency',
        emotionalImpact: 'Emotional Impact', creativeAdaptation: 'Creative Adaptation',
        literalFidelity: 'Literal Fidelity', readabilitySimplicity: 'Readability & Simplicity',
        conciseness: 'Conciseness', formalityRegister: 'Formality Register',
        technicalAccuracy: 'Technical Accuracy', regulatoryCompliance: 'Regulatory Compliance',
        safetyCriticality: 'Safety Criticality', resolutionClarity: 'Resolution Clarity',
        actionOrientation: 'Action Orientation', instructionalClarity: 'Instructional Clarity',
        audienceAppropriateness: 'Audience Appropriateness',
        accessibilityInclusivity: 'Accessibility & Inclusivity',
        layoutAwareness: 'Layout Awareness',
        // Legacy
        terminologyConsistency: 'Terminology Consistency', ctaEffectiveness: 'CTA Effectiveness',
    };

    dimensionEntries = computed<{ key: string; label: string; score: number }[]>(() => {
        const detail = this.scoreDetail();
        if (!detail) return [];
        const scores = detail.dimensionScores;
        const entries: { key: string; label: string; score: number }[] = [];

        // Static dimensions first (fixed order)
        for (const key of this.STATIC_DIMENSION_ORDER) {
            if (key in scores) {
                entries.push({ key, label: this.DIM_LABELS[key] ?? key, score: scores[key] });
            }
        }
        // Dynamic dimensions alphabetically
        const dynamicKeys = Object.keys(scores)
            .filter(k => !this.STATIC_DIMENSION_ORDER.includes(k))
            .sort();
        for (const key of dynamicKeys) {
            entries.push({ key, label: this.DIM_LABELS[key] ?? this.dimTitleCase(key), score: scores[key] });
        }
        return entries;
    });

    // ── Charts ──
    private trendChart: ChartType | null = null;
    private errorChart: ChartType | null = null;
    private chartReady = false;

    ngOnInit(): void {
        // Load playbooks list for the selector dropdown
        this.apiService.get<BrandVoice[]>('/playbooks').pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (playbooks) => this.playbooks.set(playbooks),
            error: (err) => console.error('[Analytics] Failed to load playbooks:', err),
        });
    }

    ngAfterViewInit(): void {
        this.chartReady = true;
    }

    ngOnDestroy(): void {
        this.trendChart?.destroy();
        this.errorChart?.destroy();
        this.loadCancel$.complete();
    }

    onPlaybookChange(key: string): void {
        this.selectedPlaybookKey.set(key);
        this.selectedLangPair.set('');
        this.availableLangPairs.set([]);
        if (key) {
            this.loadData();
            // P6: Load available language pairs
            this.analyticsService.getLanguagePairs(key).pipe(
                takeUntilDestroyed(this.destroyRef),
            ).subscribe({
                next: (pairs) => this.availableLangPairs.set(pairs),
                error: () => this.availableLangPairs.set([]),
            });
        }
    }

    onPeriodChange(days: string | number): void {
        this.selectedDays.set(Number(days));
        if (this.selectedPlaybookKey()) this.loadData();
    }

    /** P6: Filter analytics by language pair. */
    onLangPairChange(value: string): void {
        this.selectedLangPair.set(value);
        if (this.selectedPlaybookKey()) this.loadData();
    }

    /** P6: Parse selected lang pair into filter object. */
    private getLangFilter(): { sourceLang?: string; targetLang?: string } | undefined {
        const val = this.selectedLangPair();
        if (!val) return undefined;
        const [src, tgt] = val.split('→');
        return src && tgt ? { sourceLang: src, targetLang: tgt } : undefined;
    }

    /** Title-case a camelCase key for dynamic dimension display. */
    private dimTitleCase(key: string): string {
        return key
            .replace(/([A-Z])/g, ' $1')
            .replace(/^\w/, c => c.toUpperCase())
            .trim();
    }

    calClass(score: number): string {
        if (score >= 80) return 'cal-good';
        if (score >= 60) return 'cal-moderate';
        return 'cal-weak';
    }

    formatDimension(key: string): string {
        // Use known label map first, then snake_case → Title Case fallback
        const label = this.DIM_LABELS[key];
        if (label) return label;
        return key
            .replace(/_/g, ' ')
            .replace(/\b\w/g, c => c.toUpperCase());
    }

    scoreClass(score: number | null | undefined): string {
        if (score == null) return '';
        if (score >= 80) return 'score-high';
        if (score >= 60) return 'score-medium';
        return 'score-low';
    }

    formatDate(iso: string): string {
        try {
            return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
        } catch { return iso; }
    }

    private loadData(): void {
        const key = this.selectedPlaybookKey();
        const days = this.selectedDays();
        if (!key) return;

        // Cancel any previous in-flight requests before starting new ones.
        // Prevents stale responses from overwriting fresher data when the user
        // changes playbook/period rapidly.
        this.loadCancel$.next();

        this.isLoading.set(true);
        const lang = this.getLangFilter();

        // Load all data in parallel — each call cancels if a newer loadData() fires
        let loaded = 0;
        const checkDone = () => { if (++loaded >= 6) this.isLoading.set(false); };

        this.analyticsService.getSummary(key, lang).pipe(
            takeUntil(this.loadCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (s) => { this.summary.set(s); checkDone(); },
            error: (err) => { console.error('[Analytics] Summary load failed:', err); checkDone(); },
        });

        this.analyticsService.getTrends(key, days, lang).pipe(
            takeUntil(this.loadCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (t) => { this.trends.set(t); this.renderTrendChart(); checkDone(); },
            error: (err) => { console.error('[Analytics] Trends load failed:', err); checkDone(); },
        });

        this.analyticsService.getErrorBreakdown(key, days, lang).pipe(
            takeUntil(this.loadCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (b) => {
                this.errorBreakdown.set(b.items);
                this.errorBreakdownTruncated.set(b.truncated);
                this.renderErrorChart();
                checkDone();
            },
            error: (err) => { console.error('[Analytics] Error breakdown load failed:', err); checkDone(); },
        });

        this.analyticsService.getRecentScores(key, 20, lang).pipe(
            takeUntil(this.loadCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (s) => { this.recentScores.set(s); checkDone(); },
            error: (err) => { console.error('[Analytics] Recent scores load failed:', err); checkDone(); },
        });

        this.analyticsService.getCalibration(key, days, lang).pipe(
            takeUntil(this.loadCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (c) => { this.calibration.set(c); checkDone(); },
            error: () => { this.calibration.set(null); checkDone(); },
        });

        // API key usage for this playbook
        forkJoin([
            this.analyticsService.getApiKeyUsage(),
            this.analyticsService.getApiKeys(),
        ]).pipe(
            takeUntil(this.loadCancel$),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: ([usage, keys]) => {
                const ym = new Date().toISOString().slice(0, 7);
                const playbookKeys = new Set(keys.filter(k => k.playbookKey === key && k.isActive).map(k => k.id));
                const thisMonth = usage.filter(u => playbookKeys.has(u.apiKeyId) && u.yearMonth === ym);
                const total = thisMonth.reduce((sum, u) => sum + u.requestCount, 0);
                this.apiUsageTotal.set(total);
                this.apiKeyUsageRows.set(
                    thisMonth.map(u => {
                        const k = keys.find(kk => kk.id === u.apiKeyId);
                        return { name: k?.name ?? 'Unknown', keyPrefix: k?.keyPrefix ?? '???', requests: u.requestCount };
                    }).sort((a, b) => b.requests - a.requests)
                );
                checkDone();
            },
            error: () => { this.apiUsageTotal.set(0); this.apiKeyUsageRows.set([]); checkDone(); },
        });
    }

    // ── Score Detail Drill-Down ──

    onScoreClick(score: ScoreRecord): void {
        // Toggle off if clicking the same row
        if (this.selectedScoreId() === score.id) {
            this.closeDetail();
            return;
        }
        this.selectedScoreId.set(score.id);
        this.scoreDetail.set(null); // clear stale detail while loading

        this.analyticsService.getScoreDetail(this.selectedPlaybookKey(), score.id).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (detail) => this.scoreDetail.set(detail),
            error: (err) => {
                console.error('[Analytics] Score detail load failed:', err);
                this.selectedScoreId.set(null);
            },
        });
    }

    closeDetail(): void {
        this.selectedScoreId.set(null);
        this.scoreDetail.set(null);
    }

    /** P5: Toggle disputed flag on a score (excludes it from calibration pool). */
    onToggleDispute(disputed: boolean): void {
        const detail = this.scoreDetail();
        if (!detail) return;
        this.analyticsService.disputeScore(this.selectedPlaybookKey(), detail.id, disputed).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: () => this.scoreDetail.set({ ...detail, disputed }),
            error: (err) => console.error('[Analytics] Dispute toggle failed:', err),
        });
    }

    /** P7: Navigate to review editor for this translation. */
    onOpenInReview(): void {
        const detail = this.scoreDetail();
        if (!detail) return;
        this.router.navigate(['/review'], { queryParams: { translationId: detail.translationId } });
    }

    // ── Navigation & Export ──


    toggleExportMenu(): void { this.showExportMenu.update(v => !v); }

    toggleDimensions(): void {
        this.showDimensions.update(v => !v);
        this.renderTrendChart();
    }

    exportTrends(): void {
        this.showExportMenu.set(false);
        this.analyticsService.exportTrendsCsv(this.selectedPlaybookKey(), this.selectedDays()).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (blob) => this.downloadBlob(blob, `trends-${this.selectedPlaybookKey()}.csv`),
            error: (err) => console.error('[Analytics] Export trends failed:', err),
        });
    }

    exportScores(): void {
        this.showExportMenu.set(false);
        this.analyticsService.exportScoresCsv(this.selectedPlaybookKey(), this.selectedDays()).pipe(
            takeUntilDestroyed(this.destroyRef),
        ).subscribe({
            next: (blob) => this.downloadBlob(blob, `scores-${this.selectedPlaybookKey()}.csv`),
            error: (err) => console.error('[Analytics] Export scores failed:', err),
        });
    }

    private downloadBlob(blob: Blob, filename: string): void {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    // ── Chart Rendering ──

    private async renderTrendChart(): Promise<void> {
        if (!isPlatformBrowser(this.platformId) || !this.chartReady) return;

        const canvases = this.elementRef.nativeElement.querySelectorAll('canvas');
        const trendCanvas = canvases[0] as HTMLCanvasElement | undefined;
        if (!trendCanvas) return;

        // Lazy import Chart.js
        const { Chart, LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend, Filler } = await import('chart.js');
        Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend, Filler);

        this.trendChart?.destroy();

        const data = this.trends();
        const COPPER = '#B87333';
        const COPPER_20 = 'rgba(184, 115, 51, 0.15)';

        // Build datasets — always include overall score
        const datasets: Array<Record<string, unknown>> = [{
            label: 'Overall Score',
            data: data.map(d => d.avgOverallScore),
            borderColor: COPPER,
            backgroundColor: COPPER_20,
            fill: !this.showDimensions(),
            tension: 0.3,
            pointRadius: 3,
            pointHoverRadius: 5,
            borderWidth: 2,
        }];

        // F3: Add dimension lines when toggle is active
        if (this.showDimensions()) {
            const DIMENSION_COLORS: Record<string, string> = {
                playbookAccuracy: '#6366f1', // indigo
                grammar: '#10b981',           // emerald
                contentFit: '#f59e0b',        // amber
                culturalFit: '#ec4899',       // pink
            };
            const DIMENSION_LABELS: Record<string, string> = {
                playbookAccuracy: 'Playbook Accuracy',
                grammar: 'Grammar & Fluency',
                contentFit: 'Content Fit',
                culturalFit: 'Cultural Fit',
            };

            // Collect all dimension keys that appear in the data
            const dimKeys = new Set<string>();
            for (const d of data) {
                for (const k of Object.keys(d.dimensionAvgs || {})) dimKeys.add(k);
            }

            for (const key of this.STATIC_DIMENSION_ORDER.filter(k => dimKeys.has(k))) {
                datasets.push({
                    label: DIMENSION_LABELS[key] || key,
                    data: data.map(d => d.dimensionAvgs?.[key] ?? null),
                    borderColor: DIMENSION_COLORS[key] || '#94a3b8',
                    backgroundColor: 'transparent',
                    fill: false,
                    tension: 0.3,
                    pointRadius: 2,
                    pointHoverRadius: 4,
                    borderWidth: 1.5,
                    borderDash: [4, 2],
                });
            }

            // Also add any dynamic dimensions not in the static list
            for (const key of dimKeys) {
                if (this.STATIC_DIMENSION_ORDER.includes(key)) continue;
                datasets.push({
                    label: DIMENSION_LABELS[key] || key.replace(/([A-Z])/g, ' $1').trim(),
                    data: data.map(d => d.dimensionAvgs?.[key] ?? null),
                    borderColor: '#94a3b8',
                    backgroundColor: 'transparent',
                    fill: false,
                    tension: 0.3,
                    pointRadius: 2,
                    pointHoverRadius: 4,
                    borderWidth: 1,
                    borderDash: [2, 2],
                });
            }
        }

        this.trendChart = new Chart(trendCanvas, {
            type: 'line',
            data: {
                labels: data.map(d => d.date.substring(5)),
                datasets: datasets as any,
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: { min: 0, max: 100, grid: { color: 'rgba(0,0,0,0.04)' } },
                    x: { grid: { display: false } },
                },
                plugins: {
                    legend: {
                        display: this.showDimensions(),
                        position: 'bottom' as const,
                        labels: { usePointStyle: true, pointStyle: 'line', padding: 12, font: { size: 11 } },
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

    private async renderErrorChart(): Promise<void> {
        if (!isPlatformBrowser(this.platformId) || !this.chartReady) return;

        const canvases = this.elementRef.nativeElement.querySelectorAll('canvas');
        const errorCanvas = canvases[1] as HTMLCanvasElement | undefined;
        if (!errorCanvas) return;

        const { Chart, BarController, BarElement, LinearScale, CategoryScale, Tooltip } = await import('chart.js');
        Chart.register(BarController, BarElement, LinearScale, CategoryScale, Tooltip);

        this.errorChart?.destroy();

        const data = this.errorBreakdown().slice(0, 8);
        const COPPER = '#B87333';
        const COPPER_LIGHT = '#D4A574';

        this.errorChart = new Chart(errorCanvas, {
            type: 'bar',
            data: {
                labels: data.map(d => d.errorType.split('.').pop() ?? d.errorType),
                datasets: [{
                    label: 'Count',
                    data: data.map(d => d.count),
                    backgroundColor: data.map((_, i) => i % 2 === 0 ? COPPER : COPPER_LIGHT),
                    borderRadius: 4,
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
