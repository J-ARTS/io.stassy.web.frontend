// ============================================================================
// GROUPS COMPONENT — Workspace Group Management
// ============================================================================
// Full-page group management view accessible from /workspace/groups.
// Displays all workspace groups with CRUD, member management, and permissions.

import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { GroupsService } from './groups.service';
import { WorkspaceService } from './workspace.service';
import { AuthService } from '../auth/auth.service';
import type { WorkspaceGroup, GroupMember, GroupPermission } from '../../shared/models/group.models';
import { PERMISSION_OPTIONS } from '../../shared/models/group.models';

@Component({
    selector: 'app-groups',
    standalone: true,
    imports: [CommonModule, RouterLink, FormsModule],
    template: `
    <div class="groups-page">
      <!-- Page Header -->
      <header class="page-header animate-slide-up" style="--delay: 0">
        <div class="page-header-left">
          <a routerLink="/workspace" class="back-link">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
            Back to Workspace
          </a>
          <h1 class="page-title">Groups</h1>
          <p class="page-subtitle">Manage workspace groups and permissions</p>
        </div>
        <div class="page-header-right">
          <button class="btn-primary" (click)="openCreateModal()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>
            </svg>
            Create Group
          </button>
        </div>
      </header>

      <!-- Stats -->
      <div class="filters-bar animate-slide-up" style="--delay: 1">
        <div class="team-stats">
          <span class="stat-pill">{{ groupsService.groupCount() }} groups</span>
        </div>
      </div>

      <!-- Loading -->
      @if (groupsService.isLoading()) {
        <div class="loading-state">Loading groups...</div>
      }

      <!-- Error -->
      @if (groupsService.error()) {
        <div class="error-state">{{ groupsService.error() }}</div>
      }

      <!-- Group List -->
      <div class="groups-grid animate-slide-up" style="--delay: 2">
        @for (group of groupsService.groups(); track group.id) {
          <div class="group-card" [class.expanded]="expandedGroupId() === group.id">
            <div class="group-card-header" (click)="toggleGroup(group.id)">
              <div class="group-card-left">
                @if (group.color) {
                  <div class="group-color-dot" [style.background-color]="group.color"></div>
                }
                <div class="group-info">
                  <h3 class="group-name">{{ group.name }}</h3>
                  @if (group.description) {
                    <p class="group-description">{{ group.description }}</p>
                  }
                </div>
              </div>
              <div class="group-card-right">
                <div class="group-meta">
                  <span class="member-count">{{ group.memberCount }} {{ group.memberCount === 1 ? 'member' : 'members' }}</span>
                  <div class="permission-badges">
                    @for (perm of group.permissions; track perm) {
                      <span class="permission-badge">{{ getPermissionLabel(perm) }}</span>
                    }
                  </div>
                </div>
                <div class="group-actions">
                  <button class="btn-icon" title="Edit group" (click)="openEditModal(group); $event.stopPropagation()">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
                      <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
                    </svg>
                  </button>
                  <button class="btn-icon btn-icon--danger" title="Delete group" (click)="confirmDelete(group); $event.stopPropagation()">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                    </svg>
                  </button>
                  <svg class="expand-arrow" [class.rotated]="expandedGroupId() === group.id" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="6 9 12 15 18 9"/>
                  </svg>
                </div>
              </div>
            </div>

            <!-- Expanded: Members Panel -->
            @if (expandedGroupId() === group.id) {
              <div class="group-members-panel">
                <div class="members-header">
                  <h4>Members</h4>
                  <button class="btn-secondary btn-sm" (click)="openMemberPicker(group.id)">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M12 5v14m-7-7h14"/>
                    </svg>
                    Add Member
                  </button>
                </div>

                @if (expandedMembers().length === 0) {
                  <p class="empty-members">No members yet. Add workspace members to this group.</p>
                } @else {
                  <div class="members-list">
                    @for (member of expandedMembers(); track member.id) {
                      <div class="member-row">
                        <div class="member-avatar">{{ member.userInitials || '?' }}</div>
                        <div class="member-info">
                          <span class="member-name">{{ member.userName || member.userId }}</span>
                          @if (member.userEmail) {
                            <span class="member-email">{{ member.userEmail }}</span>
                          }
                        </div>
                        <button class="btn-icon btn-icon--danger btn-sm" title="Remove from group"
                                (click)="removeMember(group.id, member.userId)">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M18 6L6 18M6 6l12 12"/>
                          </svg>
                        </button>
                      </div>
                    }
                  </div>
                }

                <!-- Add Member Picker -->
                @if (memberPickerOpen()) {
                  <div class="member-picker">
                    <div class="picker-header">
                      <span>Select workspace member</span>
                      <button class="btn-icon btn-sm" (click)="closeMemberPicker()">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <path d="M18 6L6 18M6 6l12 12"/>
                        </svg>
                      </button>
                    </div>
                    <div class="picker-search">
                      <input type="text" placeholder="Search by name or email..."
                             [ngModel]="memberSearchQuery()"
                             (ngModelChange)="onMemberSearch($event)"
                             class="picker-search-input" />
                    </div>
                    <div class="picker-list">
                      @for (m of availableMembers().slice(0, 50); track m.id) {
                        <button class="picker-option" (click)="addMemberToGroup(group.id, m)">
                          <span class="picker-avatar">{{ m.initials }}</span>
                          <span class="picker-name">{{ m.name }}</span>
                          <span class="picker-email">{{ m.email }}</span>
                        </button>
                      } @empty {
                        <p class="picker-empty">{{ memberSearchQuery() ? 'No matching members.' : 'All workspace members are already in this group.' }}</p>
                      }
                      @if (availableMembers().length > 50) {
                        <p class="picker-empty">Showing 50 of {{ availableMembers().length }}. Use search to narrow down.</p>
                      }
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        } @empty {
          @if (!groupsService.isLoading()) {
            <div class="empty-state">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--copper-400)" stroke-width="1.5">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>
              </svg>
              <h3>No groups yet</h3>
              <p>Create groups to organize your team and assign them to approval workflows.</p>
              <button class="btn-primary" (click)="openCreateModal()">Create First Group</button>
            </div>
          }
        }
      </div>

      <!-- Create/Edit Modal -->
      @if (modalOpen()) {
        <div class="modal-backdrop" (click)="closeModal()">
          <div class="modal-content" (click)="$event.stopPropagation()">
            <header class="modal-header">
              <h2>{{ editingGroup() ? 'Edit Group' : 'Create Group' }}</h2>
              <button class="btn-icon" (click)="closeModal()">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            </header>

            <div class="modal-body">
              <div class="form-group">
                <label>Group Name</label>
                <input type="text" [(ngModel)]="formName" placeholder="e.g. Senior Translators" class="form-input" />
              </div>
              <div class="form-group">
                <label>Description</label>
                <input type="text" [(ngModel)]="formDescription" placeholder="Optional description" class="form-input" />
              </div>
              <div class="form-group">
                <label>Color</label>
                <div class="color-picker">
                  @for (c of colorOptions; track c) {
                    <button class="color-swatch" [class.selected]="formColor === c"
                            [style.background-color]="c" (click)="formColor = c"></button>
                  }
                </div>
              </div>
              <div class="form-group">
                <label>Permissions</label>
                <div class="permissions-list">
                  @for (perm of permissionOptions; track perm.value) {
                    <label class="permission-checkbox">
                      <input type="checkbox" [checked]="formPermissions().includes(perm.value)"
                             (change)="togglePermission(perm.value)" />
                      <div class="permission-label">
                        <span class="permission-name">{{ perm.label }}</span>
                        <span class="permission-desc">{{ perm.description }}</span>
                      </div>
                    </label>
                  }
                </div>
              </div>
            </div>

            <footer class="modal-footer">
              <button class="btn-secondary" (click)="closeModal()">Cancel</button>
              <button class="btn-primary" [disabled]="!formName.trim()" (click)="submitForm()">
                {{ editingGroup() ? 'Save Changes' : 'Create Group' }}
              </button>
            </footer>
          </div>
        </div>
      }

      <!-- Delete Confirmation -->
      @if (deleteConfirmGroup()) {
        <div class="modal-backdrop" (click)="cancelDelete()">
          <div class="modal-content modal-content--sm" (click)="$event.stopPropagation()">
            <header class="modal-header">
              <h2>Delete Group</h2>
            </header>
            <div class="modal-body">
              <p>Are you sure you want to delete <strong>{{ deleteConfirmGroup()!.name }}</strong>?
                 This will remove all members from the group.</p>
              @if (deleteError()) {
                <div class="delete-error">{{ deleteError() }}</div>
              }
            </div>
            <footer class="modal-footer">
              <button class="btn-secondary" (click)="cancelDelete()">Cancel</button>
              @if (deleteForceAvailable()) {
                <button class="btn-danger" (click)="executeDelete(true)">Force Delete</button>
              } @else {
                <button class="btn-danger" (click)="executeDelete()">Delete Group</button>
              }
            </footer>
          </div>
        </div>
      }
    </div>
    `,
    styleUrl: './groups.component.css'
})
export class GroupsComponent implements OnInit, OnDestroy {
    readonly groupsService = inject(GroupsService);
    private workspaceService = inject(WorkspaceService);
    private authService = inject(AuthService);

    // ── State ───────────────────────────────────────────────────────────

    readonly expandedGroupId = signal<string | null>(null);
    readonly expandedMembers = signal<GroupMember[]>([]);
    readonly expandedMembersTotal = signal(0);
    readonly memberPickerOpen = signal(false);
    readonly modalOpen = signal(false);
    readonly editingGroup = signal<WorkspaceGroup | null>(null);
    readonly deleteConfirmGroup = signal<WorkspaceGroup | null>(null);

    // Search for member picker (debounced for 50k scale)
    readonly memberSearchQuery = signal('');
    private readonly searchSubject = new Subject<string>();
    private searchSub: { unsubscribe(): void } | null = null;

    // Form state
    formName = '';
    formDescription = '';
    formColor = '#2563EB';
    readonly formPermissions = signal<GroupPermission[]>([]);

    readonly permissionOptions = PERMISSION_OPTIONS;
    readonly colorOptions = ['#2563EB', '#B87333', '#059669', '#7C3AED', '#DC2626', '#D97706', '#0891B2', '#4F46E5'];

    // Available members (not already in expanded group), populated by debounced search
    readonly availableMembers = signal<{ id: string; userId: string | null; name: string; email: string; initials: string }[]>([]);

    ngOnInit(): void {
        this.groupsService.loadGroups();
        this.workspaceService.loadMembers();

        // Debounced member search — server-side for large workspaces, client-side for small
        this.searchSub = this.searchSubject.pipe(
            debounceTime(300),
            distinctUntilChanged(),
            switchMap(async (query) => {
                const results = await this.workspaceService.searchMembersAsync(query, 50);
                const groupMemberIds = new Set(this.expandedMembers().map(m => m.userId));
                return results.filter(m => m.userId && !groupMemberIds.has(m.userId));
            }),
        ).subscribe(members => this.availableMembers.set(members));

        // Trigger initial empty search to populate picker
        this.searchSubject.next('');
    }

    ngOnDestroy(): void {
        this.searchSub?.unsubscribe();
    }

    // ── Group expansion ─────────────────────────────────────────────────

    async toggleGroup(groupId: string): Promise<void> {
        if (this.expandedGroupId() === groupId) {
            this.expandedGroupId.set(null);
            this.expandedMembers.set([]);
            this.memberPickerOpen.set(false);
            return;
        }
        this.expandedGroupId.set(groupId);
        this.memberPickerOpen.set(false);
        try {
            const { members } = await this.groupsService.getGroupWithMembers(groupId);
            this.expandedMembers.set(members);
        } catch {
            this.expandedMembers.set([]);
        }
    }

    // ── Member picker ───────────────────────────────────────────────────

    onMemberSearch(query: string): void {
        this.memberSearchQuery.set(query);
        this.searchSubject.next(query);
    }

    openMemberPicker(groupId: string): void {
        this.memberSearchQuery.set('');
        this.memberPickerOpen.set(true);
        this.searchSubject.next(''); // trigger fresh search
    }

    closeMemberPicker(): void {
        this.memberPickerOpen.set(false);
        this.memberSearchQuery.set('');
    }

    async addMemberToGroup(groupId: string, member: { userId: string | null; name: string; email: string; initials: string }): Promise<void> {
        if (!member.userId) return;
        try {
            await this.groupsService.addMember(groupId, member.userId);
            // Refresh expanded members
            const { members } = await this.groupsService.getGroupWithMembers(groupId);
            this.expandedMembers.set(members);
            this.memberPickerOpen.set(false);
        } catch { /* handled by service */ }
    }

    async removeMember(groupId: string, userId: string): Promise<void> {
        try {
            await this.groupsService.removeMember(groupId, userId);
            this.expandedMembers.update(members => members.filter(m => m.userId !== userId));
        } catch { /* handled by service */ }
    }

    // ── Create/Edit Modal ───────────────────────────────────────────────

    openCreateModal(): void {
        this.editingGroup.set(null);
        this.formName = '';
        this.formDescription = '';
        this.formColor = '#2563EB';
        this.formPermissions.set([]);
        this.modalOpen.set(true);
    }

    openEditModal(group: WorkspaceGroup): void {
        this.editingGroup.set(group);
        this.formName = group.name;
        this.formDescription = group.description;
        this.formColor = group.color || '#2563EB';
        this.formPermissions.set([...group.permissions]);
        this.modalOpen.set(true);
    }

    closeModal(): void {
        this.modalOpen.set(false);
        this.editingGroup.set(null);
    }

    togglePermission(perm: GroupPermission): void {
        this.formPermissions.update(perms => {
            const idx = perms.indexOf(perm);
            if (idx >= 0) return perms.filter((_, i) => i !== idx);
            return [...perms, perm];
        });
    }

    async submitForm(): Promise<void> {
        const name = this.formName.trim();
        if (!name) return;

        try {
            if (this.editingGroup()) {
                await this.groupsService.updateGroup(this.editingGroup()!.id, {
                    name,
                    description: this.formDescription.trim(),
                    color: this.formColor,
                    permissions: [...this.formPermissions()],
                });
            } else {
                await this.groupsService.createGroup({
                    name,
                    description: this.formDescription.trim(),
                    color: this.formColor,
                    permissions: [...this.formPermissions()],
                });
            }
            this.closeModal();
        } catch { /* handled by service */ }
    }

    // ── Delete ──────────────────────────────────────────────────────────

    readonly deleteError = signal<string | null>(null);
    readonly deleteForceAvailable = signal(false);

    confirmDelete(group: WorkspaceGroup): void {
        this.deleteConfirmGroup.set(group);
        this.deleteError.set(null);
        this.deleteForceAvailable.set(false);
    }

    cancelDelete(): void {
        this.deleteConfirmGroup.set(null);
        this.deleteError.set(null);
        this.deleteForceAvailable.set(false);
    }

    async executeDelete(force = false): Promise<void> {
        const group = this.deleteConfirmGroup();
        if (!group) return;
        this.deleteError.set(null);
        try {
            await this.groupsService.deleteGroup(group.id, force);
            if (this.expandedGroupId() === group.id) {
                this.expandedGroupId.set(null);
                this.expandedMembers.set([]);
            }
            this.deleteConfirmGroup.set(null);
        } catch (err: unknown) {
            const msg = (err as { error?: { error?: string } })?.error?.error
                     || (err as { message?: string })?.message
                     || 'Failed to delete group';
            if (msg.includes('playbook') || msg.includes('referenced')) {
                this.deleteError.set(msg);
                this.deleteForceAvailable.set(true);
            } else {
                this.deleteError.set(msg);
                this.deleteForceAvailable.set(false);
            }
        }
    }

    // ── Helpers ──────────────────────────────────────────────────────────

    getPermissionLabel(perm: string): string {
        const opt = PERMISSION_OPTIONS.find(p => p.value === perm);
        return opt?.label ?? perm;
    }
}
