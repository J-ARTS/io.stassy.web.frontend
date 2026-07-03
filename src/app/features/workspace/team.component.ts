// ============================================================================
// TEAM COMPONENT — Workspace Team Management
// ============================================================================
// Full-page team management view accessible from /workspace/team. Displays
// all workspace members in a searchable list with role-change, reviewer
// toggle, assignment management, and member removal capabilities.

import { Component, inject, signal, computed, ViewChild, TemplateRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { WorkspaceService } from './workspace.service';
import { AuthService } from '../auth/auth.service';
import { ModalService } from '../../shared/modal/modal.service';
import { MemberCardComponent } from '../../shared/member-card/member-card.component';
import {
    WorkspaceMember,
    MemberRole,
    ROLE_DISPLAY_NAMES,
    AVAILABLE_LANGUAGES,
    getLanguageName
} from './workspace.models';

@Component({
    selector: 'app-team',
    standalone: true,
    imports: [CommonModule, RouterLink, MemberCardComponent],
    template: `
    <div class="team-page" (click)="closeMemberMenu()">
      <!-- Page Header -->
      <header class="page-header animate-slide-up" style="--delay: 0">
        <div class="page-header-left">
          <a routerLink="/workspace" class="back-link">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
            Back to Workspace
          </a>
          <h1 class="page-title">Team</h1>
          <p class="page-subtitle">Manage workspace members and roles</p>
        </div>
        <div class="page-header-right">
          <button class="btn-primary" (click)="openInviteModal()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
              <circle cx="8.5" cy="7" r="4"/>
              <path d="M20 8v6m3-3h-6"/>
            </svg>
            Invite Member
          </button>
        </div>
      </header>

      <!-- Stats & Search Bar -->
      <div class="filters-bar animate-slide-up" style="--delay: 1">
        <div class="team-stats">
          <span class="stat-pill">{{ totalMemberCount() }} members</span>
          <span class="stat-pill reviewers">{{ totalReviewerCount() }} reviewers</span>
        </div>
        <div class="search-wrapper">
          <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"/>
            <path d="M21 21l-4.35-4.35"/>
          </svg>
          <input
            type="text"
            class="search-input"
            placeholder="Search members by name or email..."
            aria-label="Search members by name or email"
            [value]="memberSearchQuery()"
            (input)="memberSearchQuery.set($any($event.target).value)"
          />
          @if (memberSearchQuery()) {
            <button class="search-clear" (click)="memberSearchQuery.set('')" aria-label="Clear search">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M18 6L6 18M6 6l12 12"/>
              </svg>
            </button>
          }
        </div>
      </div>

      <!-- Search results announcement for screen readers -->
      @if (memberSearchQuery()) {
        <span class="sr-only" aria-live="polite">
          {{ filteredMembers().length }} result{{ filteredMembers().length === 1 ? '' : 's' }} for "{{ memberSearchQuery() }}"
        </span>
      }

      <!-- Team List -->
      <div class="team-list animate-slide-up" role="list" aria-label="Team members" style="--delay: 2">
        @for (member of filteredMembers(); track member.id) {
          <app-member-card
            [member]="member"
            [currentUserId]="currentUserId()"
            variant="full"
            [showAssignments]="true"
            [menuOpen]="activeMemberMenu() === member.id"
            (menuToggle)="toggleMemberMenu($event.memberId, $event.event)"
            (menuClose)="closeMemberMenu()"
            (changeRole)="openRoleChangeModal($event)"
            (toggleReviewer)="toggleReviewerStatus($event)"
            (manageAssignments)="openAssignmentModal($event)"
            (removeMember)="confirmRemoveMember($event)"
            (transferOwnership)="openTransferDialog()"
          />
        }
      </div>

      @if (filteredMembers().length === 0) {
        <div class="empty-state">
          <div class="empty-icon">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
              <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>
            </svg>
          </div>
          <p class="empty-title">No members found</p>
          <p class="empty-subtitle">Try adjusting your search query.</p>
        </div>
      }
    </div>

    <!-- Role Change Modal Template -->
    <ng-template #roleChangeModalTpl>
      @if (memberToChangeRole(); as member) {
        <div class="role-change-form">
          <p class="role-change-info">Change role for <strong>{{ member.name }}</strong></p>
          <div class="role-options" role="radiogroup" aria-label="Select role">
            @for (role of availableRoles; track role) {
              <button
                class="role-option"
                role="radio"
                [attr.aria-checked]="newRole() === role"
                [class.selected]="newRole() === role"
                (click)="newRole.set(role)"
                (keydown.arrowRight)="newRole.set(availableRoles[(availableRoles.indexOf(role) + 1) % availableRoles.length])"
                (keydown.arrowLeft)="newRole.set(availableRoles[(availableRoles.indexOf(role) - 1 + availableRoles.length) % availableRoles.length])"
              >
                <span class="role-name">{{ getRoleDisplay(role) }}</span>
              </button>
            }
          </div>
          <div class="modal-actions">
            <button class="btn-secondary" (click)="closeRoleChangeModal()">Cancel</button>
            <button class="btn-primary" (click)="changeRole()" [disabled]="newRole() === member.role">
              Update Role
            </button>
          </div>
        </div>
      }
    </ng-template>

    <!-- Remove Member Modal Template -->
    <ng-template #removeMemberModalTpl>
      @if (memberToRemove(); as member) {
        <div class="remove-confirm">
          <p>Are you sure you want to remove <strong>{{ member.name }}</strong> from this workspace?</p>
          <p class="warning-text">They will lose access to all workspace resources.</p>
          <div class="modal-actions">
            <button class="btn-secondary" (click)="closeRemoveMemberModal()">Cancel</button>
            <button class="btn-danger" (click)="removeMember()">Remove Member</button>
          </div>
        </div>
      }
    </ng-template>
  `,
    styles: [`
    /* Entry Animations */
    @keyframes slideUp {
      from {
        opacity: 0;
        transform: translateY(30px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes fadeSlideIn {
      from {
        opacity: 0;
        transform: translateX(-12px);
      }
      to {
        opacity: 1;
        transform: translateX(0);
      }
    }

    @keyframes dropdownReveal {
      from {
        opacity: 0;
        transform: translateY(-8px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes dropdownItemIn {
      from {
        opacity: 0;
        transform: translateX(-8px);
      }
      to {
        opacity: 1;
        transform: translateX(0);
      }
    }

    @keyframes clearButtonIn {
      from {
        opacity: 0;
        transform: translateY(-50%) scale(0.8);
      }
      to {
        opacity: 1;
        transform: translateY(-50%) scale(1);
      }
    }

    .animate-slide-up {
      opacity: 0;
      animation: slideUp 0.7s cubic-bezier(0.16, 1, 0.3, 1) forwards;
      animation-delay: calc(var(--delay, 0) * 100ms);
    }

    /* Member card stagger */
    .member-card {
      opacity: 0;
      animation: fadeSlideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .member-card:nth-child(1) { animation-delay: 300ms; }
    .member-card:nth-child(2) { animation-delay: 350ms; }
    .member-card:nth-child(3) { animation-delay: 400ms; }
    .member-card:nth-child(4) { animation-delay: 450ms; }
    .member-card:nth-child(5) { animation-delay: 500ms; }
    .member-card:nth-child(6) { animation-delay: 550ms; }
    .member-card:nth-child(7) { animation-delay: 600ms; }
    .member-card:nth-child(8) { animation-delay: 650ms; }
    .member-card:nth-child(9) { animation-delay: 700ms; }
    .member-card:nth-child(10) { animation-delay: 750ms; }

    /* Reduced motion support */
    @media (prefers-reduced-motion: reduce) {
      .animate-slide-up,
      .member-card,
      .member-dropdown,
      .dropdown-item,
      .search-clear {
        animation: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
    }

    .team-page {
      padding: var(--space-6);
    }

    .page-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      margin-bottom: var(--space-6);
    }

    .page-header-left {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--muted);
      text-decoration: none;
      margin-bottom: var(--space-2);
      transition: color var(--duration-fast);
    }

    .back-link:hover {
      color: var(--copper);
    }

    .page-title {
      font-family: var(--font-display);
      font-size: var(--text-2xl);
      font-weight: 400;
      color: var(--charcoal);
      margin: 0;
    }

    .page-subtitle {
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--muted);
      margin: 0;
    }

    .btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      min-height: 2.75rem;
    padding: 0 1rem;
      background: linear-gradient(135deg, var(--copper, #B87333), var(--copper-500, #9A5F27));
      color: #fff;
      box-shadow: 0 12px 28px -18px rgba(154, 95, 39, 0.8);
      border: none;
      border-radius: 9999px;
      font-family: var(--font-ui);
      font-size: var(--doc-control-font, var(--record-control-font));
      font-weight: 800;
      cursor: pointer;
      transition: all var(--duration-fast);
    }

    .btn-primary:hover {
      box-shadow: 0 16px 32px -18px rgba(154, 95, 39, 0.9);
    }

    .filters-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-4);
      margin-bottom: var(--space-6);
    }

    .team-stats {
      display: flex;
      gap: var(--space-2);
    }

    .stat-pill {
      padding: var(--space-1) var(--space-3);
      background: var(--warm-100);
      border-radius: 9999px;
      font-family: var(--font-ui);
      font-size: var(--text-xs);
      color: var(--muted);
    }

    .stat-pill.reviewers {
      background: rgba(16, 185, 129, 0.1);
      color: var(--success);
    }

    .search-wrapper {
      position: relative;
      flex: 1;
      max-width: 320px;
    }

    .search-icon {
      position: absolute;
      left: var(--space-3);
      top: 50%;
      transform: translateY(-50%);
      color: var(--muted);
      pointer-events: none;
      transition: color 0.2s ease;
    }

    .search-wrapper:focus-within .search-icon {
      color: var(--copper);
    }

    .search-input {
      width: 100%;
      padding: var(--space-2) var(--space-3) var(--space-2) var(--space-10);
      border: 1px solid var(--border-subtle);
      border-radius: 0.5rem;
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--charcoal);
      background: var(--white);
      transition:
        border-color 0.2s ease,
        box-shadow 0.2s ease;
    }

    .search-input:focus {
      outline: none;
      border-color: var(--copper);
      box-shadow: 0 0 0 3px rgba(184, 115, 51, 0.1);
    }

    .search-input::placeholder {
      color: var(--muted);
      transition: color 0.2s ease;
    }

    .search-input:focus::placeholder {
      color: var(--warm-400);
    }

    .search-clear {
      position: absolute;
      right: var(--space-2);
      top: 50%;
      transform: translateY(-50%);
      padding: var(--space-1);
      background: transparent;
      border: none;
      color: var(--muted);
      cursor: pointer;
      border-radius: 0.25rem;
      transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
      animation: clearButtonIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .search-clear:hover {
      color: var(--charcoal);
      background: var(--warm-100);
      transform: translateY(-50%) scale(1.1);
    }

    .search-clear:active {
      transform: translateY(-50%) scale(0.95);
    }

    .team-list {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      background: var(--white);
      border: 1px solid var(--border-subtle);
      border-radius: 1rem;
      padding: var(--space-4);
    }

    .empty-state {
      text-align: center;
      padding: var(--space-16) var(--space-6);
      background: var(--white);
      border: 1px solid var(--border-subtle);
      border-radius: 1rem;
    }

    .empty-icon {
      margin-bottom: var(--space-4);
      color: var(--warm-300);
    }

    .empty-title {
      font-family: var(--font-display);
      font-size: var(--text-lg);
      color: var(--charcoal);
      margin: 0 0 var(--space-2);
    }

    .empty-subtitle {
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--muted);
      margin: 0;
    }

    /* Modal styles */
    .invite-form, .role-change-form, .remove-confirm {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }

    .form-label {
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      font-weight: 500;
      color: var(--charcoal);
    }

    .form-input {
      padding: var(--space-3);
      border: 1px solid var(--border-subtle);
      border-radius: 0.5rem;
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--charcoal);
    }

    .form-input:focus {
      outline: none;
      border-color: var(--copper);
    }

    .role-options {
      display: flex;
      gap: var(--space-2);
    }

    .role-option {
      flex: 1;
      padding: var(--space-3);
      background: var(--white);
      border: 1px solid var(--border-subtle);
      border-radius: 0.5rem;
      cursor: pointer;
      transition: all var(--duration-fast);
    }

    .role-option:hover {
      border-color: var(--copper);
    }

    .role-option.selected {
      border-color: var(--copper);
      background: rgba(184, 115, 51, 0.05);
    }

    .role-name {
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      font-weight: 500;
      color: var(--charcoal);
    }

    .role-change-info {
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--charcoal);
      margin: 0;
    }

    .warning-text {
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--error);
      margin: 0;
    }

    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-3);
      margin-top: var(--space-4);
    }

    .btn-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      min-height: 2.75rem;
    padding: 0 1rem;
      background: rgba(255, 255, 255, 0.72);
      border: 1px solid var(--glass-surface-border);
      border-radius: 9999px;
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
      font-family: var(--font-ui);
      font-size: var(--doc-control-font, var(--record-control-font));
      font-weight: 700;
      color: #6b7078;
      cursor: pointer;
      transition: all var(--duration-fast);
    }

    .btn-secondary:hover {
      border-color: var(--glass-surface-border);
    }

    .btn-danger {
      padding: var(--space-2) var(--space-4);
      background: var(--error);
      border: none;
      border-radius: 0.5rem;
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      font-weight: 500;
      color: var(--white);
      cursor: pointer;
      transition: all var(--duration-fast);
    }

    .btn-danger:hover {
      background: #dc2626;
    }

    .btn-primary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  `]
})
/**
 * TeamComponent — Full-page team management view.
 *
 * - Displays all workspace members in a searchable, filterable list
 * - Provides role-change and member-removal modals
 * - Supports reviewer status toggling and assignment management
 * - Delegates invite, assignment, and transfer flows to the workspace page via query params
 */
export class TeamComponent {
    /** Template reference for the role-change confirmation modal. */
    @ViewChild('roleChangeModalTpl') roleChangeModalTpl!: TemplateRef<unknown>;

    /** Template reference for the member-removal confirmation modal. */
    @ViewChild('removeMemberModalTpl') removeMemberModalTpl!: TemplateRef<unknown>;

    private readonly workspaceService = inject(WorkspaceService);
    private readonly authService = inject(AuthService);
    private readonly modalService = inject(ModalService);
    private readonly router = inject(Router);

    /** All workspace members (active and pending). */
    members = this.workspaceService.members;

    /** Current authenticated user's ID — used for "You" badge rendering. */
    currentUserId = this.authService.currentUserId;

    /** Search query for filtering members by name or email. */
    memberSearchQuery = signal('');

    /** ID of the member whose action dropdown is currently open, or null. */
    activeMemberMenu = signal<string | null>(null);

    // ── Role Change Modal State ──

    /** The member currently targeted for a role change, or null. */
    memberToChangeRole = signal<WorkspaceMember | null>(null);

    /** The pending new role selection in the role-change modal. */
    newRole = signal<MemberRole>('editor');

    // ── Remove Member Modal State ──

    /** The member currently targeted for removal, or null. */
    memberToRemove = signal<WorkspaceMember | null>(null);

    /** Roles available in the role-change dropdown (excludes 'owner'). */
    availableRoles: MemberRole[] = ['admin', 'editor', 'viewer'];

    /**
     * Members filtered by the current search query.
     * Returns all members when the query is empty.
     */
    filteredMembers = computed(() => {
        const query = this.memberSearchQuery().toLowerCase().trim();
        const allMembers = this.members();

        if (!query) return allMembers;

        return allMembers.filter(member =>
            member.name.toLowerCase().includes(query) ||
            member.email.toLowerCase().includes(query)
        );
    });

    /** Total number of workspace members. */
    totalMemberCount = computed(() => this.members().length);

    /** Number of members with reviewer permissions. */
    totalReviewerCount = computed(() =>
        this.members().filter(m => m.canReview).length
    );

    /**
     * Returns the human-readable display name for a role.
     *
     * @param role — The role key
     * @returns Display name string
     */
    getRoleDisplay(role: MemberRole): string {
        return ROLE_DISPLAY_NAMES[role];
    }

    /**
     * Toggles the action dropdown for a member card.
     *
     * @param memberId — The member whose menu to toggle
     * @param event — Click event, stopped to prevent document-level close
     */
    toggleMemberMenu(memberId: string, event: Event): void {
        event.stopPropagation();
        this.activeMemberMenu.set(
            this.activeMemberMenu() === memberId ? null : memberId
        );
    }

    /** Closes any open member action menu. */
    closeMemberMenu(): void {
        this.activeMemberMenu.set(null);
    }

    /** Navigates to the workspace page with the invite action query param. */
    openInviteModal(): void {
        this.router.navigate(['/workspace'], { queryParams: { action: 'invite' } });
    }

    /**
     * Opens the role-change modal pre-filled with the member's current role.
     *
     * @param member — The member whose role is being changed
     */
    openRoleChangeModal(member: WorkspaceMember): void {
        this.memberToChangeRole.set(member);
        this.newRole.set(member.role);
        this.closeMemberMenu();
        this.modalService.open({
            title: 'Change Role',
            template: this.roleChangeModalTpl,
            size: 'sm'
        });
    }

    /** Closes the role-change modal and clears the target member. */
    closeRoleChangeModal(): void {
        this.modalService.close();
        this.memberToChangeRole.set(null);
    }

    /** Applies the selected role change and closes the modal. */
    async changeRole(): Promise<void> {
        const member = this.memberToChangeRole();
        if (member && this.newRole() !== member.role) {
            await this.workspaceService.updateMemberRole(member.id, this.newRole());
            this.closeRoleChangeModal();
        }
    }

    /**
     * Toggles a member's reviewer status.
     *
     * @param member — The member whose reviewer flag is toggled
     */
    async toggleReviewerStatus(member: WorkspaceMember): Promise<void> {
        await this.workspaceService.toggleReviewerStatus(member.id);
        this.closeMemberMenu();
    }

    /**
     * Opens the member-removal confirmation modal.
     *
     * @param member — The member to be removed
     */
    confirmRemoveMember(member: WorkspaceMember): void {
        this.memberToRemove.set(member);
        this.closeMemberMenu();
        this.modalService.open({
            title: 'Remove Member',
            template: this.removeMemberModalTpl,
            size: 'sm'
        });
    }

    /** Closes the member-removal modal and clears the target member. */
    closeRemoveMemberModal(): void {
        this.modalService.close();
        this.memberToRemove.set(null);
    }

    /** Executes the removal of the targeted member. */
    async removeMember(): Promise<void> {
        const member = this.memberToRemove();
        if (member) {
            await this.workspaceService.removeMember(member.id);
            this.closeRemoveMemberModal();
        }
    }

    /**
     * Navigates to the workspace page to open the assignments modal for a member.
     *
     * @param member — The member whose assignments are managed
     */
    openAssignmentModal(member: WorkspaceMember): void {
        this.closeMemberMenu();
        this.router.navigate(['/workspace'], {
            queryParams: { action: 'assignments', memberId: member.id }
        });
    }

    /** Navigates to the workspace page to open the ownership-transfer dialog. */
    openTransferDialog(): void {
        this.closeMemberMenu();
        this.router.navigate(['/workspace'], {
            queryParams: { action: 'transfer' }
        });
    }

    /** "/" focuses search input when not typing in an input field. */
    @HostListener('document:keydown', ['$event'])
    onGlobalKeydown(event: KeyboardEvent): void {
        if (this.modalService.isOpen()) return;
        const target = event.target as HTMLElement;
        const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

        if (event.key === '/' && !isInput) {
            event.preventDefault();
            const searchInput = document.querySelector('.search-input') as HTMLInputElement;
            searchInput?.focus();
        }
    }
}
