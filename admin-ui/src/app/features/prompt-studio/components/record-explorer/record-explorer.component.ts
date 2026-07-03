// ============================================================================
// RECORD EXPLORER — Browse and test translation records in Prompt Studio
// ============================================================================
// Two-panel layout:
//   Left:  Record browser with filtering, pagination, search
//   Right: Match tester — test 6-layer memory retrieval against source text

import { Component, inject, signal, computed, PLATFORM_ID, type OnInit, type OnDestroy } from '@angular/core';
import { isPlatformBrowser, NgClass, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { PromptStudioApiService } from '../../services/prompt-studio-api.service';
import type {
    WorkspaceRecordSummary,
    MatchTestResult,
    TranslationRecordView,
    LanguageOption,
} from '../translation-sandbox/translation-sandbox.models';

// Uses TranslationRecordView from shared models (camelCase, matching backend toApi())

@Component({
    selector: 'app-record-explorer',
    standalone: true,
    imports: [FormsModule, NgClass, DatePipe],
    template: `
        <div class="re-layout">
            <!-- ── Left Panel: Record Browser ──────────────────────── -->
            <div class="re-browser">
                <div class="re-browser-header">
                    <h2 class="re-title">Records</h2>
                    <span class="re-count">{{ totalRecords() }} total</span>
                    <button class="re-header-btn" (click)="toggleConflictsPanel()">
                        Conflicts
                        @if (conflicts().length > 0) {
                            <span class="re-conflict-badge">{{ conflicts().length }}</span>
                        }
                    </button>
                    <button class="re-header-btn" (click)="startHealthCheck()">
                        Health Check
                    </button>
                </div>

                <!-- ── F3: Cross-Playbook Conflicts Panel ──────────── -->
                @if (showConflicts()) {
                    <div class="re-conflicts-overlay">
                        <div class="re-conflicts-header">
                            <span class="re-conflicts-title">Cross-Playbook Conflicts</span>
                            <button class="re-conflicts-close" (click)="showConflicts.set(false)">Close</button>
                        </div>
                        @if (conflictsLoading()) {
                            <div class="re-loading">Loading conflicts...</div>
                        } @else if (conflicts().length === 0) {
                            <div class="re-empty" style="padding: 2rem;">No conflicts found</div>
                        } @else {
                            <div class="re-conflicts-list">
                                @for (group of conflictGroups(); track group.sourceText) {
                                    <div class="re-conflict-group">
                                        <div class="re-conflict-source">{{ group.sourceText }}</div>
                                        <div class="re-conflict-records">
                                            @for (c of group.conflicts; track c.conflictId) {
                                                <div class="re-conflict-item">
                                                    <div class="re-conflict-target">
                                                        <span class="re-conflict-arrow">-></span> {{ c.targetText }}
                                                        <span class="re-badge badge-origin">{{ c.playbookId }}</span>
                                                    </div>
                                                    <div class="re-conflict-suggestion">
                                                        @if (c.suggestion) {
                                                            <span class="re-badge" [ngClass]="{
                                                                'badge-exact': c.suggestion === 'merge',
                                                                'badge-semantic': c.suggestion === 'scope',
                                                                'badge-adaptive': c.suggestion === 'archive'
                                                            }">{{ c.suggestion }}</span>
                                                        }
                                                    </div>
                                                    <div class="re-conflict-actions">
                                                        <button class="re-action-btn re-action-merge" (click)="resolveConflict(c.conflictId, 'merge'); $event.stopPropagation()">Merge</button>
                                                        <button class="re-action-btn re-action-archive" (click)="resolveConflict(c.conflictId, 'archive'); $event.stopPropagation()">Archive</button>
                                                        <button class="re-action-btn re-action-keep" (click)="resolveConflict(c.conflictId, 'scope'); $event.stopPropagation()">Keep Both</button>
                                                    </div>
                                                </div>
                                            }
                                        </div>
                                    </div>
                                }
                            </div>
                        }
                    </div>
                }

                <!-- ── F7: Health Check Estimate Dialog ────────────── -->
                @if (healthCheckEstimate() && !showHealthResults() && !healthCheckRunning()) {
                    <div class="re-health-dialog">
                        <div class="re-health-dialog-title">TM Health Check</div>
                        <div class="re-health-dialog-body">
                            <p>{{ healthCheckEstimate()!.recordCount }} records</p>
                            <p>Estimated cost: <strong>{{ '$' + healthCheckEstimate()!.estimatedCostUsd.toFixed(2) }}</strong></p>
                            <p>Estimated duration: <strong>~{{ healthCheckEstimate()!.estimatedDurationSec }}s</strong></p>
                        </div>
                        <div class="re-health-dialog-actions">
                            <button class="re-action-btn re-action-merge" (click)="runHealthCheck()">Start</button>
                            <button class="re-action-btn re-action-archive" (click)="healthCheckEstimate.set(null)">Cancel</button>
                        </div>
                    </div>
                }

                <!-- ── F7: Health Check Running ────────────────────── -->
                @if (healthCheckRunning()) {
                    <div class="re-health-dialog">
                        <div class="re-health-dialog-title">Running Health Check...</div>
                        <div class="re-loading" style="padding: 1.5rem;"><span class="re-spinner-dark"></span> Analyzing records...</div>
                    </div>
                }

                <!-- ── F7: Health Check Results ────────────────────── -->
                @if (showHealthResults() && !healthCheckRunning()) {
                    <div class="re-conflicts-overlay">
                        <div class="re-conflicts-header">
                            <span class="re-conflicts-title">Health Check Results</span>
                            <button class="re-conflicts-close" (click)="showHealthResults.set(false); healthCheckResults.set([])">Close</button>
                        </div>
                        @if (healthCheckResults().length === 0) {
                            <div class="re-empty" style="padding: 2rem;">No results</div>
                        } @else {
                            <div class="re-health-table-wrap">
                                <table class="re-table">
                                    <thead>
                                        <tr>
                                            <th>Source</th>
                                            <th>Target</th>
                                            <th>Health Status</th>
                                            <th>Confidence</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        @for (item of healthCheckResults(); track item.recordId) {
                                            <tr class="re-row">
                                                <td class="re-cell-text">
                                                    <div class="re-source">{{ item.sourceText }}</div>
                                                </td>
                                                <td class="re-cell-text">
                                                    <div class="re-target" style="color: var(--charcoal)">{{ item.targetText }}</div>
                                                </td>
                                                <td>
                                                    <span class="re-health-status" [ngClass]="{
                                                        'status-healthy': item.status === 'healthy',
                                                        'status-review': item.status === 'needs_review',
                                                        'status-critical': item.status === 'critical'
                                                    }">
                                                        @switch (item.status) {
                                                            @case ('healthy') { Healthy }
                                                            @case ('needs_review') { Needs Review }
                                                            @case ('critical') { Critical }
                                                            @default { {{ item.status }} }
                                                        }
                                                    </span>
                                                </td>
                                                <td class="re-cell-num">{{ (item.confidence * 100).toFixed(0) }}%</td>
                                            </tr>
                                        }
                                    </tbody>
                                </table>
                            </div>
                        }
                    </div>
                }

                <!-- Workspace + Language Filters -->
                <div class="re-filters">
                    <select class="re-select" [ngModel]="selectedWorkspace()" (ngModelChange)="onWorkspaceChange($event)">
                        <option value="">Select workspace...</option>
                        @for (ws of workspaces(); track ws.workspaceId) {
                            <option [value]="ws.workspaceId">{{ ws.workspaceId }} ({{ ws.recordCount }})</option>
                        }
                    </select>

                    <select class="re-select re-select-sm" [ngModel]="filterSourceLang()" (ngModelChange)="filterSourceLang.set($event); loadRecords()">
                        <option value="">Source</option>
                        @for (pair of currentPairs(); track pair.sourceLang + pair.targetLang) {
                            <option [value]="pair.sourceLang">{{ pair.sourceLang }}</option>
                        }
                    </select>

                    <select class="re-select re-select-sm" [ngModel]="filterTargetLang()" (ngModelChange)="filterTargetLang.set($event); loadRecords()">
                        <option value="">Target</option>
                        @for (pair of currentPairs(); track pair.sourceLang + pair.targetLang) {
                            <option [value]="pair.targetLang">{{ pair.targetLang }}</option>
                        }
                    </select>
                </div>

                <!-- Search -->
                <div class="re-search-row">
                    <input class="re-search" type="text" placeholder="Search source, target, reason..."
                           [ngModel]="searchQuery()" (ngModelChange)="searchQuery.set($event); loadRecords()" />
                </div>

                <!-- Filter Chips -->
                <div class="re-chips">
                    @for (mt of ['EXACT', 'SEMANTIC', 'ADAPTIVE']; track mt) {
                        <button class="re-chip" [class.active]="filterMatchType() === mt"
                                (click)="filterMatchType.set(filterMatchType() === mt ? '' : mt); loadRecords()">
                            {{ mt }}
                        </button>
                    }
                    <span class="re-chip-sep">|</span>
                    @for (g of ['TERM', 'PHRASE', 'SENTENCE']; track g) {
                        <button class="re-chip" [class.active]="filterGranularity() === g"
                                (click)="filterGranularity.set(filterGranularity() === g ? '' : g); loadRecords()">
                            {{ g }}
                        </button>
                    }
                    <span class="re-chip-sep">|</span>
                    @for (o of ['CURATED', 'LEARNED', 'AUTO']; track o) {
                        <button class="re-chip" [class.active]="filterOrigin() === o"
                                (click)="filterOrigin.set(filterOrigin() === o ? '' : o); loadRecords()">
                            {{ o }}
                        </button>
                    }
                </div>

                <!-- Records Table -->
                @if (isLoadingRecords()) {
                    <div class="re-loading">Loading records...</div>
                } @else if (records().length === 0) {
                    <div class="re-empty">
                        @if (!selectedWorkspace()) {
                            Select a workspace to browse records
                        } @else {
                            No records found
                        }
                    </div>
                } @else {
                    <div class="re-table-wrap">
                        <table class="re-table">
                            <thead>
                                <tr>
                                    <th>Source → Target</th>
                                    <th>Type</th>
                                    <th>Gran.</th>
                                    <th>Origin</th>
                                    <th>Prio</th>
                                    <th>Uses</th>
                                </tr>
                            </thead>
                            <tbody>
                                @for (rec of records(); track rec.id) {
                                    <tr class="re-row" [class.negative]="rec.isNegative"
                                        [class.expanded]="expandedRecordId() === rec.id"
                                        (click)="toggleRecord(rec.id)">
                                        <td class="re-cell-text">
                                            <div class="re-source">{{ rec.sourceText }}</div>
                                            <div class="re-target">→ {{ rec.targetText }}</div>
                                        </td>
                                        <td><span class="re-badge" [ngClass]="'badge-' + rec.matchType.toLowerCase()">{{ rec.matchType }}</span></td>
                                        <td><span class="re-badge badge-gran">{{ rec.granularity }}</span></td>
                                        <td><span class="re-badge badge-origin">{{ rec.origin }}</span></td>
                                        <td class="re-cell-num">{{ rec.priority }}</td>
                                        <td class="re-cell-num">{{ rec.usageCount }}</td>
                                    </tr>
                                    @if (expandedRecordId() === rec.id) {
                                        <tr class="re-detail-row">
                                            <td colspan="6">
                                                <div class="re-detail">
                                                    <div class="re-detail-grid">
                                                        <div class="re-detail-field">
                                                            <span class="re-detail-label">ID</span>
                                                            <code class="re-detail-value">{{ rec.id }}</code>
                                                        </div>
                                                        <div class="re-detail-field">
                                                            <span class="re-detail-label">Languages</span>
                                                            <span class="re-detail-value">{{ rec.sourceLang }} → {{ rec.targetLang }}</span>
                                                        </div>
                                                        <div class="re-detail-field">
                                                            <span class="re-detail-label">Scope</span>
                                                            <span class="re-detail-value">{{ rec.scope }}</span>
                                                        </div>
                                                        @if (rec.reason) {
                                                            <div class="re-detail-field re-detail-full">
                                                                <span class="re-detail-label">Reason</span>
                                                                <span class="re-detail-value">{{ rec.reason }}</span>
                                                            </div>
                                                        }
                                                        @if ($any(rec).templatePattern) {
                                                            <div class="re-detail-field re-detail-full">
                                                                <span class="re-detail-label">Template</span>
                                                                <code class="re-detail-value">{{ $any(rec).templatePattern }}</code>
                                                            </div>
                                                        }
                                                        @if (rec.synonymsJson && rec.synonymsJson !== '[]') {
                                                            <div class="re-detail-field re-detail-full">
                                                                <span class="re-detail-label">Synonyms</span>
                                                                <code class="re-detail-value">{{ rec.synonymsJson }}</code>
                                                            </div>
                                                        }
                                                        @if (rec.contextConditionsJson && rec.contextConditionsJson !== '{}') {
                                                            <div class="re-detail-field re-detail-full">
                                                                <span class="re-detail-label">Context</span>
                                                                <code class="re-detail-value">{{ rec.contextConditionsJson }}</code>
                                                            </div>
                                                        }
                                                        <div class="re-detail-field">
                                                            <span class="re-detail-label">Created</span>
                                                            <span class="re-detail-value">{{ rec.createdAt }}</span>
                                                        </div>
                                                        <div class="re-detail-field">
                                                            <span class="re-detail-label">Updated</span>
                                                            <span class="re-detail-value">{{ rec.updatedAt }}</span>
                                                        </div>
                                                    </div>

                                                    <!-- ── F4: Impact Section ──────────── -->
                                                    <div class="re-impact-section">
                                                        <div class="re-impact-title">Impact</div>
                                                        @if (impactLoading()) {
                                                            <div class="re-impact-loading"><span class="re-spinner-dark"></span> Loading impact data...</div>
                                                        } @else if (impactData()) {
                                                            <div class="re-impact-grid">
                                                                <div class="re-detail-field">
                                                                    <span class="re-detail-label">Usage Count</span>
                                                                    <span class="re-detail-value">{{ impactData()!.usageCount }}</span>
                                                                </div>
                                                                <div class="re-detail-field">
                                                                    <span class="re-detail-label">Last Used</span>
                                                                    <span class="re-detail-value">{{ impactData()!.lastUsedAt | date:'medium' }}</span>
                                                                </div>
                                                            </div>
                                                            @if (impactData()!.playbooks.length > 0) {
                                                                <div class="re-impact-playbooks">
                                                                    <span class="re-detail-label">Playbooks</span>
                                                                    <div class="re-impact-chips">
                                                                        @for (pb of impactData()!.playbooks; track pb) {
                                                                            <span class="re-impact-chip">{{ pb }}</span>
                                                                        }
                                                                    </div>
                                                                </div>
                                                            }
                                                            @if (impactData()!.recentTranslations.length > 0) {
                                                                <div class="re-impact-translations">
                                                                    <span class="re-detail-label">Recent Translations</span>
                                                                    <div class="re-impact-tx-list">
                                                                        @for (tx of impactData()!.recentTranslations; track tx.createdAt) {
                                                                            <div class="re-impact-tx-item">
                                                                                <span class="re-impact-tx-preview">{{ tx.sourcePreview }}</span>
                                                                                <span class="re-impact-tx-date">{{ tx.createdAt | date:'shortDate' }}</span>
                                                                            </div>
                                                                        }
                                                                    </div>
                                                                </div>
                                                            }
                                                        }
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    }
                                }
                            </tbody>
                        </table>
                    </div>

                    <!-- Pagination -->
                    @if (totalRecords() > pageSize) {
                        <div class="re-pagination">
                            <button class="re-page-btn" [disabled]="currentPage() === 0" (click)="currentPage.set(currentPage() - 1); loadRecords()">← Prev</button>
                            <span class="re-page-info">{{ currentPage() * pageSize + 1 }}–{{ Math.min((currentPage() + 1) * pageSize, totalRecords()) }} of {{ totalRecords() }}</span>
                            <button class="re-page-btn" [disabled]="(currentPage() + 1) * pageSize >= totalRecords()" (click)="currentPage.set(currentPage() + 1); loadRecords()">Next →</button>
                        </div>
                    }
                }
            </div>

            <!-- ── Right Panel: Match Tester ──────────────────────── -->
            <div class="re-tester">
                <h2 class="re-title">Match Tester</h2>
                <p class="re-subtitle">Test 6-layer memory retrieval</p>

                <textarea class="re-textarea" placeholder="Enter source text to test matching..."
                          [ngModel]="testSourceText()" (ngModelChange)="testSourceText.set($event)"></textarea>

                <div class="re-test-config">
                    <select class="re-select re-select-sm" [ngModel]="testSourceLang()" (ngModelChange)="testSourceLang.set($event)">
                        @for (lang of languages(); track lang.code) {
                            <option [value]="lang.code">{{ lang.name }}</option>
                        }
                    </select>
                    <span class="re-arrow">→</span>
                    <select class="re-select re-select-sm" [ngModel]="testTargetLang()" (ngModelChange)="testTargetLang.set($event)">
                        @for (lang of languages(); track lang.code) {
                            <option [value]="lang.code">{{ lang.name }}</option>
                        }
                    </select>
                </div>

                <!-- Context Fields (collapsible) -->
                <details class="re-context-details">
                    <summary class="re-context-summary">Context (optional)</summary>
                    <div class="re-context-fields">
                        <input class="re-input" placeholder="Content Type" [ngModel]="ctxContentType()" (ngModelChange)="ctxContentType.set($event)" />
                        <input class="re-input" placeholder="Surface" [ngModel]="ctxSurface()" (ngModelChange)="ctxSurface.set($event)" />
                        <input class="re-input" placeholder="Audience" [ngModel]="ctxAudience()" (ngModelChange)="ctxAudience.set($event)" />
                        <input class="re-input" placeholder="Translation Mode" [ngModel]="ctxTranslationMode()" (ngModelChange)="ctxTranslationMode.set($event)" />
                    </div>
                </details>

                <button class="re-test-btn" [disabled]="!canTest()" (click)="runMatchTest()">
                    @if (isTestRunning()) {
                        <span class="re-spinner"></span> Testing...
                    } @else {
                        Test Match
                    }
                </button>

                <!-- Match Results -->
                @if (matchResult()) {
                    <div class="re-results">
                        <div class="re-results-header">
                            <span class="re-results-title">Results</span>
                            <span class="re-results-time">{{ matchResult()!.durationMs }}ms</span>
                            @if (matchResult()!.hasFullMatch) {
                                <span class="re-full-match-badge">FULL MATCH</span>
                            }
                        </div>

                        <!-- Layer-by-Layer Results -->
                        <div class="re-layers">
                            <!-- L1: Exact -->
                            <div class="re-layer" [class.hit]="!!matchResult()!.exactMatch">
                                <span class="re-layer-label">L1 Exact</span>
                                @if (matchResult()!.exactMatch; as match) {
                                    <div class="re-layer-hit">
                                        <span class="re-layer-source">{{ match.sourceText }}</span>
                                        <span class="re-layer-arrow">→</span>
                                        <span class="re-layer-target">{{ match.targetText }}</span>
                                    </div>
                                } @else {
                                    <span class="re-layer-miss">—</span>
                                }
                            </div>

                            <!-- L1.5: Adaptive -->
                            <div class="re-layer" [class.hit]="!!matchResult()!.adaptiveMatch">
                                <span class="re-layer-label">L1.5 Adaptive</span>
                                @if (matchResult()!.adaptiveMatch; as match) {
                                    <div class="re-layer-hit">
                                        <span class="re-layer-source">{{ match.record.sourceText }}</span>
                                        <span class="re-layer-arrow">→</span>
                                        <span class="re-layer-target">{{ match.record.targetText }}</span>
                                        <span class="re-layer-score">Score: {{ match.contextScore }}</span>
                                    </div>
                                } @else {
                                    <span class="re-layer-miss">—</span>
                                }
                            </div>

                            <!-- L2: Template -->
                            <div class="re-layer" [class.hit]="!!matchResult()!.templateMatch">
                                <span class="re-layer-label">L2 Template</span>
                                @if (matchResult()!.templateMatch; as match) {
                                    <div class="re-layer-hit">
                                        <span class="re-layer-source">{{ match.record.sourceText }}</span>
                                        <span class="re-layer-arrow">→</span>
                                        <span class="re-layer-target">{{ match.record.targetText }}</span>
                                        <code class="re-layer-vars">{{ formatVars(match.variables) }}</code>
                                    </div>
                                } @else {
                                    <span class="re-layer-miss">—</span>
                                }
                            </div>

                            <!-- L3: Synonym -->
                            <div class="re-layer" [class.hit]="!!matchResult()!.synonymMatch">
                                <span class="re-layer-label">L3 Synonym</span>
                                @if (matchResult()!.synonymMatch; as match) {
                                    <div class="re-layer-hit">
                                        <span class="re-layer-source">"{{ match.synonym }}" → {{ match.record.sourceText }}</span>
                                        <span class="re-layer-arrow">→</span>
                                        <span class="re-layer-target">{{ match.record.targetText }}</span>
                                    </div>
                                } @else {
                                    <span class="re-layer-miss">—</span>
                                }
                            </div>

                            <!-- L3b: Synonym Terms -->
                            <div class="re-layer" [class.hit]="matchResult()!.synonymTerms.length > 0">
                                <span class="re-layer-label">L3b Synonym Terms</span>
                                @if (matchResult()!.synonymTerms.length > 0) {
                                    <div class="re-layer-list">
                                        @for (t of matchResult()!.synonymTerms; track t.synonym) {
                                            <span class="re-layer-chip">"{{ t.synonym }}" → {{ t.record.targetText }}</span>
                                        }
                                    </div>
                                } @else {
                                    <span class="re-layer-miss">—</span>
                                }
                            </div>

                            <!-- L4: Glossary -->
                            <div class="re-layer" [class.hit]="matchResult()!.glossaryTerms.length > 0">
                                <span class="re-layer-label">L4 Glossary</span>
                                @if (matchResult()!.glossaryTerms.length > 0) {
                                    <div class="re-layer-list">
                                        @for (t of matchResult()!.glossaryTerms; track t.id) {
                                            <span class="re-layer-chip">{{ t.sourceText }} → {{ t.targetText }}</span>
                                        }
                                    </div>
                                } @else {
                                    <span class="re-layer-miss">—</span>
                                }
                            </div>

                            <!-- Negative -->
                            @if (matchResult()!.negativeConstraints.length > 0) {
                                <div class="re-layer hit-negative">
                                    <span class="re-layer-label">Negative</span>
                                    <div class="re-layer-list">
                                        @for (t of matchResult()!.negativeConstraints; track t.id) {
                                            <span class="re-layer-chip chip-negative">{{ t.sourceText }} ✗ {{ t.targetText }}</span>
                                        }
                                    </div>
                                </div>
                            }

                            <!-- L5: Semantic -->
                            <div class="re-layer" [class.hit]="matchResult()!.semanticMatches.length > 0">
                                <span class="re-layer-label">L5 Semantic</span>
                                @if (matchResult()!.semanticMatches.length > 0) {
                                    <div class="re-layer-list">
                                        @for (t of matchResult()!.semanticMatches; track t.record.id) {
                                            <span class="re-layer-chip">{{ t.record.sourceText }} → {{ t.record.targetText }} <em>({{ t.confidence }}%)</em></span>
                                        }
                                    </div>
                                } @else {
                                    <span class="re-layer-miss">—</span>
                                }
                            </div>
                        </div>

                        <!-- Terminology Block -->
                        @if (matchResult()!.terminologyBlock) {
                            <div class="re-term-block">
                                <div class="re-term-header">Generated Terminology Block</div>
                                <pre class="re-term-pre">{{ matchResult()!.terminologyBlock }}</pre>
                            </div>
                        }

                        <!-- Test in Sandbox -->
                        <button class="re-sandbox-btn" (click)="goToSandbox()">
                            Test in Sandbox →
                        </button>
                    </div>
                }
            </div>
        </div>
    `,
    styles: [`
        /* ── Layout ─────────────────────────────────────────────── */

        .re-layout {
            display: grid;
            grid-template-columns: 1fr 420px;
            gap: 1.5rem;
            height: calc(100vh - 120px);
            min-height: 0;
        }

        .re-browser, .re-tester {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
            overflow: hidden;
            position: relative;
        }

        .re-tester {
            border-left: 1px solid var(--border-subtle);
            padding-left: 1.5rem;
            overflow-y: auto;
        }

        /* ── Header ─────────────────────────────────────────────── */

        .re-browser-header {
            display: flex;
            align-items: baseline;
            gap: 0.75rem;
        }

        .re-title {
            font-size: 1.125rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }

        .re-count {
            font-size: 0.75rem;
            color: var(--muted);
        }

        .re-subtitle {
            font-size: 0.8125rem;
            color: var(--muted);
            margin: -0.25rem 0 0.5rem;
        }

        /* ── Filters ────────────────────────────────────────────── */

        .re-filters {
            display: flex;
            gap: 0.5rem;
        }

        .re-select {
            flex: 1;
            padding: 0.5rem 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            font-size: 0.8125rem;
            background: var(--white);
            color: var(--charcoal);
            outline: none;
            transition: border-color 0.15s;
        }

        .re-select:focus { border-color: var(--copper); }
        .re-select-sm { flex: 0 0 auto; min-width: 80px; }

        .re-search-row { display: flex; }

        .re-search {
            flex: 1;
            padding: 0.5rem 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            font-size: 0.8125rem;
            outline: none;
            transition: border-color 0.15s;
        }

        .re-search:focus { border-color: var(--copper); }

        .re-chips {
            display: flex;
            flex-wrap: wrap;
            gap: 0.25rem;
            align-items: center;
        }

        .re-chip {
            padding: 0.2rem 0.5rem;
            border: 1px solid var(--border-subtle);
            border-radius: 4px;
            font-size: 0.6875rem;
            font-weight: 500;
            color: var(--muted);
            background: transparent;
            cursor: pointer;
            transition: all 0.15s;
        }

        .re-chip:hover { border-color: var(--copper); color: var(--copper); }
        .re-chip.active { background: rgba(184, 115, 51, 0.1); color: var(--copper); border-color: var(--copper); }
        .re-chip-sep { color: var(--border-subtle); font-size: 0.75rem; margin: 0 0.125rem; }

        /* ── Table ──────────────────────────────────────────────── */

        .re-table-wrap {
            flex: 1;
            overflow-y: auto;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
        }

        .re-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 0.8125rem;
        }

        .re-table thead { position: sticky; top: 0; z-index: 1; }

        .re-table th {
            padding: 0.5rem 0.75rem;
            text-align: left;
            font-weight: 500;
            color: var(--muted);
            background: var(--warm-50);
            border-bottom: 1px solid var(--border-subtle);
            font-size: 0.75rem;
        }

        .re-table td {
            padding: 0.5rem 0.75rem;
            border-bottom: 1px solid var(--border-subtle);
            vertical-align: top;
        }

        .re-row { cursor: pointer; transition: background 0.1s; }
        .re-row:hover { background: var(--warm-50); }
        .re-row.expanded { background: rgba(184, 115, 51, 0.04); }
        .re-row.negative { border-left: 3px solid #ef4444; }

        .re-cell-text { max-width: 300px; }
        .re-source { font-weight: 500; color: var(--charcoal); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 280px; }
        .re-target { color: var(--muted); font-size: 0.75rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 280px; }
        .re-cell-num { text-align: center; color: var(--muted); font-variant-numeric: tabular-nums; }

        .re-badge {
            display: inline-block;
            padding: 0.125rem 0.375rem;
            border-radius: 4px;
            font-size: 0.625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }

        .badge-exact { background: #dcfce7; color: #166534; }
        .badge-semantic { background: #dbeafe; color: #1e40af; }
        .badge-adaptive { background: #fef3c7; color: #92400e; }
        .badge-gran { background: var(--warm-100); color: var(--charcoal); }
        .badge-origin { background: #f3f4f6; color: #6b7280; }

        /* ── Detail Row ─────────────────────────────────────────── */

        .re-detail-row td { padding: 0; background: rgba(184, 115, 51, 0.02); }

        .re-detail {
            padding: 0.75rem 1rem;
            border-top: 1px dashed var(--border-subtle);
        }

        .re-detail-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 0.5rem;
        }

        .re-detail-full { grid-column: 1 / -1; }

        .re-detail-field {
            display: flex;
            flex-direction: column;
            gap: 0.125rem;
        }

        .re-detail-label { font-size: 0.6875rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
        .re-detail-value { font-size: 0.8125rem; color: var(--charcoal); word-break: break-all; }

        code.re-detail-value {
            font-family: 'JetBrains Mono', 'Fira Code', monospace;
            font-size: 0.75rem;
            background: var(--warm-50);
            padding: 0.25rem 0.5rem;
            border-radius: 4px;
        }

        /* ── Pagination ─────────────────────────────────────────── */

        .re-pagination {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 1rem;
            padding: 0.5rem 0;
        }

        .re-page-btn {
            padding: 0.375rem 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            font-size: 0.8125rem;
            background: var(--white);
            cursor: pointer;
            transition: all 0.15s;
        }

        .re-page-btn:hover:not(:disabled) { border-color: var(--copper); color: var(--copper); }
        .re-page-btn:disabled { opacity: 0.4; cursor: default; }
        .re-page-info { font-size: 0.75rem; color: var(--muted); font-variant-numeric: tabular-nums; }

        /* ── Empty / Loading ────────────────────────────────────── */

        .re-loading, .re-empty {
            display: flex;
            align-items: center;
            justify-content: center;
            flex: 1;
            color: var(--muted);
            font-size: 0.875rem;
        }

        /* ── Match Tester ───────────────────────────────────────── */

        .re-textarea {
            width: 100%;
            min-height: 100px;
            padding: 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            font-size: 0.875rem;
            font-family: inherit;
            resize: vertical;
            outline: none;
            transition: border-color 0.15s;
        }

        .re-textarea:focus { border-color: var(--copper); }

        .re-test-config {
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }

        .re-arrow { color: var(--muted); font-size: 0.875rem; }

        .re-context-details { margin: 0; }
        .re-context-summary {
            font-size: 0.75rem;
            color: var(--muted);
            cursor: pointer;
            user-select: none;
        }
        .re-context-fields {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 0.375rem;
            margin-top: 0.375rem;
        }

        .re-input {
            padding: 0.375rem 0.5rem;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            font-size: 0.75rem;
            outline: none;
        }

        .re-input:focus { border-color: var(--copper); }

        .re-test-btn {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.5rem;
            width: 100%;
            padding: 0.625rem;
            border: none;
            border-radius: 8px;
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--white);
            background: var(--copper);
            cursor: pointer;
            transition: opacity 0.15s;
        }

        .re-test-btn:hover:not(:disabled) { opacity: 0.9; }
        .re-test-btn:disabled { opacity: 0.5; cursor: default; }

        .re-spinner {
            width: 14px;
            height: 14px;
            border: 2px solid rgba(255,255,255,0.3);
            border-top-color: white;
            border-radius: 50%;
            animation: spin 0.6s linear infinite;
        }

        @keyframes spin { to { transform: rotate(360deg); } }

        /* ── Results ────────────────────────────────────────────── */

        .re-results {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
            margin-top: 0.5rem;
        }

        .re-results-header {
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }

        .re-results-title { font-weight: 600; font-size: 0.875rem; color: var(--charcoal); }
        .re-results-time { font-size: 0.75rem; color: var(--muted); font-variant-numeric: tabular-nums; }

        .re-full-match-badge {
            padding: 0.125rem 0.5rem;
            background: #dcfce7;
            color: #166534;
            border-radius: 4px;
            font-size: 0.6875rem;
            font-weight: 700;
            letter-spacing: 0.05em;
        }

        /* ── Layers ─────────────────────────────────────────────── */

        .re-layers {
            display: flex;
            flex-direction: column;
            gap: 0.375rem;
        }

        .re-layer {
            display: flex;
            align-items: flex-start;
            gap: 0.75rem;
            padding: 0.5rem 0.625rem;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            font-size: 0.8125rem;
            background: var(--white);
            transition: all 0.15s;
        }

        .re-layer.hit {
            border-color: #86efac;
            background: rgba(34, 197, 94, 0.04);
        }

        .re-layer.hit-negative {
            border-color: #fca5a5;
            background: rgba(239, 68, 68, 0.04);
        }

        .re-layer-label {
            flex-shrink: 0;
            width: 100px;
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.03em;
            padding-top: 0.125rem;
        }

        .re-layer-hit {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.25rem;
            flex: 1;
            min-width: 0;
        }

        .re-layer-source { font-weight: 500; color: var(--charcoal); }
        .re-layer-arrow { color: var(--muted); }
        .re-layer-target { color: #166534; }
        .re-layer-score { font-size: 0.6875rem; color: var(--muted); margin-left: 0.25rem; }
        .re-layer-vars { font-size: 0.6875rem; background: var(--warm-50); padding: 0.125rem 0.25rem; border-radius: 3px; }

        .re-layer-miss { color: var(--muted); font-size: 0.75rem; }

        .re-layer-list {
            display: flex;
            flex-wrap: wrap;
            gap: 0.25rem;
            flex: 1;
        }

        .re-layer-chip {
            display: inline-block;
            padding: 0.125rem 0.375rem;
            background: var(--warm-50);
            border-radius: 4px;
            font-size: 0.75rem;
            color: var(--charcoal);
        }

        .re-layer-chip em { color: var(--muted); font-style: normal; }
        .chip-negative { background: #fef2f2; color: #991b1b; }

        /* ── Terminology Block ──────────────────────────────────── */

        .re-term-block {
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            overflow: hidden;
        }

        .re-term-header {
            padding: 0.375rem 0.75rem;
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            background: var(--warm-50);
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }

        .re-term-pre {
            padding: 0.75rem;
            margin: 0;
            font-family: 'JetBrains Mono', 'Fira Code', monospace;
            font-size: 0.75rem;
            line-height: 1.5;
            white-space: pre-wrap;
            color: var(--charcoal);
            max-height: 200px;
            overflow-y: auto;
        }

        /* ── Sandbox Link ───────────────────────────────────────── */

        .re-sandbox-btn {
            padding: 0.5rem 0.75rem;
            border: 1px solid var(--copper);
            border-radius: 6px;
            font-size: 0.8125rem;
            font-weight: 500;
            color: var(--copper);
            background: transparent;
            cursor: pointer;
            text-align: center;
            transition: all 0.15s;
        }

        .re-sandbox-btn:hover {
            background: rgba(184, 115, 51, 0.06);
        }

        /* ── F3: Header Buttons & Conflicts Panel ─────────────── */

        .re-header-btn {
            padding: 0.3rem 0.625rem;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            font-size: 0.75rem;
            font-weight: 500;
            color: var(--charcoal);
            background: var(--white);
            cursor: pointer;
            transition: all 0.15s;
            display: inline-flex;
            align-items: center;
            gap: 0.375rem;
        }

        .re-header-btn:hover {
            border-color: var(--copper);
            color: var(--copper);
        }

        .re-conflict-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 18px;
            height: 18px;
            padding: 0 0.25rem;
            border-radius: 9px;
            font-size: 0.625rem;
            font-weight: 700;
            background: #ef4444;
            color: white;
        }

        .re-conflicts-overlay {
            position: absolute;
            top: 2.5rem;
            left: 0;
            right: 0;
            bottom: 0;
            z-index: 10;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }

        .re-conflicts-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0.75rem 1rem;
            border-bottom: 1px solid var(--border-subtle);
            background: var(--warm-50);
        }

        .re-conflicts-title {
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--charcoal);
        }

        .re-conflicts-close {
            padding: 0.25rem 0.625rem;
            border: 1px solid var(--border-subtle);
            border-radius: 4px;
            font-size: 0.75rem;
            background: var(--white);
            cursor: pointer;
            color: var(--muted);
            transition: all 0.15s;
        }

        .re-conflicts-close:hover {
            border-color: var(--copper);
            color: var(--copper);
        }

        .re-conflicts-list {
            flex: 1;
            overflow-y: auto;
            padding: 0.75rem;
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
        }

        .re-conflict-group {
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            overflow: hidden;
        }

        .re-conflict-source {
            padding: 0.5rem 0.75rem;
            font-size: 0.8125rem;
            font-weight: 600;
            color: var(--charcoal);
            background: var(--warm-50);
            border-bottom: 1px solid var(--border-subtle);
        }

        .re-conflict-records {
            display: flex;
            flex-direction: column;
        }

        .re-conflict-item {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.5rem 0.75rem;
            border-bottom: 1px solid var(--border-subtle);
            font-size: 0.8125rem;
        }

        .re-conflict-item:last-child { border-bottom: none; }

        .re-conflict-target {
            flex: 1;
            display: flex;
            align-items: center;
            gap: 0.375rem;
            min-width: 0;
        }

        .re-conflict-arrow {
            color: var(--muted);
            flex-shrink: 0;
        }

        .re-conflict-suggestion {
            flex-shrink: 0;
        }

        .re-conflict-actions {
            display: flex;
            gap: 0.25rem;
            flex-shrink: 0;
        }

        .re-action-btn {
            padding: 0.2rem 0.5rem;
            border: 1px solid var(--border-subtle);
            border-radius: 4px;
            font-size: 0.6875rem;
            font-weight: 500;
            cursor: pointer;
            transition: all 0.15s;
            background: var(--white);
        }

        .re-action-merge {
            color: #166534;
            border-color: #86efac;
        }

        .re-action-merge:hover {
            background: #dcfce7;
        }

        .re-action-archive {
            color: #92400e;
            border-color: #fcd34d;
        }

        .re-action-archive:hover {
            background: #fef3c7;
        }

        .re-action-keep {
            color: #1e40af;
            border-color: #93c5fd;
        }

        .re-action-keep:hover {
            background: #dbeafe;
        }

        /* ── F4: Impact Section ───────────────────────────────── */

        .re-impact-section {
            margin-top: 0.75rem;
            padding-top: 0.75rem;
            border-top: 1px dashed var(--border-subtle);
        }

        .re-impact-title {
            font-size: 0.8125rem;
            font-weight: 600;
            color: var(--charcoal);
            margin-bottom: 0.5rem;
        }

        .re-impact-loading {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            font-size: 0.8125rem;
            color: var(--muted);
            padding: 0.5rem 0;
        }

        .re-spinner-dark {
            display: inline-block;
            width: 14px;
            height: 14px;
            border: 2px solid var(--border-subtle);
            border-top-color: var(--copper);
            border-radius: 50%;
            animation: spin 0.6s linear infinite;
        }

        .re-impact-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 0.5rem;
            margin-bottom: 0.5rem;
        }

        .re-impact-playbooks {
            display: flex;
            flex-direction: column;
            gap: 0.25rem;
            margin-bottom: 0.5rem;
        }

        .re-impact-chips {
            display: flex;
            flex-wrap: wrap;
            gap: 0.25rem;
        }

        .re-impact-chip {
            display: inline-block;
            padding: 0.125rem 0.5rem;
            background: rgba(184, 115, 51, 0.1);
            color: var(--copper);
            border-radius: 4px;
            font-size: 0.6875rem;
            font-weight: 500;
        }

        .re-impact-translations {
            display: flex;
            flex-direction: column;
            gap: 0.25rem;
        }

        .re-impact-tx-list {
            display: flex;
            flex-direction: column;
            gap: 0.125rem;
        }

        .re-impact-tx-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0.25rem 0.5rem;
            background: var(--warm-50);
            border-radius: 4px;
            font-size: 0.75rem;
        }

        .re-impact-tx-preview {
            color: var(--charcoal);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 300px;
        }

        .re-impact-tx-date {
            color: var(--muted);
            font-size: 0.6875rem;
            flex-shrink: 0;
            margin-left: 0.5rem;
        }

        /* ── F7: Health Check Dialog & Results ────────────────── */

        .re-health-dialog {
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            background: var(--white);
            overflow: hidden;
        }

        .re-health-dialog-title {
            padding: 0.625rem 0.75rem;
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--charcoal);
            background: var(--warm-50);
            border-bottom: 1px solid var(--border-subtle);
        }

        .re-health-dialog-body {
            padding: 0.75rem;
            font-size: 0.8125rem;
            color: var(--charcoal);
        }

        .re-health-dialog-body p {
            margin: 0.25rem 0;
        }

        .re-health-dialog-actions {
            display: flex;
            gap: 0.5rem;
            padding: 0.5rem 0.75rem 0.75rem;
        }

        .re-health-table-wrap {
            flex: 1;
            overflow-y: auto;
        }

        .re-health-status {
            display: inline-block;
            padding: 0.125rem 0.5rem;
            border-radius: 4px;
            font-size: 0.6875rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }

        .status-healthy {
            background: #dcfce7;
            color: #166534;
        }

        .status-review {
            background: #fef3c7;
            color: #92400e;
        }

        .status-critical {
            background: #fef2f2;
            color: #991b1b;
        }
    `],
})
export class RecordExplorerComponent implements OnInit, OnDestroy {
    private api = inject(PromptStudioApiService);
    private http = inject(HttpClient);
    private router = inject(Router);
    private platformId = inject(PLATFORM_ID);
    private subs: Subscription[] = [];

    Math = Math;

    // ── Browser State ────────────────────────────────────────────────────
    readonly workspaces = signal<WorkspaceRecordSummary[]>([]);
    readonly selectedWorkspace = signal('');
    readonly records = signal<TranslationRecordView[]>([]);
    readonly totalRecords = signal(0);
    readonly isLoadingRecords = signal(false);
    readonly expandedRecordId = signal<string | null>(null);
    readonly currentPage = signal(0);
    readonly pageSize = 50;

    // Filters
    readonly searchQuery = signal('');
    readonly filterSourceLang = signal('');
    readonly filterTargetLang = signal('');
    readonly filterMatchType = signal('');
    readonly filterOrigin = signal('');
    readonly filterGranularity = signal('');

    readonly currentPairs = computed(() => {
        const ws = this.workspaces().find(w => w.workspaceId === this.selectedWorkspace());
        return ws?.languagePairs || [];
    });

    // ── Tester State ─────────────────────────────────────────────────────
    readonly languages = signal<LanguageOption[]>([]);
    readonly testSourceText = signal('');
    readonly testSourceLang = signal('en');
    readonly testTargetLang = signal('de');
    readonly ctxContentType = signal('');
    readonly ctxSurface = signal('');
    readonly ctxAudience = signal('');
    readonly ctxTranslationMode = signal('');
    readonly isTestRunning = signal(false);
    readonly matchResult = signal<MatchTestResult | null>(null);

    readonly canTest = computed(() =>
        !!this.selectedWorkspace() &&
        !!this.testSourceText().trim() &&
        !!this.testSourceLang() &&
        !!this.testTargetLang() &&
        !this.isTestRunning()
    );

    // ── F3: Cross-Playbook Conflicts ──────────────────────────────────
    readonly conflicts = signal<any[]>([]);
    readonly conflictsLoading = signal(false);
    readonly showConflicts = signal(false);

    readonly conflictGroups = computed(() => {
        const grouped = new Map<string, { sourceText: string; conflicts: any[] }>();
        for (const c of this.conflicts()) {
            const key = c.sourceText;
            if (!grouped.has(key)) {
                grouped.set(key, { sourceText: key, conflicts: [] });
            }
            grouped.get(key)!.conflicts.push(c);
        }
        return Array.from(grouped.values());
    });

    // ── F4: Impact Panel ──────────────────────────────────────────────
    readonly impactData = signal<any>(null);
    readonly impactLoading = signal(false);
    private impactLoadedForId: string | null = null;

    // ── F7: TM Health Check ───────────────────────────────────────────
    readonly healthCheckResults = signal<any[]>([]);
    readonly healthCheckEstimate = signal<any>(null);
    readonly healthCheckRunning = signal(false);
    readonly showHealthResults = signal(false);

    ngOnInit(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        this.subs.push(
            this.api.getRecordWorkspaces().subscribe(ws => this.workspaces.set(ws)),
            this.api.getLanguages().subscribe(langs => this.languages.set(langs)),
        );
    }

    // Also load conflicts when workspace changes (called from onWorkspaceChange)
    private loadConflicts(): void {
        const wsId = this.selectedWorkspace();
        if (!wsId) {
            this.conflicts.set([]);
            return;
        }
        this.conflictsLoading.set(true);
        this.subs.push(
            this.http.get<{ data: any[] }>(`/v1/admin/prompts/records/conflicts/cross-playbook?workspaceId=${wsId}`)
                .subscribe({
                    next: (res) => {
                        this.conflicts.set(res.data || []);
                        this.conflictsLoading.set(false);
                    },
                    error: () => {
                        this.conflicts.set([]);
                        this.conflictsLoading.set(false);
                    },
                }),
        );
    }

    ngOnDestroy(): void {
        this.subs.forEach(s => s.unsubscribe());
    }

    onWorkspaceChange(wsId: string): void {
        this.selectedWorkspace.set(wsId);
        this.currentPage.set(0);
        this.loadRecords();
        this.loadConflicts();
    }

    loadRecords(): void {
        const wsId = this.selectedWorkspace();
        if (!wsId) {
            this.records.set([]);
            this.totalRecords.set(0);
            return;
        }

        this.isLoadingRecords.set(true);
        this.subs.push(
            this.api.getRecords({
                wsId,
                sourceLang: this.filterSourceLang() || undefined,
                targetLang: this.filterTargetLang() || undefined,
                search: this.searchQuery() || undefined,
                matchType: this.filterMatchType() || undefined,
                origin: this.filterOrigin() || undefined,
                granularity: this.filterGranularity() || undefined,
                limit: this.pageSize,
                offset: this.currentPage() * this.pageSize,
            }).subscribe({
                next: (res) => {
                    this.records.set(res.records);
                    this.totalRecords.set(res.total);
                    this.isLoadingRecords.set(false);
                },
                error: () => {
                    this.isLoadingRecords.set(false);
                },
            }),
        );
    }

    toggleRecord(id: string): void {
        const isCollapsing = this.expandedRecordId() === id;
        this.expandedRecordId.set(isCollapsing ? null : id);

        // F4: Load impact data when expanding a record
        if (!isCollapsing && id !== this.impactLoadedForId) {
            this.loadImpact(id);
        }
    }

    runMatchTest(): void {
        if (!this.canTest()) return;

        this.isTestRunning.set(true);
        this.matchResult.set(null);

        const context: Record<string, string> = {};
        if (this.ctxContentType()) context['contentType'] = this.ctxContentType();
        if (this.ctxSurface()) context['surface'] = this.ctxSurface();
        if (this.ctxAudience()) context['audience'] = this.ctxAudience();
        if (this.ctxTranslationMode()) context['translationMode'] = this.ctxTranslationMode();

        this.subs.push(
            this.api.testRecordMatch({
                workspaceId: this.selectedWorkspace(),
                sourceText: this.testSourceText(),
                sourceLang: this.testSourceLang(),
                targetLang: this.testTargetLang(),
                context: Object.keys(context).length > 0 ? context : undefined,
            }).subscribe({
                next: (result) => {
                    this.matchResult.set(result);
                    this.isTestRunning.set(false);
                },
                error: () => {
                    this.isTestRunning.set(false);
                },
            }),
        );
    }

    formatVars(vars: Record<string, string>): string {
        return Object.entries(vars).map(([k, v]) => `{${k}}="${v}"`).join(', ');
    }

    // ── F3: Conflicts ─────────────────────────────────────────────────
    toggleConflictsPanel(): void {
        const isShowing = !this.showConflicts();
        this.showConflicts.set(isShowing);
        if (isShowing && this.conflicts().length === 0 && this.selectedWorkspace()) {
            this.loadConflicts();
        }
    }

    resolveConflict(conflictId: string, action: 'merge' | 'archive' | 'scope'): void {
        const wsId = this.selectedWorkspace();
        if (!wsId) return;
        this.subs.push(
            this.http.post('/v1/admin/prompts/records/conflicts/cross-playbook/resolve', {
                conflictId,
                action,
                workspaceId: wsId,
            }).subscribe({
                next: () => this.loadConflicts(),
                error: () => {},
            }),
        );
    }

    // ── F4: Impact ──────────────────────────────────────────────────────
    private loadImpact(recordId: string): void {
        const wsId = this.selectedWorkspace();
        if (!wsId) return;

        this.impactLoading.set(true);
        this.impactData.set(null);
        this.impactLoadedForId = recordId;

        this.subs.push(
            this.http.get<{ data: any }>(`/v1/admin/prompts/records/${recordId}/impact?workspaceId=${wsId}`)
                .subscribe({
                    next: (res) => {
                        // Only set if this record is still expanded
                        if (this.expandedRecordId() === recordId) {
                            this.impactData.set(res.data);
                        }
                        this.impactLoading.set(false);
                    },
                    error: () => {
                        this.impactLoading.set(false);
                    },
                }),
        );
    }

    // ── F7: Health Check ────────────────────────────────────────────────
    startHealthCheck(): void {
        const wsId = this.selectedWorkspace();
        if (!wsId) return;

        this.subs.push(
            this.http.get<{ data: any }>(`/v1/admin/prompts/records/health-check/estimate?workspaceId=${wsId}`)
                .subscribe({
                    next: (res) => {
                        this.healthCheckEstimate.set(res.data);
                        this.showHealthResults.set(false);
                        this.healthCheckRunning.set(false);
                    },
                    error: () => {},
                }),
        );
    }

    runHealthCheck(): void {
        const wsId = this.selectedWorkspace();
        if (!wsId) return;

        this.healthCheckEstimate.set(null);
        this.healthCheckRunning.set(true);

        this.subs.push(
            this.http.post<{ data: { batchId: string; results: any[] } }>('/v1/admin/prompts/records/health-check', {
                workspaceId: wsId,
            }).subscribe({
                next: (res) => {
                    this.healthCheckResults.set(res.data?.results || []);
                    this.healthCheckRunning.set(false);
                    this.showHealthResults.set(true);
                },
                error: () => {
                    this.healthCheckRunning.set(false);
                },
            }),
        );
    }

    goToSandbox(): void {
        this.router.navigate(['/sandbox'], {
            queryParams: {
                wsId: this.selectedWorkspace(),
                sourceLang: this.testSourceLang(),
                targetLang: this.testTargetLang(),
                text: this.testSourceText().substring(0, 500),
            },
        });
    }
}
