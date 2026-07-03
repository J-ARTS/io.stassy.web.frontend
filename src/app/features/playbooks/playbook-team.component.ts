/**
 * PlaybookTeamComponent -- Slide-over panel for managing playbook team membership.
 *
 * Displays the team roster grouped by role (Primary Owner, Co-Owners, Users,
 * Reviewers) and provides actions for:
 * - Adding workspace members to the team with a chosen role
 * - Removing existing team members (co-owners, users)
 * - Transferring primary ownership to another team member
 * - Configuring review requirements (required approval count)
 *
 * Permission model (M22):
 * - `canManageTeam`: primary_owner or co_owner can add/remove members
 * - `canTransferOwnership`: only primary_owner can transfer
 * - Reviewer list is derived from WorkspaceService (members with canReview flag)
 *
 * Used in: PlaybookDetailComponent (as a drawer) and StepTeamComponent (embedded).
 */
import { Component, ChangeDetectionStrategy, input, output, computed, signal, inject, ViewChild, TemplateRef, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, from } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { Playbook, PlaybookTeamMember, PlaybookRole, PLAYBOOK_ROLE_DISPLAY, PLAYBOOK_ROLE_DESCRIPTIONS, ReviewConfiguration } from './playbook.models';
import { PlaybookService } from './playbook.service';
import { WorkspaceService } from '../workspace/workspace.service';
import type { WorkspaceMember } from '../workspace/workspace.models';
import { AuthService } from '../auth/auth.service';
import { ModalService } from '../../shared/modal/modal.service';
import { getAvatarGradient } from '../../shared/utils/avatar.utils';

@Component({
  selector: 'app-playbook-team',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  templateUrl: './playbook-team.component.html',
  styleUrl: './playbook-team.component.css',
})
export class PlaybookTeamComponent implements OnInit, OnDestroy {

  // ============================================================
  // Inputs & Outputs
  // ============================================================

  /** Playbook key identifying which playbook's team to manage */
  readonly playbookKey = input('');

  /** Whether the slide-over panel is currently visible */
  readonly isOpen = input(false);

  /** Emitted when the panel should close */
  readonly close = output<void>();

  @ViewChild('addMemberModalTpl') addMemberModalTpl!: TemplateRef<unknown>;
  @ViewChild('transferModalTpl') transferModalTpl!: TemplateRef<unknown>;

  // ============================================================
  // Injected Services
  // ============================================================

  private playbookService = inject(PlaybookService);
  private workspaceService = inject(WorkspaceService);
  private authService = inject(AuthService);
  private modalService = inject(ModalService);

  // ============================================================
  // Signals -- Modal State
  // ============================================================

  /** Search query for filtering workspace members in the add-member modal */
  memberSearchQuery = signal('');

  /** Debounced server-side search for large workspaces */
  private memberSearchSubject = new Subject<string>();
  private searchSub: { unsubscribe(): void } | null = null;
  private asyncSearchResults = signal<WorkspaceMember[]>([]);

  /** Selected workspace member ID in the add-member modal */
  selectedMemberId = signal<string | null>(null);

  /** Selected role for the new member being added */
  selectedRole = signal<PlaybookRole | null>(null);

  /** Target member ID for ownership transfer */
  transferTargetId = signal<string | null>(null);

  // ============================================================
  // Computed Signals -- Derived Data
  // ============================================================

  /** The full playbook object resolved from the playbookKey input */
  playbook = computed(() => this.playbookService.getPlaybook(this.playbookKey()));

  /** The playbook's team configuration (members array + settings) */
  team = computed(() => this.playbook()?.team);

  /** The single primary owner of the playbook */
  primaryOwner = computed(() => {
    const t = this.team();
    return t?.members.find(m => m.role === 'primary_owner');
  });

  /** All team members with the co_owner role */
  coOwners = computed(() => {
    const t = this.team();
    return t?.members.filter(m => m.role === 'co_owner') || [];
  });

  /** All team members with the user role */
  users = computed(() => {
    const t = this.team();
    return t?.members.filter(m => m.role === 'user') || [];
  });

  /**
   * Workspace members assigned as reviewers for this playbook.
   * M7: Guards against empty key matching unintended reviewers.
   * B2: Guards against undefined reviewerPlaybooks.
   */
  reviewers = computed(() => {
    const key = this.playbookKey();
    if (!key) return [];
    return this.workspaceService.members().filter(m =>
      m.canReview && m.reviewerPlaybooks?.includes(key)
    );
  });

  /** Active workspace members not already on the team (candidates for add-member) */
  availableMembers = computed(() => {
    const team = this.team();
    const teamMemberIds = new Set(team?.members.map(m => m.memberId) || []);
    return this.workspaceService.members().filter(m =>
      m.userId && !teamMemberIds.has(m.userId) && m.status === 'active'
    );
  });

  /** Available members filtered by the search query — uses server search for large workspaces. */
  filteredAvailableMembers = computed(() => {
    const query = this.memberSearchQuery().toLowerCase().trim();
    const asyncResults = this.asyncSearchResults();

    // If server returned results, filter out already-assigned members
    if (query && asyncResults.length > 0) {
      const teamMemberIds = new Set(this.team()?.members.map(m => m.memberId) || []);
      return asyncResults.filter(m =>
        m.userId && !teamMemberIds.has(m.userId) && m.status === 'active'
      );
    }

    // Fallback: local filter for small workspaces
    const members = this.availableMembers();
    if (!query) return members;
    return members.filter(m =>
      m.name.toLowerCase().includes(query) ||
      m.email.toLowerCase().includes(query)
    );
  });

  /** Team members eligible to receive ownership transfer (all except primary_owner) */
  transferableMembers = computed(() => {
    const t = this.team();
    return t?.members.filter(m => m.role !== 'primary_owner') || [];
  });

  /** Current user's auth ID used for permission checks against team membership */
  currentMemberId = computed(() => {
    return this.workspaceService.currentMember()?.userId;
  });

  /** M22: Whether the current user can add/remove team members (primary_owner or co_owner) */
  readonly canManageTeam = computed(() => {
    const memberId = this.currentMemberId();
    if (!memberId) return false;
    return this.playbookService.canManageTeam(this.playbookKey(), memberId);
  });

  /** M22: Whether the current user can transfer ownership (primary_owner only) */
  readonly canTransferOwnership = computed(() => {
    const memberId = this.currentMemberId();
    if (!memberId) return false;
    return this.playbookService.isPrimaryOwner(this.playbookKey(), memberId);
  });

  /** Review configuration for this playbook (number of required approvals) */
  reviewConfig = computed((): ReviewConfiguration => {
    return this.playbook()?.reviewConfig ?? { requiredApprovals: 1 };
  });

  /** Current number of required reviewer approvals */
  requiredApprovals = computed(() => this.reviewConfig().requiredApprovals);

  /** Whether the review config section should be shown (requires assigned reviewers) */
  hasReviewers = computed(() => this.reviewers().length > 0);

  // ============================================================
  // Methods -- Review Configuration
  // ============================================================

  /**
   * Update the number of required reviewer approvals for translations.
   * Clamps the value between 1 and 5.
   * @param count - Desired number of required approvals
   */
  async updateRequiredApprovals(count: number): Promise<void> {
    const key = this.playbookKey();
    if (!key) return;
    const clamped = Math.max(1, Math.min(5, count));
    try {
      await this.playbookService.updatePlaybook(key, {
        reviewConfig: { requiredApprovals: clamped }
      });
    } catch (err) {
      console.error('Failed to update review configuration:', err);
    }
  }

  // ============================================================
  // Methods -- Display Helpers
  // ============================================================

  /**
   * Get the human-readable display name for a playbook role.
   * @param role - Role key (e.g., 'primary_owner', 'co_owner')
   * @returns Display label (e.g., "Primary Owner", "Co-Owner")
   */
  getRoleDisplay(role: PlaybookRole): string {
    return PLAYBOOK_ROLE_DISPLAY[role];
  }

  /**
   * Get the description text for a playbook role (used in tooltips/modals).
   * @param role - Role key
   * @returns Role description string
   */
  getRoleDescription(role: PlaybookRole): string {
    return PLAYBOOK_ROLE_DESCRIPTIONS[role];
  }

  /**
   * M20: Generate a deterministic avatar gradient CSS string for a team member.
   * Delegates to shared utility to avoid duplicating gradient arrays.
   * @param member - Team member with a memberName property
   * @returns CSS linear-gradient string
   */
  getAvatarGradient(member: PlaybookTeamMember): string {
    return getAvatarGradient(member.memberName);
  }

  /** Generate an avatar gradient for a workspace member (add-member modal) */
  getWorkspaceMemberAvatarGradient(member: { name: string }): string {
    return getAvatarGradient(member.name);
  }

  /** Generate an avatar gradient for a reviewer */
  getReviewerAvatarGradient(reviewer: { name: string }): string {
    return getAvatarGradient(reviewer.name);
  }

  /**
   * Extract the reviewer's assigned language pairs for display.
   * @param reviewer - Reviewer with language pair assignments
   * @returns Array of source/target language pairs
   */
  getReviewerPairs(reviewer: { reviewerLanguagePairs: Array<{ source: string; target: string }> }): Array<{ source: string; target: string }> {
    return reviewer.reviewerLanguagePairs;
  }

  ngOnInit(): void {
    this.searchSub = this.memberSearchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(query => {
        if (!query.trim()) { this.asyncSearchResults.set([]); return []; }
        return from(this.workspaceService.searchMembersAsync(query, 50));
      }),
    ).subscribe(results => {
      if (Array.isArray(results)) this.asyncSearchResults.set(results);
    });
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
  }

  /** Typed event handler for search input (B5: replaces $any() cast) */
  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.memberSearchQuery.set(input.value);
    this.memberSearchSubject.next(input.value);
  }

  // ============================================================
  // Methods -- Modal Actions
  // ============================================================

  /** Open the add-member modal with reset state */
  openAddMemberModal(): void {
    this.memberSearchQuery.set('');
    this.selectedMemberId.set(null);
    this.selectedRole.set(null);
    this.modalService.open({
      title: 'Add Team Member',
      template: this.addMemberModalTpl,
      size: 'md'
    });
  }

  /** Close the add-member modal via the shared ModalService */
  closeAddMemberModal(): void {
    this.modalService.close();
  }

  /** Add the selected workspace member to the playbook team with the chosen role */
  addMember(): void {
    const memberId = this.selectedMemberId();
    const role = this.selectedRole();
    if (!memberId || !role) return;

    const member = this.workspaceService.getMemberById(memberId);
    if (!member || !member.userId) return;

    this.playbookService.addTeamMember(
      this.playbookKey(),
      member.userId,
      member.name,
      member.initials,
      role
    );

    this.closeAddMemberModal();
  }

  /**
   * Remove a member from the playbook team.
   * @param member - Team member to remove
   */
  removeMember(member: PlaybookTeamMember): void {
    this.playbookService.removeTeamMember(this.playbookKey(), member.memberId);
  }

  /** Open the ownership transfer modal with reset state */
  openTransferModal(): void {
    this.transferTargetId.set(null);
    this.modalService.open({
      title: 'Transfer Ownership',
      template: this.transferModalTpl,
      size: 'md'
    });
  }

  /** Close the ownership transfer modal */
  closeTransferModal(): void {
    this.modalService.close();
  }

  /** Execute ownership transfer to the selected team member and close the modal */
  transferOwnership(): void {
    const newOwnerId = this.transferTargetId();
    if (!newOwnerId) return;

    this.playbookService.transferOwnership(this.playbookKey(), newOwnerId);
    this.closeTransferModal();
  }
}
