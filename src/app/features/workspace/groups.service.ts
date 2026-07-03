// ============================================================================
// GROUPS SERVICE — Workspace group management with reactive signals
// ============================================================================
// Manages workspace groups (CRUD + membership) via the backend API.
// Exposes reactive signals for group state consumed by components.

import { Injectable, inject, signal, computed } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import type { WorkspaceGroup, GroupMember, GroupPermission } from '../../shared/models/group.models';

@Injectable({ providedIn: 'root' })
export class GroupsService {
    private api = inject(ApiService);

    // ── State ───────────────────────────────────────────────────────────

    private groupsState = signal<WorkspaceGroup[]>([]);
    private isLoadingState = signal(false);
    private errorState = signal<string | null>(null);

    readonly groups = this.groupsState.asReadonly();
    readonly isLoading = this.isLoadingState.asReadonly();
    readonly error = this.errorState.asReadonly();

    readonly groupCount = computed(() => this.groupsState().length);

    // ── Load ────────────────────────────────────────────────────────────

    async loadGroups(): Promise<void> {
        this.isLoadingState.set(true);
        this.errorState.set(null);
        try {
            const res = await firstValueFrom(
                this.api.get<{ groups: WorkspaceGroup[] }>('/groups'),
            );
            this.groupsState.set(res.groups);
        } catch (err: unknown) {
            this.errorState.set(err instanceof Error ? err.message : 'Failed to load groups');
        } finally {
            this.isLoadingState.set(false);
        }
    }

    // ── Group CRUD ──────────────────────────────────────────────────────

    async createGroup(input: {
        name: string;
        description?: string;
        color?: string;
        permissions: GroupPermission[];
    }): Promise<WorkspaceGroup> {
        const res = await firstValueFrom(
            this.api.post<{ group: WorkspaceGroup }>('/groups', input),
        );
        this.groupsState.update(groups => [...groups, res.group]);
        return res.group;
    }

    async updateGroup(groupId: string, input: {
        name?: string;
        description?: string;
        color?: string | null;
        permissions?: GroupPermission[];
    }): Promise<WorkspaceGroup> {
        const res = await firstValueFrom(
            this.api.put<{ group: WorkspaceGroup }>(`/groups/${groupId}`, input),
        );
        this.groupsState.update(groups =>
            groups.map(g => g.id === groupId ? res.group : g),
        );
        return res.group;
    }

    async deleteGroup(groupId: string, force = false): Promise<{ deleted: boolean; warnings?: string[] }> {
        const qs = force ? '?force=true' : '';
        const res = await firstValueFrom(
            this.api.delete<{ deleted: boolean; warnings?: string[] }>(`/groups/${groupId}${qs}`),
        );
        this.groupsState.update(groups => groups.filter(g => g.id !== groupId));
        return res;
    }

    // ── Members ─────────────────────────────────────────────────────────

    async getGroupWithMembers(groupId: string, opts?: { limit?: number; offset?: number; search?: string }): Promise<{ group: WorkspaceGroup; members: GroupMember[]; total: number }> {
        const params = new URLSearchParams();
        if (opts?.limit) params.set('limit', String(opts.limit));
        if (opts?.offset) params.set('offset', String(opts.offset));
        if (opts?.search) params.set('search', opts.search);
        const qs = params.toString();
        return firstValueFrom(
            this.api.get<{ group: WorkspaceGroup; members: GroupMember[]; total: number }>(`/groups/${groupId}${qs ? '?' + qs : ''}`),
        );
    }

    async addMember(groupId: string, userId: string): Promise<GroupMember> {
        const res = await firstValueFrom(
            this.api.post<{ member: GroupMember }>(`/groups/${groupId}/members`, { userId }),
        );
        // Update member count in local state
        this.groupsState.update(groups =>
            groups.map(g => g.id === groupId ? { ...g, memberCount: g.memberCount + 1 } : g),
        );
        return res.member;
    }

    async removeMember(groupId: string, userId: string): Promise<void> {
        await firstValueFrom(
            this.api.delete(`/groups/${groupId}/members/${userId}`),
        );
        this.groupsState.update(groups =>
            groups.map(g => g.id === groupId ? { ...g, memberCount: Math.max(0, g.memberCount - 1) } : g),
        );
    }

    // ── Helpers ──────────────────────────────────────────────────────────

    getGroupById(groupId: string): WorkspaceGroup | undefined {
        return this.groupsState().find(g => g.id === groupId);
    }

    /** Get groups that have a specific permission (e.g., for workflow stage assignment). */
    getGroupsWithPermission(permission: GroupPermission): WorkspaceGroup[] {
        return this.groupsState().filter(g => g.permissions.includes(permission));
    }
}
