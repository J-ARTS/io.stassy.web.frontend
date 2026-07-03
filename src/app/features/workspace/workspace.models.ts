/**
 * ============================================================================
 * WORKSPACE DATA MODELS
 * ============================================================================
 *
 * This file defines workspace-specific interfaces, types, and constants.
 * Shared types (WorkspaceMember, WorkspaceActivity, etc.) are defined in
 * shared/models/ and re-exported here for backwards compatibility.
 *
 * @see ARCHITECTURE.md for data flow diagrams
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

// Import shared types for local use
import { MemberRole, LanguagePair } from '../../shared/models';

// Re-export shared types for backwards compatibility
export type {
    WorkspaceMember,
    LanguagePair,
    MemberRole,
    MemberStatus,
    WorkspaceActivity,
    ActivityType,
    ActivityMetadata,
    TranslationActivityData,
    TranslationApprovalActivityData,
    MemoryActivityData,
    MemoryChangeActivityData,
    PlaybookActivityData,
    PlaybookVersionActivityData,
    ImportBatchActivityData,
    MemberActivityData
} from '../../shared/models';

// Re-export shared values for backwards compatibility
export {
    ROLE_DISPLAY_NAMES,
    getActivityIcon,
    getActivityDescription
} from '../../shared/models';

// ============================================================================
// WORKSPACE
// ============================================================================

/**
 * Core workspace entity representing a translation workspace/team.
 *
 * @example
 * ```typescript
 * const workspace: Workspace = {
 *   id: 'ws-123',
 *   name: 'VOLTEX Sports',
 *   slug: 'voltex-sports',
 *   plan: 'pro',
 *   wordLimit: 100000,
 *   wordsUsedThisMonth: 12450,
 *   createdAt: '2024-01-15T10:00:00Z',
 *   createdByUserId: 'user-1'
 * };
 * ```
 */
export interface Workspace {
    /** Unique identifier (e.g., 'ws-123') */
    id: string;

    /** Display name shown in UI */
    name: string;

    /** URL-safe identifier for routing */
    slug: string;

    /** Optional workspace logo URL */
    logoUrl?: string;

    // Plan & Limits
    /** Subscription tier determining limits */
    plan: WorkspacePlan;

    /** Maximum words allowed per billing cycle (-1 = unlimited) */
    wordLimit: number;

    /** Words used in current billing cycle */
    wordsUsedThisMonth: number;

    /** Maximum record operations per billing cycle (-1 = unlimited). Covers Health Scan + Auto-Curation. */
    recordLimit: number;

    /** Records processed in current billing cycle (Health Scan + Auto-Curation). */
    recordsUsedThisMonth: number;

    // Metadata
    /** ISO 8601 timestamp of creation */
    createdAt: string;

    /** User ID of workspace creator */
    createdByUserId: string;
}

/**
 * Subscription plan type.
 * Determines word limits, member limits, and available features.
 */
export type WorkspacePlan = 'free' | 'pro' | 'enterprise';

/**
 * Plan limits configuration.
 * -1 indicates unlimited for enterprise plans.
 */
export const PLAN_LIMITS: Record<WorkspacePlan, { words: number; members: number; playbooks: number }> = {
    free: { words: 10000, members: 2, playbooks: 1 },
    pro: { words: 100000, members: 10, playbooks: 10 },
    enterprise: { words: -1, members: -1, playbooks: -1 } // Unlimited
};

/**
 * Human-readable plan names for UI display.
 */
export const PLAN_DISPLAY_NAMES: Record<WorkspacePlan, string> = {
    free: 'Free',
    pro: 'Professional',
    enterprise: 'Enterprise'
};

// ============================================================================
// PERMISSION HELPER FUNCTIONS
// ============================================================================

/** Role descriptions for tooltips/help text */
export const ROLE_DESCRIPTIONS: Record<MemberRole, string> = {
    owner: 'Full access, can delete workspace',
    admin: 'Manage members and settings',
    editor: 'Translate, edit records, contribute',
    viewer: 'Read-only access',
    member: 'Translate and contribute',
};

/**
 * Role hierarchy for permission comparisons.
 * Index 0 = highest permission.
 */
export const ROLE_HIERARCHY: MemberRole[] = ['owner', 'admin', 'editor', 'viewer', 'member'];

/**
 * Check if role can manage team members (invite, remove, change roles).
 * @param role - Member's role
 * @returns true if owner or admin
 */
export function canManageMembers(role: MemberRole): boolean {
    return role === 'owner' || role === 'admin';
}

/**
 * Check if role can manage workspace settings.
 * @param role - Member's role
 * @returns true if owner or admin
 */
export function canManageSettings(role: MemberRole): boolean {
    return role === 'owner' || role === 'admin';
}

// ============================================
// Invitation
// ============================================

export type InvitableRole = 'admin' | 'editor' | 'viewer';

export interface WorkspaceInvitation {
    email: string;
    role: InvitableRole;
    canReview?: boolean;
}

// ============================================
// Available Languages (for assignment UI)
// ============================================

export const AVAILABLE_LANGUAGES = [
    { code: 'EN', name: 'English' },
    { code: 'DE', name: 'German' },
    { code: 'FR', name: 'French' },
    { code: 'ES', name: 'Spanish' },
    { code: 'IT', name: 'Italian' },
    { code: 'PT', name: 'Portuguese' },
    { code: 'NL', name: 'Dutch' },
    { code: 'PL', name: 'Polish' },
    { code: 'RU', name: 'Russian' },
    { code: 'JA', name: 'Japanese' },
    { code: 'ZH', name: 'Chinese' },
] as const;

export function getLanguageName(code: string): string {
    const lang = AVAILABLE_LANGUAGES.find(l => l.code === code);
    return lang?.name ?? code;
}

export function formatLanguagePair(pair: LanguagePair): string {
    return `${pair.source} → ${pair.target}`;
}
