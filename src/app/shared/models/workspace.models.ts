/**
 * ============================================================================
 * SHARED WORKSPACE MODELS
 * ============================================================================
 *
 * Shared interfaces, types, and constants used across features.
 * Extracted from features/workspace to resolve circular dependencies.
 *
 * ## Entity Relationships
 *
 * ```
 * Workspace ──1:N──> WorkspaceMember
 * Workspace ──1:N──> WorkspaceActivity
 * WorkspaceMember ──1:N──> LanguagePair (reviewer assignments)
 * WorkspaceActivity ──N:1──> WorkspaceMember (actor)
 * ```
 * ============================================================================
 */

// ============================================================================
// WORKSPACE MEMBERS
// ============================================================================

/**
 * Language pair for translation assignments.
 * Uses ISO 639-1 codes (uppercase).
 *
 * @example
 * ```typescript
 * const pair: LanguagePair = { source: 'EN', target: 'DE' };
 * ```
 */
export interface LanguagePair {
    /** Source language code (e.g., 'EN', 'DE', 'FR') */
    source: string;

    /** Target language code */
    target: string;
}

/**
 * Member role determining permissions.
 *
 * | Role | Permissions |
 * |------|-------------|
 * | owner | Full access, can delete workspace, transfer ownership |
 * | admin | Manage members, settings, playbooks |
 * | editor | Translate, contribute, edit records |
 * | viewer | Read-only access |
 * | member | Legacy alias for editor (frontend compat) |
 */
export type MemberRole = 'owner' | 'admin' | 'editor' | 'viewer' | 'member';

/**
 * Member invitation status.
 * - `pending`: Invitation sent, not yet accepted
 * - `active`: Member has joined the workspace
 */
export type MemberStatus = 'pending' | 'active';

/** Human-readable role names for UI */
export const ROLE_DISPLAY_NAMES: Record<MemberRole, string> = {
    owner: 'Owner',
    admin: 'Admin',
    editor: 'Editor',
    viewer: 'Viewer',
    member: 'Member',
};

/**
 * Team member within a workspace.
 *
 * ## Important Concepts
 *
 * **Denormalized User Data**: Member includes name, email, initials directly
 * (not just userId) for efficient display without joins.
 *
 * **Reviewer Dimensions**: Reviewer capabilities use INDEPENDENT dimensions:
 * - `canReview`: Boolean flag - is this person a reviewer at all?
 * - `reviewerPlaybooks`: Which playbooks can they review?
 * - `reviewerLanguagePairs`: Which language pairs can they approve?
 *
 * This means: Reviewer can approve `(any assigned playbook) × (any assigned language pair)`
 */
export interface WorkspaceMember {
    /** Unique member ID (within workspace) */
    id: string;

    /** Reference to User entity (null for pending invitations) */
    userId: string | null;

    /** Reference to parent Workspace */
    workspaceId: string;

    // --- User Info (denormalized for display) ---

    /** Member's display name */
    name: string;

    /** Member's email address */
    email: string;

    /** Optional avatar image URL */
    avatarUrl?: string;

    /** Name initials for avatar fallback (e.g., 'SC') */
    initials: string;

    // --- Role & Status ---

    /** Permission level within workspace */
    role: MemberRole;

    /** Invitation status */
    status: MemberStatus;

    // --- Reviewer Capabilities ---

    /**
     * Whether this member can review translations.
     * If false, reviewerPlaybooks and reviewerLanguagePairs are ignored.
     */
    canReview: boolean;

    /**
     * Playbook keys this reviewer can approve.
     * Empty array = can review all playbooks.
     * @example ['standard', 'marketing', 'technical']
     */
    reviewerPlaybooks: string[];

    /**
     * Language pairs this reviewer can approve.
     * Each pair is independent - reviewer can approve any combination.
     */
    reviewerLanguagePairs: LanguagePair[];

    // --- Timestamps ---

    /** ISO timestamp when invitation was sent */
    invitedAt: string;

    /** User ID of who sent the invitation */
    invitedByUserId: string;

    /** ISO timestamp when member accepted (undefined if pending) */
    joinedAt?: string;
}

// ============================================================================
// WORKSPACE ACTIVITY
// ============================================================================

export interface WorkspaceActivity {
    id: string;
    workspaceId: string;

    // Activity type
    type: ActivityType;

    // Actor (who did it)
    actorUserId: string;
    actorName: string;
    actorInitials: string;

    // Activity-specific data
    metadata: ActivityMetadata;

    // Timestamp
    createdAt: string;
}

export type ActivityType =
    // Translation activities
    | 'translation_completed'
    | 'translation_approved'
    | 'translation_rejected'
    // Memory activities (added manually, learned from correction, content updated)
    | 'memory_created'
    | 'memory_learned'
    | 'memory_updated'
    // Playbook activities (created, version created)
    | 'playbook_created'
    | 'playbook_version_created'
    // Import activities
    | 'import_batch_completed'
    // Team member activities
    | 'member_invited'
    | 'member_joined'
    | 'member_removed'
    | 'member_role_changed'
    | 'member_reviewer_changed';

export type ActivityMetadata =
    | TranslationActivityData
    | TranslationApprovalActivityData
    | MemoryActivityData
    | MemoryChangeActivityData
    | PlaybookActivityData
    | PlaybookVersionActivityData
    | ImportBatchActivityData
    | MemberActivityData;

export interface TranslationActivityData {
    type: 'translation_completed';
    sourceText: string;      // Truncated preview
    languagePair: LanguagePair;
    wordCount: number;
    playbookKey?: string;
}

export interface TranslationApprovalActivityData {
    type: 'translation_approved' | 'translation_rejected';
    translationId: string;
    sourceText: string;
    languagePair: LanguagePair;
    playbookKey?: string;
    reviewerName?: string;
    reason?: string;  // Rejection reason
}

export interface MemoryActivityData {
    type: 'memory_created' | 'memory_learned';
    sourceText: string;
    targetText: string;
    languagePair: LanguagePair;
}

export interface MemoryChangeActivityData {
    type: 'memory_updated';
    memoryId: string;
    sourceText: string;
    changeType: string;
}

export interface PlaybookActivityData {
    type: 'playbook_created';
    playbookName: string;
    playbookKey: string;
}

export interface PlaybookVersionActivityData {
    type: 'playbook_version_created';
    playbookName: string;
    playbookKey: string;
    version: string;
    changeSummary?: string;
}

export interface ImportBatchActivityData {
    type: 'import_batch_completed';
    fileName: string;
    importedCount: number;
    updatedCount: number;
    skippedCount: number;
}

export interface MemberActivityData {
    type: 'member_invited' | 'member_joined' | 'member_removed' | 'member_role_changed' | 'member_reviewer_changed';
    memberName: string;
    memberEmail: string;
    role?: MemberRole;
    previousRole?: MemberRole;
    canReview?: boolean;  // For reviewer status changes
}

// ============================================================================
// Activity Display Helpers
// ============================================================================

export function getActivityIcon(type: ActivityType): string {
    switch (type) {
        case 'translation_completed':
            return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10"/></svg>';
        case 'translation_approved':
            return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';
        case 'translation_rejected':
            return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';
        case 'memory_created':
        case 'memory_learned':
            return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';
        case 'memory_updated':
            return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
        case 'playbook_created':
        case 'playbook_version_created':
            return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343"/></svg>';
        case 'import_batch_completed':
            return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>';
        case 'member_invited':
        case 'member_joined':
        case 'member_removed':
        case 'member_role_changed':
        case 'member_reviewer_changed':
            return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>';
        default:
            return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="3"/></svg>';
    }
}

export function getActivityDescription(activity: WorkspaceActivity): string {
    const meta = activity.metadata;

    switch (meta.type) {
        case 'translation_completed':
            return `translated "${truncate(meta.sourceText, 30)}" ${meta.languagePair.source} → ${meta.languagePair.target}`;
        case 'translation_approved':
            return `approved translation "${truncate(meta.sourceText, 25)}" ${meta.languagePair.source} → ${meta.languagePair.target}`;
        case 'translation_rejected':
            return `rejected translation "${truncate(meta.sourceText, 25)}" ${meta.languagePair.source} → ${meta.languagePair.target}`;
        case 'memory_created':
            return `added memory "${truncate(meta.sourceText, 25)}" → "${truncate(meta.targetText, 25)}"`;
        case 'memory_learned':
            return `learned memory from correction: "${truncate(meta.sourceText, 25)}"`;
        case 'memory_updated':
            return `updated memory "${truncate(meta.sourceText, 25)}"`;
        case 'playbook_created':
            return `created playbook "${meta.playbookName}"`;
        case 'playbook_version_created':
            return `created version ${meta.version} of "${meta.playbookName}"${meta.changeSummary ? `: ${truncate(meta.changeSummary, 30)}` : ''}`;
        case 'import_batch_completed':
            return `imported ${meta.importedCount} memories from "${meta.fileName}"`;
        case 'member_invited':
            return `invited ${meta.memberName} as ${ROLE_DISPLAY_NAMES[meta.role!]}`;
        case 'member_joined':
            return `${meta.memberName} joined the workspace`;
        case 'member_removed':
            return `removed ${meta.memberName} from workspace`;
        case 'member_role_changed':
            return `changed ${meta.memberName}'s role to ${ROLE_DISPLAY_NAMES[meta.role!]}`;
        case 'member_reviewer_changed':
            return meta.canReview
                ? `marked ${meta.memberName} as a reviewer`
                : `removed reviewer status from ${meta.memberName}`;
        default:
            return 'performed an action';
    }
}

function truncate(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 1) + '…';
}
