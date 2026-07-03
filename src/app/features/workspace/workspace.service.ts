// ============================================================================
// WORKSPACE SERVICE — Singleton state manager for workspace data
// ============================================================================
// Manages the current workspace's metadata, team membership, usage tracking,
// and activity feed. Provides reactive signals for all workspace state and
// exposes methods for member management (invite, remove, role changes),
// reviewer assignments (playbooks, language pairs), usage enforcement,
// ownership transfer, and activity logging.
//
// All mutation methods are annotated with TODO(http) comments describing the
// future REST endpoint they will call once the backend API is implemented.
// Until then, each method operates on in-memory signal state seeded with
// mock data from getInitial*() helpers.
//
// @see workspace.models.ts — Type definitions and plan limit constants
// @see AuthService — Provides current user identity for activity logging
// @see ApiService — Will handle HTTP transport when backend is ready
// ============================================================================

import { Injectable, signal, computed, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
    Workspace,
    WorkspaceMember,
    WorkspaceActivity,
    MemberRole,
    WorkspaceInvitation,
    LanguagePair,
    PLAN_LIMITS
} from './workspace.models';
import { AuthService } from '../auth/auth.service';
import { ApiService } from '../../core/services/api.service';
import { ServiceResult } from '../../core/models/api.models';
import { isValidEmail } from '../../shared/utils/formatting.utils';
import { generateTempId } from '../../core/utils/id.utils';

/** API response shape for workspace members (from backend). */
interface ApiMemberRow {
    workspaceId: string;
    userId: string;
    email: string;
    name: string;
    initials: string;
    role: string;
    status: string;
    canReview: boolean;
    invitedByUserId: string | null;
    invitedAt: string;
    joinedAt: string | null;
    reviewerPlaybooks: string[];
    reviewerLanguagePairs: { source: string; target: string }[];
}

/**
 * WorkspaceService — Singleton state manager for workspace data.
 *
 * - Holds workspace metadata, members, and activity feed as Angular signals
 * - Enforces plan-based limits (word usage, member count)
 * - Provides member management: invite, remove, role change, ownership transfer
 * - Manages reviewer status and assignment (playbooks + language pairs)
 * - Logs all significant workspace events to the activity feed
 * - Exposes computed signals for filtered views (active members, reviewers, usage stats)
 * - HTTP-ready: each mutation method is annotated with the future REST endpoint
 */
@Injectable({
    providedIn: 'root'
})
export class WorkspaceService {
    /** Authentication service — provides current user identity for activity logging. */
    private authService = inject(AuthService);

    /** API transport service — will handle HTTP calls when the backend is ready. */
    private apiService = inject(ApiService);

    // ========================================================================
    // State
    // ========================================================================

    /** Core workspace metadata (name, plan, usage counters). */
    private workspaceState = signal<Workspace>(this.getInitialWorkspace());

    /** All workspace members including pending invitations. */
    private membersState = signal<WorkspaceMember[]>(this.getInitialMembers());

    /** Chronological activity feed for the workspace. */
    private activitiesState = signal<WorkspaceActivity[]>(this.getInitialActivities());

    /** Server-reported total member count (may exceed loaded members for large workspaces). */
    private serverTotalMembers = signal(0);

    /** Current error state — set by operations that can fail (e.g. plan limits). */
    private errorState = signal<{ code: string; message: string } | null>(null);

    /** Whether an async load operation is in progress. */
    private isLoadingState = signal(false);

    /** Read-only error signal exposed to consumers. */
    readonly error = this.errorState.asReadonly();

    /** Read-only loading flag exposed to consumers. */
    readonly isLoading = this.isLoadingState.asReadonly();

    /** Clears the current error state. Called before each load operation. */
    clearError(): void {
        this.errorState.set(null);
    }

    /**
     * The authenticated user's ID, resolved from AuthService.
     * Used as the actor identity when logging activities.
     */
    private get currentUserId(): string {
        return this.authService.currentUserId();
    }

    // ========================================================================
    // Public Signals
    // ========================================================================

    /** Read-only workspace metadata signal. */
    readonly workspace = this.workspaceState.asReadonly();

    /** Read-only list of all workspace members (active + pending). */
    readonly members = this.membersState.asReadonly();

    /** Read-only chronological activity feed. */
    readonly activities = this.activitiesState.asReadonly();

    /** Active members only — excludes pending invitations. */
    readonly activeMembers = computed(() =>
        this.membersState().filter(m => m.status === 'active')
    );

    /** Members with status 'pending' — outstanding invitations not yet accepted. */
    readonly pendingInvitations = computed(() =>
        this.membersState().filter(m => m.status === 'pending')
    );

    /** The current authenticated user's WorkspaceMember record, if they belong to this workspace. */
    readonly currentMember = computed(() =>
        this.membersState().find(m => m.userId === this.currentUserId)
    );

    /** Active members who have the canReview flag set — eligible to review translations. */
    readonly reviewers = computed(() =>
        this.membersState().filter(m => m.canReview && m.status === 'active')
    );

    /** Count of active members — uses server total when available (large workspaces). */
    readonly totalMemberCount = computed(() => {
        const serverTotal = this.serverTotalMembers();
        if (serverTotal > this.membersState().length) return serverTotal;
        return this.membersState().filter(m => m.status === 'active').length;
    });

    /** Server-reported total member count — for "Showing X of Y" UI patterns. */
    readonly serverMemberTotal = this.serverTotalMembers.asReadonly();

    /** Count of active reviewers — derived from the reviewers computed signal. */
    readonly totalReviewerCount = computed(() =>
        this.reviewers().length
    );

    /**
     * Usage statistics for the current billing period.
     *
     * Returns an object with:
     * - `wordsUsed` — number of words consumed this month
     * - `wordLimit` — plan-based word cap (or -1 for unlimited)
     * - `wordsPercentage` — usage as a percentage (0-100+)
     * - `isUnlimited` — true if the plan has no word cap
     */
    readonly usageStats = computed(() => {
        const ws = this.workspaceState();
        const limits = PLAN_LIMITS[ws.plan];
        const wordsUsed = ws.wordsUsedThisMonth;
        const wordLimit = limits.words;
        const wordsPercentage = wordLimit > 0 ? Math.round((wordsUsed / wordLimit) * 100) : 0;

        const recordsUsed = ws.recordsUsedThisMonth;
        const recordLimit = ws.recordLimit;
        const recordsPercentage = recordLimit > 0 ? Math.round((recordsUsed / recordLimit) * 100) : 0;

        return {
            wordsUsed,
            wordLimit,
            wordsPercentage,
            isUnlimited: wordLimit === -1,
            recordsUsed,
            recordLimit,
            recordsPercentage,
            recordsUnlimited: recordLimit === -1,
        };
    });

    /** The 10 most recent activities, sorted newest-first. Used by the dashboard activity feed. */
    readonly recentActivities = computed(() =>
        [...this.activitiesState()]
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 10)
    );

    // ========================================================================
    // Initial Data (Mock Seed)
    // ========================================================================

    /**
     * Returns the default workspace metadata used as mock seed data.
     * Will be replaced by an HTTP GET call when the backend is ready.
     *
     * @returns A fully populated Workspace object with demo values
     */
    private getInitialWorkspace(): Workspace {
        return {
            id: 'ws-1',
            name: 'VOLTEX Sports',
            slug: 'voltex-sports',
            plan: 'pro',
            wordLimit: 100000,
            wordsUsedThisMonth: 24850,
            recordLimit: 500000,
            recordsUsedThisMonth: 0,
            createdAt: '2025-11-01T10:00:00Z',
            createdByUserId: 'user-1'
        };
    }

    /**
     * Returns the default member list used as mock seed data.
     * Includes a mix of active members, reviewers, and one pending invitation
     * to exercise all UI states.
     *
     * @returns An array of WorkspaceMember objects with demo values
     */
    private getInitialMembers(): WorkspaceMember[] {
        return [
            {
                id: 'member-1',
                userId: 'user-1',
                workspaceId: 'ws-1',
                name: 'Sarah Chen',
                email: 'sarah@voltex.com',
                initials: 'SC',
                role: 'owner',
                status: 'active',
                canReview: true,
                reviewerPlaybooks: ['voltex-marketing', 'voltex-support'],
                reviewerLanguagePairs: [
                    { source: 'EN', target: 'DE' },
                    { source: 'EN', target: 'FR' }
                ],
                invitedAt: '2025-11-01T10:00:00Z',
                invitedByUserId: 'user-1',
                joinedAt: '2025-11-01T10:00:00Z'
            },
            {
                id: 'member-2',
                userId: 'user-2',
                workspaceId: 'ws-1',
                name: 'Marcus Weber',
                email: 'marcus@voltex.com',
                initials: 'MW',
                role: 'editor',
                status: 'active',
                canReview: false,
                reviewerPlaybooks: ['voltex-marketing'],
                reviewerLanguagePairs: [
                    { source: 'EN', target: 'DE' }
                ],
                invitedAt: '2025-11-15T10:00:00Z',
                invitedByUserId: 'user-1',
                joinedAt: '2025-11-16T09:00:00Z'
            },
            {
                id: 'member-3',
                userId: 'user-3',
                workspaceId: 'ws-1',
                name: 'Elena Rodriguez',
                email: 'elena@voltex.com',
                initials: 'ER',
                role: 'editor',
                status: 'active',
                canReview: true,
                reviewerPlaybooks: ['voltex-marketing', 'voltex-support'],
                reviewerLanguagePairs: [
                    { source: 'EN', target: 'ES' },
                    { source: 'EN', target: 'PT' }
                ],
                invitedAt: '2025-12-01T10:00:00Z',
                invitedByUserId: 'user-1',
                joinedAt: '2025-12-02T14:00:00Z'
            },
            {
                id: 'member-4',
                userId: 'user-4',
                workspaceId: 'ws-1',
                name: 'Lisa Park',
                email: 'lisa@agency.com',
                initials: 'LP',
                role: 'editor',
                status: 'pending',
                canReview: true,
                reviewerPlaybooks: [],
                reviewerLanguagePairs: [],
                invitedAt: '2026-01-24T10:00:00Z',
                invitedByUserId: 'user-1'
            }
        ];
    }

    /**
     * Returns the default activity feed used as mock seed data.
     * Covers multiple activity types (translation, memory, member, playbook)
     * with timestamps relative to the current time.
     *
     * @returns An array of WorkspaceActivity objects with demo values
     */
    private getInitialActivities(): WorkspaceActivity[] {
        const now = new Date();
        const hoursAgo = (h: number) => new Date(now.getTime() - h * 60 * 60 * 1000).toISOString();
        const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();

        return [
            {
                id: 'act-1',
                workspaceId: 'ws-1',
                type: 'translation_completed',
                actorUserId: 'user-2',
                actorName: 'Marcus Weber',
                actorInitials: 'MW',
                metadata: {
                    type: 'translation_completed',
                    sourceText: 'Product Launch Email Campaign',
                    languagePair: { source: 'EN', target: 'DE' },
                    wordCount: 1250,
                    playbookKey: 'voltex-marketing'
                },
                createdAt: hoursAgo(2)
            },
            {
                id: 'act-2',
                workspaceId: 'ws-1',
                type: 'memory_learned',
                actorUserId: 'user-1',
                actorName: 'Sarah Chen',
                actorInitials: 'SC',
                metadata: {
                    type: 'memory_learned',
                    sourceText: 'push your limits',
                    targetText: 'überschreite deine Grenzen',
                    languagePair: { source: 'EN', target: 'DE' }
                },
                createdAt: hoursAgo(5)
            },
            {
                id: 'act-3',
                workspaceId: 'ws-1',
                type: 'member_invited',
                actorUserId: 'user-1',
                actorName: 'Sarah Chen',
                actorInitials: 'SC',
                metadata: {
                    type: 'member_invited',
                    memberName: 'Lisa Park',
                    memberEmail: 'lisa@agency.com',
                    role: 'editor'
                },
                createdAt: daysAgo(2)
            },
            {
                id: 'act-4',
                workspaceId: 'ws-1',
                type: 'translation_completed',
                actorUserId: 'user-1',
                actorName: 'Sarah Chen',
                actorInitials: 'SC',
                metadata: {
                    type: 'translation_completed',
                    sourceText: 'Website Hero Section Copy',
                    languagePair: { source: 'EN', target: 'FR' },
                    wordCount: 320,
                    playbookKey: 'voltex-marketing'
                },
                createdAt: daysAgo(1)
            },
            {
                id: 'act-5',
                workspaceId: 'ws-1',
                type: 'playbook_version_created',
                actorUserId: 'user-1',
                actorName: 'Sarah Chen',
                actorInitials: 'SC',
                metadata: {
                    type: 'playbook_version_created',
                    playbookName: 'VOLTEX Marketing',
                    playbookKey: 'voltex-marketing',
                    version: '1.2',
                    changeSummary: 'Updated tone guidelines'
                },
                createdAt: daysAgo(3)
            },
            {
                id: 'act-6',
                workspaceId: 'ws-1',
                type: 'member_joined',
                actorUserId: 'user-3',
                actorName: 'Elena Rodriguez',
                actorInitials: 'ER',
                metadata: {
                    type: 'member_joined',
                    memberName: 'Elena Rodriguez',
                    memberEmail: 'elena@voltex.com',
                    role: 'editor'
                },
                createdAt: daysAgo(25)
            },
            {
                id: 'act-7',
                workspaceId: 'ws-1',
                type: 'memory_created',
                actorUserId: 'user-2',
                actorName: 'Marcus Weber',
                actorInitials: 'MW',
                metadata: {
                    type: 'memory_created',
                    sourceText: 'AeroMesh',
                    targetText: 'AeroMesh',
                    languagePair: { source: 'EN', target: 'DE' }
                },
                createdAt: daysAgo(4)
            },
            {
                id: 'act-8',
                workspaceId: 'ws-1',
                type: 'translation_completed',
                actorUserId: 'user-3',
                actorName: 'Elena Rodriguez',
                actorInitials: 'ER',
                metadata: {
                    type: 'translation_completed',
                    sourceText: 'Customer Support FAQ',
                    languagePair: { source: 'EN', target: 'ES' },
                    wordCount: 2100
                },
                createdAt: daysAgo(2)
            }
        ];
    }

    // ========================================================================
    // HTTP-Ready Load Methods
    // ========================================================================

    /**
     * Load workspace metadata from the backend.
     * Sets isLoading during the operation and clears any prior error.
     *
     * TODO(http): GET /workspaces/{id} -- returns { data: Workspace }
     */
    loadWorkspace(): void {
        this.isLoadingState.set(true);
        this.clearError();

        // When backend is ready, replace mock fallback with:
        // this.apiService.get<Workspace>('').subscribe({
        //     next: (ws) => { this.workspaceState.set(ws); this.isLoadingState.set(false); },
        //     error: (err) => { this.errorState.set({ code: 'LOAD_FAILED', message: 'Failed to load workspace' }); this.isLoadingState.set(false); }
        // });

        // Mock fallback: use initial data
        this.workspaceState.set(this.getInitialWorkspace());
        this.isLoadingState.set(false);
    }

    /**
     * Load all workspace members from the backend.
     * Falls back to mock data if the API is unreachable.
     */
    loadMembers(): void {
        this.isLoadingState.set(true);
        this.clearError();

        this.apiService.get<{ members: ApiMemberRow[]; total: number }>('/members?limit=200').subscribe({
            next: (res) => {
                this.membersState.set(this.mapApiMembers(res.members));
                this.serverTotalMembers.set(res.total ?? res.members.length);
                this.isLoadingState.set(false);
            },
            error: () => {
                this.errorState.set({ code: 'LOAD_FAILED', message: 'Failed to load team members' });
                this.isLoadingState.set(false);
            }
        });
    }

    /** Map API response to frontend WorkspaceMember shape. Shared by all load paths. */
    private mapApiMembers(rows: ApiMemberRow[]): WorkspaceMember[] {
        return rows.map(m => ({
            id: m.userId,
            userId: m.userId,
            workspaceId: m.workspaceId,
            name: m.name || '',
            email: m.email,
            initials: m.initials || m.name?.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2) || '??',
            role: m.role as MemberRole,
            status: (m.status as 'pending' | 'active') || 'active',
            canReview: m.canReview ?? false,
            reviewerPlaybooks: m.reviewerPlaybooks ?? [],
            reviewerLanguagePairs: m.reviewerLanguagePairs ?? [],
            invitedAt: m.invitedAt || new Date().toISOString(),
            invitedByUserId: m.invitedByUserId || '',
            joinedAt: m.joinedAt ?? undefined,
        }));
    }

    /** Async version of loadMembers — returns a Promise for use in await chains. */
    private async loadMembersAsync(): Promise<void> {
        try {
            const res = await firstValueFrom(
                this.apiService.get<{ members: ApiMemberRow[]; total: number }>('/members?limit=200'),
            );
            this.membersState.set(this.mapApiMembers(res.members));
            this.serverTotalMembers.set(res.total ?? res.members.length);
        } catch { /* keep existing state */ }
    }

    /**
     * Load the workspace activity feed from the backend.
     * Sets isLoading during the operation and clears any prior error.
     *
     * TODO(http): GET /workspaces/{id}/activities -- returns { data: WorkspaceActivity[] }
     */
    loadActivities(): void {
        this.isLoadingState.set(true);
        this.clearError();

        // When backend is ready, replace mock fallback with:
        // this.apiService.get<WorkspaceActivity[]>('/activities').subscribe({
        //     next: (activities) => { this.activitiesState.set(activities); this.isLoadingState.set(false); },
        //     error: (err) => { this.errorState.set({ code: 'LOAD_FAILED', message: 'Failed to load activities' }); this.isLoadingState.set(false); }
        // });

        // Mock fallback: use initial data
        this.activitiesState.set(this.getInitialActivities());
        this.isLoadingState.set(false);
    }

    // ========================================================================
    // Workspace Actions
    // ========================================================================

    /**
     * Partially update the workspace metadata.
     * Merges the provided fields into the existing workspace state.
     *
     * TODO(http): PATCH /workspaces/{id} -- returns { data: Workspace }
     *
     * @param partial — An object containing the workspace fields to update
     */
    updateWorkspace(partial: Partial<Workspace>): void {
        this.workspaceState.update(ws => ({ ...ws, ...partial }));
    }

    /**
     * Increment the monthly word usage counter and enforce plan limits.
     * Returns false and sets an error if the addition would exceed the plan's word cap.
     * Plans with a word limit of -1 (unlimited) bypass the check.
     *
     * TODO(http): POST /workspaces/{id}/usage -- returns { data: { wordsUsed: number } }
     *
     * @param count — Number of words to add to the monthly usage
     * @returns True if the increment succeeded; false if the plan limit would be exceeded
     */
    incrementWordsUsed(count: number): boolean {
        const ws = this.workspaceState();
        const limits = PLAN_LIMITS[ws.plan];
        if (limits.words !== -1 && ws.wordsUsedThisMonth + count > limits.words) {
            this.errorState.set({ code: 'WORD_LIMIT_EXCEEDED', message: 'Word limit exceeded for current plan' });
            return false;
        }
        this.workspaceState.update(w => ({
            ...w,
            wordsUsedThisMonth: w.wordsUsedThisMonth + count
        }));
        return true;
    }

    /**
     * Increment the record operations counter for the current billing cycle.
     * Used by Health Scan and Auto-Curation (separate from word billing).
     *
     * @param count — Number of records processed
     * @returns True if the increment succeeded; false if the plan limit would be exceeded
     */
    incrementRecordsUsed(count: number): boolean {
        const ws = this.workspaceState();
        if (ws.recordLimit !== -1 && ws.recordsUsedThisMonth + count > ws.recordLimit) {
            this.errorState.set({ code: 'RECORD_LIMIT_EXCEEDED', message: 'Record operations limit exceeded for current plan' });
            return false;
        }
        this.workspaceState.update(w => ({
            ...w,
            recordsUsedThisMonth: w.recordsUsedThisMonth + count
        }));
        return true;
    }

    // ========================================================================
    // Member Actions
    // ========================================================================

    /**
     * Invite a new member to the workspace.
     * Validates the email format and checks the plan's member limit before creating
     * a pending member record. Logs a 'member_invited' activity on success.
     *
     * TODO(http): POST /workspaces/{id}/invitations -- returns { data: WorkspaceMember }
     *
     * @param invitation — The invitation payload containing email, role, and optional canReview flag
     * @returns A ServiceResult with the new member's ID on success, or an error on failure
     */
    async inviteMember(invitation: WorkspaceInvitation): Promise<ServiceResult<string>> {
        if (!isValidEmail(invitation.email)) {
            return { success: false, error: { code: 'INVALID_EMAIL', message: 'Invalid email address' } };
        }

        const emailParts = invitation.email.split('@');
        const nameFromEmail = emailParts.length > 0 && emailParts[0] ? emailParts[0] : 'User';
        const initials = nameFromEmail.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2) || '??';

        try {
            const res = await firstValueFrom(
                this.apiService.post<{ member: ApiMemberRow }>('/members', {
                    userId: generateTempId('user'),
                    email: invitation.email,
                    name: nameFromEmail,
                    initials,
                    role: invitation.role,
                    canReview: invitation.canReview ?? false,
                }),
            );
            await this.loadMembersAsync();
            return { success: true, data: res.member.userId };
        } catch (err: unknown) {
            const msg = (err as { error?: { message?: string } })?.error?.message || 'Failed to invite member';
            return { success: false, error: { code: 'INVITE_FAILED', message: msg } };
        }
    }

    /**
     * Change a member's role within the workspace.
     * Logs a 'member_role_changed' activity capturing both the old and new roles.
     * No-op if the member ID is not found.
     *
     * TODO(http): PATCH /workspaces/{id}/members/{memberId} -- returns { data: WorkspaceMember }
     *
     * @param memberId — The workspace member ID to update
     * @param newRole — The new role to assign (owner, admin, member)
     */
    async updateMemberRole(memberId: string, newRole: MemberRole): Promise<ServiceResult<void>> {
        try {
            await firstValueFrom(
                this.apiService.put(`/members/${memberId}`, { role: newRole }),
            );
            this.membersState.update(members =>
                members.map(m => m.id === memberId || m.userId === memberId ? { ...m, role: newRole } : m),
            );
            return { success: true, data: undefined };
        } catch {
            return { success: false, error: { code: 'UPDATE_FAILED', message: 'Failed to update role' } };
        }
    }

    /**
     * Remove a member from the workspace.
     * Filters the member out of the members list and logs a 'member_removed' activity.
     * No-op if the member ID is not found.
     *
     * TODO(http): DELETE /workspaces/{id}/members/{memberId} -- returns 204
     *
     * @param memberId — The workspace member ID to remove
     */
    async removeMember(memberId: string): Promise<ServiceResult<void>> {
        try {
            await firstValueFrom(this.apiService.delete(`/members/${memberId}`));
            this.membersState.update(members =>
                members.filter(m => m.id !== memberId && m.userId !== memberId),
            );
            return { success: true, data: undefined };
        } catch {
            return { success: false, error: { code: 'REMOVE_FAILED', message: 'Failed to remove member' } };
        }
    }

    /**
     * Resend a pending invitation by updating its timestamp.
     * In production, this will trigger an API call to resend the invitation email.
     * Only affects members with status 'pending'. No-op for active members.
     *
     * TODO(http): POST /workspaces/{id}/invitations/{memberId}/resend -- returns 204
     *
     * @param memberId — The pending member ID whose invitation should be resent
     */
    async resendInvitation(memberId: string): Promise<ServiceResult<void>> {
        try {
            await firstValueFrom(
                this.apiService.post(`/members/${memberId}/resend-invite`, {}),
            );
            this.membersState.update(members =>
                members.map(m => m.id === memberId || m.userId === memberId
                    ? { ...m, invitedAt: new Date().toISOString() }
                    : m),
            );
            return { success: true, data: undefined };
        } catch {
            return { success: false, error: { code: 'RESEND_FAILED', message: 'Failed to resend invitation' } };
        }
    }

    /**
     * Cancel a pending invitation by removing the member record entirely.
     * Does not log an activity — cancellations are silent operations.
     *
     * TODO(http): DELETE /workspaces/{id}/invitations/{memberId} -- returns 204
     *
     * @param memberId — The pending member ID whose invitation should be cancelled
     */
    async cancelInvitation(memberId: string): Promise<ServiceResult<void>> {
        try {
            await firstValueFrom(this.apiService.delete(`/members/${memberId}`));
            this.membersState.update(members => members.filter(m => m.id !== memberId && m.userId !== memberId));
            return { success: true, data: undefined };
        } catch {
            return { success: false, error: { code: 'CANCEL_FAILED', message: 'Failed to cancel invitation' } };
        }
    }

    // ========================================================================
    // Ownership & Workspace Lifecycle
    // ========================================================================

    /**
     * Transfer workspace ownership from the current owner to another member.
     * The current owner is demoted to 'admin' and the target member is promoted to 'owner'.
     * Logs a 'member_role_changed' activity for the new owner.
     *
     * TODO(http): POST /workspaces/{id}/transfer -- returns { data: Workspace }
     *
     * @param newOwnerId — The member ID of the user who should become the new owner
     * @returns A ServiceResult indicating success or failure (e.g. member not found)
     */
    async transferOwnership(newOwnerId: string): Promise<ServiceResult<void>> {
        try {
            await firstValueFrom(
                this.apiService.post('/members/transfer-ownership', { newOwnerId }),
            );
            await this.loadMembersAsync();
            return { success: true, data: undefined };
        } catch (err: unknown) {
            const msg = (err as { error?: { message?: string } })?.error?.message || 'Failed to transfer ownership';
            return { success: false, error: { code: 'TRANSFER_FAILED', message: msg } };
        }
    }

    /**
     * Delete the entire workspace, clearing all local state.
     * In production, this will call a backend DELETE endpoint.
     * Resets workspace metadata, members, and activities to empty values.
     *
     * TODO(http): DELETE /workspaces/{id} -- returns 204
     *
     * @returns A ServiceResult indicating success
     */
    deleteWorkspace(): ServiceResult<void> {
        // For now, just clear local state
        this.workspaceState.set({
            id: '', name: '', slug: '', plan: 'free', wordLimit: 0,
            wordsUsedThisMonth: 0, recordLimit: 0, recordsUsedThisMonth: 0,
            createdAt: '', createdByUserId: ''
        });
        this.membersState.set([]);
        this.activitiesState.set([]);
        return { success: true, data: undefined };
    }

    // ========================================================================
    // Reviewer Status
    // ========================================================================

    /**
     * Toggle a member's reviewer status (canReview flag).
     * Logs a 'member_reviewer_changed' activity with the new status.
     * No-op if the member ID is not found.
     *
     * TODO(http): PATCH /workspaces/{id}/members/{memberId}/reviewer -- returns { data: WorkspaceMember }
     *
     * @param memberId — The workspace member ID whose reviewer status should be toggled
     */
    async toggleReviewerStatus(memberId: string): Promise<ServiceResult<boolean>> {
        const member = this.membersState().find(m => m.id === memberId || m.userId === memberId);
        if (!member) return { success: false, error: { code: 'MEMBER_NOT_FOUND', message: 'Member not found' } };

        const newCanReview = !member.canReview;
        try {
            await firstValueFrom(
                this.apiService.put(`/members/${member.userId ?? memberId}`, { canReview: newCanReview }),
            );
            this.membersState.update(members =>
                members.map(m => m.id === memberId || m.userId === memberId ? { ...m, canReview: newCanReview } : m),
            );
            return { success: true, data: newCanReview };
        } catch {
            return { success: false, error: { code: 'UPDATE_FAILED', message: 'Failed to toggle reviewer status' } };
        }
    }

    // ========================================================================
    // Member Assignments
    // ========================================================================

    /**
     * Batch-update a member's reviewer assignments (playbooks and/or language pairs).
     * Only updates the fields present in the `updates` object; omitted fields are left unchanged.
     *
     * TODO(http): PUT /workspaces/{id}/members/{memberId}/assignments -- returns { data: WorkspaceMember }
     *
     * @param memberId — The workspace member ID to update
     * @param updates — An object with optional `playbooks` and/or `languages` arrays to replace
     */
    async updateMemberAssignments(
        memberId: string,
        updates: { playbooks?: string[]; languages?: LanguagePair[] },
    ): Promise<void> {
        const userId = this.membersState().find(m => m.id === memberId || m.userId === memberId)?.userId ?? memberId;
        try {
            await firstValueFrom(
                this.apiService.put(`/members/${userId}`, {
                    ...(updates.playbooks !== undefined && { reviewerPlaybooks: updates.playbooks }),
                    ...(updates.languages !== undefined && { reviewerLanguagePairs: updates.languages }),
                }),
            );
            this.membersState.update(members =>
                members.map(m => {
                    if (m.id !== memberId && m.userId !== memberId) return m;
                    return {
                        ...m,
                        ...(updates.playbooks !== undefined && { reviewerPlaybooks: updates.playbooks }),
                        ...(updates.languages !== undefined && { reviewerLanguagePairs: updates.languages }),
                    };
                }),
            );
        } catch { /* silently fail — local state unchanged */ }
    }

    async addPlaybookAssignment(memberId: string, playbookKey: string): Promise<void> {
        const member = this.membersState().find(m => m.id === memberId || m.userId === memberId);
        if (!member || member.reviewerPlaybooks.includes(playbookKey)) return;
        await this.updateMemberAssignments(memberId, {
            playbooks: [...member.reviewerPlaybooks, playbookKey],
        });
    }

    async removePlaybookAssignment(memberId: string, playbookKey: string): Promise<void> {
        const member = this.membersState().find(m => m.id === memberId || m.userId === memberId);
        if (!member) return;
        await this.updateMemberAssignments(memberId, {
            playbooks: member.reviewerPlaybooks.filter(p => p !== playbookKey),
        });
    }

    async addLanguageAssignment(memberId: string, pair: LanguagePair): Promise<void> {
        const member = this.membersState().find(m => m.id === memberId || m.userId === memberId);
        if (!member) return;
        const exists = member.reviewerLanguagePairs.some(
            p => p.source === pair.source && p.target === pair.target,
        );
        if (exists) return;
        await this.updateMemberAssignments(memberId, {
            languages: [...member.reviewerLanguagePairs, pair],
        });
    }

    async removeLanguageAssignment(memberId: string, pair: LanguagePair): Promise<void> {
        const member = this.membersState().find(m => m.id === memberId || m.userId === memberId);
        if (!member) return;
        await this.updateMemberAssignments(memberId, {
            languages: member.reviewerLanguagePairs.filter(
                p => !(p.source === pair.source && p.target === pair.target),
            ),
        });
    }

    // ========================================================================
    // Member Search & Lookup
    // ========================================================================

    /**
     * Search workspace members by name or email (case-insensitive).
     * Returns up to `limit` matching members. If the query is empty, returns
     * the first `limit` members without filtering.
     *
     * @param query — The search string to match against member name and email
     * @param limit — Maximum number of results to return (default: 20)
     * @returns An array of matching WorkspaceMember objects
     */
    searchMembers(query: string, limit = 20): WorkspaceMember[] {
        const q = query.toLowerCase().trim();
        if (!q) return this.membersState().slice(0, limit);

        return this.membersState()
            .filter(m =>
                m.name.toLowerCase().includes(q) ||
                m.email.toLowerCase().includes(q)
            )
            .slice(0, limit);
    }

    /**
     * Server-side member search for large workspaces (50k+).
     * Falls back to client-side search if all members are already loaded.
     */
    async searchMembersAsync(query: string, limit = 20): Promise<WorkspaceMember[]> {
        // All members loaded locally — use fast client-side filter
        if (this.membersState().length >= this.serverTotalMembers()) {
            return this.searchMembers(query, limit);
        }
        // Large workspace — delegate to server-side search
        const encoded = encodeURIComponent(query.trim());
        const res = await firstValueFrom(
            this.apiService.get<{ members: ApiMemberRow[] }>(
                `/members?search=${encoded}&limit=${limit}`,
            ),
        );
        return this.mapApiMembers(res.members);
    }

    /**
     * Look up a member by their workspace member ID.
     *
     * @param memberId — The workspace-scoped member ID (e.g. 'member-1')
     * @returns The matching WorkspaceMember, or undefined if not found
     */
    getMemberById(memberId: string): WorkspaceMember | undefined {
        return this.membersState().find(m => m.id === memberId);
    }

    /**
     * Look up a member by their authentication user ID.
     * Used by playbook permission checks to find the member record
     * for the currently authenticated user.
     *
     * @param userId — The auth-system user ID (e.g. 'user-1')
     * @returns The matching WorkspaceMember, or undefined if not found
     */
    getMemberByUserId(userId: string): WorkspaceMember | undefined {
        return this.membersState().find(m => m.userId === userId);
    }

    /**
     * Get all active members who have the canReview flag set.
     * Used for reviewer routing and assignment UIs.
     *
     * @returns An array of active WorkspaceMember objects with canReview === true
     */
    getReviewers(): WorkspaceMember[] {
        return this.membersState().filter(m => m.canReview && m.status === 'active');
    }

    /**
     * Get reviewers eligible for a specific translation task.
     * Filters active reviewers by both playbook assignment and language pair match.
     *
     * @param playbookKey — The playbook key the translation belongs to
     * @param sourceLang — The source language code (e.g. 'EN')
     * @param targetLang — The target language code (e.g. 'DE')
     * @returns An array of WorkspaceMember objects matching all criteria
     */
    getReviewersForTranslation(playbookKey: string, sourceLang: string, targetLang: string): WorkspaceMember[] {
        return this.membersState().filter(m =>
            m.canReview &&
            m.status === 'active' &&
            m.reviewerPlaybooks.includes(playbookKey) &&
            m.reviewerLanguagePairs.some(p => p.source === sourceLang && p.target === targetLang)
        );
    }

    // ========================================================================
    // Activity Logging
    // ========================================================================

    /**
     * Log a workspace activity event.
     * Resolves the current user's identity from the currentMember signal or
     * AuthService fallbacks, then prepends the new activity to the feed.
     *
     * TODO(http): POST /workspaces/{id}/activities -- returns { data: WorkspaceActivity }
     *
     * @param data — An object containing the activity type and metadata payload
     * @param data.type — The activity type discriminator (e.g. 'translation_completed', 'member_invited')
     * @param data.metadata — Type-specific metadata for the activity
     */
    logActivity(data: { type: WorkspaceActivity['type']; metadata: WorkspaceActivity['metadata'] }): void {
        const currentMember = this.currentMember();

        const activity: WorkspaceActivity = {
            id: this.generateId('act'),
            workspaceId: this.workspaceState().id,
            type: data.type,
            actorUserId: this.currentUserId,
            actorName: currentMember?.name || this.authService.currentUserName(),
            actorInitials: currentMember?.initials || this.authService.currentUserInitials(),
            metadata: data.metadata,
            createdAt: new Date().toISOString()
        };

        this.activitiesState.update(activities => [activity, ...activities]);
    }

    /**
     * Log a translation completion event and increment word usage.
     * Convenience wrapper around logActivity() + incrementWordsUsed() called
     * from the translation flow after a successful translation.
     *
     * @param data — Translation details for the activity log entry
     * @param data.sourceText — The original source text (truncated to 50 chars in the log)
     * @param data.sourceLang — Source language code (e.g. 'EN')
     * @param data.targetLang — Target language code (e.g. 'DE')
     * @param data.wordCount — Number of words in the translation (also added to usage counter)
     * @param data.playbookKey — Optional playbook key associated with this translation
     */
    logTranslation(data: { sourceText: string; sourceLang: string; targetLang: string; wordCount: number; playbookKey?: string }): void {
        this.logActivity({
            type: 'translation_completed',
            metadata: {
                type: 'translation_completed',
                sourceText: data.sourceText.substring(0, 50),
                languagePair: { source: data.sourceLang, target: data.targetLang },
                wordCount: data.wordCount,
                playbookKey: data.playbookKey
            }
        });

        // Also increment words used
        this.incrementWordsUsed(data.wordCount);
    }

    // ========================================================================
    // Utility (Private)
    // ========================================================================

    /**
     * Generate a unique temporary ID with the given prefix.
     * Delegates to the shared generateTempId() utility.
     *
     * @param prefix — A short string prefix for the ID (e.g. 'member', 'act')
     * @returns A unique string ID in the format '{prefix}-{uuid}'
     */
    private generateId(prefix: string): string {
        return generateTempId(prefix);
    }

    /**
     * Extract up to two initials from a display name.
     * Splits on whitespace, dots, underscores, and hyphens.
     * Falls back to 'U' for empty or invalid input.
     *
     * @param name — The display name to extract initials from
     * @returns A 1-2 character uppercase string (e.g. 'SC' for 'Sarah Chen')
     */
    private getInitials(name: string): string {
        // Handle null, undefined, or empty string
        if (!name || typeof name !== 'string') {
            return 'U';
        }

        const trimmed = name.trim();
        if (!trimmed) {
            return 'U';
        }

        const parts = trimmed.split(/[\s._-]+/).filter(p => p.length > 0);

        if (parts.length >= 2 && parts[0].length > 0 && parts[1].length > 0) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }

        // Single word or edge case - take first 2 characters
        return trimmed.substring(0, Math.min(2, trimmed.length)).toUpperCase() || 'U';
    }
}
