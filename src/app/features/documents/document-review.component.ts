// ============================================================================
// DOCUMENT REVIEW — Full segment review with editing, SQF, overflow, approve
// ============================================================================

import { Component, inject, input, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DocumentService } from './document.service';
import { STATUS_CONFIG, type OverflowDecision } from './document.models';

@Component({
    selector: 'app-document-review',
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        @if (docService.selectedDocument(); as doc) {
            <div class="review-container">
                <!-- Header -->
                <header class="review-header">
                    <div class="header-left">
                        <button class="btn-back" (click)="onBack()">&larr;</button>
                        <div>
                            <h2>{{ doc.originalFilename }}</h2>
                            <span class="meta">
                                {{ doc.sourceLanguage }} &rarr; {{ doc.targetLanguage }}
                                &middot; {{ doc.totalSegments }} segments
                                &middot;
                                <span class="status-badge"
                                    [style.color]="getStatusConfig(doc.status).color"
                                    [style.background]="getStatusConfig(doc.status).bgColor">
                                    {{ getStatusConfig(doc.status).label }}
                                </span>
                            </span>
                        </div>
                    </div>
                    <div class="header-right">
                        @if (doc.sqfScore !== null) {
                            <span class="sqf-badge" [class.good]="doc.sqfScore >= 80">
                                SQF {{ doc.sqfScore }}
                            </span>
                        }
                        <span class="progress-text">
                            {{ docService.approvedCount() }}/{{ docService.totalSegments() }} approved
                        </span>
                        @if (doc.status === 'translated' || doc.status === 'in_review') {
                            <button class="btn btn-secondary" (click)="onApproveAll()">Approve All</button>
                            <button class="btn btn-primary"
                                [disabled]="isApproving()"
                                (click)="onFinalApprove()">
                                @if (isApproving()) { Approving... } @else { Approve &amp; Download }
                            </button>
                        }
                        @if (doc.status === 'approved') {
                            <button class="btn btn-primary" (click)="onDownload()">Download</button>
                        }
                    </div>
                </header>

                <!-- Anchor Warnings -->
                @if (doc.anchorConflictWarnings && doc.anchorConflictWarnings.length > 0) {
                    <div class="warning-banner">
                        <strong>&#9888; Layout Warnings:</strong>
                        @for (w of doc.anchorConflictWarnings; track w.anchorIndex) {
                            <span class="warning-text">{{ w.message }}</span>
                        }
                    </div>
                }

                <!-- Overflow Decisions -->
                @if (doc.unresolvedOverflows && doc.unresolvedOverflows.length > 0) {
                    <div class="overflow-banner">
                        <strong>&#9888; {{ doc.unresolvedOverflows.length }} overflow(s) need decisions:</strong>
                        @for (of of doc.unresolvedOverflows; track of.nodeId) {
                            <div class="overflow-item">
                                <span>#{{ of.nodeId }} — {{ of.overflowChars }} chars over ({{ of.currentChars }}/{{ of.maxChars }})</span>
                                <div class="overflow-btns">
                                    @if (of.options.fontReduction) {
                                        <button class="btn-option"
                                            [class.selected]="getOverflowDecision(of.nodeId) === 'font-reduce'"
                                            (click)="setOverflowDecision(of.nodeId, 'font-reduce')">
                                            {{ of.options.fontReduction.description }}
                                        </button>
                                    }
                                    @if (of.options.tcFitText) {
                                        <button class="btn-option"
                                            [class.selected]="getOverflowDecision(of.nodeId) === 'tcFitText'"
                                            (click)="setOverflowDecision(of.nodeId, 'tcFitText')">
                                            Auto-shrink
                                        </button>
                                    }
                                    <button class="btn-option"
                                        [class.selected]="getOverflowDecision(of.nodeId) === 'accept'"
                                        (click)="setOverflowDecision(of.nodeId, 'accept')">
                                        Accept
                                    </button>
                                </div>
                            </div>
                        }
                    </div>
                }

                <!-- Segment Table -->
                <div class="segments-table">
                    <div class="table-header">
                        <div class="col-id">#</div>
                        <div class="col-source">Source</div>
                        <div class="col-target">Translation</div>
                        <div class="col-status">Status</div>
                    </div>
                    <div class="table-body">
                        @for (seg of docService.segments(); track seg.nodeId) {
                            <div class="segment-row" [class.edited]="seg.status === 'edited'" [class.approved]="seg.status === 'approved'">
                                <div class="col-id">{{ seg.nodeId }}</div>
                                <div class="col-source">{{ seg.sourceText }}</div>
                                <div class="col-target">
                                    @if (doc.status === 'approved' || doc.status === 'archived') {
                                        <span>{{ seg.targetText }}</span>
                                    } @else {
                                        <textarea class="edit-input"
                                            [value]="seg.targetText"
                                            (blur)="onEditSegment(seg.nodeId, $event)"
                                            rows="2"></textarea>
                                    }
                                    @if (inconsistencyMap().get(seg.nodeId); as incons) {
                                        <div class="inconsistency-warn">
                                            &#9888; Inconsistent with segments: {{ formatNodeIds(incons) }}
                                        </div>
                                    }
                                </div>
                                <div class="col-status">
                                    @if (seg.status === 'approved') {
                                        <span class="badge-approved">&#10003;</span>
                                    } @else if (seg.status === 'edited') {
                                        <span class="badge-edited">&#9998;</span>
                                    } @else {
                                        <span class="badge-pending">&middot;</span>
                                    }
                                </div>
                            </div>
                        }
                    </div>
                </div>
            </div>
        }
    `,
    styles: [`
        .review-container { max-width: 1200px; margin: 0 auto; padding: 24px; }
        .review-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
        .header-left { display: flex; align-items: center; gap: 12px; }
        .header-left h2 { font-size: 18px; font-weight: 600; margin: 0; }
        .meta { font-size: 12px; color: var(--warm-500, #8a7b6b); }
        .btn-back { background: none; border: none; font-size: 20px; cursor: pointer; color: var(--warm-500); }
        .header-right { display: flex; align-items: center; gap: 8px; }
        .status-badge { padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 500; }
        .sqf-badge { padding: 4px 10px; border-radius: 6px; font-size: 13px; font-weight: 700; background: #f3f4f6; }
        .sqf-badge.good { background: #d1fae5; color: #059669; }
        .progress-text { font-size: 13px; color: var(--warm-500); }
        .btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; min-height: 2.75rem;
    padding: 0 1rem; border-radius: 9999px; font-size: var(--doc-control-font, var(--record-control-font)); font-weight: 700; cursor: pointer; border: none; transition: all var(--duration-fast); }
        .btn-primary {
            background: linear-gradient(135deg, var(--copper, #B87333), var(--copper-500, #9A5F27));
            color: #fff;
            box-shadow: 0 12px 28px -18px rgba(154, 95, 39, 0.8);
            font-weight: 800;
        }
        .btn-primary:hover:not(:disabled) { box-shadow: 0 16px 32px -18px rgba(154, 95, 39, 0.9); }
        .btn-primary:disabled { opacity: 0.4; cursor: not-allowed; }
        .btn-secondary { background: rgba(255, 255, 255, 0.72); color: #6b7078; border: 1px solid var(--glass-surface-border); box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset; }
        .warning-banner { padding: 10px 16px; background: #fef3cd; color: #856404; border-radius: 6px; margin-bottom: 12px; font-size: 12px; }
        .warning-text { display: block; margin-top: 2px; }
        .overflow-banner { padding: 10px 16px; background: #fff5f5; color: #721c24; border-radius: 6px; margin-bottom: 12px; font-size: 12px; }
        .overflow-item { display: flex; justify-content: space-between; align-items: center; margin-top: 6px; }
        .overflow-btns { display: flex; gap: 4px; }
        .btn-option { padding: 3px 8px; font-size: 11px; border-radius: 4px; border: 1px solid var(--warm-200); background: white; cursor: pointer; }
        .btn-option.selected { background: var(--copper, #B87333); color: white; border-color: var(--copper); }
        .segments-table { border: 1px solid var(--warm-200, #e8e0d8); border-radius: 8px; overflow: hidden; }
        .table-header {
            display: grid; grid-template-columns: 50px 1fr 1fr 60px; gap: 8px;
            padding: 8px 16px; background: var(--warm-50, #faf8f5);
            font-size: 11px; font-weight: 600; color: var(--warm-500); text-transform: uppercase;
        }
        .table-body { max-height: 60vh; overflow-y: auto; }
        .segment-row {
            display: grid; grid-template-columns: 50px 1fr 1fr 60px; gap: 8px;
            padding: 10px 16px; border-bottom: 1px solid var(--warm-100, #f5f0eb);
            font-size: 13px; align-items: start;
        }
        .segment-row.edited { background: #eff6ff; }
        .segment-row.approved { background: #f0fdf4; }
        .col-id { color: var(--warm-400); font-size: 11px; }
        .col-source { color: var(--charcoal); line-height: 1.5; word-break: break-word; }
        .edit-input {
            width: 100%; padding: 4px 6px; border: 1px solid var(--warm-200); border-radius: 4px;
            font-family: inherit; font-size: 13px; line-height: 1.5; resize: vertical;
        }
        .edit-input:focus { outline: none; border-color: var(--copper); }
        .inconsistency-warn { font-size: 11px; color: #d97706; margin-top: 4px; }
        .badge-approved { color: #059669; font-size: 16px; }
        .badge-edited { color: #2563eb; font-size: 14px; }
        .badge-pending { color: var(--warm-300); font-size: 20px; }
    `],
})
export class DocumentReviewComponent {
    readonly docService = inject(DocumentService);
    readonly isApproving = signal(false);
    readonly overflowDecisions = signal<Map<number, OverflowDecision['action']>>(new Map());
    readonly inconsistencyMap = signal<Map<number, number[]>>(new Map());

    getStatusConfig(status: string) {
        return STATUS_CONFIG[status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.uploaded;
    }

    getOverflowDecision(nodeId: number): string | undefined {
        return this.overflowDecisions().get(nodeId);
    }

    setOverflowDecision(nodeId: number, action: OverflowDecision['action']): void {
        this.overflowDecisions.update(map => {
            const updated = new Map(map);
            updated.set(nodeId, action);
            return updated;
        });
    }

    formatNodeIds(ids: number[]): string {
        return ids.map(id => `#${id}`).join(', ');
    }

    async onEditSegment(nodeId: number, event: Event): Promise<void> {
        const textarea = event.target as HTMLTextAreaElement;
        const doc = this.docService.selectedDocument();
        if (!doc) return;

        const seg = this.docService.segments().find(s => s.nodeId === nodeId);
        if (!seg || seg.targetText === textarea.value) return;

        const result = await this.docService.editSegment(doc.id, nodeId, textarea.value);

        // Show inconsistency warnings
        if (result.inconsistencies && result.inconsistencies.length > 0) {
            this.inconsistencyMap.update(map => {
                const updated = new Map(map);
                updated.set(nodeId, result.inconsistencies!.map(i => i.nodeId));
                return updated;
            });
        } else {
            this.inconsistencyMap.update(map => {
                const updated = new Map(map);
                updated.delete(nodeId);
                return updated;
            });
        }
    }

    async onApproveAll(): Promise<void> {
        const doc = this.docService.selectedDocument();
        if (!doc) return;
        await this.docService.approveAllSegments(doc.id);
    }

    async onFinalApprove(): Promise<void> {
        const doc = this.docService.selectedDocument();
        if (!doc) return;

        this.isApproving.set(true);
        try {
            const decisions: OverflowDecision[] = [];
            this.overflowDecisions().forEach((action, nodeId) => {
                decisions.push({ nodeId, action });
            });

            await this.docService.approveDocument(doc.id, decisions);
            await this.onDownload();
        } catch (err) {
            console.error('[Review] Approval failed:', err);
        } finally {
            this.isApproving.set(false);
        }
    }

    async onDownload(): Promise<void> {
        const doc = this.docService.selectedDocument();
        if (!doc) return;
        const name = doc.originalFilename.replace(/\.\w+$/, '') + `_${doc.targetLanguage}.docx`;
        await this.docService.downloadTranslated(doc.id, name);
    }

    onBack(): void {
        this.docService.selectedDocument.set(null);
        this.docService.segments.set([]);
    }
}
