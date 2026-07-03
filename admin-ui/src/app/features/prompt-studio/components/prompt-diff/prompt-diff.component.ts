// ============================================================================
// PROMPT DIFF — Line-based diff viewer for version comparison
// ============================================================================
// Presentational component that renders a side-by-side diff between two text
// versions. Uses the LCS-based diff algorithm from text-diff.util.ts.

import { Component, input, computed } from '@angular/core';
import { computeDiff } from '../../utils/text-diff.util';

@Component({
    selector: 'app-prompt-diff',
    standalone: true,
    template: `
        <div class="pd-container">
            <!-- Header labels -->
            <div class="pd-header">
                <span class="pd-label pd-label-old">{{ oldLabel() }}</span>
                <span class="pd-arrow">&rarr;</span>
                <span class="pd-label pd-label-new">{{ newLabel() }}</span>
            </div>

            <!-- Diff lines -->
            <div class="pd-lines">
                @for (line of diffLines(); track $index) {
                    <div
                        class="pd-line"
                        [class.pd-line-added]="line.type === 'added'"
                        [class.pd-line-removed]="line.type === 'removed'"
                        [class.pd-line-unchanged]="line.type === 'unchanged'">
                        <span class="pd-line-marker">
                            @switch (line.type) {
                                @case ('added') { + }
                                @case ('removed') { - }
                                @case ('unchanged') { &nbsp; }
                            }
                        </span>
                        <span class="pd-line-number">
                            @if (line.lineNumber.old) { {{ line.lineNumber.old }} }
                            @if (line.lineNumber.old && line.lineNumber.new) { / }
                            @if (line.lineNumber.new && !line.lineNumber.old) { {{ line.lineNumber.new }} }
                        </span>
                        <span class="pd-line-content">{{ line.content || '\u00A0' }}</span>
                    </div>
                }
                @if (diffLines().length === 0) {
                    <div class="pd-empty">No differences found</div>
                }
            </div>

            <!-- Stats -->
            <div class="pd-stats">
                <span class="pd-stat pd-stat-added">+{{ addedCount() }}</span>
                <span class="pd-stat pd-stat-removed">-{{ removedCount() }}</span>
                <span class="pd-stat">{{ unchangedCount() }} unchanged</span>
            </div>
        </div>
    `,
    styles: [`
        .pd-container {
            border: 1px solid var(--border-subtle);
            border-radius: 10px;
            overflow: hidden;
            font-family: var(--font-mono, 'SF Mono', 'Fira Code', monospace);
            font-size: 0.75rem;
        }

        /* ── Header ─────────────────────────────────── */

        .pd-header {
            display: flex;
            align-items: center;
            gap: 0.625rem;
            padding: 0.5rem 0.75rem;
            background: var(--warm-50);
            border-bottom: 1px solid var(--border-subtle);
        }

        .pd-label {
            font-size: 0.625rem;
            font-weight: 600;
            padding: 0.0625rem 0.5rem;
            border-radius: 4px;
        }

        .pd-label-old {
            background: rgba(239, 68, 68, 0.1);
            color: #EF4444;
        }

        .pd-label-new {
            background: rgba(16, 185, 129, 0.1);
            color: #10B981;
        }

        .pd-arrow {
            color: var(--warm-300);
            font-size: 0.6875rem;
        }

        /* ── Lines ──────────────────────────────────── */

        .pd-lines {
            max-height: 400px;
            overflow-y: auto;
        }

        .pd-line {
            display: flex;
            align-items: flex-start;
            padding: 0.125rem 0.75rem;
            line-height: 1.5;
            border-left: 3px solid transparent;
        }

        .pd-line-added {
            background: rgba(16, 185, 129, 0.06);
            border-left-color: #10B981;
        }

        .pd-line-removed {
            background: rgba(239, 68, 68, 0.06);
            border-left-color: #EF4444;
        }

        .pd-line-unchanged {
            border-left-color: transparent;
        }

        .pd-line-marker {
            flex-shrink: 0;
            width: 1rem;
            color: var(--warm-400);
            font-weight: 600;
            user-select: none;
        }

        .pd-line-added .pd-line-marker { color: #10B981; }
        .pd-line-removed .pd-line-marker { color: #EF4444; }

        .pd-line-number {
            flex-shrink: 0;
            width: 3rem;
            color: var(--warm-300);
            text-align: right;
            padding-right: 0.5rem;
            user-select: none;
        }

        .pd-line-content {
            flex: 1;
            white-space: pre-wrap;
            word-break: break-word;
        }

        .pd-empty {
            text-align: center;
            padding: 2rem;
            color: var(--muted);
            font-family: var(--font-ui, sans-serif);
        }

        /* ── Stats ──────────────────────────────────── */

        .pd-stats {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            padding: 0.375rem 0.75rem;
            background: var(--warm-50);
            border-top: 1px solid var(--border-subtle);
            font-family: var(--font-ui, sans-serif);
            font-size: 0.625rem;
            color: var(--warm-400);
        }

        .pd-stat { font-weight: 500; }
        .pd-stat-added { color: #10B981; }
        .pd-stat-removed { color: #EF4444; }
    `],
})
export class PromptDiffComponent {
    oldText = input.required<string>();
    newText = input.required<string>();
    oldLabel = input('Previous');
    newLabel = input('Current');

    diffLines = computed(() => computeDiff(this.oldText(), this.newText()));

    addedCount = computed(() => this.diffLines().filter(l => l.type === 'added').length);
    removedCount = computed(() => this.diffLines().filter(l => l.type === 'removed').length);
    unchangedCount = computed(() => this.diffLines().filter(l => l.type === 'unchanged').length);
}
