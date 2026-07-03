import { Injectable, inject, computed } from '@angular/core';
import { WorkspaceService } from '../../features/workspace/workspace.service';

/**
 * WorkspaceContextService provides a narrow, read-only facade over WorkspaceService.
 *
 * Cross-feature services (translate, playbooks, review, audit, etc.) should inject
 * this service instead of the full WorkspaceService when they only need:
 * - Current workspace metadata
 * - Current user's member record
 * - Workspace ID for API scoping
 *
 * This reduces coupling: changes to WorkspaceService CRUD methods don't ripple
 * through every feature module.
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceContextService {
    private workspaceService = inject(WorkspaceService);

    /** Current workspace (read-only) */
    readonly workspace = this.workspaceService.workspace;

    /** Current workspace ID for API path scoping */
    readonly workspaceId = computed(() => this.workspaceService.workspace().id);

    /** Current workspace name */
    readonly workspaceName = computed(() => this.workspaceService.workspace().name);

    /** Current user's member record in this workspace */
    readonly currentMember = this.workspaceService.currentMember;

    /** Whether current user is a reviewer */
    readonly isReviewer = computed(() => this.workspaceService.currentMember()?.canReview ?? false);

    /** Current user's role in this workspace */
    readonly currentRole = computed(() => this.workspaceService.currentMember()?.role ?? 'member');

    /** Total active member count */
    readonly totalMemberCount = this.workspaceService.totalMemberCount;

    /** Get member by ID (for display purposes in other features) */
    getMemberById(memberId: string) {
        return this.workspaceService.getMemberById(memberId);
    }

    /** Get reviewers for a specific translation context */
    getReviewersForTranslation(playbookKey: string, sourceLang: string, targetLang: string) {
        return this.workspaceService.getReviewersForTranslation(playbookKey, sourceLang, targetLang);
    }
}
