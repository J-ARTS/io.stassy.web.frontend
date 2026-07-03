// ============================================================================
// RECORDS LAB — Unified testing environment for translation records
// ============================================================================
// Three-area layout:
//   Config bar: workspace, languages, playbook, provider selection
//   Left (60%):  Translation test — run pipeline with/without records, 6-layer match display
//   Right (40%): Record search — browse, filter, and pick records to test
//
// Key interactions:
//   Search → Find record → "Use source" → Translate (with & without records)
//   Direct match test from source text input
//   Compare translations with vs without records side-by-side

import { Component, inject, signal, computed, PLATFORM_ID, type OnInit, type OnDestroy } from '@angular/core';
import { isPlatformBrowser, NgClass, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { PromptStudioApiService } from '../../services/prompt-studio-api.service';
import type {
    WorkspaceRecordSummary,
    MatchTestResult,
    TranslationRecordView,
    LanguageOption,
    SandboxPlaybook,
    SandboxResult,
    SandboxRunRequest,
    SandboxStageResult,
} from '../translation-sandbox/translation-sandbox.models';
import type { LlmProviderView } from '../../prompt-studio.models';

type LabState = 'idle' | 'running' | 'done' | 'error';

@Component({
    selector: 'app-records-lab',
    standalone: true,
    imports: [FormsModule, NgClass, DecimalPipe],
    template: `
        <div class="rl-container">
            <!-- ── Header ────────────────────────────────────────── -->
            <div class="rl-header">
                <h2 class="rl-title">Records Lab</h2>
                <p class="rl-subtitle">Test translations with and without records. Search records, run the pipeline, compare results.</p>
            </div>

            <!-- ── Config Bar ────────────────────────────────────── -->
            <div class="rl-config">
                <div class="rl-config-row">
                    <!-- Workspace -->
                    <div class="rl-field">
                        <label class="rl-label">Workspace</label>
                        <select class="rl-select" [ngModel]="selectedWorkspace()" (ngModelChange)="onWorkspaceChange($event)">
                            <option value="">Select workspace…</option>
                            @for (ws of workspaces(); track ws.workspaceId) {
                                <option [value]="ws.workspaceId">{{ ws.workspaceId }} ({{ ws.recordCount }})</option>
                            }
                        </select>
                    </div>

                    <!-- Source Language -->
                    <div class="rl-field rl-field-sm">
                        <label class="rl-label">Source</label>
                        <select class="rl-select" [ngModel]="sourceLang()" (ngModelChange)="sourceLang.set($event)">
                            @for (lang of languages(); track lang.code) {
                                <option [value]="lang.code">{{ lang.name }} ({{ lang.code }})</option>
                            }
                        </select>
                    </div>

                    <span class="rl-arrow">→</span>

                    <!-- Target Language -->
                    <div class="rl-field rl-field-sm">
                        <label class="rl-label">Target</label>
                        <select class="rl-select" [ngModel]="targetLang()" (ngModelChange)="targetLang.set($event)">
                            @for (lang of languages(); track lang.code) {
                                <option [value]="lang.code">{{ lang.name }} ({{ lang.code }})</option>
                            }
                        </select>
                    </div>

                    <!-- Playbook -->
                    <div class="rl-field">
                        <label class="rl-label">Playbook</label>
                        <select class="rl-select" [ngModel]="selectedPlaybook()" (ngModelChange)="selectedPlaybook.set($event)">
                            <option value="">Select playbook…</option>
                            @for (pb of playbooks(); track pb.playbookKey) {
                                <option [value]="pb.playbookKey">{{ pb.name }}@if (pb.contentType) { ({{ pb.contentType }})}</option>
                            }
                        </select>
                    </div>

                    <!-- Provider -->
                    <div class="rl-field rl-field-sm">
                        <label class="rl-label">Provider</label>
                        <select class="rl-select" [ngModel]="selectedProvider()" (ngModelChange)="selectedProvider.set($event)">
                            <option value="">Default</option>
                            @for (p of providers(); track p.id) {
                                <option [value]="p.id">{{ p.name }}</option>
                            }
                        </select>
                    </div>
                </div>
            </div>

            <!-- ── Main Two-Column Layout ─────────────────────────── -->
            <div class="rl-main">

                <!-- ═══ LEFT: Translation Test ═══════════════════════ -->
                <div class="rl-left">

                    <!-- Source Text Input -->
                    <div class="rl-input-section">
                        <textarea class="rl-textarea"
                                  rows="4"
                                  placeholder="Enter source text to translate…"
                                  [ngModel]="sourceText()"
                                  (ngModelChange)="sourceText.set($event)"
                                  (keydown.control.enter)="runTranslation()"
                                  (keydown.meta.enter)="runTranslation()">
                        </textarea>

                        <div class="rl-actions">
                            <button class="rl-btn rl-btn-primary" [disabled]="!canRun()" (click)="runTranslation()">
                                @if (translationState() === 'running') {
                                    <span class="rl-spinner"></span> Translating…
                                } @else {
                                    ▶ Translate
                                }
                            </button>
                            <button class="rl-btn rl-btn-secondary" [disabled]="!canRun()" (click)="runWithoutRecords()">
                                @if (withoutRecordsState() === 'running') {
                                    <span class="rl-spinner rl-spinner-dark"></span> Running…
                                } @else {
                                    Without Records
                                }
                            </button>
                            <button class="rl-btn rl-btn-outline" [disabled]="!canMatchTest()" (click)="runMatchTest()">
                                @if (matchState() === 'running') {
                                    <span class="rl-spinner rl-spinner-dark"></span> Testing…
                                } @else {
                                    Match Test
                                }
                            </button>
                            <span class="rl-hint">Ctrl+Enter</span>
                        </div>
                    </div>

                    <!-- ── Translation Results ────────────────────────── -->
                    @if (translationResult() || withoutRecordsResult()) {
                        <div class="rl-results-section">

                            <!-- Side-by-side comparison -->
                            <div class="rl-comparison" [class.rl-single]="!withoutRecordsResult()">
                                @if (translationResult()) {
                                    <div class="rl-result-card">
                                        <div class="rl-result-label">
                                            <span class="rl-result-dot rl-dot-records"></span>
                                            With Records
                                            <span class="rl-result-meta">{{ translationResult()!.totalDurationMs / 1000 | number:'1.1-1' }}s · {{ translationResult()!.totalTokens }} tokens</span>
                                        </div>
                                        <div class="rl-result-text">{{ translationResult()!.translatedText }}</div>
                                        <button class="rl-copy-btn" (click)="copyText(translationResult()!.translatedText)" title="Copy">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                            </svg>
                                        </button>
                                    </div>
                                }
                                @if (withoutRecordsResult()) {
                                    <div class="rl-result-card">
                                        <div class="rl-result-label">
                                            <span class="rl-result-dot rl-dot-bare"></span>
                                            Without Records
                                            <span class="rl-result-meta">{{ withoutRecordsResult()!.totalDurationMs / 1000 | number:'1.1-1' }}s · {{ withoutRecordsResult()!.totalTokens }} tokens</span>
                                        </div>
                                        <div class="rl-result-text">{{ withoutRecordsResult()!.translatedText }}</div>
                                        <button class="rl-copy-btn" (click)="copyText(withoutRecordsResult()!.translatedText)" title="Copy">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                            </svg>
                                        </button>
                                    </div>
                                }
                            </div>

                            <!-- 6-Layer Match Display -->
                            @if (matchResult()) {
                                <div class="rl-match-section">
                                    <div class="rl-section-header">
                                        <span class="rl-section-title">Record Matches</span>
                                        <span class="rl-section-meta">{{ matchResult()!.durationMs }}ms</span>
                                        @if (matchResult()!.hasFullMatch) {
                                            <span class="rl-full-match">FULL MATCH</span>
                                        }
                                    </div>

                                    <div class="rl-layers">
                                        <!-- L1: Exact -->
                                        <div class="rl-layer" [class.hit]="!!matchResult()!.exactMatch">
                                            <span class="rl-layer-label">L1 Exact</span>
                                            @if (matchResult()!.exactMatch; as match) {
                                                <div class="rl-layer-hit">
                                                    <span class="rl-layer-source">{{ match.sourceText }}</span>
                                                    <span class="rl-layer-arrow">→</span>
                                                    <span class="rl-layer-target">{{ match.targetText }}</span>
                                                </div>
                                            } @else {
                                                <span class="rl-layer-miss">—</span>
                                            }
                                        </div>

                                        <!-- L1.5: Adaptive -->
                                        <div class="rl-layer" [class.hit]="!!matchResult()!.adaptiveMatch">
                                            <span class="rl-layer-label">L1.5 Adaptive</span>
                                            @if (matchResult()!.adaptiveMatch; as match) {
                                                <div class="rl-layer-hit">
                                                    <span class="rl-layer-source">{{ match.record.sourceText }}</span>
                                                    <span class="rl-layer-arrow">→</span>
                                                    <span class="rl-layer-target">{{ match.record.targetText }}</span>
                                                    <span class="rl-layer-score">Score: {{ match.contextScore }}</span>
                                                </div>
                                            } @else {
                                                <span class="rl-layer-miss">—</span>
                                            }
                                        </div>

                                        <!-- L2: Template -->
                                        <div class="rl-layer" [class.hit]="!!matchResult()!.templateMatch">
                                            <span class="rl-layer-label">L2 Template</span>
                                            @if (matchResult()!.templateMatch; as match) {
                                                <div class="rl-layer-hit">
                                                    <span class="rl-layer-source">{{ match.record.sourceText }}</span>
                                                    <span class="rl-layer-arrow">→</span>
                                                    <span class="rl-layer-target">{{ match.record.targetText }}</span>
                                                    <code class="rl-layer-vars">{{ formatVars(match.variables) }}</code>
                                                </div>
                                            } @else {
                                                <span class="rl-layer-miss">—</span>
                                            }
                                        </div>

                                        <!-- L3: Synonym -->
                                        <div class="rl-layer" [class.hit]="!!matchResult()!.synonymMatch">
                                            <span class="rl-layer-label">L3 Synonym</span>
                                            @if (matchResult()!.synonymMatch; as match) {
                                                <div class="rl-layer-hit">
                                                    <span class="rl-layer-source">"{{ match.synonym }}" → {{ match.record.sourceText }}</span>
                                                    <span class="rl-layer-arrow">→</span>
                                                    <span class="rl-layer-target">{{ match.record.targetText }}</span>
                                                </div>
                                            } @else {
                                                <span class="rl-layer-miss">—</span>
                                            }
                                        </div>

                                        <!-- L3b: Synonym Terms -->
                                        <div class="rl-layer" [class.hit]="(matchResult()!.synonymTerms.length) > 0">
                                            <span class="rl-layer-label">L3b Syn Terms</span>
                                            @if (matchResult()!.synonymTerms.length > 0) {
                                                <div class="rl-layer-list">
                                                    @for (t of matchResult()!.synonymTerms; track t.synonym) {
                                                        <span class="rl-layer-chip">"{{ t.synonym }}" → {{ t.record.targetText }}</span>
                                                    }
                                                </div>
                                            } @else {
                                                <span class="rl-layer-miss">—</span>
                                            }
                                        </div>

                                        <!-- L4: Glossary -->
                                        <div class="rl-layer" [class.hit]="matchResult()!.glossaryTerms.length > 0">
                                            <span class="rl-layer-label">L4 Glossary</span>
                                            @if (matchResult()!.glossaryTerms.length > 0) {
                                                <div class="rl-layer-list">
                                                    @for (t of matchResult()!.glossaryTerms; track t.id) {
                                                        <span class="rl-layer-chip">{{ t.sourceText }} → {{ t.targetText }}</span>
                                                    }
                                                </div>
                                            } @else {
                                                <span class="rl-layer-miss">—</span>
                                            }
                                        </div>

                                        <!-- Negative -->
                                        @if (matchResult()!.negativeConstraints.length > 0) {
                                            <div class="rl-layer hit-negative">
                                                <span class="rl-layer-label">Negative</span>
                                                <div class="rl-layer-list">
                                                    @for (t of matchResult()!.negativeConstraints; track t.id) {
                                                        <span class="rl-layer-chip chip-negative">{{ t.sourceText }} ✗ {{ t.targetText }}</span>
                                                    }
                                                </div>
                                            </div>
                                        }

                                        <!-- L5: Semantic -->
                                        <div class="rl-layer" [class.hit]="matchResult()!.semanticMatches.length > 0">
                                            <span class="rl-layer-label">L5 Semantic</span>
                                            @if (matchResult()!.semanticMatches.length > 0) {
                                                <div class="rl-layer-list">
                                                    @for (t of matchResult()!.semanticMatches; track t.record.id) {
                                                        <span class="rl-layer-chip">{{ t.record.sourceText }} → {{ t.record.targetText }} <em>({{ t.confidence }}%)</em></span>
                                                    }
                                                </div>
                                            } @else {
                                                <span class="rl-layer-miss">—</span>
                                            }
                                        </div>
                                    </div>

                                    <!-- Terminology Block -->
                                    @if (matchResult()!.terminologyBlock) {
                                        <div class="rl-term-block">
                                            <div class="rl-term-header">Generated Terminology Block</div>
                                            <pre class="rl-term-pre">{{ matchResult()!.terminologyBlock }}</pre>
                                        </div>
                                    }
                                </div>
                            }

                            <!-- Pipeline Stages (collapsible) -->
                            @if (translationResult()?.stages?.length) {
                                <details class="rl-stages-details">
                                    <summary class="rl-stages-summary">
                                        Pipeline Stages ({{ translationResult()!.stages.length }})
                                    </summary>
                                    <div class="rl-stages">
                                        @for (stage of translationResult()!.stages; track stage.name; let i = $index) {
                                            @if (i > 0) {
                                                <div class="rl-stage-arrow">↓</div>
                                            }
                                            <div class="rl-stage" [class.rl-stage-completed]="stage.status === 'completed'"
                                                 [class.rl-stage-skipped]="stage.status === 'skipped'"
                                                 [class.rl-stage-error]="stage.status === 'error'">
                                                <div class="rl-stage-header">
                                                    <span class="rl-stage-name">{{ stageLabel(stage.name) }}</span>
                                                    <span class="rl-stage-badge">
                                                        @if (stage.status === 'completed') {
                                                            ✓ {{ stage.durationMs / 1000 | number:'1.1-1' }}s
                                                            @if (stage.tokenUsage) { · {{ stage.tokenUsage.totalTokens }} t }
                                                        } @else if (stage.status === 'skipped') {
                                                            ⊘ Skipped
                                                        } @else {
                                                            ✗ Error
                                                        }
                                                    </span>
                                                </div>
                                                @if (stage.output) {
                                                    <div class="rl-stage-output">{{ stage.output }}</div>
                                                }
                                                @if (stage.skippedReason) {
                                                    <div class="rl-stage-info">{{ stage.skippedReason }}</div>
                                                }
                                                @if (stage.error) {
                                                    <div class="rl-stage-error-msg">{{ stage.error }}</div>
                                                }
                                                @if (stage.resolvedPrompt) {
                                                    <details class="rl-prompt-inspector">
                                                        <summary class="rl-inspector-toggle">▸ Prompt Inspector</summary>
                                                        <div class="rl-inspector-content">
                                                            <div class="rl-inspector-section">
                                                                <div class="rl-inspector-label">System Prompt</div>
                                                                <pre class="rl-inspector-pre">{{ stage.resolvedPrompt!.system }}</pre>
                                                            </div>
                                                            <div class="rl-inspector-section">
                                                                <div class="rl-inspector-label">User Prompt</div>
                                                                <pre class="rl-inspector-pre">{{ stage.resolvedPrompt!.user }}</pre>
                                                            </div>
                                                        </div>
                                                    </details>
                                                }
                                            </div>
                                        }
                                    </div>
                                </details>
                            }
                        </div>
                    }

                    <!-- Error -->
                    @if (errorMessage()) {
                        <div class="rl-error">{{ errorMessage() }}</div>
                    }
                </div>

                <!-- ═══ RIGHT: Record Search ═════════════════════════ -->
                <div class="rl-right">
                    <div class="rl-right-header">
                        <h3 class="rl-right-title">Records</h3>
                        <span class="rl-right-count">{{ totalRecords() }} total</span>
                    </div>

                    <!-- Search -->
                    <input class="rl-search" type="text"
                           placeholder="Search source, target, reason…"
                           [ngModel]="searchQuery()" (ngModelChange)="onSearchChange($event)" />

                    <!-- Filter Chips -->
                    <div class="rl-chips">
                        @for (g of ['TERM', 'PHRASE', 'SENTENCE']; track g) {
                            <button class="rl-chip" [class.active]="filterGranularity() === g"
                                    (click)="filterGranularity.set(filterGranularity() === g ? '' : g); loadRecords()">
                                {{ g }}
                            </button>
                        }
                        <span class="rl-chip-sep">|</span>
                        @for (mt of ['EXACT', 'SEMANTIC', 'ADAPTIVE']; track mt) {
                            <button class="rl-chip" [class.active]="filterMatchType() === mt"
                                    (click)="filterMatchType.set(filterMatchType() === mt ? '' : mt); loadRecords()">
                                {{ mt }}
                            </button>
                        }
                    </div>

                    <!-- Records List -->
                    @if (isLoadingRecords()) {
                        <div class="rl-loading">Loading…</div>
                    } @else if (records().length === 0) {
                        <div class="rl-empty">
                            @if (!selectedWorkspace()) {
                                Select a workspace to browse records
                            } @else {
                                No records found
                            }
                        </div>
                    } @else {
                        <div class="rl-records-list">
                            @for (rec of records(); track rec.id) {
                                <div class="rl-record" [class.expanded]="expandedRecordId() === rec.id"
                                     [class.negative]="rec.isNegative">
                                    <div class="rl-record-main" (click)="toggleRecord(rec.id)">
                                        <div class="rl-record-text">
                                            <div class="rl-record-source">{{ rec.sourceText }}</div>
                                            <div class="rl-record-target">→ {{ rec.targetText }}</div>
                                        </div>
                                        <div class="rl-record-badges">
                                            <span class="rl-badge" [ngClass]="'badge-' + rec.matchType.toLowerCase()">{{ rec.matchType }}</span>
                                            <span class="rl-badge badge-gran">{{ rec.granularity }}</span>
                                        </div>
                                    </div>

                                    @if (expandedRecordId() === rec.id) {
                                        <div class="rl-record-detail">
                                            <div class="rl-record-meta">
                                                <span>{{ rec.sourceLang }} → {{ rec.targetLang }}</span>
                                                <span>{{ rec.scope }}</span>
                                                <span>{{ rec.origin }}</span>
                                                <span>Prio {{ rec.priority }}</span>
                                                <span>{{ rec.usageCount }} uses</span>
                                            </div>
                                            @if (rec.reason) {
                                                <div class="rl-record-reason">{{ rec.reason }}</div>
                                            }
                                            <div class="rl-record-actions">
                                                <button class="rl-btn rl-btn-sm" (click)="useSourceText(rec); $event.stopPropagation()">
                                                    Use Source Text
                                                </button>
                                                <button class="rl-btn rl-btn-sm rl-btn-outline" (click)="testMatchForRecord(rec); $event.stopPropagation()">
                                                    Test Match
                                                </button>
                                            </div>
                                        </div>
                                    }
                                </div>
                            }
                        </div>

                        <!-- Pagination -->
                        @if (totalRecords() > pageSize) {
                            <div class="rl-pagination">
                                <button class="rl-page-btn" [disabled]="currentPage() === 0" (click)="currentPage.set(currentPage() - 1); loadRecords()">←</button>
                                <span class="rl-page-info">{{ currentPage() * pageSize + 1 }}–{{ mathMin((currentPage() + 1) * pageSize, totalRecords()) }} of {{ totalRecords() }}</span>
                                <button class="rl-page-btn" [disabled]="(currentPage() + 1) * pageSize >= totalRecords()" (click)="currentPage.set(currentPage() + 1); loadRecords()">→</button>
                            </div>
                        }
                    }
                </div>
            </div>
        </div>
    `,
    styles: [`
        /* ── Container & Header ──────────────────────────────── */

        .rl-container {
            display: flex;
            flex-direction: column;
            gap: 1rem;
            height: calc(100vh - 120px);
            min-height: 0;
        }

        .rl-header { flex-shrink: 0; }

        .rl-title {
            font-size: 1.125rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }

        .rl-subtitle {
            font-size: 0.8125rem;
            color: var(--muted);
            margin: 0.25rem 0 0;
        }

        /* ── Config Bar ──────────────────────────────────────── */

        .rl-config {
            flex-shrink: 0;
            padding: 0.75rem 1rem;
            background: var(--warm-50);
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
        }

        .rl-config-row {
            display: flex;
            align-items: flex-end;
            gap: 0.75rem;
            flex-wrap: wrap;
        }

        .rl-field { display: flex; flex-direction: column; gap: 0.25rem; flex: 1; min-width: 140px; }
        .rl-field-sm { flex: 0 1 130px; min-width: 100px; }

        .rl-label {
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }

        .rl-select {
            padding: 0.4375rem 0.625rem;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            font-size: 0.8125rem;
            background: var(--white);
            color: var(--charcoal);
            outline: none;
            transition: border-color 0.15s;
        }

        .rl-select:focus { border-color: var(--copper); }

        .rl-arrow {
            color: var(--muted);
            font-size: 0.875rem;
            padding-bottom: 0.5rem;
        }

        /* ── Main Layout ─────────────────────────────────────── */

        .rl-main {
            display: grid;
            grid-template-columns: 1fr 380px;
            gap: 1.25rem;
            flex: 1;
            min-height: 0;
            overflow: hidden;
        }

        .rl-left {
            display: flex;
            flex-direction: column;
            gap: 1rem;
            overflow-y: auto;
            padding-right: 0.5rem;
        }

        .rl-right {
            display: flex;
            flex-direction: column;
            gap: 0.625rem;
            border-left: 1px solid var(--border-subtle);
            padding-left: 1.25rem;
            overflow: hidden;
        }

        /* ── Input Section ───────────────────────────────────── */

        .rl-input-section {
            display: flex;
            flex-direction: column;
            gap: 0.625rem;
            flex-shrink: 0;
        }

        .rl-textarea {
            width: 100%;
            padding: 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            font-size: 0.875rem;
            font-family: inherit;
            resize: vertical;
            outline: none;
            transition: border-color 0.15s;
        }

        .rl-textarea:focus { border-color: var(--copper); }

        .rl-actions {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            flex-wrap: wrap;
        }

        .rl-hint { font-size: 0.6875rem; color: var(--muted); margin-left: auto; }

        /* ── Buttons ─────────────────────────────────────────── */

        .rl-btn {
            display: inline-flex;
            align-items: center;
            gap: 0.375rem;
            padding: 0.5rem 1rem;
            border: none;
            border-radius: 6px;
            font-size: 0.8125rem;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.15s;
            white-space: nowrap;
        }

        .rl-btn:disabled { opacity: 0.45; cursor: default; }

        .rl-btn-primary {
            color: var(--white);
            background: var(--copper);
        }

        .rl-btn-primary:hover:not(:disabled) { opacity: 0.9; }

        .rl-btn-secondary {
            color: var(--charcoal);
            background: var(--warm-100);
        }

        .rl-btn-secondary:hover:not(:disabled) { background: var(--warm-200, #e7e0d8); }

        .rl-btn-outline {
            color: var(--copper);
            background: transparent;
            border: 1px solid var(--copper);
        }

        .rl-btn-outline:hover:not(:disabled) { background: rgba(184, 115, 51, 0.06); }

        .rl-btn-sm { padding: 0.3125rem 0.625rem; font-size: 0.75rem; }

        /* ── Spinner ─────────────────────────────────────────── */

        .rl-spinner {
            width: 14px;
            height: 14px;
            border: 2px solid rgba(255,255,255,0.3);
            border-top-color: white;
            border-radius: 50%;
            animation: rl-spin 0.6s linear infinite;
        }

        .rl-spinner-dark {
            border-color: rgba(0,0,0,0.15);
            border-top-color: var(--charcoal);
        }

        @keyframes rl-spin { to { transform: rotate(360deg); } }

        /* ── Results Section ──────────────────────────────────── */

        .rl-results-section {
            display: flex;
            flex-direction: column;
            gap: 1rem;
        }

        .rl-comparison {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 0.75rem;
        }

        .rl-comparison.rl-single { grid-template-columns: 1fr; }

        .rl-result-card {
            position: relative;
            padding: 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            background: var(--white);
        }

        .rl-result-label {
            display: flex;
            align-items: center;
            gap: 0.375rem;
            font-size: 0.6875rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            color: var(--muted);
            margin-bottom: 0.5rem;
        }

        .rl-result-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
        }

        .rl-dot-records { background: var(--copper); }
        .rl-dot-bare { background: #9ca3af; }

        .rl-result-meta { margin-left: auto; font-weight: 400; font-variant-numeric: tabular-nums; }

        .rl-result-text {
            font-size: 0.875rem;
            color: var(--charcoal);
            line-height: 1.5;
        }

        .rl-copy-btn {
            position: absolute;
            top: 0.5rem;
            right: 0.5rem;
            padding: 0.25rem;
            border: none;
            background: transparent;
            color: var(--muted);
            cursor: pointer;
            border-radius: 4px;
            transition: all 0.15s;
        }

        .rl-copy-btn:hover { color: var(--copper); background: var(--warm-50); }

        /* ── Match Section ───────────────────────────────────── */

        .rl-match-section {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
        }

        .rl-section-header {
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }

        .rl-section-title { font-weight: 600; font-size: 0.875rem; color: var(--charcoal); }
        .rl-section-meta { font-size: 0.75rem; color: var(--muted); font-variant-numeric: tabular-nums; }

        .rl-full-match {
            padding: 0.125rem 0.5rem;
            background: #dcfce7;
            color: #166534;
            border-radius: 4px;
            font-size: 0.6875rem;
            font-weight: 700;
            letter-spacing: 0.05em;
        }

        /* ── Layers ──────────────────────────────────────────── */

        .rl-layers { display: flex; flex-direction: column; gap: 0.375rem; }

        .rl-layer {
            display: flex;
            align-items: flex-start;
            gap: 0.75rem;
            padding: 0.4375rem 0.625rem;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            font-size: 0.8125rem;
            background: var(--white);
            transition: all 0.15s;
        }

        .rl-layer.hit { border-color: #86efac; background: rgba(34, 197, 94, 0.04); }
        .rl-layer.hit-negative { border-color: #fca5a5; background: rgba(239, 68, 68, 0.04); }

        .rl-layer-label {
            flex-shrink: 0;
            width: 90px;
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.03em;
            padding-top: 0.125rem;
        }

        .rl-layer-hit {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.25rem;
            flex: 1;
            min-width: 0;
        }

        .rl-layer-source { font-weight: 500; color: var(--charcoal); }
        .rl-layer-arrow { color: var(--muted); }
        .rl-layer-target { color: #166534; }
        .rl-layer-score { font-size: 0.6875rem; color: var(--muted); margin-left: 0.25rem; }
        .rl-layer-vars { font-size: 0.6875rem; background: var(--warm-50); padding: 0.125rem 0.25rem; border-radius: 3px; }
        .rl-layer-miss { color: var(--muted); font-size: 0.75rem; }

        .rl-layer-list { display: flex; flex-wrap: wrap; gap: 0.25rem; flex: 1; }

        .rl-layer-chip {
            display: inline-block;
            padding: 0.125rem 0.375rem;
            background: var(--warm-50);
            border-radius: 4px;
            font-size: 0.75rem;
            color: var(--charcoal);
        }

        .rl-layer-chip em { color: var(--muted); font-style: normal; }
        .chip-negative { background: #fef2f2; color: #991b1b; }

        /* ── Terminology Block ───────────────────────────────── */

        .rl-term-block {
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            overflow: hidden;
        }

        .rl-term-header {
            padding: 0.375rem 0.75rem;
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            background: var(--warm-50);
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }

        .rl-term-pre {
            padding: 0.75rem;
            margin: 0;
            font-family: 'JetBrains Mono', 'Fira Code', monospace;
            font-size: 0.75rem;
            line-height: 1.5;
            white-space: pre-wrap;
            color: var(--charcoal);
            max-height: 180px;
            overflow-y: auto;
        }

        /* ── Pipeline Stages ─────────────────────────────────── */

        .rl-stages-details { margin: 0; }

        .rl-stages-summary {
            font-size: 0.8125rem;
            font-weight: 600;
            color: var(--muted);
            cursor: pointer;
            user-select: none;
            padding: 0.5rem 0;
        }

        .rl-stages-summary:hover { color: var(--copper); }

        .rl-stages { display: flex; flex-direction: column; gap: 0.25rem; margin-top: 0.5rem; }

        .rl-stage-arrow { text-align: center; color: var(--muted); font-size: 0.75rem; line-height: 1; }

        .rl-stage {
            padding: 0.625rem 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            background: var(--white);
        }

        .rl-stage-completed { border-left: 3px solid #22c55e; }
        .rl-stage-skipped { border-left: 3px solid #d1d5db; opacity: 0.7; }
        .rl-stage-error { border-left: 3px solid #ef4444; }

        .rl-stage-header { display: flex; justify-content: space-between; align-items: center; }
        .rl-stage-name { font-weight: 600; font-size: 0.8125rem; color: var(--charcoal); }

        .rl-stage-badge {
            font-size: 0.6875rem;
            color: var(--muted);
            font-variant-numeric: tabular-nums;
        }

        .rl-stage-output {
            margin-top: 0.375rem;
            padding: 0.5rem;
            background: var(--warm-50);
            border-radius: 4px;
            font-size: 0.8125rem;
            color: var(--charcoal);
            line-height: 1.4;
        }

        .rl-stage-info { margin-top: 0.25rem; font-size: 0.75rem; color: var(--muted); font-style: italic; }
        .rl-stage-error-msg { margin-top: 0.25rem; font-size: 0.75rem; color: #ef4444; }

        .rl-prompt-inspector { margin-top: 0.5rem; }

        .rl-inspector-toggle {
            font-size: 0.75rem;
            color: var(--muted);
            cursor: pointer;
            user-select: none;
        }

        .rl-inspector-content {
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
            margin-top: 0.5rem;
        }

        .rl-inspector-section { }

        .rl-inspector-label {
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.03em;
            margin-bottom: 0.25rem;
        }

        .rl-inspector-pre {
            margin: 0;
            padding: 0.625rem;
            background: var(--warm-50);
            border-radius: 6px;
            font-family: 'JetBrains Mono', 'Fira Code', monospace;
            font-size: 0.6875rem;
            line-height: 1.5;
            white-space: pre-wrap;
            word-break: break-word;
            max-height: 200px;
            overflow-y: auto;
            color: var(--charcoal);
        }

        /* ── Error ───────────────────────────────────────────── */

        .rl-error {
            padding: 0.75rem 1rem;
            background: #fef2f2;
            border: 1px solid #fca5a5;
            border-radius: 8px;
            color: #991b1b;
            font-size: 0.8125rem;
        }

        /* ── Right Panel ─────────────────────────────────────── */

        .rl-right-header {
            display: flex;
            align-items: baseline;
            gap: 0.5rem;
            flex-shrink: 0;
        }

        .rl-right-title {
            font-size: 1rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }

        .rl-right-count { font-size: 0.75rem; color: var(--muted); }

        .rl-search {
            width: 100%;
            padding: 0.4375rem 0.625rem;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            font-size: 0.8125rem;
            outline: none;
            transition: border-color 0.15s;
            flex-shrink: 0;
        }

        .rl-search:focus { border-color: var(--copper); }

        .rl-chips {
            display: flex;
            flex-wrap: wrap;
            gap: 0.25rem;
            align-items: center;
            flex-shrink: 0;
        }

        .rl-chip {
            padding: 0.1875rem 0.4375rem;
            border: 1px solid var(--border-subtle);
            border-radius: 4px;
            font-size: 0.625rem;
            font-weight: 500;
            color: var(--muted);
            background: transparent;
            cursor: pointer;
            transition: all 0.15s;
        }

        .rl-chip:hover { border-color: var(--copper); color: var(--copper); }
        .rl-chip.active { background: rgba(184, 115, 51, 0.1); color: var(--copper); border-color: var(--copper); }
        .rl-chip-sep { color: var(--border-subtle); font-size: 0.6875rem; margin: 0 0.125rem; }

        /* ── Records List ────────────────────────────────────── */

        .rl-records-list {
            flex: 1;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 0.25rem;
        }

        .rl-record {
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            background: var(--white);
            transition: all 0.15s;
        }

        .rl-record.negative { border-left: 3px solid #ef4444; }
        .rl-record.expanded { border-color: var(--copper); background: rgba(184, 115, 51, 0.02); }

        .rl-record-main {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.5rem 0.625rem;
            cursor: pointer;
        }

        .rl-record-main:hover { background: var(--warm-50); border-radius: 6px; }

        .rl-record-text { flex: 1; min-width: 0; }

        .rl-record-source {
            font-size: 0.8125rem;
            font-weight: 500;
            color: var(--charcoal);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .rl-record-target {
            font-size: 0.6875rem;
            color: var(--muted);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .rl-record-badges {
            display: flex;
            flex-direction: column;
            gap: 0.125rem;
            flex-shrink: 0;
        }

        .rl-badge {
            display: inline-block;
            padding: 0.0625rem 0.3125rem;
            border-radius: 3px;
            font-size: 0.5625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            text-align: center;
        }

        .badge-exact { background: #dcfce7; color: #166534; }
        .badge-semantic { background: #dbeafe; color: #1e40af; }
        .badge-adaptive { background: #fef3c7; color: #92400e; }
        .badge-gran { background: var(--warm-100); color: var(--charcoal); }

        /* ── Record Detail ───────────────────────────────────── */

        .rl-record-detail {
            padding: 0.5rem 0.625rem;
            border-top: 1px dashed var(--border-subtle);
            display: flex;
            flex-direction: column;
            gap: 0.375rem;
        }

        .rl-record-meta {
            display: flex;
            flex-wrap: wrap;
            gap: 0.375rem;
            font-size: 0.6875rem;
            color: var(--muted);
        }

        .rl-record-meta span {
            padding: 0.0625rem 0.3125rem;
            background: var(--warm-50);
            border-radius: 3px;
        }

        .rl-record-reason {
            font-size: 0.75rem;
            color: var(--charcoal);
            font-style: italic;
        }

        .rl-record-actions {
            display: flex;
            gap: 0.375rem;
        }

        /* ── Pagination ──────────────────────────────────────── */

        .rl-pagination {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.75rem;
            padding: 0.375rem 0;
            flex-shrink: 0;
        }

        .rl-page-btn {
            padding: 0.25rem 0.5rem;
            border: 1px solid var(--border-subtle);
            border-radius: 4px;
            font-size: 0.75rem;
            color: var(--charcoal);
            background: var(--white);
            cursor: pointer;
            transition: all 0.15s;
        }

        .rl-page-btn:hover:not(:disabled) { border-color: var(--copper); color: var(--copper); }
        .rl-page-btn:disabled { opacity: 0.4; cursor: default; }
        .rl-page-info { font-size: 0.6875rem; color: var(--muted); font-variant-numeric: tabular-nums; }

        /* ── Loading / Empty ─────────────────────────────────── */

        .rl-loading, .rl-empty {
            display: flex;
            align-items: center;
            justify-content: center;
            flex: 1;
            color: var(--muted);
            font-size: 0.8125rem;
        }
    `],
})
export class RecordsLabComponent implements OnInit, OnDestroy {
    private api = inject(PromptStudioApiService);
    private platformId = inject(PLATFORM_ID);
    private subs: Subscription[] = [];
    private searchDebounce: ReturnType<typeof setTimeout> | null = null;

    // ── Config State ──────────────────────────────────────────────────────
    readonly workspaces = signal<WorkspaceRecordSummary[]>([]);
    readonly languages = signal<LanguageOption[]>([]);
    readonly playbooks = signal<SandboxPlaybook[]>([]);
    readonly providers = signal<LlmProviderView[]>([]);

    readonly selectedWorkspace = signal('');
    readonly sourceLang = signal('EN');
    readonly targetLang = signal('DE');
    readonly selectedPlaybook = signal('');
    readonly selectedProvider = signal('');

    // ── Translation State ─────────────────────────────────────────────────
    readonly sourceText = signal('');
    readonly translationState = signal<LabState>('idle');
    readonly withoutRecordsState = signal<LabState>('idle');
    readonly matchState = signal<LabState>('idle');
    readonly translationResult = signal<SandboxResult | null>(null);
    readonly withoutRecordsResult = signal<SandboxResult | null>(null);
    readonly matchResult = signal<MatchTestResult | null>(null);
    readonly errorMessage = signal('');

    // ── Record Browser State ──────────────────────────────────────────────
    readonly records = signal<TranslationRecordView[]>([]);
    readonly totalRecords = signal(0);
    readonly isLoadingRecords = signal(false);
    readonly searchQuery = signal('');
    readonly filterGranularity = signal('');
    readonly filterMatchType = signal('');
    readonly expandedRecordId = signal<string | null>(null);
    readonly currentPage = signal(0);
    readonly pageSize = 30;

    // ── Computed ───────────────────────────────────────────────────────────
    readonly canRun = computed(() =>
        !!this.selectedPlaybook() &&
        !!this.sourceText().trim() &&
        !!this.sourceLang() &&
        !!this.targetLang() &&
        this.translationState() !== 'running' &&
        this.withoutRecordsState() !== 'running'
    );

    readonly canMatchTest = computed(() =>
        !!this.selectedWorkspace() &&
        !!this.sourceText().trim() &&
        !!this.sourceLang() &&
        !!this.targetLang() &&
        this.matchState() !== 'running'
    );

    // ── Lifecycle ─────────────────────────────────────────────────────────

    ngOnInit(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        this.subs.push(
            this.api.getRecordWorkspaces().subscribe(ws => this.workspaces.set(ws)),
            this.api.getLanguages().subscribe(langs => this.languages.set(langs)),
            this.api.getSandboxPlaybooks().subscribe(pbs => this.playbooks.set(pbs)),
            this.api.getProviders().subscribe(ps => this.providers.set(ps)),
        );
    }

    ngOnDestroy(): void {
        this.subs.forEach(s => s.unsubscribe());
        if (this.searchDebounce) clearTimeout(this.searchDebounce);
    }

    // ── Config Actions ────────────────────────────────────────────────────

    onWorkspaceChange(wsId: string): void {
        this.selectedWorkspace.set(wsId);
        this.currentPage.set(0);
        this.loadRecords();
    }

    // ── Translation Actions ───────────────────────────────────────────────

    runTranslation(): void {
        if (!this.canRun()) return;
        this.errorMessage.set('');
        this.translationState.set('running');
        this.translationResult.set(null);
        this.matchResult.set(null);

        const req: SandboxRunRequest = {
            text: this.sourceText(),
            sourceLanguage: this.sourceLang(),
            targetLanguage: this.targetLang(),
            playbookKey: this.selectedPlaybook(),
            ...(this.selectedProvider() ? { providerId: this.selectedProvider() } : {}),
            ...(this.selectedWorkspace() ? { workspaceId: this.selectedWorkspace(), enableRecords: true } : {}),
        };

        this.subs.push(
            this.api.runSandbox(req).subscribe({
                next: (result) => {
                    this.translationResult.set(result);
                    this.translationState.set('done');
                    // Also set match result from pipeline if available
                    if (result.recordMatch) {
                        this.matchResult.set({
                            ...result.recordMatch,
                            terminologyBlock: result.terminologyBlock || '',
                            durationMs: 0,
                        });
                    }
                },
                error: (err) => {
                    this.translationState.set('error');
                    this.errorMessage.set(err?.error?.error || err?.message || 'Translation failed');
                },
            }),
        );
    }

    runWithoutRecords(): void {
        if (!this.canRun()) return;
        this.errorMessage.set('');
        this.withoutRecordsState.set('running');
        this.withoutRecordsResult.set(null);

        const req: SandboxRunRequest = {
            text: this.sourceText(),
            sourceLanguage: this.sourceLang(),
            targetLanguage: this.targetLang(),
            playbookKey: this.selectedPlaybook(),
            ...(this.selectedProvider() ? { providerId: this.selectedProvider() } : {}),
            enableRecords: false,
        };

        this.subs.push(
            this.api.runSandbox(req).subscribe({
                next: (result) => {
                    this.withoutRecordsResult.set(result);
                    this.withoutRecordsState.set('done');
                },
                error: (err) => {
                    this.withoutRecordsState.set('error');
                    this.errorMessage.set(err?.error?.error || err?.message || 'Translation failed');
                },
            }),
        );
    }

    runMatchTest(): void {
        if (!this.canMatchTest()) return;
        this.matchState.set('running');
        this.matchResult.set(null);

        this.subs.push(
            this.api.testRecordMatch({
                workspaceId: this.selectedWorkspace(),
                sourceText: this.sourceText(),
                sourceLang: this.sourceLang(),
                targetLang: this.targetLang(),
            }).subscribe({
                next: (result) => {
                    this.matchResult.set(result);
                    this.matchState.set('done');
                },
                error: () => {
                    this.matchState.set('error');
                },
            }),
        );
    }

    // ── Record Browser Actions ────────────────────────────────────────────

    onSearchChange(query: string): void {
        this.searchQuery.set(query);
        if (this.searchDebounce) clearTimeout(this.searchDebounce);
        this.searchDebounce = setTimeout(() => {
            this.currentPage.set(0);
            this.loadRecords();
        }, 300);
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
                sourceLang: this.sourceLang() || undefined,
                targetLang: this.targetLang() || undefined,
                search: this.searchQuery() || undefined,
                granularity: this.filterGranularity() || undefined,
                matchType: this.filterMatchType() || undefined,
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
        this.expandedRecordId.set(this.expandedRecordId() === id ? null : id);
    }

    useSourceText(rec: TranslationRecordView): void {
        this.sourceText.set(rec.sourceText);
        this.sourceLang.set(rec.sourceLang);
        this.targetLang.set(rec.targetLang);
    }

    testMatchForRecord(rec: TranslationRecordView): void {
        this.sourceText.set(rec.sourceText);
        this.sourceLang.set(rec.sourceLang);
        this.targetLang.set(rec.targetLang);
        // Auto-run match test
        setTimeout(() => this.runMatchTest(), 50);
    }

    // ── Helpers ───────────────────────────────────────────────────────────

    formatVars(vars: Record<string, string>): string {
        return Object.entries(vars).map(([k, v]) => `{${k}}="${v}"`).join(', ');
    }

    stageLabel(name: string): string {
        const labels: Record<string, string> = {
            'memory-retrieval': 'Memory Retrieval',
            'short-text': 'Short Text',
            'translation': 'Translation',
            'validation': 'Validation',
            'retry': 'Retry',
        };
        return labels[name] || name.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }

    mathMin(a: number, b: number): number {
        return Math.min(a, b);
    }

    copyText(text: string): void {
        navigator.clipboard.writeText(text).catch(() => {});
    }
}
