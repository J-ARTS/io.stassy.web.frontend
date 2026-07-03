/**
 * WorkflowBuilderComponent — Interactive review pipeline builder.
 *
 * Features:
 * - Inline "+" buttons to add stages (Review, Insights, Gate) via integrated dropdown
 * - Column-based pipeline with parallel branch support
 * - Reviewer badge chips on stage cards (avatar + name + remove)
 * - Reviewer picker dropdown with search for assigning/unassigning reviewers
 * - Inline editable stage names directly on cards
 * - SVG fork/merge arrows for parallel branches
 *
 * Self-contained cards — no config panel. All editing happens inline.
 * No CDK DragDrop — all interactions via click-based dropdowns.
 * SSR-safe: pipeline UI wrapped in isBrowser guard.
 */

import {
    Component,
    ChangeDetectionStrategy,
    inject,
    computed,
    signal,
    PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser, CommonModule } from '@angular/common';
import {
    ReviewStage,
    ReviewStageType,
    WorkflowColumn,
    PlaybookTeamMember,
    InsightCheckType,
    InsightsStageConfig,
    INSIGHT_CHECK_TYPES,
    DEFAULT_INSIGHTS_CONFIG,
} from '../../../playbook.models';
import { PlaybookFormStateService } from '../../../playbook-form-state.service';
import { getAvatarGradient } from '../../../../../shared/utils/avatar.utils';
import { GroupsService } from '../../../../workspace/groups.service';
import type { WorkspaceGroup } from '../../../../../shared/models/group.models';
import { type GroupPermission, PERMISSION_OPTIONS } from '../../../../../shared/models/group.models';

/** Node types available in the palette */
interface PaletteNode {
    type: ReviewStageType;
    label: string;
    icon: string;       // SVG path
    description: string;
}

@Component({
    selector: 'app-workflow-builder',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule],
    templateUrl: './workflow-builder.component.html',
    styleUrl: './workflow-builder.component.css',
})
export class WorkflowBuilderComponent {
    readonly state = inject(PlaybookFormStateService);
    private platformId = inject(PLATFORM_ID);
    private groupsService = inject(GroupsService);

    /** SSR guard — only render interactive pipeline UI in browser */
    readonly isBrowser = isPlatformBrowser(this.platformId);

    // ============================================================
    // Node Palette
    // ============================================================

    readonly paletteNodes: PaletteNode[] = [
        {
            type: 'review',
            label: 'Linguistic Review',
            icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
            description: 'Human reviewer checks meaning, tone & terminology',
        },
        {
            type: 'insights',
            label: 'Stassy Analysis',
            icon: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z',
            description: 'Stassy analyzes your translations automatically',
        },
        {
            type: 'gate',
            label: 'Sign-off Gate',
            icon: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
            description: 'Final approve or reject before publishing',
        },
    ];

    /** Available insight check types for Insights stage configuration */
    readonly insightCheckTypes = INSIGHT_CHECK_TYPES;

    // ============================================================
    // Add Menu State (popover for inline "+" buttons)
    // ============================================================

    readonly addMenuOpen = signal(false);
    readonly addMenuInsertIndex = signal<number>(0);

    /** Add menu mode: 'between' for sequential, 'parallel' for branching */
    readonly addMenuMode = signal<'between' | 'parallel'>('between');
    readonly addMenuColumnId = signal<string | null>(null);

    // ============================================================
    // Reviewer Picker State (popover on stage cards)
    // ============================================================

    readonly reviewerPickerOpen = signal(false);
    readonly reviewerPickerStageId = signal<string | null>(null);
    readonly reviewerSearchQuery = signal('');

    /** Group picker — 'members' tab or 'groups' tab in the reviewer picker */
    readonly pickerTab = signal<'members' | 'groups'>('members');

    // ============================================================
    // Inline Group Creation State
    // ============================================================

    readonly inlineCreateMode = signal(false);
    readonly inlineGroupName = signal('');
    readonly inlineGroupPermissions = signal<GroupPermission[]>([]);
    readonly inlineGroupColor = signal('#2563EB');
    readonly inlineCreating = signal(false);

    readonly colorOptions = ['#2563EB', '#B87333', '#059669', '#7C3AED', '#DC2626', '#D97706', '#0891B2', '#4F46E5'];

    /** Permission options relevant for the current stage type */
    readonly permissionOptionsForStage = computed(() => {
        const stageId = this.reviewerPickerStageId();
        const stage = stageId ? this.findStage(stageId) : null;
        const requiredPerm = stage?.type === 'gate' ? 'translation.gate' : 'translation.review';
        // Show the required permission first, then others
        return PERMISSION_OPTIONS.filter(p =>
            p.value === requiredPerm || p.value === 'translation.review' || p.value === 'translation.gate',
        );
    });

    // ============================================================
    // Computed
    // ============================================================

    /** Team members with canReview enabled */
    readonly availableReviewers = computed(() =>
        this.state.teamMembers().filter(m => m.canReview)
    );

    /** Columns for the pipeline */
    readonly columns = this.state.workflowColumns;

    /** Whether the pipeline has any columns */
    readonly hasColumns = computed(() => this.columns().length > 0);

    /** Reviewers filtered by search query (for picker dropdown) */
    readonly filteredPickerReviewers = computed(() => {
        const query = this.reviewerSearchQuery().toLowerCase().trim();
        const reviewers = this.availableReviewers();
        if (!query) return reviewers;
        return reviewers.filter(r => r.memberName.toLowerCase().includes(query));
    });

    /** Workspace groups available for assignment (loaded from GroupsService) */
    readonly availableGroups = this.groupsService.groups;

    /** Groups filtered by search query AND by required permission for the picker's target stage. */
    readonly filteredPickerGroups = computed(() => {
        const query = this.reviewerSearchQuery().toLowerCase().trim();
        const stageId = this.reviewerPickerStageId();
        const stage = stageId ? this.findStage(stageId) : null;
        const requiredPerm = stage?.type === 'gate' ? 'translation.gate' : 'translation.review';

        let groups = this.availableGroups().filter(g =>
            g.permissions.includes(requiredPerm as any),
        );
        if (query) {
            groups = groups.filter(g => g.name.toLowerCase().includes(query));
        }
        return groups;
    });

    // ============================================================
    // Stage Type Helpers
    // ============================================================

    getStageTypeIcon(type: ReviewStageType): string {
        return this.paletteNodes.find(n => n.type === type)?.icon ?? '';
    }

    getStageTypeLabel(type: ReviewStageType): string {
        return this.paletteNodes.find(n => n.type === type)?.label ?? type;
    }

    getStageTypeColor(type: ReviewStageType): string {
        switch (type) {
            case 'review': return 'var(--copper)';
            case 'insights': return '#6366f1';
            case 'gate': return '#16a34a';
        }
    }

    /** Contextual subtitle hint shown on stage cards */
    getStageTypeHint(type: ReviewStageType): string {
        switch (type) {
            case 'review': return 'Checks meaning, tone & terminology';
            case 'insights': return 'Stassy analyzes translations';
            case 'gate': return 'Final approve or reject';
        }
    }

    // ============================================================
    // Insight Check Type Helpers
    // ============================================================

    /** Check if an insight check type is enabled for a stage */
    isInsightCheckEnabled(stage: ReviewStage, checkType: InsightCheckType): boolean {
        return stage.insightsConfig?.checkTypes.includes(checkType) ?? false;
    }

    /** Toggle an insight check type for a stage */
    toggleInsightCheck(stageId: string, checkType: InsightCheckType): void {
        this.updateStageField(stageId, s => {
            const config = s.insightsConfig ?? { ...DEFAULT_INSIGHTS_CONFIG };
            const types = [...config.checkTypes];
            const idx = types.indexOf(checkType);
            if (idx >= 0) {
                // Don't allow removing the last check type
                if (types.length <= 1) return s;
                types.splice(idx, 1);
            } else {
                types.push(checkType);
            }
            return { ...s, insightsConfig: { ...config, checkTypes: types } };
        });
    }

    // ============================================================
    // Avatar Helpers
    // ============================================================

    getReviewerName(reviewerId: string): string {
        return this.state.teamMembers().find(m => m.memberId === reviewerId)?.memberName ?? 'Unknown';
    }

    getReviewerInitials(reviewerId: string): string {
        return this.state.teamMembers().find(m => m.memberId === reviewerId)?.memberInitials ?? '??';
    }

    getReviewerAvatarGradient(reviewerId: string): string {
        const name = this.getReviewerName(reviewerId);
        return getAvatarGradient(name);
    }

    getMemberAvatarGradient(member: PlaybookTeamMember): string {
        return getAvatarGradient(member.memberName);
    }

    // ============================================================
    // Column/Stage IDs
    // ============================================================

    private generateColumnId(): string {
        return 'col-' + crypto.randomUUID().slice(0, 8);
    }

    private generateStageId(): string {
        return 'stage-' + crypto.randomUUID().slice(0, 8);
    }

    // ============================================================
    // Pipeline CRUD
    // ============================================================

    /**
     * Add a new column with a single stage at the given index.
     * If index is -1 or omitted, appends at the end.
     */
    addColumn(type: ReviewStageType, insertIndex?: number): void {
        const stage: ReviewStage = {
            id: this.generateStageId(),
            name: this.getStageTypeLabel(type),
            type,
            reviewerIds: [],
            groupIds: [],
            requiredApprovals: 1,
            ...(type === 'insights' ? { insightsConfig: { ...DEFAULT_INSIGHTS_CONFIG } } : {}),
        };
        const column: WorkflowColumn = {
            id: this.generateColumnId(),
            stages: [stage],
        };
        this.state.workflowColumns.update(cols => {
            const next = [...cols];
            const idx = insertIndex !== undefined && insertIndex >= 0 ? insertIndex : next.length;
            next.splice(idx, 0, column);
            return next;
        });

        this.syncLegacyStages();
    }

    /**
     * Add a parallel stage to an existing column (creates a Y-split).
     */
    addParallelStage(columnId: string, type: ReviewStageType): void {
        const stage: ReviewStage = {
            id: this.generateStageId(),
            name: this.getStageTypeLabel(type),
            type,
            reviewerIds: [],
            groupIds: [],
            requiredApprovals: 1,
            ...(type === 'insights' ? { insightsConfig: { ...DEFAULT_INSIGHTS_CONFIG } } : {}),
        };
        this.state.workflowColumns.update(cols =>
            cols.map(col => {
                if (col.id !== columnId) return col;
                return { ...col, stages: [...col.stages, stage] };
            })
        );

        this.syncLegacyStages();
    }

    /**
     * Remove a stage. If the column becomes empty, remove the column too.
     */
    removeStage(stageId: string): void {
        this.state.workflowColumns.update(cols => {
            const result: WorkflowColumn[] = [];
            for (const col of cols) {
                const filtered = col.stages.filter(s => s.id !== stageId);
                if (filtered.length > 0) {
                    result.push({ ...col, stages: filtered });
                }
                // else: column is empty, skip it (remove the column)
            }
            return result;
        });

        this.syncLegacyStages();
    }

    // ============================================================
    // Inline Stage Editing
    // ============================================================

    updateStageName(stageId: string, name: string): void {
        if (!name.trim()) return;
        this.updateStageField(stageId, s => ({ ...s, name: name.trim() }));
    }

    toggleStageReviewer(stageId: string, reviewerId: string): void {
        this.updateStageField(stageId, s => {
            const ids = [...s.reviewerIds];
            const idx = ids.indexOf(reviewerId);
            if (idx >= 0) {
                ids.splice(idx, 1);
            } else {
                ids.push(reviewerId);
            }
            const approvals = Math.min(s.requiredApprovals, Math.max(1, ids.length));
            return { ...s, reviewerIds: ids, requiredApprovals: ids.length === 0 ? 1 : approvals };
        });
    }

    isReviewerInStage(stageId: string, reviewerId: string): boolean {
        const stage = this.findStage(stageId);
        return stage?.reviewerIds.includes(reviewerId) ?? false;
    }

    /** Helper to update a single stage field across all columns */
    private updateStageField(stageId: string, updater: (s: ReviewStage) => ReviewStage): void {
        this.state.workflowColumns.update(cols =>
            cols.map(col => ({
                ...col,
                stages: col.stages.map(s => s.id === stageId ? updater(s) : s),
            }))
        );
        this.syncLegacyStages();
    }

    /** Find a stage by ID across all columns */
    private findStage(stageId: string): ReviewStage | null {
        for (const col of this.columns()) {
            const found = col.stages.find(s => s.id === stageId);
            if (found) return found;
        }
        return null;
    }

    // ============================================================
    // Reviewer Picker Methods
    // ============================================================

    /** Open the reviewer picker dropdown below the "+" button */
    showReviewerPicker(event: MouseEvent, stageId: string): void {
        event.stopPropagation();
        this.addMenuOpen.set(false);
        this.reviewerPickerStageId.set(stageId);
        this.reviewerSearchQuery.set('');
        this.pickerTab.set('members');
        this.reviewerPickerOpen.set(true);
        // Ensure groups are loaded for the group tab
        if (this.groupsService.groups().length === 0) {
            this.groupsService.loadGroups();
        }
    }

    /** Close the reviewer picker dropdown and clear search */
    closeReviewerPicker(): void {
        this.reviewerPickerOpen.set(false);
        this.reviewerPickerStageId.set(null);
        this.reviewerSearchQuery.set('');
        this.inlineCreateMode.set(false);
    }

    /** Assign a reviewer to the picker's target stage, then close.
     *  Add-only — if already assigned, just close (use badge × to remove). */
    togglePickerReviewer(reviewerId: string): void {
        const stageId = this.reviewerPickerStageId();
        if (!stageId) return;
        if (!this.isReviewerInStage(stageId, reviewerId)) {
            this.toggleStageReviewer(stageId, reviewerId);
        }
        this.closeReviewerPicker();
    }

    /** Check if a reviewer is assigned to the picker's target stage */
    isReviewerInPickerStage(reviewerId: string): boolean {
        const stageId = this.reviewerPickerStageId();
        if (!stageId) return false;
        return this.isReviewerInStage(stageId, reviewerId);
    }

    /** Remove a reviewer from a specific stage (badge × click) */
    removeReviewerFromStage(stageId: string, reviewerId: string): void {
        if (this.isReviewerInStage(stageId, reviewerId)) {
            this.toggleStageReviewer(stageId, reviewerId);
        }
    }

    // ============================================================
    // Add Menu (Integrated Dropdown)
    // ============================================================

    /** Open the add menu below the "+" button (sequential insert) */
    showAddMenu(event: MouseEvent, insertIndex: number): void {
        event.stopPropagation();
        this.reviewerPickerOpen.set(false);
        this.addMenuInsertIndex.set(insertIndex);
        this.addMenuMode.set('between');
        this.addMenuColumnId.set(null);
        this.addMenuOpen.set(true);
    }

    /** Open the add menu below the parallel add button */
    showAddMenuParallel(event: MouseEvent, columnId: string): void {
        event.stopPropagation();
        this.reviewerPickerOpen.set(false);
        this.addMenuMode.set('parallel');
        this.addMenuColumnId.set(columnId);
        this.addMenuOpen.set(true);
    }

    /** Check if the add menu should show at a specific connector index */
    isMenuOpenAt(insertIndex: number): boolean {
        return this.addMenuOpen() && this.addMenuMode() === 'between' && this.addMenuInsertIndex() === insertIndex;
    }

    /** Check if the add menu should show for a parallel column */
    isMenuOpenForColumn(columnId: string): boolean {
        return this.addMenuOpen() && this.addMenuMode() === 'parallel' && this.addMenuColumnId() === columnId;
    }

    /** Close the add-menu popover */
    closeAddMenu(): void {
        this.addMenuOpen.set(false);
    }

    /** Add a new stage from the popover menu (sequential or parallel) */
    addFromMenu(type: ReviewStageType): void {
        if (this.addMenuMode() === 'parallel' && this.addMenuColumnId()) {
            this.addParallelStage(this.addMenuColumnId()!, type);
        } else {
            this.addColumn(type, this.addMenuInsertIndex());
        }
        this.closeAddMenu();
    }

    // ============================================================
    // Group Assignment Methods
    // ============================================================

    /** Toggle a group assignment on a stage */
    toggleStageGroup(stageId: string, groupId: string): void {
        this.updateStageField(stageId, s => {
            const ids = [...(s.groupIds ?? [])];
            const idx = ids.indexOf(groupId);
            if (idx >= 0) {
                ids.splice(idx, 1);
            } else {
                ids.push(groupId);
            }
            return { ...s, groupIds: ids };
        });
    }

    /** Check if a group is assigned to a stage */
    isGroupInStage(stageId: string, groupId: string): boolean {
        const stage = this.findStage(stageId);
        return stage?.groupIds?.includes(groupId) ?? false;
    }

    /** Remove a group from a stage (badge x click) */
    removeGroupFromStage(stageId: string, groupId: string): void {
        if (this.isGroupInStage(stageId, groupId)) {
            this.toggleStageGroup(stageId, groupId);
        }
    }

    /** Get group name by ID */
    getGroupName(groupId: string): string {
        return this.groupsService.getGroupById(groupId)?.name ?? 'Unknown Group';
    }

    /** Get group color by ID */
    getGroupColor(groupId: string): string {
        return this.groupsService.getGroupById(groupId)?.color ?? '#6B7280';
    }

    /** Assign a group from the picker and close */
    togglePickerGroup(groupId: string): void {
        const stageId = this.reviewerPickerStageId();
        if (!stageId) return;
        if (!this.isGroupInStage(stageId, groupId)) {
            this.toggleStageGroup(stageId, groupId);
        }
        this.closeReviewerPicker();
    }

    /** Check if group is assigned to picker's target stage */
    isGroupInPickerStage(groupId: string): boolean {
        const stageId = this.reviewerPickerStageId();
        if (!stageId) return false;
        return this.isGroupInStage(stageId, groupId);
    }

    // ============================================================
    // ============================================================
    // Inline Group Creation Methods
    // ============================================================

    /** Switch picker to inline create mode with pre-selected permission */
    startInlineGroupCreate(): void {
        const stageId = this.reviewerPickerStageId();
        const stage = stageId ? this.findStage(stageId) : null;
        const requiredPerm: GroupPermission = stage?.type === 'gate' ? 'translation.gate' : 'translation.review';

        this.inlineCreateMode.set(true);
        this.inlineGroupName.set('');
        this.inlineGroupPermissions.set([requiredPerm]);
        this.inlineGroupColor.set('#2563EB');
    }

    /** Cancel inline create, return to group list */
    cancelInlineCreate(): void {
        this.inlineCreateMode.set(false);
    }

    /** Toggle a permission in the inline create form */
    toggleInlinePermission(perm: GroupPermission): void {
        this.inlineGroupPermissions.update(perms =>
            perms.includes(perm) ? perms.filter(p => p !== perm) : [...perms, perm],
        );
    }

    /** Create group via API, auto-assign to current stage, close picker */
    async submitInlineGroupCreate(): Promise<void> {
        const name = this.inlineGroupName().trim();
        if (!name || this.inlineCreating()) return;

        this.inlineCreating.set(true);
        try {
            const group = await this.groupsService.createGroup({
                name,
                color: this.inlineGroupColor(),
                permissions: [...this.inlineGroupPermissions()],
            });

            // Auto-assign the new group to the current stage
            const stageId = this.reviewerPickerStageId();
            if (stageId) {
                this.toggleStageGroup(stageId, group.id);
            }

            this.inlineCreateMode.set(false);
            this.closeReviewerPicker();
        } catch { /* error handled by service */ }
        finally { this.inlineCreating.set(false); }
    }

    // ============================================================
    // Legacy Stage Sync
    // ============================================================

    /**
     * Keep the flat reviewStages signal in sync with the column structure.
     * This ensures backward compatibility with any code still reading reviewStages.
     */
    private syncLegacyStages(): void {
        const flatStages: ReviewStage[] = [];
        for (const col of this.columns()) {
            for (const stage of col.stages) {
                flatStages.push(stage);
            }
        }
        this.state.reviewStages.set(flatStages);
    }

}
