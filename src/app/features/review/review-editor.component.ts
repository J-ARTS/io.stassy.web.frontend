import { Component, input, output, signal, computed, inject, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Translation, TranslationApproval } from '../audit/audit.models';
import { PlaybookService } from '../playbooks/playbook.service';
import { ReviewService } from './review.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { WorkflowProgressComponent } from './components/workflow-progress.component';
import { InsightsResultsComponent } from './components/insights-results.component';
import { QualitySummaryComponent } from './components/quality-summary.component';
import { OverrideHintComponent } from './components/override-hint.component';
import { formatLanguageName } from '../../shared/utils/language-display';
import { ToastService } from '../../shared/toast/toast.service';
import { formatShortDateTime } from '../../shared/utils/formatting.utils';
import type { StageResult, InsightsStageResult, AcceptedSuggestion, DiscoverySuggestion, SegmentRisk } from './workflow-runtime.models';
import type { WorkflowColumn, ReviewStage } from '../playbooks/playbook.models';
import { isInsightsResult } from './workflow-runtime.models';

@Component({
    selector: 'app-review-editor',
    standalone: true,
    imports: [CommonModule, FormsModule, WorkflowProgressComponent, InsightsResultsComponent, QualitySummaryComponent, OverrideHintComponent],
    template: `
        <!-- Backdrop -->
        <div class="backdrop" [class.visible]="isOpen()" (click)="close.emit()"></div>

        <!-- Modal -->
        <div class="modal" [class.open]="isOpen()">
            @if (translation(); as t) {
                <!-- Header -->
                <header class="modal-header">
                    <div class="header-content">
                        <h2 class="modal-title">Review Translation</h2>
                        <div class="header-badges">
                            <span class="lang-pair">
                                {{ formatLangName(t.sourceLang) }}
                                <span class="arrow">→</span>
                                {{ formatLangName(t.targetLang) }}
                            </span>
                            <span class="playbook-badge">{{ getPlaybookName(t.playbookKey) }}</span>
                        </div>
                    </div>
                    <button class="close-btn" (click)="close.emit()">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M18 6L6 18M6 6l12 12"/>
                        </svg>
                    </button>
                </header>

                <!-- Content -->
                <div class="modal-content">
                    <!-- Workflow Progress Bar (pipeline translations only) -->
                    @if (hasPipeline()) {
                        <div class="workflow-context-section">
                            <app-workflow-progress
                                [pipelineConfig]="pipelineConfig()!"
                                [currentColumnIndex]="currentColumnIndex()"
                                [stageResults]="stageResults()"
                                [compact]="false" />
                            @if (actionableStageName(); as stageName) {
                                <div class="current-stage-info">
                                    <span class="stage-label-text">Your Action:</span>
                                    <span class="stage-name-text">{{ stageName }}</span>
                                </div>
                            }
                        </div>
                    }

                    <!-- F1: Inline Quality Summary (always visible when insights exist) -->
                    @if (priorInsightsResults().length > 0) {
                        <app-quality-summary [results]="priorInsightsResults()" />
                        <!-- F2: Override Intelligence hint (shows when AI score < threshold) -->
                        <app-override-hint
                            [aiScore]="latestOverallScore()"
                            [playbookKey]="translation()?.playbookKey ?? null" />
                    }

                    <!-- Risk Assessment Banner (B3) -->
                    @if (risk(); as r) {
                        @if (r.riskLevel === 'high') {
                            <div class="risk-banner risk-banner-high">
                                <div class="risk-banner-header">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                                        <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                                    </svg>
                                    <strong>High Risk — Focused Review Required</strong>
                                </div>
                                @if (r.primaryRiskDimension) {
                                    <div class="risk-focus">Focus: {{ r.primaryRiskDimension }}</div>
                                }
                                <div class="risk-factors">
                                    @for (factor of r.riskFactors; track factor) {
                                        <label class="dimension-check">
                                            <input type="checkbox"
                                                   [checked]="riskDimensionChecks()[factor]"
                                                   (change)="onDimensionCheck(factor, $any($event.target).checked)">
                                            <span>I have reviewed: {{ factor }}</span>
                                        </label>
                                    }
                                </div>
                            </div>
                        } @else if (r.riskLevel === 'medium') {
                            <div class="risk-banner risk-banner-medium">
                                <strong>Medium Risk</strong>
                                @if (r.primaryRiskDimension) {
                                    <span> — {{ r.primaryRiskDimension }}</span>
                                }
                                <div class="risk-factors-inline">
                                    @for (factor of r.riskFactors; track factor) {
                                        <span class="risk-factor-chip">{{ factor }}</span>
                                    }
                                </div>
                            </div>
                        } @else {
                            <div class="risk-banner risk-banner-low">
                                <span>Low Risk</span>
                            </div>
                        }
                    }

                    <!-- Prior Insights Results (from earlier columns) -->
                    @if (priorInsightsResults().length > 0) {
                        <app-insights-results
                            [results]="priorInsightsResults()"
                            [stageNames]="insightsStageNames()"
                            [isLoading]="hasRunningInsights()"
                            [collapsed]="true"
                            [stale]="isScoreStale()"
                            [discoveries]="discoveries()"
                            (applySuggestion)="onApplySuggestion($event)"
                            (acceptDiscovery)="acceptDiscovery($event)"
                            (dismissDiscovery)="dismissDiscovery($event)" />
                    }

                    <!-- Stale Score Banner + Re-Assess Button -->
                    @if (isScoreStale() && !hasRunningInsights()) {
                        <div class="stale-banner">
                            <span class="stale-banner-text">Scores are based on the previous text. Re-assess to update.</span>
                            <button class="reassess-btn" (click)="onReassess()" [disabled]="isReassessing()">
                                @if (isReassessing()) {
                                    <div class="btn-spinner"></div>
                                    Re-assessing...
                                } @else {
                                    Re-assess Quality
                                }
                            </button>
                        </div>
                    }

                    <!-- Running Insights Notice -->
                    @if (hasRunningInsights()) {
                        <div class="running-insights-notice">
                            <div class="insights-spinner"></div>
                            <span>Stassy analysis running...</span>
                        </div>
                    }

                    <!-- Source Text -->
                    <div class="text-section source">
                        <label class="section-label">
                            Original ({{ formatLangName(t.sourceLang) }})
                            @if (alignmentLoading()) {
                                <span class="alignment-badge loading">Loading alignment...</span>
                            } @else if (alignmentData()) {
                                <span class="alignment-badge ready">Alignment active</span>
                            }
                        </label>
                        @if (alignmentData(); as alignment) {
                            <div class="text-display alignment-words" (mouseleave)="clearAlignmentHighlight()">
                                @for (word of alignment.source; track word.pos) {
                                    <span
                                        class="aligned-word"
                                        [class.highlighted]="highlightedAlignmentIds().has(word.id)"
                                        [ngClass]="getWordConfidenceClass(word.pos, 'source')"
                                        (mouseenter)="highlightAlignmentId(word.id, 'source')"
                                        (click)="toggleAlignmentId(word.id, 'source')">{{ word.text }}</span>
                                    <span class="word-space"> </span>
                                }
                            </div>
                        } @else {
                            <div class="text-display" [innerHTML]="highlightedSourceText()"></div>
                        }
                    </div>

                    <!-- Target Text (Editable) — hidden for gate stages -->
                    @if (!isGateStage()) {
                        <div class="text-section target">
                            <label class="section-label">
                                Translation ({{ formatLangName(t.targetLang) }})
                                @if (hasEdits()) {
                                    <span class="edited-badge">Edited</span>
                                }
                            </label>
                            @if (alignmentData(); as alignment) {
                                <div class="text-display alignment-words" (mouseleave)="clearAlignmentHighlight()">
                                    @for (word of alignment.target; track word.pos) {
                                        <span
                                            class="aligned-word"
                                            [class.highlighted]="highlightedAlignmentIds().has(word.id)"
                                            [ngClass]="getWordConfidenceClass(word.pos, 'target')"
                                            (mouseenter)="highlightAlignmentId(word.id, 'target')"
                                            (click)="toggleAlignmentId(word.id, 'target')">{{ word.text }}</span>
                                        <span class="word-space"> </span>
                                    }
                                </div>
                            }
                            <textarea
                                class="text-editor"
                                [ngModel]="editedText()"
                                (ngModelChange)="onTextEdit($event)"
                                rows="4"
                                placeholder="Translation text..."
                            ></textarea>
                            @if (hasEdits()) {
                                <button class="reset-btn" (click)="resetText()">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"/>
                                        <path d="M3 3v5h5"/>
                                    </svg>
                                    Reset to original
                                </button>
                            }
                        </div>
                    } @else {
                        <!-- Gate Stage: Read-only summary -->
                        <div class="gate-summary">
                            <h4 class="gate-summary-title">Pipeline Summary</h4>
                            <p class="gate-summary-text">All prior stages have passed. Review the translation below and approve or reject.</p>
                            <div class="text-section target readonly">
                                <label class="section-label">Translation ({{ formatLangName(t.targetLang) }})</label>
                                <div class="text-display">{{ editedText() }}</div>
                            </div>
                        </div>
                    }

                    <!-- Metadata -->
                    <div class="metadata-section">
                        <div class="meta-item">
                            <span class="meta-label">Submitted by</span>
                            <span class="meta-value">{{ t.createdByName || 'Unknown' }}</span>
                        </div>
                        <div class="meta-item">
                            <span class="meta-label">Submitted</span>
                            <span class="meta-value">{{ formatDate(t.createdAt) }}</span>
                        </div>
                        <div class="meta-item">
                            <span class="meta-label">Playbook Version</span>
                            <span class="meta-value">v{{ t.playbookVersion }}</span>
                        </div>
                    </div>

                    <!-- Multi-Approval Progress -->
                    @if (isMultiApproval() && approvalProgress(); as progress) {
                        <div class="approval-progress-section">
                            <div class="approval-progress-header">
                                <span class="approval-progress-label">Approval Progress</span>
                                <span class="approval-progress-count" [class.complete]="progress.current >= progress.required">
                                    {{ progress.current }} / {{ progress.required }}
                                </span>
                            </div>
                            <div class="approval-progress-bar">
                                <div
                                    class="approval-progress-fill"
                                    [style.width.%]="(progress.current / progress.required) * 100"
                                ></div>
                            </div>
                            @if (stageApproverNames().length > 0) {
                                <div class="approval-list">
                                    @for (name of stageApproverNames(); track name) {
                                        <div class="approval-entry">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>
                                            <span class="approval-name">{{ name }}</span>
                                        </div>
                                    }
                                </div>
                            } @else if (existingApprovals().length > 0) {
                                <div class="approval-list">
                                    @for (appr of existingApprovals(); track appr.id) {
                                        <div class="approval-entry">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>
                                            <span class="approval-name">{{ appr.approvedByName || 'Reviewer' }}</span>
                                            <span class="approval-date">{{ formatDate(appr.approvedAt) }}</span>
                                        </div>
                                    }
                                </div>
                            }
                            @if (userAlreadyApproved()) {
                                <div class="already-approved-notice">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                                    You have already approved this translation
                                </div>
                            }
                        </div>
                    }

                    <!-- Save as Record Option (hidden for gate stages) -->
                    @if (!isGateStage()) {
                        <div class="option-section">
                            <label class="checkbox-label">
                                <input type="checkbox" [ngModel]="learnAsRecord()" (ngModelChange)="learnAsRecord.set($event)">
                                <span class="checkbox-custom"></span>
                                <span class="checkbox-text">
                                    <strong>Save as Record</strong>
                                    <span class="checkbox-hint">Save this translation as a record for future use</span>
                                </span>
                            </label>
                        </div>
                    }

                    <!-- Rejection Reason (shown when rejecting) -->
                    @if (showRejectReason()) {
                        <div class="reject-section">
                            <label class="section-label">Rejection Reason <span class="optional">(optional)</span></label>
                            <textarea
                                class="reason-editor"
                                [ngModel]="rejectReason()"
                                (ngModelChange)="rejectReason.set($event)"
                                rows="2"
                                placeholder="Explain why this translation is being rejected..."
                            ></textarea>
                        </div>
                    }
                </div>

                <!-- Footer -->
                <footer class="modal-footer">
                    @if (!showRejectReason()) {
                        <button class="btn btn-secondary" [disabled]="actionInProgress()" (click)="showRejectReason.set(true)">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="10"/>
                                <path d="M15 9l-6 6M9 9l6 6"/>
                            </svg>
                            Reject
                        </button>
                        @if (hasPipeline() && workflowStatus() === 'running') {
                            <button class="cancel-workflow-btn" [disabled]="actionInProgress()" (click)="onCancelWorkflow()" title="Cancel this workflow entirely">
                                Cancel Workflow
                            </button>
                        }
                        <div class="footer-spacer"></div>
                        <button class="btn btn-secondary" (click)="close.emit()">Cancel</button>
                        <button
                            class="btn btn-primary"
                            [disabled]="userAlreadyApproved() || !allDimensionsConfirmed() || actionInProgress()"
                            (click)="onApprove()"
                            [title]="actionInProgress() ? 'Processing...' : !allDimensionsConfirmed() ? 'Confirm all risk dimensions before approving' : userAlreadyApproved() ? 'You have already approved this translation' : 'Approve this translation'"
                        >
                            @if (actionInProgress()) {
                                <div class="btn-spinner"></div>
                                Processing
                            } @else if (userAlreadyApproved()) {
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M20 6L9 17l-5-5"/>
                                </svg>
                                Already Approved
                            } @else {
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M20 6L9 17l-5-5"/>
                                </svg>
                                Approve
                            }
                        </button>
                    } @else {
                        <button class="btn btn-secondary" (click)="showRejectReason.set(false)">
                            ← Back
                        </button>
                        <div class="footer-spacer"></div>
                        <button class="btn btn-danger" [disabled]="actionInProgress()" (click)="onReject()">
                            @if (actionInProgress()) {
                                <div class="btn-spinner"></div>
                                Rejecting
                            } @else {
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <circle cx="12" cy="12" r="10"/>
                                    <path d="M15 9l-6 6M9 9l6 6"/>
                                </svg>
                                Confirm Rejection
                            }
                        </button>
                    }
                </footer>
            }
        </div>
    `,
    styleUrl: './review-editor.component.css'
})
/**
 * D5: Modal editor component for reviewing a single translation.
 * Displays source/target text, allows editing the translated text,
 * and provides approve/reject actions. For pipeline translations,
 * shows insights results from prior columns and targets the actionable
 * review or gate stage in the current column.
 */
export class ReviewEditorComponent {
    // ── Inputs ──

    /** D5: The translation being reviewed (null when editor is closed). */
    readonly translation = input<Translation | null>(null);
    /** D5: Whether the editor modal is visible. */
    readonly isOpen = input<boolean>(false);
    /** D5: Pipeline column configuration (null for non-pipeline translations). */
    readonly pipelineConfig = input<readonly WorkflowColumn[] | null>(null);
    /** D5: Zero-based index of the currently active pipeline column. */
    readonly currentColumnIndex = input<number>(0);
    /** D5: Stage execution results from the workflow instance. */
    readonly stageResults = input<readonly StageResult[]>([]);
    /** D5: Current workflow status (running, completed, rejected, cancelled). */
    readonly workflowStatus = input<string | null>(null);
    /** True while an approve/reject/cancel action is in-flight — disables action buttons. */
    readonly actionInProgress = input<boolean>(false);

    // ── Outputs ──

    /** D5: Emitted when the user closes the editor modal. */
    readonly close = output<void>();
    /** D5: Emitted when the user approves — carries translation ID, stage ID, stage type, final text, and learn flag. */
    readonly approve = output<{ translationId: string; stageId?: string; stageType?: 'review' | 'insights' | 'gate'; finalText: string; learnAsRecord: boolean; acceptedSuggestions: AcceptedSuggestion[] }>();
    /** D5: Emitted when the user rejects — carries translation ID, stage ID, stage type, and rejection reason. */
    readonly reject = output<{ translationId: string; stageId?: string; stageType?: 'review' | 'insights' | 'gate'; reason: string }>();
    /** Emitted when the user cancels the workflow — carries translation ID. */
    readonly cancelWorkflow = output<{ translationId: string }>();

    private playbookService = inject(PlaybookService);
    private reviewService = inject(ReviewService);
    private workspaceService = inject(WorkspaceService);
    private toast = inject(ToastService);

    // ── Local State Signals ──

    /** D5: The edited translation text (mutable by the reviewer). */
    editedText = signal('');
    /** D5: Whether to create a translation decision from this approval. */
    learnAsRecord = signal(false);
    /** D5: Free-text rejection reason entered by the reviewer. */
    rejectReason = signal('');
    /** D5: Controls visibility of the rejection reason textarea. */
    showRejectReason = signal(false);

    /** D5: Snapshot of the original text — used to detect edits via `hasEdits`. */
    private originalText = signal('');
    /** P1: True while a re-assessment is in flight. */
    isReassessing = signal(false);
    /** Tracks which suggestions the user clicked "Apply" on — sent with approval for record learning. */
    acceptedSuggestions = signal<AcceptedSuggestion[]>([]);
    /** Discovery suggestions surfaced inline in the Insights panel. */
    discoveries = signal<DiscoverySuggestion[]>([]);
    /** True while discovery suggestions are being fetched. */
    discoveriesLoading = signal(false);

    // ── Risk Assessment State (B3) ──
    /** B3: Tracks which risk dimensions the reviewer has confirmed. */
    riskDimensionChecks = signal<Record<string, boolean>>({});

    /** B3: Extracts SegmentRisk from the translation (if present). */
    risk = computed(() => {
        const t = this.translation();
        return (t as any)?.risk as SegmentRisk | undefined;
    });

    /** B3: Shorthand for the current risk level. */
    riskLevel = computed(() => this.risk()?.riskLevel);

    /** B3: True when all risk dimensions have been confirmed (or risk is not high). */
    allDimensionsConfirmed = computed(() => {
        const r = this.risk();
        if (!r || r.riskLevel !== 'high') return true;
        const checks = this.riskDimensionChecks();
        return r.riskFactors.length > 0 && r.riskFactors.every(f => checks[f] === true);
    });

    // ── Word Alignment State ──
    /** Alignment data from LLM — words with alignment IDs for bidirectional highlighting. */
    alignmentData = signal<{ source: { text: string; pos: number; id: number }[]; target: { text: string; pos: number; id: number }[] } | null>(null);
    /** True while alignment is being fetched from backend. */
    alignmentLoading = signal(false);
    /** Set of alignment IDs currently highlighted (via hover or click). */
    highlightedAlignmentIds = signal<Set<number>>(new Set());
    /** Pinned alignment IDs (click to pin, click again to unpin). */
    private pinnedAlignmentIds = signal<Set<number>>(new Set());
    /** ColBERT confidence pairs from hybrid alignment. Maps "sourceIdx,targetIdx" to confidence. */
    private confidencePairs = signal<Map<string, number>>(new Map());
    /** Target text at last alignment — used to detect edits for re-alignment. */
    private lastAlignedTargetText = signal<string>('');
    /** Debounce timer for re-alignment after text edits. */
    private realignTimer: ReturnType<typeof setTimeout> | null = null;

    // ── Computed Properties ──

    /** D5: True when the reviewer has modified the translated text. */
    hasEdits = computed(() => this.editedText() !== this.originalText());

    /** P1: True when insights scores are stale (text was edited after assessment). */
    isScoreStale = computed(() => this.hasEdits() && this.priorInsightsResults().length > 0);

    /** Source text with discovery terms highlighted via <mark> tags. */
    highlightedSourceText = computed(() => {
        const t = this.translation();
        if (!t) return '';
        // Escape HTML entities first to prevent XSS
        let text = t.sourceText
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

        const terms = this.discoveries()
            .map(d => d.sourceTerm)
            .filter(term => term.length >= 3)
            .sort((a, b) => b.length - a.length); // longest first to avoid partial overlaps

        for (const term of terms) {
            const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            text = text.replace(
                new RegExp(`(${escaped})`, 'gi'),
                '<mark class="discovery-highlight">$1</mark>',
            );
        }
        return text;
    });

    /** P1: The stageId of the most recent completed insights stage (current or prior columns). */
    private insightsStageId = computed((): string | null => {
        const config = this.pipelineConfig();
        const colIdx = this.currentColumnIndex();
        const results = this.stageResults();
        if (!config) return null;

        // Prefer insights stage in the current column; fall back to prior columns
        for (let ci = colIdx; ci >= 0; ci--) {
            if (ci >= config.length) continue;
            const colStageIds = new Set(config[ci].stages.filter(s => s.type === 'insights').map(s => s.id));
            const hit = results.find(r =>
                colStageIds.has(r.stageId) &&
                r.stageType === 'insights' &&
                (r.status === 'passed' || r.status === 'failed')
            );
            if (hit) return hit.stageId;
        }
        return null;
    });

    /** D5: True when this translation requires more than one approval. */
    isMultiApproval = computed(() => {
        const t = this.translation();
        return t ? (t.requiredApprovals ?? 1) > 1 : false;
    });

    /** D5: Approval progress (current/required/userApproved) for multi-approval translations, or null. */
    approvalProgress = computed(() => {
        const t = this.translation();
        if (!t) return null;
        const userId = this.workspaceService.currentMember()?.userId ?? undefined;
        return this.reviewService.getApprovalProgressForTranslation(t.id, userId);
    });

    /** D5: True when the current user has already submitted an approval for the current actionable stage. */
    userAlreadyApproved = computed(() => {
        const stage = this.actionableStage();
        if (!stage) return false;
        const userId = this.workspaceService.currentMember()?.userId;
        if (!userId) return false;
        // Check approverUserIds from the stage result for this stage
        const stageResult = this.stageResults().find(r => r.stageId === stage.id);
        return stageResult?.approverUserIds?.includes(userId) ?? false;
    });

    /** D5: List of existing approval records for display in the multi-approval section. */
    existingApprovals = computed((): TranslationApproval[] => {
        const t = this.translation();
        if (!t) return [];
        return this.reviewService.getApprovalsForTranslation(t.id);
    });

    /** Names of users who have already approved the current actionable stage. */
    stageApproverNames = computed((): readonly string[] => {
        const stage = this.actionableStage();
        if (!stage) return [];
        const stageResult = this.stageResults().find(r => r.stageId === stage.id);
        return stageResult?.approverUserNames ?? [];
    });

    // ── Pipeline / Workflow Context ──

    /** D5: True when this translation has a pipeline workflow with at least one column. */
    hasPipeline = computed(() => {
        const config = this.pipelineConfig();
        return config != null && config.length > 0;
    });

    /** D5: The first pending review or gate stage in the current column, or null. */
    actionableStage = computed((): ReviewStage | null => {
        const config = this.pipelineConfig();
        const colIdx = this.currentColumnIndex();
        const results = this.stageResults();
        if (!config || colIdx >= config.length) return null;

        const col = config[colIdx];
        return col.stages.find(s =>
            (s.type === 'review' || s.type === 'gate') &&
            results.some(r => r.stageId === s.id && r.status === 'pending')
        ) ?? null;
    });

    /** D5: Display name of the actionable stage, or null if none. */
    actionableStageName = computed(() => this.actionableStage()?.name ?? null);

    /** D5: True when the actionable stage is a gate (sign-off) type. */
    isGateStage = computed(() => this.actionableStage()?.type === 'gate');

    /** F2: Latest overall score from insights (used by Override Hint). */
    latestOverallScore = computed((): number | null => {
        const results = this.priorInsightsResults();
        if (!results.length) return null;
        return results[0].overallScore ?? null;
    });

    /** D5: Insights analysis results from completed prior columns (for display above the editor). */
    priorInsightsResults = computed((): readonly InsightsStageResult[] => {
        const config = this.pipelineConfig();
        const colIdx = this.currentColumnIndex();
        const results = this.stageResults();
        if (!config || !results.length) return [];

        return results
            .filter(r => r.stageType === 'insights' && r.columnIndex < colIdx && r.status === 'passed')
            .map(r => r.result)
            .filter((r): r is InsightsStageResult => isInsightsResult(r));
    });

    /** D5: Stage names corresponding to `priorInsightsResults` — used as section headers. */
    insightsStageNames = computed((): readonly string[] => {
        const config = this.pipelineConfig();
        const colIdx = this.currentColumnIndex();
        const results = this.stageResults();
        if (!config || !results.length) return [];

        return results
            .filter(r => r.stageType === 'insights' && r.columnIndex < colIdx && r.status === 'passed')
            .map(r => {
                // Find stage name from config
                for (const col of config) {
                    const stage = col.stages.find(s => s.id === r.stageId);
                    if (stage) return stage.name;
                }
                return 'Insights';
            });
    });

    /** D5: True when any insights stage is currently running (shows loading indicator). */
    hasRunningInsights = computed(() => {
        return this.stageResults().some(r => r.stageType === 'insights' && r.status === 'running');
    });

    constructor() {
        // Reset state when translation changes using effect() instead of ngOnChanges
        effect(() => {
            const t = this.translation();
            if (t) {
                // W8: For pipeline translations, use currentTargetText (reviewer-edited version)
                // which is passed through the ReviewQueueItem — use safe property check
                const displayText = ('currentTargetText' in t && typeof t.currentTargetText === 'string')
                    ? t.currentTargetText
                    : t.targetText;
                this.editedText.set(displayText);
                this.originalText.set(displayText);
                this.learnAsRecord.set(false);
                this.rejectReason.set('');
                this.showRejectReason.set(false);
                this.discoveries.set([]);
                this.riskDimensionChecks.set({});
                this.alignmentData.set(null);
                this.highlightedAlignmentIds.set(new Set());
                this.pinnedAlignmentIds.set(new Set());
                this.fetchDiscoveries(t);
                this.fetchAlignment(t);
            }
        });
    }

    /** D5: Resolves a playbook key to its display name, falling back to the key itself. */
    getPlaybookName(key: string): string {
        const playbook = this.playbookService.getPlaybook(key);
        return playbook?.name ?? key;
    }

    /** D5: Formats a language code (e.g. 'de') into a human-readable name (e.g. 'German'). */
    formatLangName(code: string): string {
        return formatLanguageName(code);
    }

    /** D5: M6: Formats an ISO date string into a short date/time display. */
    formatDate(isoString: string): string {
        return formatShortDateTime(isoString);
    }

    /** D5: Resets the edited text back to the original (undoes all reviewer edits). */
    resetText(): void {
        this.editedText.set(this.originalText());
        this.acceptedSuggestions.set([]);
    }

    /** B3: Updates a single dimension check when the reviewer toggles a checkbox. */
    onDimensionCheck(factor: string, checked: boolean): void {
        this.riskDimensionChecks.update(prev => ({ ...prev, [factor]: checked }));
    }

    /** Apply an insights suggestion — replaces the first occurrence in editedText and tracks acceptance. */
    onApplySuggestion(event: { original: string; suggested: string; reason?: string; dimension?: string; type?: 'word' | 'sentence' }): void {
        let applied = false;
        this.editedText.update(text => {
            const idx = text.indexOf(event.original);
            if (idx === -1) return text;
            applied = true;
            return text.substring(0, idx) + event.suggested + text.substring(idx + event.original.length);
        });
        if (applied) {
            this.acceptedSuggestions.update(list => [...list, {
                original: event.original,
                suggested: event.suggested,
                reason: event.reason ?? '',
                dimension: event.dimension ?? '',
                type: event.type ?? 'word',
            }]);
        }
    }

    /** P1: Re-assess insights quality after text edits. */
    onReassess(): void {
        const t = this.translation();
        const stageId = this.insightsStageId();
        if (!t || !stageId) return;
        this.isReassessing.set(true);
        this.reviewService.reassessInsights(t.id, stageId, this.editedText()).subscribe({
            next: () => {
                // Backend accepted the re-assess request. Queue will refresh automatically
                // via reviewService. isReassessing stays true until the queue refresh
                // brings back updated stage results (handled by the effect below).
                // As a safety net, clear after the queue refresh completes:
                this.isReassessing.set(false);
            },
            error: () => {
                this.isReassessing.set(false);
            },
        });
    }

    /** D5: Approve handler — emits the approve event with translation data, stage type, reviewer settings, and accepted suggestions. */
    onApprove(): void {
        const t = this.translation();
        if (!t) return;

        const stage = this.actionableStage();
        this.approve.emit({
            translationId: t.id,
            stageId: stage?.id,
            stageType: stage?.type,
            finalText: this.editedText(),
            learnAsRecord: this.learnAsRecord(),
            acceptedSuggestions: this.acceptedSuggestions(),
        });
    }

    /** Emit cancel workflow event — the parent handles the API call. */
    onCancelWorkflow(): void {
        const t = this.translation();
        if (!t) return;
        this.cancelWorkflow.emit({ translationId: t.id });
    }

    /** D5: Reject handler — emits the reject event with translation ID, stage type, and rejection reason. */
    onReject(): void {
        const t = this.translation();
        if (!t) return;

        const stage = this.actionableStage();
        this.reject.emit({
            translationId: t.id,
            stageId: stage?.id,
            stageType: stage?.type,
            reason: this.rejectReason().trim()
        });
    }

    // ── Word Alignment ──

    /** Fetch hybrid alignment (LLM + ColBERT) from backend. */
    private fetchAlignment(t: Translation): void {
        if (!t.sourceText || !t.targetText || t.sourceText.length < 3) return;
        if (t.sourceText.length > 15000 || t.targetText.length > 15000) return;

        this.alignmentLoading.set(true);
        const wsId = this.workspaceService.workspace().id || 'default';

        fetch(`/api/v1/workspaces/${encodeURIComponent(wsId)}/translate/alignment/initial`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sourceText: t.sourceText,
                targetText: t.targetText,
                sourceLang: t.sourceLang,
                targetLang: t.targetLang,
            }),
        })
            .then(res => res.ok ? res.json() : null)
            .then(json => {
                if (json?.data?.alignment?.source && json?.data?.alignment?.target) {
                    this.alignmentData.set(json.data.alignment);
                    this.lastAlignedTargetText.set(t.targetText);

                    // Store confidence pairs from ColBERT IterMax
                    if (Array.isArray(json.data.pairs)) {
                        const map = new Map<string, number>();
                        for (const p of json.data.pairs) {
                            map.set(`${p.sourceIdx},${p.targetIdx}`, p.confidence);
                        }
                        this.confidencePairs.set(map);
                    }
                }
            })
            .catch(() => { /* alignment is optional — silent fail */ })
            .finally(() => this.alignmentLoading.set(false));
    }

    /** Get confidence class for an aligned word based on ColBERT scores. */
    getWordConfidenceClass(wordPos: number, side: 'source' | 'target'): string {
        const pairs = this.confidencePairs();
        if (pairs.size === 0) return '';

        // Find the best confidence for this word position
        let bestConfidence = 0;
        for (const [key, conf] of pairs) {
            const [sIdx, tIdx] = key.split(',').map(Number);
            const idx = side === 'source' ? sIdx : tIdx;
            if (idx === wordPos && conf > bestConfidence) {
                bestConfidence = conf;
            }
        }

        if (bestConfidence >= 0.7) return 'confidence-high';
        if (bestConfidence >= 0.3) return 'confidence-medium';
        return 'confidence-low';
    }

    /** Trigger re-alignment after target text edit (debounced 300ms). */
    private triggerRealignment(): void {
        if (this.realignTimer) clearTimeout(this.realignTimer);

        const t = this.translation();
        if (!t) return;
        const newText = this.editedText();
        const lastText = this.lastAlignedTargetText();
        if (!lastText || newText === lastText) return;

        this.realignTimer = setTimeout(() => {
            const wsId = this.workspaceService.workspace().id || 'default';
            fetch(`/api/v1/workspaces/${encodeURIComponent(wsId)}/translate/alignment/realign`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sourceText: t.sourceText,
                    newTargetText: newText,
                    sourceLang: t.sourceLang,
                    targetLang: t.targetLang,
                }),
            })
                .then(res => res.ok ? res.json() : null)
                .then(json => {
                    if (json?.data?.pairs && Array.isArray(json.data.pairs)) {
                        const map = new Map<string, number>();
                        for (const p of json.data.pairs) {
                            map.set(`${p.sourceIdx},${p.targetIdx}`, p.confidence);
                        }
                        this.confidencePairs.set(map);
                        this.lastAlignedTargetText.set(newText);
                    }
                })
                .catch(() => { /* re-alignment is optional */ });
        }, 300);
    }

    /** Handle text edit — update signal + trigger debounced re-alignment. */
    onTextEdit(newText: string): void {
        this.editedText.set(newText);
        this.triggerRealignment();
    }

    /** Highlight all words with the given alignment ID (hover). */
    highlightAlignmentId(id: number, _side: 'source' | 'target'): void {
        const pinned = this.pinnedAlignmentIds();
        if (pinned.size > 0) return; // Don't override pinned highlights on hover
        this.highlightedAlignmentIds.set(new Set([id]));
    }

    /** Toggle pin for an alignment ID (click). */
    toggleAlignmentId(id: number, _side: 'source' | 'target'): void {
        const pinned = new Set(this.pinnedAlignmentIds());
        if (pinned.has(id)) {
            pinned.delete(id);
        } else {
            pinned.add(id);
        }
        this.pinnedAlignmentIds.set(pinned);
        this.highlightedAlignmentIds.set(new Set(pinned));
    }

    /** Clear highlight on mouse leave (unless pinned). */
    clearAlignmentHighlight(): void {
        const pinned = this.pinnedAlignmentIds();
        if (pinned.size > 0) {
            this.highlightedAlignmentIds.set(new Set(pinned));
        } else {
            this.highlightedAlignmentIds.set(new Set());
        }
    }

    // ── Discovery Suggestions ──

    /** Fetch relevant record suggestions for the current translation's source text. */
    private fetchDiscoveries(t: Translation): void {
        if (!t.sourceText || t.sourceText.length < 5) return;
        this.discoveriesLoading.set(true);

        const wsId = this.workspaceService.workspace().id || 'default';
        const params = new URLSearchParams({
            sourceLang: t.sourceLang,
            targetLang: t.targetLang,
            sourceText: t.sourceText.slice(0, 500),
        });

        fetch(`/api/v1/workspaces/${encodeURIComponent(wsId)}/record-suggestions/relevant?${params}`, {
            credentials: 'include',
        })
            .then(res => res.ok ? res.json() : { data: [] })
            .then(json => this.discoveries.set(json.data ?? []))
            .catch(() => this.discoveries.set([]))
            .finally(() => this.discoveriesLoading.set(false));
    }

    /** Accept a discovery suggestion — creates a Record and removes the card. */
    acceptDiscovery(id: string): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        this.discoveries.update(list => list.filter(d => d.id !== id));

        fetch(`/api/v1/workspaces/${encodeURIComponent(wsId)}/record-suggestions/${encodeURIComponent(id)}/accept`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
        })
            .then(res => { if (res.ok) this.toast.success('Record created successfully'); })
            .catch(() => { /* silent — card already removed optimistically */ });
    }

    /** Dismiss a discovery suggestion — removes the card. */
    dismissDiscovery(id: string): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        this.discoveries.update(list => list.filter(d => d.id !== id));

        fetch(`/api/v1/workspaces/${encodeURIComponent(wsId)}/record-suggestions/${encodeURIComponent(id)}/dismiss`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
        })
            .then(res => { if (res.ok) this.toast.info('Suggestion dismissed'); })
            .catch(() => { /* silent */ });
    }
}
