import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';
import type { WorkflowColumn, ReviewStage } from '../../playbooks/playbook.models';
import type { StageResult, StageResultStatus } from '../workflow-runtime.models';

/**
 * Horizontal pipeline progress indicator.
 * Shows columns as dots connected by lines, with stage type icons and status colors.
 *
 * Compact mode (for queue table rows): dots + lines only, ~120px wide.
 * Full mode (for review editor header): dots + stage names + type badges, ~400px wide.
 */
@Component({
    selector: 'app-workflow-progress',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="progress-bar" [class.compact]="compact()">
            @for (col of columns(); track col.id; let i = $index; let last = $last) {
                <div class="column-group" [class.compact]="compact()">
                    <!-- Column dot -->
                    <div class="column-dot"
                         [class.completed]="columnStatus(i) === 'completed'"
                         [class.active]="columnStatus(i) === 'active'"
                         [class.running]="columnStatus(i) === 'running'"
                         [class.future]="columnStatus(i) === 'future'"
                         [class.failed]="columnStatus(i) === 'failed'"
                         [attr.title]="columnTooltip(i)">
                        @switch (columnStatus(i)) {
                            @case ('completed') { <span class="dot-icon">&#10003;</span> }
                            @case ('failed') { <span class="dot-icon">&#10005;</span> }
                            @case ('running') { <span class="dot-icon pulse">&#9679;</span> }
                            @case ('active') { <span class="dot-icon">&#9679;</span> }
                            @default { <span class="dot-icon">&#9675;</span> }
                        }
                    </div>

                    <!-- Stage labels (full mode only) -->
                    @if (!compact()) {
                        <div class="stage-labels">
                            @for (stage of col.stages; track stage.id) {
                                <div class="stage-label">
                                    <span class="stage-type-icon" [class]="'icon-' + stage.type">
                                        {{ stageIcon(stage.type) }}
                                    </span>
                                    <span class="stage-name">{{ stage.name }}</span>
                                    @if (getStageStatus(stage.id); as status) {
                                        <span class="stage-status-badge" [class]="'status-' + status">
                                            {{ statusLabel(status) }}
                                        </span>
                                    }
                                </div>
                            }
                        </div>
                    }
                </div>

                <!-- Connector line -->
                @if (!last) {
                    <div class="connector"
                         [class.completed]="i < currentColumnIndex()"
                         [class.compact]="compact()">
                    </div>
                }
            }
        </div>
    `,
    styles: [`
        :host { display: inline-flex; }

        .progress-bar {
            display: flex;
            align-items: flex-start;
            gap: 0;
        }
        .progress-bar.compact {
            align-items: center;
        }

        .column-group {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 4px;
        }
        .column-group.compact {
            gap: 0;
        }

        .column-dot {
            width: 24px;
            height: 24px;
            border-radius: 50%;
            border: 2px solid #ccc;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 11px;
            transition: all 0.2s ease;
            flex-shrink: 0;
        }
        .compact .column-dot {
            width: 18px;
            height: 18px;
            font-size: 9px;
        }
        .column-dot.completed {
            background: var(--copper, #b87333);
            border-color: var(--copper, #b87333);
            color: white;
        }
        .column-dot.active,
        .column-dot.running {
            border-color: var(--copper, #b87333);
            color: var(--copper, #b87333);
        }
        .column-dot.running .pulse {
            animation: dotPulse 1.5s ease-in-out infinite;
        }
        .column-dot.future {
            border-color: #d1d5db;
            color: #d1d5db;
        }
        .column-dot.failed {
            border-color: var(--status-error, #ef4444);
            background: var(--status-error, #ef4444);
            color: white;
        }

        .dot-icon {
            line-height: 1;
        }

        .connector {
            width: 24px;
            height: 2px;
            background: #d1d5db;
            align-self: center;
            margin-top: 10px;
            flex-shrink: 0;
        }
        .connector.compact {
            width: 16px;
            margin-top: 0;
        }
        .connector.completed {
            background: var(--copper, #b87333);
        }

        .stage-labels {
            display: flex;
            flex-direction: column;
            gap: 2px;
            max-width: 140px;
        }

        .stage-label {
            display: flex;
            align-items: center;
            gap: 4px;
            font-size: 11px;
            color: #6b7280;
            white-space: nowrap;
        }

        .stage-type-icon {
            font-size: 10px;
            flex-shrink: 0;
        }
        .stage-type-icon.icon-insights { color: #0369a1; }
        .stage-type-icon.icon-review { color: #6d28d9; }
        .stage-type-icon.icon-gate { color: #b45309; }

        .stage-name {
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 90px;
        }

        .stage-status-badge {
            font-size: 9px;
            padding: 0 4px;
            border-radius: 3px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.3px;
        }
        .stage-status-badge.status-pending { background: #f3f4f6; color: #6b7280; }
        .stage-status-badge.status-running { background: #dbeafe; color: #1d4ed8; }
        .stage-status-badge.status-passed { background: #dcfce7; color: #166534; }
        .stage-status-badge.status-failed { background: #fecaca; color: #991b1b; }
        .stage-status-badge.status-skipped { background: #f3f4f6; color: #9ca3af; }

        @keyframes dotPulse {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.4; }
        }
    `],
})
/**
 * D9: Pipeline progress visualisation component.
 * Renders columns as step indicators, each containing one or more stages.
 * Colour-codes columns by status: completed (green), active (blue), running (pulse),
 * failed (red), future (grey). Used in the review queue table and editor modal.
 */
export class WorkflowProgressComponent {
    /** D9: Pipeline column configuration (from workflow instance snapshot). */
    pipelineConfig = input.required<readonly WorkflowColumn[]>();
    /** D9: Zero-based index of the currently active column. */
    currentColumnIndex = input<number>(0);
    /** D9: Stage execution results from all columns (for status lookups). */
    stageResults = input<readonly StageResult[]>([]);
    /** D9: When true, renders a compact layout suitable for table rows. */
    compact = input<boolean>(false);

    /** D9: Derived columns array (convenience alias for template access). */
    readonly columns = computed(() => this.pipelineConfig());

    /** D9: Pre-computed map of stageId → status for O(1) lookups in status computation. */
    private stageStatusMap = computed(() => {
        const map = new Map<string, StageResultStatus>();
        for (const sr of this.stageResults()) {
            map.set(sr.stageId, sr.status);
        }
        return map;
    });

    /**
     * D9: Determine the visual status of a pipeline column.
     * - 'completed' — all stages passed, column is in the past
     * - 'active' — current column, no failures or running stages
     * - 'running' — current column has at least one stage in 'running' state (e.g. insights)
     * - 'future' — column hasn't been reached yet
     * - 'failed' — at least one stage in this column failed
     */
    columnStatus(index: number): 'completed' | 'active' | 'running' | 'future' | 'failed' {
        const current = this.currentColumnIndex();
        if (index < current) {
            // Check if any stage in this completed column failed
            const cols = this.columns();
            if (index < cols.length) {
                const col = cols[index];
                const hasFailed = col.stages.some(s => this.stageStatusMap().get(s.id) === 'failed');
                if (hasFailed) return 'failed';
            }
            return 'completed';
        }
        if (index === current) {
            // Check for failures or running stages in current column
            const cols = this.columns();
            if (index < cols.length) {
                const col = cols[index];
                const hasFailed = col.stages.some(s => this.stageStatusMap().get(s.id) === 'failed');
                if (hasFailed) return 'failed';
                const hasRunning = col.stages.some(s => this.stageStatusMap().get(s.id) === 'running');
                if (hasRunning) return 'running';
            }
            return 'active';
        }
        return 'future';
    }

    /** D9: Builds a tooltip string for a column (e.g. 'Column 1: Review, Insights (active)'). */
    columnTooltip(index: number): string {
        const cols = this.columns();
        if (index >= cols.length) return '';
        const col = cols[index];
        const stageNames = col.stages.map(s => s.name).join(', ');
        const status = this.columnStatus(index);
        return `Column ${index + 1}: ${stageNames} (${status})`;
    }

    /** D9: Get the current status of a specific stage by its ID (from stage results). */
    getStageStatus(stageId: string): StageResultStatus | null {
        return this.stageStatusMap().get(stageId) ?? null;
    }

    /** D9: Maps a stage type to its unicode icon (🔍 insights, 👁 review, 🔒 gate). */
    stageIcon(type: string): string {
        switch (type) {
            case 'insights': return '\u{1F50D}';
            case 'review': return '\u{1F441}';
            case 'gate': return '\u{1F512}';
            default: return '\u{2B24}';
        }
    }

    /** D9: Maps a stage result status enum to a user-facing label string. */
    statusLabel(status: StageResultStatus): string {
        switch (status) {
            case 'pending': return 'Pending';
            case 'running': return 'Running';
            case 'passed': return 'Passed';
            case 'failed': return 'Failed';
            case 'skipped': return 'Skipped';
            default: return status;
        }
    }
}
