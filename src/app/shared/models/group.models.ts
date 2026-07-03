// ============================================================================
// WORKSPACE GROUP MODELS — Shared group interfaces
// ============================================================================

/** Valid permission slugs for workspace groups. */
export type GroupPermission =
    | 'translation.submit'
    | 'translation.review'
    | 'translation.gate'
    | 'playbook.edit'
    | 'playbook.create'
    | 'records.manage'
    | 'workspace.admin';

/** All available permissions with display metadata. */
export const PERMISSION_OPTIONS: readonly { value: GroupPermission; label: string; description: string }[] = [
    { value: 'translation.submit', label: 'Submit Translations', description: 'Can submit translations for review' },
    { value: 'translation.review', label: 'Review Translations', description: 'Can approve/reject in review stages' },
    { value: 'translation.gate', label: 'Gate Approval', description: 'Can approve in gate stages (senior sign-off)' },
    { value: 'playbook.edit', label: 'Edit Playbooks', description: 'Can edit existing playbooks' },
    { value: 'playbook.create', label: 'Create Playbooks', description: 'Can create new playbooks' },
    { value: 'records.manage', label: 'Manage Records', description: 'Can create, edit, and delete records' },
    { value: 'workspace.admin', label: 'Workspace Admin', description: 'Can manage members, groups, and settings' },
] as const;

/** A workspace group with its members. */
export interface WorkspaceGroup {
    readonly id: string;
    readonly workspaceId: string;
    readonly name: string;
    readonly description: string;
    readonly color: string | null;
    readonly permissions: readonly GroupPermission[];
    readonly memberCount: number;
    readonly createdByUserId: string;
    readonly createdAt: string;
    readonly updatedAt: string;
}

/** A member within a group. */
export interface GroupMember {
    readonly id: string;
    readonly groupId: string;
    readonly userId: string;
    readonly userName: string | null;
    readonly userEmail: string | null;
    readonly userInitials: string | null;
    readonly addedByUserId: string;
    readonly addedAt: string;
}

/** Group audit event. */
export interface GroupAuditEvent {
    readonly id: string;
    readonly groupId: string;
    readonly eventType: string;
    readonly actorUserId: string;
    readonly actorName: string | null;
    readonly targetUserId: string | null;
    readonly detailsJson: string;
    readonly occurredAt: string;
}
