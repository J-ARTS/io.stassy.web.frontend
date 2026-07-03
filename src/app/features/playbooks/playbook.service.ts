/**
 * PlaybookService — Singleton state manager for playbook CRUD and team operations.
 *
 * Holds the authoritative in-memory list of all playbooks (system defaults + user-created).
 * Communicates with the Express backend via ApiService for persistence.
 *
 * Responsibilities:
 * - Load / create / update / delete playbooks (pessimistic save, optimistic team ops)
 * - Team management: add / remove members, change roles, transfer ownership
 * - Permission checks: canEdit, isPrimaryOwner, canManageTeam, canDelete
 * - Diff-based semantic versioning (delegated to PlaybookVersionService)
 *
 * Provided in root — single instance shared across the entire application.
 */
import { Injectable, signal, computed, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Playbook, PlaybookTeam, PlaybookTeamMember, PlaybookEditRole, PlaybookRole, PlaybookLifecycleStatus, PlaybookStorageStatus } from './playbook.models';
import { WorkspaceService } from '../workspace/workspace.service';
import { PlaybookVersionService } from './playbook-version.service';
import { AuthService } from '../auth/auth.service';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../shared/toast/toast.service';
import { ErrorReportingService } from '../../core/services/error-reporting.service';

@Injectable({
    providedIn: 'root'
})
export class PlaybookService {
    private workspaceService = inject(WorkspaceService);
    private versionService = inject(PlaybookVersionService);
    private authService = inject(AuthService);
    private api = inject(ApiService);
    private toast = inject(ToastService);
    private errorReporting = inject(ErrorReportingService);

    /** Master playbook list — includes both system defaults and user-created playbooks. */
    private playbooksState = signal<Playbook[]>([]);

    /** Whether playbooks have been loaded from backend. */
    private loaded = signal(false);

    /** True while a backend load request is in flight. */
    readonly isLoading = signal(false);

    /** Read-only view of all playbooks (system + user). */
    readonly playbooks = this.playbooksState.asReadonly();

    /** User-created playbooks only (excludes system defaults) — drives the Playbooks listing page. */
    readonly userPlaybooks = computed(() =>
        this.playbooksState().filter(p => !p.isSystemDefault)
    );

    /** System default playbooks only (tone presets) — used by voice dropdown and decision attachment. */
    readonly systemPlaybooks = computed(() =>
        this.playbooksState().filter(p => p.isSystemDefault)
    );

    constructor() { }

    // ========================================
    // Backend Integration
    // ========================================

    /**
     * Load all playbooks from the backend.
     * Called once on app startup after authentication.
     */
    async loadPlaybooks(): Promise<void> {
        if (this.loaded()) return;

        this.isLoading.set(true);
        try {
            const playbooks = await firstValueFrom(
                this.api.get<Playbook[]>('/playbooks?includeSystem=true')
            );
            this.playbooksState.set(playbooks);
        } catch (error) {
            console.error('Failed to load playbooks');
            this.toast.error('Could not load playbooks. Check your connection and reload the page.');
            this.errorReporting.reportError('Failed to load playbooks', { component: 'PlaybookService' });
        } finally {
            // B4: Always mark as loaded (even on error) to allow retry via explicit reload
            this.loaded.set(true);
            this.isLoading.set(false);
        }
    }

    // ============================================================
    // Actions
    // ============================================================

    /**
     * Look up a playbook by its unique key.
     * B1: Removed legacy alias `id === '1'` -> 'voltex-marketing'.
     *
     * @param id — The playbookKey to search for
     * @returns The matching Playbook or undefined
     */
    getPlaybook(id: string): Playbook | undefined {
        return this.playbooksState().find(p => p.playbookKey === id);
    }

    /**
     * Update a playbook with partial changes.
     * Sends PUT to backend (pessimistic), then updates local signal on success.
     *
     * @param id — The playbookKey of the playbook to update
     * @param partial — Fields to merge into the existing playbook
     * @param changeSummary — Optional human-readable note for the version audit trail
     * @param skipVersioning — If true, skip version bump and audit trail creation (e.g. metadata-only changes)
     */
    async updatePlaybook(id: string, partial: Partial<Playbook>, changeSummary?: string, skipVersioning = false): Promise<boolean> {
        const previous = this.getPlaybook(id);
        if (!previous) return false;

        // Build the updated playbook
        const updated = { ...previous, ...partial };

        // Only update governance version when not skipping versioning
        if (!skipVersioning) {
            // Diff-based version classification: Major (identity), Minor (content), Patch (cosmetic)
            const diff = this.versionService.computePlaybookDiff(previous, updated);
            const newVersion = this.versionService.classifyAndIncrement(
                previous.governance.version,
                diff
            );
            updated.governance = {
                ...updated.governance,
                version: newVersion,
                changeNote: changeSummary || 'Updated'
            };
        }

        // Pessimistic update: send to backend first
        try {
            // Strip fields the backend rejects or ignores:
            // - isSystemDefault: always false, backend enforces
            // - playbookKey: immutable, backend uses URL param
            // - team: only include when the caller explicitly changes it
            const { isSystemDefault: _isd, playbookKey: _key, team: _team, ...bodyWithoutTeam } = updated;
            const body = partial.team
                ? { ...bodyWithoutTeam, team: partial.team }
                : bodyWithoutTeam;
            await firstValueFrom(
                this.api.put<Playbook>(`/playbooks/${id}`, {
                    ...body,
                    changeSummary: changeSummary || undefined,
                    expectedVersion: previous.governance.version,
                })
            );
        } catch (error: unknown) {
            const httpErr = error as { status?: number };
            if (httpErr.status === 409) {
                this.toast.error('This playbook was modified by another user. Review your changes before saving again — the other user\'s edits will be overwritten.');
                // Reload the playbook from server so the next save attempt uses the
                // correct expectedVersion. We force a fresh fetch by resetting loaded state.
                // D-11A: If loadPlaybooks() fails, loaded=true is set in its finally block,
                // which would prevent future reloads. Reset loaded again on failure so the
                // next save attempt can retry the reload.
                this.loaded.set(false);
                try {
                    await this.loadPlaybooks();
                } catch {
                    this.loaded.set(false);
                }
            } else {
                this.toast.error('Failed to update playbook. Please try again.');
            }
            return false;
        }

        // Update local state on success
        this.playbooksState.update(current =>
            current.map(p => p.playbookKey === id ? updated : p)
        );

        // Create version for audit trail (skip for system defaults)
        if (!skipVersioning && !previous.isSystemDefault) {
            this.versionService.createVersion(updated, previous, changeSummary);
        }
        return true;
    }

    /**
     * Update only the user-facing lifecycle status.
     * `Locked` is stored as governance.locked so existing edit guards keep working.
     */
    async updatePlaybookStatus(id: string, status: PlaybookLifecycleStatus): Promise<boolean> {
        const previous = this.getPlaybook(id);
        if (!previous) return false;

        const nextLocked = status === 'Locked';
        const nextStatus: PlaybookStorageStatus = status === 'Draft' ? 'Draft' : 'Active';
        const changeSummary = `Changed status to ${status}`;

        try {
            const saved = await firstValueFrom(
                this.api.put<Playbook>(`/playbooks/${id}`, {
                    governance: {
                        status: nextStatus,
                        locked: nextLocked,
                    },
                    changeSummary,
                    expectedVersion: previous.governance.version,
                })
            );

            const updated: Playbook = saved ?? {
                ...previous,
                governance: {
                    ...previous.governance,
                    status: nextStatus,
                    locked: nextLocked,
                    changeNote: changeSummary,
                    lastEditedAt: new Date().toISOString(),
                },
            };

            this.playbooksState.update(current =>
                current.map(p => p.playbookKey === id ? updated : p)
            );

            if (!previous.isSystemDefault) {
                this.versionService.createVersion(updated, previous, changeSummary);
            }

            this.toast.success(`Playbook status set to ${status}`);
            return true;
        } catch (error: unknown) {
            const httpErr = error as { status?: number };
            if (httpErr.status === 409) {
                this.toast.error('This playbook was modified by another user. Reload the page before changing the status again.');
                this.loaded.set(false);
                try {
                    await this.loadPlaybooks();
                } catch {
                    this.loaded.set(false);
                }
            } else {
                this.toast.error('Failed to update playbook status. Please try again.');
            }
            return false;
        }
    }

    /**
     * Delete a playbook by key.
     * Sends DELETE to backend, then removes from local signal on success.
     *
     * @param playbookKey — Unique key of the playbook to delete
     */
    async deletePlaybook(playbookKey: string, force = false): Promise<void> {
        const url = force ? `/playbooks/${playbookKey}?force=true` : `/playbooks/${playbookKey}`;
        await firstValueFrom(
            this.api.delete(url)
        );
        this.playbooksState.update(current =>
            current.filter(p => p.playbookKey !== playbookKey)
        );
    }


    /**
     * Save a complete playbook (from form).
     * Creates the initial version and sends to backend via POST.
     *
     * @param playbook — The fully-formed Playbook to persist
     * @param changeSummary — Version note for the audit trail (defaults to 'Initial version')
     * @returns The server-assigned playbookKey (backend may reassign -- S8)
     */
    async savePlaybook(playbook: Playbook, changeSummary = 'Initial version'): Promise<string> {
        // Get current user info for team assignment
        const currentMember = this.workspaceService.currentMember();
        const currentUserId = this.authService.currentUserId();
        const currentUserName = this.authService.currentUserName();
        const currentUserInitials = this.authService.currentUserInitials();

        // Auto-assign creator as primary owner if no team is specified
        // Use userId (auth user ID) as memberId — must match backend JWT userId for permission checks
        const team: PlaybookTeam = playbook.team ?? {
            primaryOwnerId: currentMember?.userId ?? currentUserId,
            members: [{
                memberId: currentMember?.userId ?? currentUserId,
                memberName: currentMember?.name ?? currentUserName,
                memberInitials: currentMember?.initials ?? currentUserInitials,
                role: 'primary_owner',
                canReview: false,
                addedAt: new Date().toISOString(),
                addedByUserId: currentUserId
            }]
        };

        // Ensure governance has proper version
        const playbookWithVersion: Playbook = {
            ...playbook,
            team,
            governance: {
                ...playbook.governance,
                version: playbook.governance.version || '1.0.0',
                versionId: `pbv-${playbook.playbookKey}-1.0.0`,
                changeNote: changeSummary
            }
        };

        // Send to backend (POST creates a new playbook)
        const saved = await firstValueFrom(
            this.api.post<Playbook>('/playbooks', playbookWithVersion)
        );

        // Use the backend's response (may have server-generated fields like playbookKey)
        const finalPlaybook = saved || playbookWithVersion;
        this.playbooksState.update(current => [...current, finalPlaybook]);

        // Create initial version for audit trail (use server playbook with correct key)
        this.versionService.createVersion(finalPlaybook, null, changeSummary);

        // Log activity to workspace (use server key, not client key)
        this.workspaceService.logActivity({
            type: 'playbook_created',
            metadata: {
                type: 'playbook_created',
                playbookName: finalPlaybook.name,
                playbookKey: finalPlaybook.playbookKey
            }
        });

        // Return the server-generated key (backend may reassign playbookKey — S8)
        return finalPlaybook.playbookKey;
    }

    // M2(R5): Removed unused getVersionService() — inject PlaybookVersionService directly where needed.

    // ========================================
    // Playbook Team Management
    // ========================================

    /**
     * Add a team member to a playbook.
     * Uses optimistic update with rollback on API failure.
     *
     * @param playbookKey — The playbook to modify
     * @param memberId — Auth user ID of the member to add
     * @param memberName — Display name for the team roster
     * @param memberInitials — Two-letter initials for avatar display
     * @param role — The role to assign (cannot be 'primary_owner')
     */
    async addTeamMember(playbookKey: string, memberId: string, memberName: string, memberInitials: string, role: PlaybookRole): Promise<void> {
        const playbook = this.getPlaybook(playbookKey);
        if (!playbook) return;

        // Cannot add as primary_owner - there can only be one
        if (role === 'primary_owner') return;

        // Check if member already exists
        const existingMember = playbook.team?.members.find(m => m.memberId === memberId);
        if (existingMember) return;

        const newTeamMember: PlaybookTeamMember = {
            memberId,
            memberName,
            memberInitials,
            role,
            canReview: false,
            addedAt: new Date().toISOString(),
            addedByUserId: this.authService.currentUserId()
        };

        let updatedTeam: PlaybookTeam;
        if (playbook.team) {
            updatedTeam = { ...playbook.team, members: [...playbook.team.members, newTeamMember] };
        } else {
            // K4: When creating team from scratch, add current user as primary_owner member
            const currentUserId = this.authService.currentUserId();
            const primaryOwnerMember: PlaybookTeamMember = {
                memberId: currentUserId,
                memberName: this.authService.currentUserName(),
                memberInitials: this.authService.currentUserInitials(),
                role: 'primary_owner',
                canReview: false,
                addedAt: new Date().toISOString(),
                addedByUserId: currentUserId,
            };
            updatedTeam = {
                primaryOwnerId: currentUserId,
                members: [primaryOwnerMember, newTeamMember],
            };
        }

        // Optimistic update
        this.playbooksState.update(current =>
            current.map(p => p.playbookKey === playbookKey ? { ...p, team: updatedTeam } : p)
        );

        // Persist to backend — rollback on failure
        try {
            await firstValueFrom(
                this.api.post(`/playbooks/${playbookKey}/team`, {
                    memberId,
                    memberName,
                    memberInitials,
                    role,
                    canReview: false,
                })
            );
        } catch (err) {
            // Rollback: remove the member we just added
            this.playbooksState.update(current =>
                current.map(p => p.playbookKey === playbookKey
                    ? { ...p, team: playbook.team }
                    : p
                )
            );
            console.error('Failed to add team member');
            this.toast.error('Could not add team member. Please try again.');
            this.errorReporting.reportError('Failed to add team member', { component: 'PlaybookService' });
        }
    }

    /**
     * Remove a team member from a playbook.
     * B1: Optimistic update with rollback on API failure.
     *
     * @param playbookKey — The playbook to modify
     * @param memberId — Auth user ID of the member to remove (cannot be primary owner)
     */
    removeTeamMember(playbookKey: string, memberId: string): void {
        const playbook = this.getPlaybook(playbookKey);
        if (!playbook?.team) return;

        // Cannot remove the primary owner
        if (playbook.team.primaryOwnerId === memberId) return;

        // Deep clone for rollback — reference would be stale if team is modified concurrently
        const originalTeam = structuredClone(playbook.team);

        const updatedMembers = playbook.team.members.filter(m => m.memberId !== memberId);

        this.playbooksState.update(current =>
            current.map(p => p.playbookKey === playbookKey
                ? { ...p, team: p.team ? { ...p.team, members: updatedMembers } : p.team }
                : p
            )
        );

        // Persist to backend — rollback on failure
        firstValueFrom(
            this.api.delete(`/playbooks/${playbookKey}/team/${memberId}`)
        ).catch(() => {
            console.error('Failed to remove team member — rolling back');
            this.toast.error('Could not remove team member. Change was reverted.');
            this.errorReporting.reportError('Failed to remove team member', { component: 'PlaybookService' });
            this.playbooksState.update(current =>
                current.map(p => p.playbookKey === playbookKey
                    ? { ...p, team: originalTeam }
                    : p
                )
            );
        });
    }

    /**
     * Update a team member's role.
     * B1: Optimistic update with rollback on API failure.
     *
     * @param playbookKey — The playbook to modify
     * @param memberId — Auth user ID of the member whose role is changing
     * @param newRole — The new role to assign (cannot be 'primary_owner' -- use transferOwnership)
     */
    updateTeamMemberRole(playbookKey: string, memberId: string, newRole: PlaybookRole): void {
        const playbook = this.getPlaybook(playbookKey);
        if (!playbook?.team) return;

        // Cannot change primary owner role directly - use transferOwnership
        if (playbook.team.primaryOwnerId === memberId && newRole !== 'primary_owner') return;
        if (newRole === 'primary_owner') return;

        // Deep clone for rollback — reference would be stale if team is modified concurrently
        const originalTeam = structuredClone(playbook.team);

        const updatedMembers = playbook.team.members.map(m =>
            m.memberId === memberId ? { ...m, role: newRole } : m
        );

        this.playbooksState.update(current =>
            current.map(p => p.playbookKey === playbookKey
                ? { ...p, team: p.team ? { ...p.team, members: updatedMembers } : p.team }
                : p
            )
        );

        // Persist to backend — rollback on failure
        firstValueFrom(
            this.api.put(`/playbooks/${playbookKey}/team/${memberId}`, { role: newRole })
        ).catch(() => {
            console.error('Failed to update team member role — rolling back');
            this.toast.error('Could not update role. Change was reverted.');
            this.errorReporting.reportError('Failed to update team member role', { component: 'PlaybookService' });
            this.playbooksState.update(current =>
                current.map(p => p.playbookKey === playbookKey
                    ? { ...p, team: originalTeam }
                    : p
                )
            );
        });
    }

    /**
     * Transfer primary ownership to another team member.
     * H3: Uses an atomic backend endpoint to avoid split-brain.
     * The previous owner is demoted to co_owner.
     *
     * @param playbookKey — The playbook whose ownership is being transferred
     * @param newOwnerId — Auth user ID of the member who becomes the new primary owner
     */
    transferOwnership(playbookKey: string, newOwnerId: string): void {
        const playbook = this.getPlaybook(playbookKey);
        if (!playbook?.team) return;

        // New owner must be an existing team member
        const newOwner = playbook.team.members.find(m => m.memberId === newOwnerId);
        if (!newOwner) return;

        // Deep clone for rollback
        const originalTeam = structuredClone(playbook.team);
        const oldOwnerId = playbook.team.primaryOwnerId;

        // Update roles: old owner becomes co_owner, new owner becomes primary_owner
        const updatedMembers = playbook.team.members.map(m => {
            if (m.memberId === oldOwnerId) {
                return { ...m, role: 'co_owner' as PlaybookRole };
            }
            if (m.memberId === newOwnerId) {
                return { ...m, role: 'primary_owner' as PlaybookRole };
            }
            return m;
        });

        this.playbooksState.update(current =>
            current.map(p => p.playbookKey === playbookKey
                ? { ...p, team: { primaryOwnerId: newOwnerId, members: updatedMembers } }
                : p
            )
        );

        // H3: Atomic transfer via dedicated backend endpoint (single write, no split-brain)
        firstValueFrom(
            this.api.put(`/playbooks/${playbookKey}/transfer-ownership`, { newOwnerId })
        ).catch((err) => {
            console.error('Failed to transfer ownership:', err);
            // Rollback: restore deep-cloned original team
            this.playbooksState.update(current =>
                current.map(p => p.playbookKey === playbookKey
                    ? { ...p, team: originalTeam }
                    : p
                )
            );
        });
    }

    /**
     * Check if a user can edit a playbook.
     * Only primary_owner and co_owner can edit; reviewers cannot.
     *
     * @param playbookKey — The playbook to check
     * @param memberId — Auth user ID to test
     * @returns True if the member has edit access
     */
    canEditPlaybook(playbookKey: string, memberId: string): boolean {
        const playbook = this.getPlaybook(playbookKey);
        if (!playbook) return false;

        // System playbooks are not editable
        if (playbook.isSystemDefault) return false;

        // Only primary_owner and co_owner can edit
        const teamMember = playbook.team?.members.find(m => m.memberId === memberId);
        return !!teamMember && (teamMember.role === 'primary_owner' || teamMember.role === 'co_owner');
    }

    /**
     * Check if a user is the primary owner of a playbook.
     *
     * @param playbookKey — The playbook to check
     * @param memberId — Auth user ID to test
     * @returns True if the member is the primary owner
     */
    isPrimaryOwner(playbookKey: string, memberId: string): boolean {
        const playbook = this.getPlaybook(playbookKey);
        return playbook?.team?.primaryOwnerId === memberId;
    }

    /**
     * Check if a user can manage the playbook team.
     * @param userId - Auth user ID (from JWT), NOT workspace member ID
     */
    canManageTeam(playbookKey: string, userId: string): boolean {
        const playbook = this.getPlaybook(playbookKey);
        if (!playbook) return false;

        // Check workspace admin/owner status (lookup by auth userId)
        const member = this.workspaceService.getMemberByUserId(userId);
        if (member && (member.role === 'owner' || member.role === 'admin')) {
            return true;
        }

        // Primary owner and co-owners can manage team
        const teamMember = playbook.team?.members.find(m => m.memberId === userId);
        return teamMember?.role === 'primary_owner' || teamMember?.role === 'co_owner';
    }

    /**
     * Check if the current user can delete a playbook.
     * Only the primary owner can delete (matches backend S12 rule).
     * Uses primaryOwnerId (auth user ID) — team.members[].memberId may use workspace member IDs.
     */
    canDeletePlaybook(playbookKey: string): boolean {
        const playbook = this.getPlaybook(playbookKey);
        if (!playbook || playbook.isSystemDefault) return false;
        const userId = this.authService.currentUserId();
        return playbook.team?.primaryOwnerId === userId;
    }

    // M3(R5): Removed unused getEditablePlaybooks() — call canEditPlaybook() directly where needed.
}
