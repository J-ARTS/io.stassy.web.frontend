// ============================================================================
// TRANSLATION SANDBOX — Pipeline debug execution UI (Multi-Provider)
// ============================================================================
// Allows admins to select a playbook, enter text, and run the translation
// pipeline in debug mode across MULTIPLE provider+temperature combinations
// ("challengers") in parallel, comparing results side-by-side.

import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { PromptStudioApiService } from '../../services/prompt-studio-api.service';
import type { LlmProviderView } from '../../prompt-studio.models';
import type {
    SandboxPlaybook,
    LanguageOption,
    SandboxResult,
    SandboxStageResult,
    SandboxRunRequest,
    SandboxOptimizeRequest,
    OptimizationResult,
    OptimizationDimension,
    ProviderRunResult,
    ChallengerSlot,
    WorkspaceRecordSummary,
} from './translation-sandbox.models';

type SandboxState = 'idle' | 'running' | 'done' | 'error';

let slotCounter = 0;
function nextSlotId(): string {
    return `slot-${++slotCounter}`;
}

@Component({
    selector: 'app-translation-sandbox',
    standalone: true,
    imports: [FormsModule, DecimalPipe],
    template: `
        <div class="sb-container" [class.sb-multi]="providerResults().length > 1">

            <!-- ── Header ──────────────────────────────────────── -->
            <div class="sb-header">
                <h2 class="sb-title">Translation Sandbox</h2>
                <p class="sb-subtitle">Run the full translation pipeline in debug mode. Add challengers to compare providers and temperatures side-by-side.</p>
            </div>

            <!-- ── Configuration ───────────────────────────────── -->
            <div class="sb-section">
                <div class="sb-section-label">Configuration</div>
                <div class="sb-config-grid">
                    <!-- Playbook -->
                    <div class="sb-field">
                        <label class="sb-label" for="playbook">Playbook</label>
                        <select id="playbook" class="sb-select"
                                [ngModel]="selectedPlaybook()"
                                (ngModelChange)="selectedPlaybook.set($event)">
                            <option value="">Select a playbook…</option>
                            @for (pb of playbooks(); track pb.playbookKey) {
                                <option [value]="pb.playbookKey">
                                    {{ pb.name }}
                                    @if (pb.contentType) { ({{ pb.contentType }}) }
                                </option>
                            }
                        </select>
                    </div>

                    <!-- Source Language -->
                    <div class="sb-field">
                        <label class="sb-label" for="sourceLang">Source</label>
                        <select id="sourceLang" class="sb-select"
                                [ngModel]="sourceLang()"
                                (ngModelChange)="sourceLang.set($event)">
                            @for (lang of languages(); track lang.code) {
                                <option [value]="lang.code">{{ lang.name }} ({{ lang.code }})</option>
                            }
                        </select>
                    </div>

                    <!-- Arrow -->
                    <div class="sb-arrow">→</div>

                    <!-- Target Language -->
                    <div class="sb-field">
                        <label class="sb-label" for="targetLang">Target</label>
                        <select id="targetLang" class="sb-select"
                                [ngModel]="targetLang()"
                                (ngModelChange)="targetLang.set($event)">
                            @for (lang of languages(); track lang.code) {
                                <option [value]="lang.code">{{ lang.name }} ({{ lang.code }})</option>
                            }
                        </select>
                    </div>

                    <!-- Insights toggle -->
                    <div class="sb-field sb-field-toggle">
                        <label class="sb-toggle-label">
                            <input type="checkbox"
                                   [ngModel]="runInsights()"
                                   (ngModelChange)="runInsights.set($event)">
                            <span>Insights</span>
                        </label>
                    </div>
                </div>

                <!-- ── Records (optional) ───────────────────────── -->
                <div class="sb-records-row">
                    <select class="sb-select sb-select-ws"
                            [ngModel]="recordsWorkspaceId()"
                            (ngModelChange)="recordsWorkspaceId.set($event)">
                        <option value="">No workspace (skip records)</option>
                        @for (ws of recordWorkspaces(); track ws.workspaceId) {
                            <option [value]="ws.workspaceId">{{ ws.workspaceId }} ({{ ws.recordCount }} records)</option>
                        }
                    </select>
                    <label class="sb-toggle-label" [class.disabled]="!recordsWorkspaceId()">
                        <input type="checkbox"
                               [ngModel]="enableRecords()"
                               (ngModelChange)="enableRecords.set($event)"
                               [disabled]="!recordsWorkspaceId()">
                        <span>Records</span>
                    </label>
                </div>

                <!-- ── Challengers ────────────────────────────────── -->
                <div class="sb-challengers-section">
                    <div class="sb-challengers-header">
                        <div class="sb-label">Challengers</div>
                        <button class="sb-btn sb-btn-add" (click)="addChallenger()" title="Add another challenger">
                            + Add
                        </button>
                    </div>
                    <div class="sb-challengers-list">
                        @for (slot of challengerSlots(); track slot.id; let i = $index) {
                            <div class="sb-challenger">
                                <span class="sb-challenger-num">{{ i + 1 }}</span>
                                <select class="sb-select sb-challenger-provider"
                                        [ngModel]="slot.providerId"
                                        (ngModelChange)="updateSlotProvider(slot.id, $event)">
                                    <option value="">Default</option>
                                    @for (p of providers(); track p.id) {
                                        <option [value]="p.id">{{ p.name }} ({{ p.defaultModel }})</option>
                                    }
                                </select>
                                <div class="sb-challenger-temp">
                                    <span class="sb-challenger-temp-label">T:</span>
                                    <input type="number" class="sb-input sb-challenger-temp-input"
                                           min="0" max="2" step="0.1"
                                           [ngModel]="slot.temperature"
                                           (ngModelChange)="updateSlotTemperature(slot.id, $event)">
                                </div>
                                @if (challengerSlots().length > 1) {
                                    <button class="sb-challenger-remove" (click)="removeChallenger(slot.id)" title="Remove">×</button>
                                }
                            </div>
                        }
                    </div>
                </div>
            </div>

            <!-- ── Source Text ──────────────────────────────────── -->
            <div class="sb-section">
                <div class="sb-section-label">Source Text</div>
                <textarea class="sb-textarea"
                          rows="6"
                          placeholder="Enter text to translate…"
                          [ngModel]="sourceText()"
                          (ngModelChange)="sourceText.set($event)"
                          (keydown.control.enter)="runPipeline()"
                          (keydown.meta.enter)="runPipeline()">
                </textarea>
                <div class="sb-actions">
                    <button class="sb-btn sb-btn-primary"
                            [disabled]="!canRun()"
                            (click)="runPipeline()">
                        @if (state() === 'running') {
                            <span class="sb-spinner"></span>
                            Running {{ challengerSlots().length }} challenger{{ challengerSlots().length !== 1 ? 's' : '' }}…
                        } @else {
                            ▶ Run Pipeline
                            @if (challengerSlots().length > 1) {
                                ({{ challengerSlots().length }} challengers)
                            }
                        }
                    </button>
                    <span class="sb-hint">Ctrl+Enter to run</span>
                </div>
            </div>

            <!-- ══════════════════════════════════════════════════ -->
            <!-- ── RESULTS ──────────────────────────────────────── -->
            <!-- ══════════════════════════════════════════════════ -->
            @if (providerResults().length > 0) {

                <!-- ──────────────────────────────────────────────── -->
                <!-- SINGLE CHALLENGER → Full vertical layout         -->
                <!-- ──────────────────────────────────────────────── -->
                @if (providerResults().length === 1) {
                    @for (pr of providerResults(); track pr.slotId) {
                        <!-- Loading state -->
                        @if (pr.state === 'running') {
                            <div class="sb-section">
                                <div class="sb-loading-box">
                                    <span class="sb-spinner sb-spinner-dark"></span>
                                    Running pipeline on {{ pr.providerName }} (T={{ pr.temperature }})…
                                </div>
                            </div>
                        }

                        @if (pr.result) {
                            <!-- Pipeline stages -->
                            <div class="sb-section">
                                <div class="sb-section-label">Pipeline Results — {{ pr.providerName }} · T={{ pr.temperature }}</div>
                                <div class="sb-stages">
                                    @for (stage of pr.result.stages; track stage.name; let i = $index) {
                                        @if (i > 0) {
                                            <div class="sb-stage-arrow">↓</div>
                                        }
                                        <div class="sb-stage" [class.sb-stage-completed]="stage.status === 'completed'"
                                             [class.sb-stage-skipped]="stage.status === 'skipped'"
                                             [class.sb-stage-error]="stage.status === 'error'">
                                            <div class="sb-stage-header">
                                                <span class="sb-stage-name">{{ stageLabel(stage.name) }}</span>
                                                <span class="sb-stage-badge">
                                                    @if (stage.status === 'completed') {
                                                        ✓ {{ stage.durationMs / 1000 | number:'1.1-1' }}s
                                                        @if (stage.tokenUsage) {
                                                            · {{ stage.tokenUsage.totalTokens }} t
                                                        }
                                                    } @else if (stage.status === 'skipped') {
                                                        ⊘ Skipped
                                                    } @else {
                                                        ✗ Error
                                                    }
                                                </span>
                                            </div>

                                            @if (stage.output) {
                                                <div class="sb-stage-output">
                                                    <span class="sb-output-text">{{ stage.output }}</span>
                                                    <button class="sb-copy-btn" (click)="copyText(stage.output)" title="Copy translation">
                                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                                        </svg>
                                                    </button>
                                                </div>
                                            }

                                            @if (stage.skippedReason) {
                                                <div class="sb-stage-info">{{ stage.skippedReason }}</div>
                                            }

                                            @if (stage.error) {
                                                <div class="sb-stage-error-msg">{{ stage.error }}</div>
                                            }

                                            @if (stage.resolvedPrompt) {
                                                <details class="sb-prompt-inspector">
                                                    <summary class="sb-inspector-toggle">▸ Prompt Inspector</summary>
                                                    <div class="sb-inspector-content">
                                                        <div class="sb-inspector-section">
                                                            <div class="sb-inspector-label">
                                                                System Prompt
                                                                <button class="sb-copy-btn sb-copy-inline" (click)="copyText(stage.resolvedPrompt!.system)" title="Copy">
                                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                                                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                                                    </svg>
                                                                </button>
                                                            </div>
                                                            <pre class="sb-inspector-pre">{{ stage.resolvedPrompt!.system }}</pre>
                                                        </div>
                                                        <div class="sb-inspector-section">
                                                            <div class="sb-inspector-label">
                                                                User Prompt
                                                                <button class="sb-copy-btn sb-copy-inline" (click)="copyText(stage.resolvedPrompt!.user)" title="Copy">
                                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                                                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                                                    </svg>
                                                                </button>
                                                            </div>
                                                            <pre class="sb-inspector-pre">{{ stage.resolvedPrompt!.user }}</pre>
                                                        </div>
                                                    </div>
                                                </details>
                                            }
                                        </div>
                                    }
                                </div>
                            </div>

                            <!-- Final Translation -->
                            <div class="sb-section">
                                <div class="sb-section-label">Final Translation</div>
                                <div class="sb-final">
                                    <div class="sb-final-text">
                                        {{ pr.result.translatedText }}
                                        <button class="sb-copy-btn" (click)="copyText(pr.result.translatedText)" title="Copy final translation">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                            </svg>
                                        </button>
                                    </div>
                                    <div class="sb-final-stats">
                                        {{ pr.result.totalDurationMs / 1000 | number:'1.1-1' }}s ·
                                        {{ pr.result.totalTokens }} tokens
                                        @if (pr.result.estimatedCost) {
                                            · ~\${{ pr.result.estimatedCost! | number:'1.4-4' }}
                                        }
                                        @if (pr.result.isShortText) {
                                            · <span class="sb-tag">short text</span>
                                        }
                                    </div>
                                </div>
                            </div>

                            <!-- Insights -->
                            @if (pr.result.insights; as ins) {
                                <div class="sb-section">
                                    <div class="sb-section-label">
                                        Insights
                                        <span class="sb-insights-duration">({{ ins.durationMs / 1000 | number:'1.1-1' }}s)</span>
                                    </div>

                                    <!-- Score overview -->
                                    <div class="sb-scores">
                                        <div class="sb-score-overall">
                                            <span class="sb-score-value" [class.sb-score-high]="ins.overallScore >= 80"
                                                  [class.sb-score-mid]="ins.overallScore >= 50 && ins.overallScore < 80"
                                                  [class.sb-score-low]="ins.overallScore < 50">
                                                {{ ins.overallScore }}
                                            </span>
                                            <span class="sb-score-label">Overall</span>
                                        </div>
                                        @for (entry of scoreEntries(ins.checkScores); track entry.key) {
                                            <div class="sb-score-card">
                                                <span class="sb-score-value" [class.sb-score-high]="entry.value >= 80"
                                                      [class.sb-score-mid]="entry.value >= 50 && entry.value < 80"
                                                      [class.sb-score-low]="entry.value < 50">
                                                    {{ entry.value }}
                                                </span>
                                                <span class="sb-score-label">{{ scoreDimensionLabel(entry.key) }}</span>
                                            </div>
                                        }
                                    </div>

                                    <!-- Issues -->
                                    @if (ins.issues.length > 0) {
                                        <div class="sb-insights-group">
                                            <div class="sb-insights-group-label">Issues ({{ ins.issues.length }})</div>
                                            @for (issue of ins.issues; track $index) {
                                                <div class="sb-issue" [class.sb-issue-error]="issue.severity === 'error'"
                                                     [class.sb-issue-warning]="issue.severity === 'warning'"
                                                     [class.sb-issue-info]="issue.severity === 'info'">
                                                    <span class="sb-issue-icon">
                                                        @if (issue.severity === 'error') { ✗ }
                                                        @else if (issue.severity === 'warning') { ⚠ }
                                                        @else { ⓘ }
                                                    </span>
                                                    <span class="sb-issue-type">{{ issue.type }}:</span>
                                                    <span class="sb-issue-msg">{{ issue.message }}</span>
                                                    @if (issue.suggestion) {
                                                        <span class="sb-issue-suggestion">→ {{ issue.suggestion }}</span>
                                                    }
                                                </div>
                                            }
                                        </div>
                                    }

                                    <!-- Suggestions -->
                                    @if (ins.suggestions?.sentences?.length) {
                                        <div class="sb-insights-group">
                                            <div class="sb-insights-group-label">Suggestions ({{ ins.suggestions!.sentences.length }})</div>
                                            @for (s of ins.suggestions!.sentences; track $index) {
                                                <div class="sb-suggestion">
                                                    <div class="sb-suggestion-row">
                                                        <span class="sb-suggestion-original">{{ s.original }}</span>
                                                        <span class="sb-suggestion-arrow">→</span>
                                                        <span class="sb-suggestion-new">{{ s.suggested }}</span>
                                                    </div>
                                                    <div class="sb-suggestion-reason">{{ s.reason }}</div>
                                                </div>
                                            }
                                        </div>
                                    }

                                    <!-- Optimize button -->
                                    @if (!pr.optimizationResult && pr.optimizeState !== 'running') {
                                        <div class="sb-optimize-cta">
                                            <button class="sb-btn sb-btn-optimize" (click)="runOptimizeFor(pr.slotId)">
                                                🔬 Optimize — Get Dimension-Specific Suggestions
                                            </button>
                                            <span class="sb-hint">Analyzes each score dimension and suggests specific improvements</span>
                                        </div>
                                    }
                                    @if (pr.optimizeState === 'running') {
                                        <div class="sb-optimize-cta">
                                            <button class="sb-btn sb-btn-optimize" disabled>
                                                <span class="sb-spinner"></span>
                                                Analyzing dimensions…
                                            </button>
                                        </div>
                                    }
                                </div>
                            }

                            <!-- Optimization Results -->
                            @if (pr.optimizationResult; as opt) {
                                <div class="sb-section">
                                    <div class="sb-section-label">
                                        Optimization Suggestions
                                        <span class="sb-insights-duration">({{ opt.durationMs / 1000 | number:'1.1-1' }}s
                                            @if (opt.tokenUsage) { · {{ opt.tokenUsage.totalTokens }} tokens }
                                        )</span>
                                    </div>

                                    <div class="sb-opt-summary">
                                        <div class="sb-opt-summary-text">{{ opt.overallSummary }}</div>
                                        <div class="sb-opt-summary-score">
                                            Estimated new overall:
                                            <span class="sb-score-value" [class.sb-score-high]="opt.estimatedNewOverall >= 80"
                                                  [class.sb-score-mid]="opt.estimatedNewOverall >= 50 && opt.estimatedNewOverall < 80"
                                                  [class.sb-score-low]="opt.estimatedNewOverall < 50">
                                                {{ opt.estimatedNewOverall }}
                                            </span>
                                        </div>
                                    </div>

                                    @for (dim of opt.dimensions; track dim.dimension) {
                                        <div class="sb-opt-dim" [class.sb-opt-dim-excellent]="dim.status === 'excellent'">
                                            <div class="sb-opt-dim-header">
                                                <div class="sb-opt-dim-name">
                                                    {{ scoreDimensionLabel(dim.dimension) }}
                                                    @if (dim.status === 'excellent') {
                                                        <span class="sb-opt-dim-badge sb-opt-badge-ok">✓ Excellent</span>
                                                    } @else {
                                                        <span class="sb-opt-dim-badge sb-opt-badge-improve">Improve</span>
                                                    }
                                                </div>
                                                <div class="sb-opt-dim-scores">
                                                    <span class="sb-score-value sb-score-sm" [class.sb-score-high]="dim.currentScore >= 80"
                                                          [class.sb-score-mid]="dim.currentScore >= 50 && dim.currentScore < 80"
                                                          [class.sb-score-low]="dim.currentScore < 50">
                                                        {{ dim.currentScore }}
                                                    </span>
                                                    @if (dim.status !== 'excellent') {
                                                        <span class="sb-opt-arrow">→</span>
                                                        <span class="sb-score-value sb-score-sm sb-score-high">
                                                            {{ dim.potentialScore }}
                                                        </span>
                                                    }
                                                </div>
                                            </div>

                                            @if (dim.summary) {
                                                <div class="sb-opt-dim-summary">{{ dim.summary }}</div>
                                            }

                                            @if (dim.suggestions.length > 0) {
                                                <div class="sb-opt-suggestions">
                                                    @for (s of dim.suggestions; track $index) {
                                                        <div class="sb-opt-sug" [class.sb-opt-sug-high]="s.impact === 'high'"
                                                             [class.sb-opt-sug-medium]="s.impact === 'medium'"
                                                             [class.sb-opt-sug-low]="s.impact === 'low'">
                                                            <div class="sb-opt-sug-header">
                                                                <span class="sb-opt-sug-type">{{ s.type }}</span>
                                                                <span class="sb-opt-sug-impact" [class.sb-opt-impact-high]="s.impact === 'high'"
                                                                      [class.sb-opt-impact-medium]="s.impact === 'medium'">
                                                                    {{ s.impact }}
                                                                </span>
                                                            </div>
                                                            <div class="sb-suggestion-row">
                                                                <span class="sb-suggestion-original">{{ s.original }}</span>
                                                                <span class="sb-suggestion-arrow">→</span>
                                                                <span class="sb-suggestion-new">{{ s.suggested }}</span>
                                                            </div>
                                                            <div class="sb-suggestion-reason">{{ s.reason }}</div>
                                                        </div>
                                                    }
                                                </div>
                                            }
                                        </div>
                                    }
                                </div>
                            }
                        }

                        @if (pr.state === 'error') {
                            <div class="sb-section">
                                <div class="sb-error-box">
                                    <strong>{{ pr.providerName }} — Error</strong>
                                    <p>{{ pr.errorMessage }}</p>
                                </div>
                            </div>
                        }
                    }
                }

                <!-- ──────────────────────────────────────────────── -->
                <!-- MULTIPLE CHALLENGERS → Side-by-side columns      -->
                <!-- ──────────────────────────────────────────────── -->
                @if (providerResults().length > 1) {
                    <div class="sb-comparison-wrapper">
                        <div class="sb-comparison-scroll">
                            <div class="sb-comparison-grid" [style.grid-template-columns]="'repeat(' + providerResults().length + ', minmax(340px, 1fr))'">

                                @for (pr of providerResults(); track pr.slotId) {
                                    <div class="sb-col" [class.sb-col-loading]="pr.state === 'running'" [class.sb-col-error]="pr.state === 'error'">

                                        <!-- Column header -->
                                        <div class="sb-col-header">
                                            <div class="sb-col-provider">{{ pr.providerName }}</div>
                                            <div class="sb-col-model">{{ pr.providerModel }} · T={{ pr.temperature }}</div>
                                        </div>

                                        <!-- Loading -->
                                        @if (pr.state === 'running') {
                                            <div class="sb-col-loading-box">
                                                <span class="sb-spinner sb-spinner-dark"></span>
                                                <span>Running…</span>
                                            </div>
                                        }

                                        <!-- Error -->
                                        @if (pr.state === 'error') {
                                            <div class="sb-col-error-box">
                                                <strong>Error</strong>
                                                <p>{{ pr.errorMessage }}</p>
                                            </div>
                                        }

                                        <!-- Results -->
                                        @if (pr.result) {
                                            <!-- Final translation (prominent) -->
                                            <div class="sb-col-final">
                                                <div class="sb-col-final-text">
                                                    {{ pr.result.translatedText }}
                                                    <button class="sb-copy-btn" (click)="copyText(pr.result.translatedText)" title="Copy">
                                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                                        </svg>
                                                    </button>
                                                </div>
                                                <div class="sb-col-final-stats">
                                                    {{ pr.result.totalDurationMs / 1000 | number:'1.1-1' }}s ·
                                                    {{ pr.result.totalTokens }} tokens
                                                    @if (pr.result.estimatedCost) {
                                                        · ~\${{ pr.result.estimatedCost | number:'1.4-4' }}
                                                    }
                                                </div>
                                            </div>

                                            <!-- Insights scores (compact) -->
                                            @if (pr.result.insights) {
                                                <div class="sb-col-insights">
                                                    <div class="sb-col-scores-row">
                                                        <div class="sb-col-score-item sb-col-score-overall">
                                                            <span class="sb-score-value sb-score-sm" [class.sb-score-high]="pr.result.insights.overallScore >= 80"
                                                                  [class.sb-score-mid]="pr.result.insights.overallScore >= 50 && pr.result.insights.overallScore < 80"
                                                                  [class.sb-score-low]="pr.result.insights.overallScore < 50">
                                                                {{ pr.result.insights.overallScore }}
                                                            </span>
                                                            <span class="sb-col-score-lbl">Overall</span>
                                                        </div>
                                                        @for (entry of scoreEntries(pr.result.insights.checkScores); track entry.key) {
                                                            <div class="sb-col-score-item">
                                                                <span class="sb-score-value sb-score-xs" [class.sb-score-high]="entry.value >= 80"
                                                                      [class.sb-score-mid]="entry.value >= 50 && entry.value < 80"
                                                                      [class.sb-score-low]="entry.value < 50">
                                                                    {{ entry.value }}
                                                                </span>
                                                                <span class="sb-col-score-lbl">{{ scoreDimensionLabel(entry.key) }}</span>
                                                            </div>
                                                        }
                                                    </div>

                                                    <!-- Issues count -->
                                                    @if (pr.result.insights.issues.length > 0) {
                                                        <div class="sb-col-issues-summary">
                                                            {{ pr.result.insights.issues.length }} issue{{ pr.result.insights.issues.length !== 1 ? 's' : '' }}
                                                            @for (issue of pr.result.insights.issues; track $index) {
                                                                <span class="sb-col-issue-dot"
                                                                      [class.sb-dot-error]="issue.severity === 'error'"
                                                                      [class.sb-dot-warning]="issue.severity === 'warning'"
                                                                      [class.sb-dot-info]="issue.severity === 'info'"></span>
                                                            }
                                                        </div>
                                                    }

                                                    <!-- Optimize button -->
                                                    @if (!pr.optimizationResult && pr.optimizeState !== 'running') {
                                                        <button class="sb-btn sb-btn-optimize sb-btn-sm" (click)="runOptimizeFor(pr.slotId)">
                                                            🔬 Optimize
                                                        </button>
                                                    }
                                                    @if (pr.optimizeState === 'running') {
                                                        <button class="sb-btn sb-btn-optimize sb-btn-sm" disabled>
                                                            <span class="sb-spinner"></span> Analyzing…
                                                        </button>
                                                    }
                                                </div>
                                            }

                                            <!-- Optimization results (compact) -->
                                            @if (pr.optimizationResult) {
                                                <div class="sb-col-opt">
                                                    <div class="sb-col-opt-header">
                                                        Estimated:
                                                        <span class="sb-score-value sb-score-sm sb-score-high">{{ pr.optimizationResult.estimatedNewOverall }}</span>
                                                    </div>
                                                    <div class="sb-col-opt-summary">{{ pr.optimizationResult.overallSummary }}</div>
                                                    @for (dim of pr.optimizationResult.dimensions; track dim.dimension) {
                                                        @if (dim.status !== 'excellent' && dim.suggestions.length > 0) {
                                                            <div class="sb-col-opt-dim">
                                                                <div class="sb-col-opt-dim-name">
                                                                    {{ scoreDimensionLabel(dim.dimension) }}:
                                                                    {{ dim.currentScore }} → {{ dim.potentialScore }}
                                                                </div>
                                                                @for (s of dim.suggestions; track $index) {
                                                                    <div class="sb-col-opt-sug">
                                                                        <span class="sb-suggestion-original">{{ s.original }}</span>
                                                                        <span class="sb-suggestion-arrow">→</span>
                                                                        <span class="sb-suggestion-new">{{ s.suggested }}</span>
                                                                    </div>
                                                                }
                                                            </div>
                                                        }
                                                    }
                                                </div>
                                            }

                                            <!-- Stages (collapsible) -->
                                            <details class="sb-col-stages-details">
                                                <summary class="sb-col-stages-toggle">▸ Pipeline Stages ({{ pr.result.stages.length }})</summary>
                                                <div class="sb-col-stages">
                                                    @for (stage of pr.result.stages; track stage.name) {
                                                        <div class="sb-col-stage" [class.sb-stage-completed]="stage.status === 'completed'"
                                                             [class.sb-stage-skipped]="stage.status === 'skipped'"
                                                             [class.sb-stage-error]="stage.status === 'error'">
                                                            <div class="sb-col-stage-header">
                                                                <span class="sb-col-stage-name">{{ stageLabel(stage.name) }}</span>
                                                                <span class="sb-col-stage-badge">
                                                                    @if (stage.status === 'completed') {
                                                                        ✓ {{ stage.durationMs / 1000 | number:'1.1-1' }}s
                                                                        @if (stage.tokenUsage) { · {{ stage.tokenUsage.totalTokens }}t }
                                                                    } @else if (stage.status === 'skipped') { ⊘ }
                                                                    @else { ✗ }
                                                                </span>
                                                            </div>
                                                            @if (stage.output) {
                                                                <div class="sb-col-stage-output">{{ stage.output }}</div>
                                                            }
                                                            @if (stage.skippedReason) {
                                                                <div class="sb-stage-info">{{ stage.skippedReason }}</div>
                                                            }
                                                            @if (stage.resolvedPrompt) {
                                                                <details class="sb-prompt-inspector">
                                                                    <summary class="sb-inspector-toggle">▸ Prompt</summary>
                                                                    <div class="sb-inspector-content">
                                                                        <div class="sb-inspector-section">
                                                                            <div class="sb-inspector-label">System Prompt</div>
                                                                            <pre class="sb-inspector-pre">{{ stage.resolvedPrompt.system }}</pre>
                                                                        </div>
                                                                        <div class="sb-inspector-section">
                                                                            <div class="sb-inspector-label">User Prompt</div>
                                                                            <pre class="sb-inspector-pre">{{ stage.resolvedPrompt.user }}</pre>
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
                            </div>
                        </div>
                    </div>
                }
            }

            <!-- ── Error state (global) ──────────────────────────── -->
            @if (state() === 'error' && errorMessage() && providerResults().length === 0) {
                <div class="sb-section">
                    <div class="sb-error-box">
                        <strong>Pipeline Error</strong>
                        <p>{{ errorMessage() }}</p>
                        <button class="sb-btn sb-btn-secondary" (click)="runPipeline()">Retry</button>
                    </div>
                </div>
            }
        </div>
    `,
    styles: [`
        .sb-container {
            max-width: 900px;
            margin: 0 auto;
            display: flex;
            flex-direction: column;
            gap: 1.5rem;
        }

        .sb-container.sb-multi { max-width: 100%; }

        /* ── Header ───────────────────────────────────── */

        .sb-header { margin-bottom: 0.5rem; }

        .sb-title {
            font-size: 1.5rem;
            font-weight: 700;
            color: var(--charcoal);
            margin: 0;
        }

        .sb-subtitle {
            font-size: 0.8125rem;
            color: var(--muted);
            margin: 0.25rem 0 0;
        }

        /* ── Sections ─────────────────────────────────── */

        .sb-section {
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 1.25rem;
        }

        .sb-section-label {
            font-size: 0.6875rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: var(--muted);
            margin-bottom: 0.75rem;
        }

        /* ── Config grid ──────────────────────────────── */

        .sb-config-grid {
            display: flex;
            flex-wrap: wrap;
            align-items: flex-end;
            gap: 0.75rem;
        }

        .sb-field { flex: 1; min-width: 140px; }
        .sb-field-narrow { flex: 0 0 80px; min-width: 80px; }
        .sb-field-toggle { flex: 0 0 auto; align-self: flex-end; }

        .sb-records-row {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            margin-top: 0.5rem;
            padding-top: 0.5rem;
            border-top: 1px dashed var(--border-subtle);
        }

        .sb-select-ws { flex: 1; max-width: 300px; }

        .sb-toggle-label.disabled { opacity: 0.4; }

        .sb-label {
            display: block;
            font-size: 0.6875rem;
            font-weight: 500;
            color: var(--muted);
            margin-bottom: 0.25rem;
        }

        .sb-select, .sb-input {
            width: 100%;
            padding: 0.5rem 0.625rem;
            font-size: 0.8125rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            background: var(--white);
            color: var(--charcoal);
            transition: border-color 0.15s;
        }

        .sb-select:focus, .sb-input:focus {
            outline: none;
            border-color: var(--copper);
        }

        .sb-arrow {
            font-size: 1.25rem;
            color: var(--muted);
            align-self: flex-end;
            padding-bottom: 0.4rem;
            flex: 0 0 auto;
        }

        .sb-toggle-label {
            display: flex;
            align-items: center;
            gap: 0.375rem;
            font-size: 0.8125rem;
            color: var(--charcoal);
            cursor: pointer;
            padding-bottom: 0.5rem;
        }

        /* ── Challengers ──────────────────────────────── */

        .sb-challengers-section {
            margin-top: 1rem;
            padding-top: 0.75rem;
            border-top: 1px solid var(--border-subtle);
        }

        .sb-challengers-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 0.5rem;
        }

        .sb-btn-add {
            padding: 0.25rem 0.625rem;
            font-size: 0.75rem;
            font-weight: 600;
            background: var(--warm-50);
            color: var(--copper);
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            cursor: pointer;
            transition: all 0.15s;
        }

        .sb-btn-add:hover {
            background: rgba(184, 115, 51, 0.1);
            border-color: var(--copper);
        }

        .sb-challengers-list {
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
        }

        .sb-challenger {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.5rem 0.625rem;
            background: var(--warm-50);
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
        }

        .sb-challenger-num {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 22px;
            height: 22px;
            border-radius: 50%;
            background: var(--copper);
            color: white;
            font-size: 0.6875rem;
            font-weight: 700;
            flex-shrink: 0;
        }

        .sb-challenger-provider {
            flex: 1;
            min-width: 160px;
        }

        .sb-challenger-temp {
            display: flex;
            align-items: center;
            gap: 0.25rem;
            flex-shrink: 0;
        }

        .sb-challenger-temp-label {
            font-size: 0.75rem;
            font-weight: 600;
            color: var(--muted);
        }

        .sb-challenger-temp-input {
            width: 60px !important;
            text-align: center;
        }

        .sb-challenger-remove {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 24px;
            height: 24px;
            border-radius: 50%;
            border: 1px solid var(--border-subtle);
            background: none;
            color: var(--muted);
            cursor: pointer;
            font-size: 1rem;
            line-height: 1;
            transition: all 0.15s;
            flex-shrink: 0;
        }

        .sb-challenger-remove:hover {
            border-color: #EF4444;
            color: #EF4444;
            background: rgba(239, 68, 68, 0.06);
        }

        /* ── Source text ───────────────────────────────── */

        .sb-textarea {
            width: 100%;
            padding: 0.75rem;
            font-size: 0.875rem;
            font-family: inherit;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            resize: vertical;
            color: var(--charcoal);
            line-height: 1.5;
            transition: border-color 0.15s;
        }

        .sb-textarea:focus {
            outline: none;
            border-color: var(--copper);
        }

        .sb-actions {
            display: flex;
            align-items: center;
            gap: 1rem;
            margin-top: 0.75rem;
        }

        .sb-hint {
            font-size: 0.6875rem;
            color: var(--warm-400);
        }

        /* ── Buttons ──────────────────────────────────── */

        .sb-btn {
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.625rem 1.25rem;
            font-size: 0.8125rem;
            font-weight: 600;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.15s;
        }

        .sb-btn:disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }

        .sb-btn-primary {
            background: var(--copper);
            color: white;
        }

        .sb-btn-primary:hover:not(:disabled) {
            filter: brightness(1.1);
        }

        .sb-btn-secondary {
            background: var(--warm-100);
            color: var(--charcoal);
        }

        .sb-btn-sm {
            padding: 0.375rem 0.75rem;
            font-size: 0.75rem;
        }

        .sb-spinner {
            width: 14px;
            height: 14px;
            border: 2px solid rgba(255,255,255,0.3);
            border-top-color: white;
            border-radius: 50%;
            animation: spin 0.7s linear infinite;
        }

        .sb-spinner-dark {
            border-color: rgba(0,0,0,0.1);
            border-top-color: var(--copper);
        }

        @keyframes spin {
            to { transform: rotate(360deg); }
        }

        /* ── Loading ──────────────────────────────────── */

        .sb-loading-box {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            padding: 1.5rem;
            color: var(--muted);
            font-size: 0.875rem;
        }

        /* ── Stages (single challenger) ──────────────── */

        .sb-stages {
            display: flex;
            flex-direction: column;
            gap: 0;
        }

        .sb-stage-arrow {
            text-align: center;
            font-size: 0.875rem;
            color: var(--warm-300);
            padding: 0.25rem 0;
        }

        .sb-stage {
            border: 1px solid var(--border-subtle);
            border-radius: 10px;
            padding: 0.875rem 1rem;
            transition: border-color 0.15s;
        }

        .sb-stage-completed { border-left: 3px solid #10B981; }
        .sb-stage-skipped { border-left: 3px solid var(--warm-300); opacity: 0.7; }
        .sb-stage-error { border-left: 3px solid #EF4444; }

        .sb-stage-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
        }

        .sb-stage-name {
            font-size: 0.8125rem;
            font-weight: 600;
            color: var(--charcoal);
        }

        .sb-stage-badge {
            font-size: 0.6875rem;
            color: var(--muted);
            font-variant-numeric: tabular-nums;
        }

        .sb-stage-output {
            margin-top: 0.5rem;
            padding: 0.625rem 0.75rem;
            background: var(--warm-50);
            border-radius: 6px;
            font-size: 0.8125rem;
            line-height: 1.5;
            color: var(--charcoal);
            display: flex;
            align-items: flex-start;
            gap: 0.5rem;
        }

        .sb-output-text { flex: 1; }

        .sb-stage-info {
            margin-top: 0.375rem;
            font-size: 0.75rem;
            color: var(--warm-400);
            font-style: italic;
        }

        .sb-stage-error-msg {
            margin-top: 0.375rem;
            font-size: 0.75rem;
            color: #EF4444;
        }

        /* ── Copy button ──────────────────────────────── */

        .sb-copy-btn {
            flex-shrink: 0;
            padding: 0.25rem;
            background: none;
            border: 1px solid transparent;
            border-radius: 4px;
            cursor: pointer;
            color: var(--muted);
            transition: all 0.15s;
        }

        .sb-copy-btn:hover {
            color: var(--copper);
            border-color: var(--border-subtle);
        }

        .sb-copy-inline { display: inline-flex; margin-left: 0.375rem; }

        /* ── Prompt Inspector ─────────────────────────── */

        .sb-prompt-inspector {
            margin-top: 0.625rem;
        }

        .sb-inspector-toggle {
            font-size: 0.75rem;
            font-weight: 500;
            color: var(--copper);
            cursor: pointer;
            user-select: none;
        }

        .sb-inspector-toggle:hover { text-decoration: underline; }

        .sb-inspector-content {
            margin-top: 0.5rem;
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
        }

        .sb-inspector-section {
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            overflow: hidden;
        }

        .sb-inspector-label {
            display: flex;
            align-items: center;
            padding: 0.375rem 0.625rem;
            font-size: 0.625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: var(--muted);
            background: var(--warm-50);
            border-bottom: 1px solid var(--border-subtle);
        }

        .sb-inspector-pre {
            margin: 0;
            padding: 0.75rem;
            font-family: var(--font-mono, 'SF Mono', 'Fira Code', monospace);
            font-size: 0.6875rem;
            line-height: 1.6;
            color: var(--charcoal);
            white-space: pre-wrap;
            word-break: break-word;
            max-height: 400px;
            overflow-y: auto;
        }

        /* ── Final translation ────────────────────────── */

        .sb-final {
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
        }

        .sb-final-text {
            font-size: 1rem;
            font-weight: 500;
            line-height: 1.5;
            color: var(--charcoal);
            display: flex;
            align-items: flex-start;
            gap: 0.5rem;
        }

        .sb-final-stats {
            font-size: 0.75rem;
            color: var(--muted);
            font-variant-numeric: tabular-nums;
        }

        .sb-tag {
            display: inline-block;
            padding: 0.0625rem 0.375rem;
            font-size: 0.625rem;
            background: rgba(184, 115, 51, 0.1);
            color: var(--copper);
            border-radius: 4px;
            vertical-align: middle;
        }

        /* ── Insights ─────────────────────────────────── */

        .sb-insights-duration {
            font-weight: 400;
            color: var(--warm-400);
            margin-left: 0.5rem;
        }

        .sb-scores {
            display: flex;
            gap: 0.75rem;
            margin-bottom: 1rem;
        }

        .sb-score-overall, .sb-score-card {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 0.25rem;
            padding: 0.75rem 1rem;
            border: 1px solid var(--border-subtle);
            border-radius: 10px;
            min-width: 70px;
        }

        .sb-score-overall {
            background: var(--warm-50);
        }

        .sb-score-value {
            font-size: 1.25rem;
            font-weight: 700;
            font-variant-numeric: tabular-nums;
        }

        .sb-score-high { color: #10B981; }
        .sb-score-mid { color: #F59E0B; }
        .sb-score-low { color: #EF4444; }
        .sb-score-sm { font-size: 0.9375rem; }
        .sb-score-xs { font-size: 0.8125rem; }

        .sb-score-label {
            font-size: 0.625rem;
            font-weight: 500;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }

        .sb-insights-group {
            margin-top: 0.75rem;
        }

        .sb-insights-group-label {
            font-size: 0.75rem;
            font-weight: 600;
            color: var(--charcoal);
            margin-bottom: 0.5rem;
        }

        .sb-issue {
            display: flex;
            align-items: flex-start;
            gap: 0.375rem;
            padding: 0.375rem 0.5rem;
            font-size: 0.8125rem;
            line-height: 1.4;
            border-radius: 6px;
            margin-bottom: 0.25rem;
        }

        .sb-issue-error { background: rgba(239, 68, 68, 0.06); }
        .sb-issue-warning { background: rgba(245, 158, 11, 0.06); }
        .sb-issue-info { background: rgba(59, 130, 246, 0.06); }

        .sb-issue-icon { flex-shrink: 0; font-size: 0.75rem; }
        .sb-issue-type { font-weight: 600; color: var(--muted); flex-shrink: 0; }
        .sb-issue-msg { color: var(--charcoal); }
        .sb-issue-suggestion { color: var(--copper); font-style: italic; }

        .sb-suggestion {
            padding: 0.5rem 0.625rem;
            background: var(--warm-50);
            border-radius: 6px;
            margin-bottom: 0.375rem;
        }

        .sb-suggestion-row {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            font-size: 0.8125rem;
        }

        .sb-suggestion-original {
            text-decoration: line-through;
            color: var(--muted);
        }

        .sb-suggestion-arrow { color: var(--warm-300); }

        .sb-suggestion-new {
            font-weight: 600;
            color: var(--copper);
        }

        .sb-suggestion-reason {
            font-size: 0.6875rem;
            color: var(--warm-400);
            margin-top: 0.25rem;
        }

        /* ── Optimize CTA ─────────────────────────────── */

        .sb-optimize-cta {
            margin-top: 1rem;
            display: flex;
            align-items: center;
            gap: 0.75rem;
            padding-top: 0.75rem;
            border-top: 1px solid var(--border-subtle);
        }

        .sb-btn-optimize {
            background: linear-gradient(135deg, var(--copper), #c47f40);
            color: white;
            padding: 0.5rem 1rem;
            font-size: 0.8125rem;
            font-weight: 600;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            transition: all 0.15s;
        }

        .sb-btn-optimize:hover:not(:disabled) { filter: brightness(1.1); }
        .sb-btn-optimize:disabled { opacity: 0.6; cursor: not-allowed; }

        /* ── Optimization results ────────────────────── */

        .sb-opt-summary {
            padding: 0.75rem;
            background: var(--warm-50);
            border-radius: 8px;
            margin-bottom: 1rem;
        }

        .sb-opt-summary-text {
            font-size: 0.8125rem;
            color: var(--charcoal);
            line-height: 1.5;
        }

        .sb-opt-summary-score {
            margin-top: 0.5rem;
            font-size: 0.75rem;
            color: var(--muted);
            display: flex;
            align-items: center;
            gap: 0.375rem;
        }

        .sb-opt-dim {
            border: 1px solid var(--border-subtle);
            border-radius: 10px;
            padding: 1rem;
            margin-bottom: 0.75rem;
        }

        .sb-opt-dim-excellent {
            opacity: 0.7;
            border-style: dashed;
        }

        .sb-opt-dim-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 0.5rem;
        }

        .sb-opt-dim-name {
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--charcoal);
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }

        .sb-opt-dim-badge {
            font-size: 0.625rem;
            font-weight: 600;
            padding: 0.125rem 0.5rem;
            border-radius: 100px;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }

        .sb-opt-badge-ok {
            background: rgba(16, 185, 129, 0.1);
            color: #10B981;
        }

        .sb-opt-badge-improve {
            background: rgba(245, 158, 11, 0.1);
            color: #F59E0B;
        }

        .sb-opt-dim-scores {
            display: flex;
            align-items: center;
            gap: 0.375rem;
        }

        .sb-opt-arrow {
            font-size: 0.75rem;
            color: var(--warm-300);
        }

        .sb-opt-dim-summary {
            font-size: 0.8125rem;
            color: var(--muted);
            margin-bottom: 0.75rem;
            line-height: 1.4;
        }

        .sb-opt-suggestions {
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
        }

        .sb-opt-sug {
            padding: 0.5rem 0.625rem;
            background: var(--warm-50);
            border-radius: 6px;
            border-left: 3px solid var(--warm-300);
        }

        .sb-opt-sug-high { border-left-color: #EF4444; }
        .sb-opt-sug-medium { border-left-color: #F59E0B; }
        .sb-opt-sug-low { border-left-color: #10B981; }

        .sb-opt-sug-header {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            margin-bottom: 0.375rem;
        }

        .sb-opt-sug-type {
            font-size: 0.625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: var(--muted);
        }

        .sb-opt-sug-impact {
            font-size: 0.5625rem;
            font-weight: 600;
            padding: 0.0625rem 0.375rem;
            border-radius: 100px;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            background: rgba(16, 185, 129, 0.1);
            color: #10B981;
        }

        .sb-opt-impact-high {
            background: rgba(239, 68, 68, 0.1) !important;
            color: #EF4444 !important;
        }

        .sb-opt-impact-medium {
            background: rgba(245, 158, 11, 0.1) !important;
            color: #F59E0B !important;
        }

        /* ── Error box ────────────────────────────────── */

        .sb-error-box {
            padding: 1rem;
            background: rgba(239, 68, 68, 0.06);
            border: 1px solid rgba(239, 68, 68, 0.2);
            border-radius: 8px;
            color: #B91C1C;
        }

        .sb-error-box p {
            margin: 0.375rem 0 0.75rem;
            font-size: 0.8125rem;
        }

        /* ── Comparison layout (multi-challenger) ─────── */

        .sb-comparison-wrapper {
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 1.25rem;
        }

        .sb-comparison-scroll {
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
        }

        .sb-comparison-grid {
            display: grid;
            gap: 1rem;
            min-width: min-content;
        }

        .sb-col {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 10px;
            padding: 1rem;
            min-width: 320px;
        }

        .sb-col-loading {
            opacity: 0.7;
        }

        .sb-col-error {
            border-color: rgba(239, 68, 68, 0.3);
        }

        .sb-col-header {
            padding-bottom: 0.625rem;
            border-bottom: 2px solid var(--copper);
        }

        .sb-col-provider {
            font-size: 0.875rem;
            font-weight: 700;
            color: var(--charcoal);
        }

        .sb-col-model {
            font-size: 0.6875rem;
            color: var(--muted);
            margin-top: 0.125rem;
        }

        .sb-col-loading-box {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 2rem 1rem;
            justify-content: center;
            color: var(--muted);
            font-size: 0.8125rem;
        }

        .sb-col-error-box {
            padding: 0.75rem;
            background: rgba(239, 68, 68, 0.06);
            border-radius: 8px;
            color: #B91C1C;
            font-size: 0.8125rem;
        }

        .sb-col-error-box p {
            margin: 0.25rem 0 0;
            font-size: 0.75rem;
        }

        /* ── Column: Final translation ───────────────── */

        .sb-col-final {
            padding: 0.75rem;
            background: var(--warm-50);
            border-radius: 8px;
        }

        .sb-col-final-text {
            font-size: 0.9375rem;
            font-weight: 500;
            line-height: 1.5;
            color: var(--charcoal);
            display: flex;
            align-items: flex-start;
            gap: 0.5rem;
        }

        .sb-col-final-stats {
            margin-top: 0.5rem;
            font-size: 0.6875rem;
            color: var(--muted);
            font-variant-numeric: tabular-nums;
        }

        /* ── Column: Insights (compact) ──────────────── */

        .sb-col-insights {
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
        }

        .sb-col-scores-row {
            display: flex;
            flex-wrap: wrap;
            gap: 0.5rem;
        }

        .sb-col-score-item {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 0.125rem;
            padding: 0.375rem 0.5rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            min-width: 50px;
        }

        .sb-col-score-overall {
            background: var(--warm-50);
        }

        .sb-col-score-lbl {
            font-size: 0.5rem;
            font-weight: 500;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }

        .sb-col-issues-summary {
            display: flex;
            align-items: center;
            gap: 0.25rem;
            font-size: 0.6875rem;
            color: var(--muted);
        }

        .sb-col-issue-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #94a3b8;
        }

        .sb-dot-error { background: #EF4444; }
        .sb-dot-warning { background: #F59E0B; }
        .sb-dot-info { background: #3B82F6; }

        /* ── Column: Optimization (compact) ──────────── */

        .sb-col-opt {
            border-top: 1px solid var(--border-subtle);
            padding-top: 0.75rem;
        }

        .sb-col-opt-header {
            font-size: 0.75rem;
            color: var(--muted);
            display: flex;
            align-items: center;
            gap: 0.375rem;
            margin-bottom: 0.375rem;
        }

        .sb-col-opt-summary {
            font-size: 0.75rem;
            color: var(--charcoal);
            line-height: 1.4;
            margin-bottom: 0.5rem;
        }

        .sb-col-opt-dim {
            margin-bottom: 0.5rem;
        }

        .sb-col-opt-dim-name {
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            margin-bottom: 0.25rem;
        }

        .sb-col-opt-sug {
            display: flex;
            align-items: center;
            gap: 0.375rem;
            font-size: 0.75rem;
            padding: 0.25rem 0;
        }

        /* ── Column: Stages (collapsible) ────────────── */

        .sb-col-stages-details {
            border-top: 1px solid var(--border-subtle);
            padding-top: 0.5rem;
        }

        .sb-col-stages-toggle {
            font-size: 0.75rem;
            font-weight: 500;
            color: var(--copper);
            cursor: pointer;
            user-select: none;
        }

        .sb-col-stages-toggle:hover { text-decoration: underline; }

        .sb-col-stages {
            display: flex;
            flex-direction: column;
            gap: 0.375rem;
            margin-top: 0.5rem;
        }

        .sb-col-stage {
            padding: 0.5rem 0.625rem;
            border-radius: 6px;
            border: 1px solid var(--border-subtle);
            font-size: 0.75rem;
        }

        .sb-col-stage.sb-stage-completed { border-left: 3px solid #10B981; }
        .sb-col-stage.sb-stage-skipped { border-left: 3px solid var(--warm-300); opacity: 0.6; }
        .sb-col-stage.sb-stage-error { border-left: 3px solid #EF4444; }

        .sb-col-stage-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
        }

        .sb-col-stage-name {
            font-weight: 600;
            color: var(--charcoal);
        }

        .sb-col-stage-badge {
            font-size: 0.625rem;
            color: var(--muted);
            font-variant-numeric: tabular-nums;
        }

        .sb-col-stage-output {
            margin-top: 0.25rem;
            font-size: 0.6875rem;
            color: var(--charcoal);
            line-height: 1.4;
            background: var(--warm-50);
            padding: 0.375rem 0.5rem;
            border-radius: 4px;
        }
    `],
})
export class TranslationSandboxComponent implements OnInit, OnDestroy {
    private api = inject(PromptStudioApiService);
    private subs: Subscription[] = [];

    // ── Reference data ────────────────────────────────────────────────────────
    playbooks = signal<SandboxPlaybook[]>([]);
    languages = signal<LanguageOption[]>([]);
    providers = signal<LlmProviderView[]>([]);

    // ── Configuration ─────────────────────────────────────────────────────────
    selectedPlaybook = signal('');
    sourceLang = signal('en');
    targetLang = signal('de');
    runInsights = signal(true);
    sourceText = signal('');

    // ── Records (optional workspace-scoped) ──────────────────────────────────
    recordWorkspaces = signal<{ workspaceId: string; recordCount: number }[]>([]);
    recordsWorkspaceId = signal('');
    enableRecords = signal(true);

    // ── Challenger slots (provider + temperature per slot) ─────────────────────
    challengerSlots = signal<ChallengerSlot[]>([
        { id: nextSlotId(), providerId: '', temperature: 0.3 },
    ]);

    // ── Pipeline state ────────────────────────────────────────────────────────
    state = signal<SandboxState>('idle');
    errorMessage = signal('');
    providerResults = signal<ProviderRunResult[]>([]);

    canRun = computed(() =>
        this.state() !== 'running'
        && this.selectedPlaybook() !== ''
        && this.sourceText().trim().length > 0
        && this.challengerSlots().length > 0
    );

    // ── Stage labels ─────────────────────────────────────────────────────────
    private readonly STAGE_LABELS: Record<string, string> = {
        decision: 'Decision Pre-Check',
        context: 'Context Loading',
        translation: 'Base Translation',
        refinement: 'Playbook Refinement',
        contentFit: 'Content Fit',
        culturalFit: 'Cultural Fit',
    };

    private readonly SCORE_LABELS: Record<string, string> = {
        playbookAccuracy: 'Playbook',
        grammar: 'Grammar',
        contentFit: 'Content Fit',
        culturalFit: 'Cultural Fit',
        terminology: 'Terminology',
        tone: 'Tone',
        completeness: 'Completeness',
    };

    stageLabel(name: string): string {
        return this.STAGE_LABELS[name] || name;
    }

    scoreDimensionLabel(key: string): string {
        return this.SCORE_LABELS[key] || key;
    }

    scoreEntries(scores: Record<string, number>): { key: string; value: number }[] {
        return Object.entries(scores).map(([key, value]) => ({ key, value }));
    }

    // ── Challenger management ────────────────────────────────────────────────

    addChallenger(): void {
        const slots = this.challengerSlots();
        // Clone temperature from last slot for convenience
        const lastTemp = slots.length > 0 ? slots[slots.length - 1].temperature : 0.3;
        this.challengerSlots.set([
            ...slots,
            { id: nextSlotId(), providerId: '', temperature: lastTemp },
        ]);
    }

    removeChallenger(slotId: string): void {
        const slots = this.challengerSlots();
        if (slots.length <= 1) return; // always keep at least one
        this.challengerSlots.set(slots.filter(s => s.id !== slotId));
    }

    updateSlotProvider(slotId: string, providerId: string): void {
        this.challengerSlots.set(
            this.challengerSlots().map(s => s.id === slotId ? { ...s, providerId } : s),
        );
    }

    updateSlotTemperature(slotId: string, temperature: number): void {
        this.challengerSlots.set(
            this.challengerSlots().map(s => s.id === slotId ? { ...s, temperature } : s),
        );
    }

    // ── Provider name/model helpers ───────────────────────────────────────────

    private getProviderName(id: string): string {
        if (!id) return 'Default';
        const p = this.providers().find(pv => pv.id === id);
        return p?.name ?? id;
    }

    private getProviderModel(id: string): string {
        if (!id) return 'system default';
        const p = this.providers().find(pv => pv.id === id);
        return p?.defaultModel ?? '';
    }

    // ── Lifecycle ─────────────────────────────────────────────────────────────

    ngOnInit(): void {
        this.restoreConfig();

        this.subs.push(
            this.api.getSandboxPlaybooks().subscribe({
                next: data => {
                    this.playbooks.set(data);
                    const restored = this.selectedPlaybook();
                    if (restored && !data.some(pb => pb.playbookKey === restored)) {
                        this.selectedPlaybook.set('');
                    }
                },
                error: err => console.error('[Sandbox] Failed to load playbooks:', err),
            }),
        );

        this.subs.push(
            this.api.getLanguages().subscribe({
                next: data => this.languages.set(data),
                error: err => console.error('[Sandbox] Failed to load languages:', err),
            }),
        );

        this.subs.push(
            this.api.getProviders().subscribe({
                next: data => this.providers.set(data),
                error: err => console.error('[Sandbox] Failed to load providers:', err),
            }),
        );

        // Load record workspaces for optional records testing
        this.subs.push(
            this.api.getRecordWorkspaces().subscribe({
                next: data => this.recordWorkspaces.set(data),
                error: () => {}, // Non-critical — records are optional
            }),
        );
    }

    ngOnDestroy(): void {
        this.subs.forEach(s => s.unsubscribe());
    }

    // ── Pipeline execution (parallel multi-challenger) ────────────────────────

    runPipeline(): void {
        if (!this.canRun()) return;

        const slots = this.challengerSlots();
        this.state.set('running');
        this.errorMessage.set('');
        this.saveConfig();

        // Initialize result slots
        const initialResults: ProviderRunResult[] = slots.map(slot => ({
            slotId: slot.id,
            providerId: slot.providerId,
            providerName: this.getProviderName(slot.providerId),
            providerModel: this.getProviderModel(slot.providerId),
            temperature: slot.temperature,
            state: 'running' as const,
            result: null,
            errorMessage: '',
            optimizeState: 'idle' as const,
            optimizationResult: null,
        }));
        this.providerResults.set(initialResults);

        // Fire requests in parallel — one per challenger slot
        for (const slot of slots) {
            const request: SandboxRunRequest = {
                text: this.sourceText(),
                sourceLanguage: this.sourceLang(),
                targetLanguage: this.targetLang(),
                playbookKey: this.selectedPlaybook(),
                temperature: slot.temperature,
                runInsights: this.runInsights(),
            };
            if (slot.providerId) {
                request.providerId = slot.providerId;
            }
            if (this.recordsWorkspaceId() && this.enableRecords()) {
                request.workspaceId = this.recordsWorkspaceId();
                request.enableRecords = true;
            }

            this.subs.push(
                this.api.runSandbox(request).subscribe({
                    next: data => {
                        this.updateResult(slot.id, { state: 'done', result: data });
                        this.checkAllDone();
                    },
                    error: err => {
                        const msg = err.error?.message || err.message || 'Unknown error';
                        this.updateResult(slot.id, { state: 'error', errorMessage: msg });
                        this.checkAllDone();
                    },
                }),
            );
        }
    }

    /** Update a single challenger's result immutably. */
    private updateResult(slotId: string, update: Partial<ProviderRunResult>): void {
        this.providerResults.set(
            this.providerResults().map(pr => pr.slotId === slotId ? { ...pr, ...update } : pr),
        );
    }

    /** Check if all challengers are done and update global state. */
    private checkAllDone(): void {
        const results = this.providerResults();
        const allDone = results.every(pr => pr.state !== 'running');
        if (allDone) {
            const anySuccess = results.some(pr => pr.state === 'done');
            this.state.set(anySuccess ? 'done' : 'error');
            if (!anySuccess) {
                this.errorMessage.set('All challengers failed');
            }
        }
    }

    // ── Optimization (per-challenger) ─────────────────────────────────────────

    runOptimizeFor(slotId: string): void {
        const pr = this.providerResults().find(p => p.slotId === slotId);
        if (!pr?.result?.insights) return;

        this.updateResult(slotId, { optimizeState: 'running' });

        const ins = pr.result.insights;
        const request: SandboxOptimizeRequest = {
            sourceText: this.sourceText(),
            translatedText: pr.result.translatedText,
            sourceLanguage: this.sourceLang(),
            targetLanguage: this.targetLang(),
            playbookKey: this.selectedPlaybook(),
            scores: {
                playbookAccuracy: ins.checkScores['playbookAccuracy'] || 0,
                grammar: ins.checkScores['grammar'] || 0,
                contentFit: ins.checkScores['contentFit'] || 0,
                culturalFit: ins.checkScores['culturalFit'] || 0,
                overall: ins.overallScore,
            },
        };

        if (pr.providerId) {
            request.providerId = pr.providerId;
        }

        this.subs.push(
            this.api.runOptimize(request).subscribe({
                next: data => {
                    this.updateResult(slotId, {
                        optimizeState: 'done',
                        optimizationResult: data,
                    });
                },
                error: err => {
                    console.error('[Sandbox] Optimization failed for slot', slotId, err);
                    this.updateResult(slotId, { optimizeState: 'idle' });
                },
            }),
        );
    }

    // ── Clipboard ────────────────────────────────────────────────────────────

    copyText(text: string): void {
        navigator.clipboard.writeText(text).catch(() => {
            const el = document.createElement('textarea');
            el.value = text;
            document.body.appendChild(el);
            el.select();
            document.execCommand('copy');
            document.body.removeChild(el);
        });
    }

    // ── LocalStorage persistence ─────────────────────────────────────────────

    private readonly STORAGE_KEY = 'stassy:sandbox-config';

    private saveConfig(): void {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify({
                playbookKey: this.selectedPlaybook(),
                sourceLang: this.sourceLang(),
                targetLang: this.targetLang(),
                challengers: this.challengerSlots().map(s => ({
                    providerId: s.providerId,
                    temperature: s.temperature,
                })),
                runInsights: this.runInsights(),
            }));
        } catch { /* ignore */ }
    }

    private restoreConfig(): void {
        try {
            const raw = localStorage.getItem(this.STORAGE_KEY);
            if (!raw) return;
            const cfg = JSON.parse(raw);
            if (cfg.playbookKey) this.selectedPlaybook.set(cfg.playbookKey);
            if (cfg.sourceLang) this.sourceLang.set(cfg.sourceLang);
            if (cfg.targetLang) this.targetLang.set(cfg.targetLang);
            if (cfg.runInsights != null) this.runInsights.set(cfg.runInsights);

            // Restore challenger slots
            if (Array.isArray(cfg.challengers) && cfg.challengers.length > 0) {
                this.challengerSlots.set(
                    cfg.challengers.map((c: { providerId?: string; temperature?: number }) => ({
                        id: nextSlotId(),
                        providerId: c.providerId ?? '',
                        temperature: c.temperature ?? 0.3,
                    })),
                );
            } else if (cfg.providerIds) {
                // Backward compat: old config stored provider array
                const temp = cfg.temperature ?? 0.3;
                this.challengerSlots.set(
                    (cfg.providerIds as string[]).map(pid => ({
                        id: nextSlotId(),
                        providerId: pid,
                        temperature: temp,
                    })),
                );
            } else if (cfg.providerId != null) {
                // Backward compat: oldest config with single provider
                this.challengerSlots.set([{
                    id: nextSlotId(),
                    providerId: cfg.providerId || '',
                    temperature: cfg.temperature ?? 0.3,
                }]);
            }
        } catch { /* ignore */ }
    }
}
