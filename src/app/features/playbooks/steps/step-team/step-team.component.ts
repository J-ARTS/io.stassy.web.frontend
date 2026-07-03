/**
 * StepTeamComponent — Step 6: Team in the playbook wizard.
 *
 * Two-column layout:
 * - Left: Ownership card (primary owner display)
 * - Right: Team members list with modal-based add flow
 *
 * Below: Review Workflow Builder — interactive drag-and-drop pipeline
 * with parallel branches, 3 node types, and LLM-enhanced reviewer suggestions.
 *
 * Stage management has been extracted to WorkflowBuilderComponent.
 */

import { Component, ChangeDetectionStrategy, inject, input, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlaybookTeamMember, PlaybookRole, PLAYBOOK_ROLE_DISPLAY, PLAYBOOK_ROLE_DESCRIPTIONS } from '../../playbook.models';
import { PlaybookFormStateService } from '../../playbook-form-state.service';
import { WorkspaceService } from '../../../workspace/workspace.service';
import { AuthService } from '../../../auth/auth.service';
import { getAvatarGradient } from '../../../../shared/utils/avatar.utils';
import { WorkflowBuilderComponent } from './workflow-builder/workflow-builder.component';

@Component({
    selector: 'app-step-team',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule, WorkflowBuilderComponent],
    templateUrl: './step-team.component.html',
    styleUrl: './step-team.component.css',
})
export class StepTeamComponent {
    /** Central form state — provides team member list and member-add selection signals */
    readonly state = inject(PlaybookFormStateService);

    /** Workspace service — resolves workspace member details (name, initials, userId) */
    private workspaceService = inject(WorkspaceService);

    /** Auth service — provides current user identity for the "owner" card and addedByUserId */
    private authService = inject(AuthService);

    /** Whether the inline member search dropdown is open */
    readonly memberSearchOpen = signal(false);

    // ============================================================
    // Inputs
    // ============================================================

    /** Whether the playbook is being edited (vs. created) — controls UI labels */
    readonly isEditing = input(false);

    /** Original primary owner from the saved playbook (shown as non-removable in edit mode) */
    readonly originalPrimaryOwner = input<PlaybookTeamMember | null>(null);

    // ============================================================
    // Current User Display
    // ============================================================

    /** Display name of the logged-in user (shown on the owner card) */
    currentUserName = this.authService.currentUserName;

    /** Initials of the logged-in user (shown in the avatar circle) */
    currentUserInitials = this.authService.currentUserInitials;

    /** CSS gradient for the owner avatar */
    currentUserAvatarGradient = 'linear-gradient(135deg, var(--copper-dark), var(--copper-light))';

    // ============================================================
    // Team Counts
    // ============================================================

    /** Team members with canReview enabled */
    readonly availableReviewers = computed(() =>
        this.state.teamMembers().filter(m => m.canReview)
    );

    /** Count of team members with reviewer capability */
    readonly reviewerCount = computed(() => this.availableReviewers().length);

    // ============================================================
    // Role Display Helpers
    // ============================================================

    getRoleDisplay(role: PlaybookRole): string {
        return PLAYBOOK_ROLE_DISPLAY[role];
    }

    getRoleDescription(role: PlaybookRole): string {
        return PLAYBOOK_ROLE_DESCRIPTIONS[role];
    }

    getMemberAvatarGradient(member: PlaybookTeamMember): string {
        return getAvatarGradient(member.memberName);
    }

    getWorkspaceMemberAvatarGradient(member: { name: string }): string {
        return getAvatarGradient(member.name);
    }

    // ============================================================
    // Inline Member Search + Add
    // ============================================================

    /** Add a workspace member to the team with default role 'user' */
    addMemberQuick(workspaceMember: { id: string; name: string; initials: string; userId?: string }): void {
        const userId = workspaceMember.userId;
        if (!userId) return;
        // Skip if already on the team
        if (this.state.teamMembers().some(m => m.memberId === userId)) return;

        const newTeamMember: PlaybookTeamMember = {
            memberId: userId,
            memberName: workspaceMember.name,
            memberInitials: workspaceMember.initials,
            role: 'user',
            canReview: false,
            addedAt: new Date().toISOString(),
            addedByUserId: this.authService.currentUserId()
        };

        this.state.teamMembers.update(members => [...members, newTeamMember]);
        this.state.setTeamMemberSearch('');
        this.memberSearchOpen.set(false);
    }

    /** Close the member search dropdown */
    closeMemberSearch(): void {
        this.memberSearchOpen.set(false);
    }

    // ============================================================
    // Member Management (inline icon toggles)
    // ============================================================

    /** Toggle role between 'user' and 'co_owner' */
    toggleMemberRole(memberId: string): void {
        this.state.teamMembers.update(members =>
            members.map(m => m.memberId === memberId
                ? { ...m, role: (m.role === 'co_owner' ? 'user' : 'co_owner') as PlaybookRole }
                : m
            )
        );
    }

    /** Toggle reviewer capability */
    toggleMemberCanReview(memberId: string): void {
        const willDisableReview = this.state.teamMembers().some(m => m.memberId === memberId && m.canReview);
        this.state.teamMembers.update(members =>
            members.map(m => m.memberId === memberId
                ? { ...m, canReview: !m.canReview }
                : m
            )
        );
        if (willDisableReview) {
            this.removeReviewerFromWorkflow(memberId);
        }
    }

    /** Remove member from team */
    removeTeamMember(memberId: string): void {
        this.state.teamMembers.update(members => members.filter(m => m.memberId !== memberId));
        this.removeReviewerFromWorkflow(memberId);
    }

    private removeReviewerFromWorkflow(memberId: string): void {
        this.state.workflowColumns.update(columns =>
            columns.map(column => ({
                ...column,
                stages: column.stages.map(stage => {
                    if (!stage.reviewerIds.includes(memberId)) return stage;

                    const reviewerIds = stage.reviewerIds.filter(id => id !== memberId);
                    return {
                        ...stage,
                        reviewerIds,
                        requiredApprovals: Math.min(stage.requiredApprovals, Math.max(1, reviewerIds.length)),
                    };
                }),
            }))
        );
        this.state.reviewStages.set(this.state.workflowColumns().flatMap(column => column.stages));
    }
}
