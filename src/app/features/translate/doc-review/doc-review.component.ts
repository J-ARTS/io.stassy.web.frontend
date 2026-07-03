import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DocReviewService } from './doc-review.service';
import { formatLanguageName } from '../../../shared/utils/language-display';
import type { DocSegment, OverflowCheckResult, UnresolvedOverflow, OverflowSuggestion } from './doc-review.models';

@Component({
    selector: 'app-doc-review',
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        @if (reviewService.isOpen()) {
            <!-- Backdrop -->
            <div class="backdrop" (click)="reviewService.closeReview()"></div>

            <!-- Panel -->
            <div class="review-panel">
                <!-- Header -->
                <header class="panel-header">
                    <div class="header-left">
                        <h2 class="panel-title">Document Review</h2>
                        <span class="doc-name">{{ reviewService.documentName() }}</span>
                        <span class="lang-pair">
                            {{ formatLang(reviewService.sourceLanguage()) }}
                            <span class="arrow">&rarr;</span>
                            {{ formatLang(reviewService.targetLanguage()) }}
                        </span>
                    </div>
                    <div class="header-right">
                        @if (reviewService.jobStatus() === 'processing') {
                            <span class="progress-text">
                                {{ reviewService.jobStage() }} &middot; {{ reviewService.jobProgress() }}%
                            </span>
                        } @else {
                            <span class="progress-text">
                                {{ reviewService.approvedCount() }}/{{ reviewService.segments().length }} approved
                            </span>
                        }
                        <button class="btn btn-secondary" (click)="reviewService.approveAll()"
                            [disabled]="reviewService.jobStatus() === 'processing'">
                            Approve All
                        </button>
                        <button class="btn btn-primary"
                            [disabled]="!canFinalize()"
                            (click)="onFinalize()">
                            Finalize &amp; Download
                        </button>
                        <button class="btn-close" (click)="reviewService.closeReview()">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M18 6L6 18M6 6l12 12"/>
                            </svg>
                        </button>
                    </div>
                </header>

                <!-- Progress Bar (during processing) -->
                @if (reviewService.jobStatus() === 'processing') {
                    <div class="progress-section">
                        <div class="progress-bar-track">
                            <div class="progress-bar-fill" [style.width.%]="reviewService.jobProgress()"></div>
                        </div>
                        <p class="progress-label">{{ reviewService.jobStage() }}...</p>
                    </div>
                }

                <!-- Anchor Conflict Warnings -->
                @if (reviewService.hasAnchorWarnings()) {
                    <div class="warnings-section">
                        <div class="warning-banner">
                            <span class="warn-icon">&#9888;</span>
                            <strong>Layout Warnings</strong>
                        </div>
                        @for (warn of reviewService.anchorConflictWarnings(); track warn.anchorIndex) {
                            <div class="warning-item">{{ warn.message }}</div>
                        }
                    </div>
                }

                <!-- Unresolved Overflows Section -->
                @if (reviewService.hasOverflows()) {
                    <div class="overflow-section">
                        <div class="overflow-header">
                            <span class="warn-icon">&#9888;</span>
                            <strong>{{ reviewService.unresolvedOverflows().length }} overflow(s) need your decision</strong>
                        </div>
                        @for (overflow of reviewService.unresolvedOverflows(); track overflow.nodeId) {
                            <div class="overflow-card">
                                <div class="overflow-info">
                                    <span class="overflow-node">#{{ overflow.nodeId }}</span>
                                    <span class="overflow-type">{{ overflow.containerType }}</span>
                                    <span class="overflow-chars">{{ overflow.overflowChars }} chars over ({{ overflow.currentChars }}/{{ overflow.maxChars }})</span>
                                </div>
                                <div class="overflow-text">{{ overflow.currentTranslation }}</div>

                                <!-- LLM Suggestions -->
                                @if (overflow.suggestions && overflow.suggestions.length > 0) {
                                    <div class="suggestions-section">
                                        <div class="suggestions-label">Shorter alternatives:</div>
                                        @for (suggestion of overflow.suggestions; track $index) {
                                            <div class="suggestion-card"
                                                [class.recommended]="suggestion.recommended"
                                                [class.selected]="getDecision(overflow.nodeId) === 'use-suggestion' && getSelectedSuggestionIndex(overflow.nodeId) === $index"
                                                [class.doesnt-fit]="!suggestion.fits">
                                                <div class="suggestion-header">
                                                    <span class="suggestion-score" [class.high]="suggestion.qualityScore >= 80" [class.mid]="suggestion.qualityScore >= 50 && suggestion.qualityScore < 80" [class.low]="suggestion.qualityScore < 50">
                                                        {{ suggestion.qualityScore }}
                                                    </span>
                                                    @if (suggestion.recommended) {
                                                        <span class="suggestion-badge recommended-badge">Recommended</span>
                                                    }
                                                    <span class="suggestion-chars" [class.fits]="suggestion.fits" [class.overflow]="!suggestion.fits">
                                                        {{ suggestion.charCount }}/{{ overflow.maxChars }}
                                                    </span>
                                                </div>
                                                <div class="suggestion-text">{{ suggestion.text }}</div>
                                                <div class="suggestion-validation">
                                                    @if (suggestion.validation.playbookCompliant) {
                                                        <span class="validation-badge valid">Playbook</span>
                                                    } @else {
                                                        <span class="validation-badge invalid" [title]="suggestion.validation.playbookNote || ''">Playbook</span>
                                                    }
                                                    @if (suggestion.validation.recordsPreserved) {
                                                        <span class="validation-badge valid">Records</span>
                                                    } @else {
                                                        <span class="validation-badge invalid" [title]="suggestion.validation.brokenRecords.join(', ')">Records</span>
                                                    }
                                                    @if (suggestion.validation.consistent) {
                                                        <span class="validation-badge valid">Consistent</span>
                                                    } @else {
                                                        <span class="validation-badge invalid" [title]="suggestion.validation.consistencyNote || ''">Consistent</span>
                                                    }
                                                </div>
                                                <button class="btn-apply-suggestion"
                                                    (click)="reviewService.setOverflowDecision(overflow.nodeId, 'use-suggestion', $index)">
                                                    Apply
                                                </button>
                                            </div>
                                        }
                                    </div>
                                }

                                <!-- Layout options (font-reduce, tcFitText, accept) -->
                                <div class="overflow-options">
                                    @if (overflow.options.fontReduction) {
                                        <button class="btn-option"
                                            [class.selected]="getDecision(overflow.nodeId) === 'font-reduce'"
                                            (click)="reviewService.setOverflowDecision(overflow.nodeId, 'font-reduce')">
                                            {{ overflow.options.fontReduction.description }}
                                        </button>
                                    }
                                    @if (overflow.options.tcFitText) {
                                        <button class="btn-option"
                                            [class.selected]="getDecision(overflow.nodeId) === 'tcFitText'"
                                            (click)="reviewService.setOverflowDecision(overflow.nodeId, 'tcFitText')">
                                            Auto-shrink in cell
                                        </button>
                                    }
                                    <button class="btn-option"
                                        [class.selected]="getDecision(overflow.nodeId) === 'accept'"
                                        (click)="reviewService.setOverflowDecision(overflow.nodeId, 'accept')">
                                        Accept overflow
                                    </button>
                                </div>
                            </div>
                        }
                    </div>
                }

                <!-- Segment Table -->
                @if (reviewService.jobStatus() !== 'processing') {
                    <div class="segments-container">
                        <div class="segments-header">
                            <div class="col-num">#</div>
                            <div class="col-source">Source</div>
                            <div class="col-target">Translation</div>
                            <div class="col-status">Status</div>
                        </div>

                        <div class="segments-body">
                            @for (seg of reviewService.segments(); track seg.nodeId) {
                                <div class="segment-row" [class.overflow]="overflowMap().get(seg.nodeId)?.fits === false">
                                    <div class="col-num">{{ seg.nodeId }}</div>
                                    <div class="col-source">
                                        <div class="source-text">{{ seg.source }}</div>
                                    </div>
                                    <div class="col-target">
                                        <textarea
                                            class="target-input"
                                            [value]="seg.target"
                                            (input)="onTargetEdit(seg, $event)"
                                            rows="2"
                                        ></textarea>
                                        @if (overflowMap().get(seg.nodeId); as overflow) {
                                            @if (!overflow.fits) {
                                                <div class="overflow-warning" [class.severe]="overflow.overflowChars > overflow.maxChars * 0.2">
                                                    <span class="warn-icon">&#9888;</span>
                                                    <span>{{ overflow.overflowChars }} chars over limit (max {{ overflow.maxChars }})</span>
                                                    @if (overflow.layoutImpact) {
                                                        <span class="impact-hint">&middot; {{ overflow.layoutImpact.description }}</span>
                                                    }
                                                </div>
                                            }
                                        }
                                    </div>
                                    <div class="col-status">
                                        @if (seg.status === 'approved') {
                                            <span class="status-badge approved">&#10003;</span>
                                        } @else if (seg.status === 'edited') {
                                            <span class="status-badge edited">&#9998;</span>
                                        } @else {
                                            <button class="btn-approve" (click)="reviewService.approveSegment(seg.nodeId)">
                                                Approve
                                            </button>
                                        }
                                    </div>
                                </div>
                            }
                        </div>
                    </div>
                }

                <!-- Error State -->
                @if (reviewService.jobStatus() === 'error') {
                    <div class="error-section">
                        <p>Translation failed. Please try again.</p>
                    </div>
                }
            </div>
        }
    `,
    styleUrl: './doc-review.component.css',
})
export class DocReviewComponent {
    readonly reviewService = inject(DocReviewService);

    /** Map of nodeId → last overflow check result */
    readonly overflowMap = signal(new Map<number, OverflowCheckResult>());

    /** Debounce timers for overflow checks */
    private debounceTimers = new Map<number, ReturnType<typeof setTimeout>>();

    formatLang(code: string): string {
        return formatLanguageName(code);
    }

    canFinalize(): boolean {
        const status = this.reviewService.jobStatus();
        if (status === 'processing') return false;
        if (this.reviewService.hasOverflows() && !this.reviewService.allOverflowsDecided()) return false;
        return this.reviewService.allApproved();
    }

    getDecision(nodeId: number): string | undefined {
        return this.reviewService.overflowDecisions().get(nodeId);
    }

    getSelectedSuggestionIndex(nodeId: number): number | undefined {
        return this.reviewService.overflowDecisionsFull().get(nodeId)?.suggestionIndex;
    }

    onTargetEdit(seg: DocSegment, event: Event): void {
        const input = event.target as HTMLTextAreaElement;
        const newText = input.value;

        this.reviewService.updateSegmentTarget(seg.nodeId, newText);

        // Debounced overflow check (300ms)
        const existingTimer = this.debounceTimers.get(seg.nodeId);
        if (existingTimer) clearTimeout(existingTimer);

        this.debounceTimers.set(
            seg.nodeId,
            setTimeout(async () => {
                if (seg.container) {
                    const result = await this.reviewService.checkOverflow(newText, seg.container);
                    this.overflowMap.update(map => {
                        const next = new Map(map);
                        next.set(seg.nodeId, result);
                        return next;
                    });
                }
            }, 300),
        );
    }

    async onFinalize(): Promise<void> {
        try {
            // If there are overflow decisions, submit them first
            if (this.reviewService.hasOverflows()) {
                await this.reviewService.submitOverflowDecisions();
            } else {
                // No overflows — just mark as complete (skip decisions endpoint)
                this.reviewService.jobStatus.set('complete');
            }

            // Download the translated DOCX
            const blob = await this.reviewService.downloadResult();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = this.reviewService.documentName().replace(/\.docx$/i, '') +
                '_' + this.reviewService.targetLanguage() + '.docx';
            a.click();
            URL.revokeObjectURL(url);

            this.reviewService.closeReview();
        } catch (err) {
            console.error('[DocReview] Finalize failed:', err);
        }
    }
}
