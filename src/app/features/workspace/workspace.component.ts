/**
 * ============================================================================
 * WORKSPACE COMPONENT - Main Dashboard & Team Management
 * ============================================================================
 *
 * This is the main workspace dashboard component for STASSY Translation Studio.
 * It serves as the central hub for workspace management, team administration,
 * and activity monitoring.
 *
 * ## ARCHITECTURE OVERVIEW
 *
 * The component follows Angular's Signals-based reactive pattern with:
 * - Standalone component architecture (no NgModule required)
 * - Signal-based state management (no RxJS Subjects for UI state)
 * - Computed properties for derived state
 * - Modular shared components for reusable UI elements
 *
 * ## MAIN SECTIONS
 *
 * 1. **Header Section**: Workspace identity, plan badge, invite button
 * 2. **Usage Banner**: Word count, progress bar, quick stats
 * 3. **Two-Column Layout**:
 *    - Left: Activity feed with category filters
 *    - Right: Team members grid with search
 * 4. **Settings Panel**: Collapsible workspace configuration
 * 5. **Modals**: Invite, Role Change, Remove, Assignments, Transfer, Delete
 *
 * ## SHARED COMPONENTS USED
 *
 * - `MemberCardComponent`: Displays team member with avatar, role, menu
 * - `ActivityItemComponent`: Displays activity feed entries
 * - `ModalService`: Global modal management (defined in shared/modal/)
 * - `ToastService`: Notification system (defined in shared/toast/)
 *
 * ## DATA FLOW
 *
 * ```
 * WorkspaceService (state) → signals → computed → template
 *                         ↑
 * User actions → methods → service updates → signal updates
 * ```
 *
 * ## FILE DEPENDENCIES
 *
 * - workspace.service.ts: Data management, API calls, state
 * - workspace.models.ts: TypeScript interfaces, constants, helpers
 * - formatting.utils.ts: Date formatting, email validation, avatar colors
 *
 * @author STASSY Team
 * @version 2.0.0
 * ============================================================================
 */

// ============================================================================
// IMPORTS
// ============================================================================

// Angular Core - Component lifecycle, signals, dependency injection
import { Component, computed, inject, signal, HostListener, effect, ViewChild, TemplateRef, ElementRef, OnInit, OnDestroy, DestroyRef } from '@angular/core';

// RxJS interop - Automatic subscription cleanup
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, from } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';

// Angular Router - Navigation, route params, links
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

// Angular Platform - DOM security (bypassSecurityTrustHtml for SVG icons)

// Angular Common - NgIf, NgFor, etc. (used in template)
import { CommonModule } from '@angular/common';

// ============================================================================
// SERVICE IMPORTS
// ============================================================================

// Core workspace data management
import { WorkspaceService } from './workspace.service';

// Translation record service (for record count)
import { RecordService } from '../records/record.service';

// Playbook service (for playbook count and assignment options)
import { PlaybookService } from '../playbooks/playbook.service';

// Authentication service (current user ID for ownership checks)
import { AuthService } from '../auth/auth.service';

// Notification system
import { ToastService } from '../../shared/toast/toast.service';

// Global modal management
import { ModalService } from '../../shared/modal/modal.service';

// ============================================================================
// SHARED COMPONENT IMPORTS
// ============================================================================

/**
 * MemberCardComponent - Displays a team member card
 *
 * @inputs
 * - member: WorkspaceMember (required)
 * - currentUserId: string (required) - for "You" badge
 * - variant: 'compact' | 'full' - visual density
 * - showAssignments: boolean - show playbook/language counts
 * - isPending: boolean - pending invitation state
 * - menuOpen: boolean - dropdown menu visibility
 *
 * @outputs
 * - select: WorkspaceMember - card clicked
 * - menuToggle: {memberId, event} - menu button clicked
 * - changeRole, toggleReviewer, manageAssignments, removeMember, transferOwnership
 * - resendInvite, cancelInvite (for pending members)
 */
import { MemberCardComponent } from '../../shared/member-card/member-card.component';

/**
 * ActivityItemComponent - Displays an activity feed entry
 *
 * @inputs
 * - activity: WorkspaceActivity (required)
 * - variant: 'compact' | 'full' - visual density
 *
 * Uses computed properties internally for:
 * - Activity category (translation, decision, playbook, team)
 * - Human-readable description
 * - Appropriate icon
 * - Avatar gradient based on actor initials
 */
import { ActivityItemComponent } from '../../shared/activity-item/activity-item.component';
import { WeeklyDigestComponent } from './weekly-digest.component';
import { RoleChangeModalComponent } from './components/role-change-modal.component';
import { RemoveMemberModalComponent } from './components/remove-member-modal.component';
import { DeleteWorkspaceModalComponent } from './components/delete-workspace-modal.component';
import { TransferOwnershipModalComponent } from './components/transfer-ownership-modal.component';
import { InviteModalComponent } from './components/invite-modal.component';
import { AssignmentsModalComponent } from './components/assignments-modal.component';
import { ActivityDetailModalComponent } from './components/activity-detail-modal.component';
import { SettingsPanelComponent } from './components/settings-panel.component';

// ============================================================================
// UTILITY IMPORTS
// ============================================================================

/**
 * Shared formatting utilities from /shared/utils/formatting.utils.ts
 */
import { formatRelativeTime, getActivityCategory as getActivityCategoryUtil } from '../../shared/utils/formatting.utils';

// ============================================================================
// MODEL/TYPE IMPORTS
// ============================================================================

/**
 * Type definitions and constants from workspace.models.ts
 */
import {
    WorkspaceMember,
    WorkspaceActivity,
    MemberRole,
    InvitableRole,
    ROLE_DISPLAY_NAMES,
    PLAN_DISPLAY_NAMES,
} from './workspace.models';

// ============================================================================
// COMPONENT DEFINITION
// ============================================================================

/**
 * WorkspaceComponent - Main Workspace Dashboard
 *
 * ## COMPONENT METADATA
 *
 * - selector: 'app-workspace' - Used in router-outlet
 * - standalone: true - No NgModule required (Angular 17+ pattern)
 * - imports: Only what's needed for this component
 *
 * ## TEMPLATE STRUCTURE OVERVIEW
 *
 * ```
 * .workspace-page (click)="closeMemberMenu()"  ← Closes any open dropdown
 *   │
 *   ├── header.workspace-header
 *   │     ├── .workspace-identity (logo + name + plan badge)
 *   │     └── .workspace-actions (Invite button)
 *   │
 *   ├── section.usage-banner
 *   │     ├── .usage-main (word count + progress bar)
 *   │     └── .usage-meta (billing date, playbook/decision links)
 *   │
 *   ├── .two-column-layout
 *   │     ├── section.activity-section (LEFT - 60%)
 *   │     │     ├── .section-header (filter chips)
 *   │     │     └── .activity-list
 *   │     │           └── @for → <app-activity-item>
 *   │     │
 *   │     └── section.team-section (RIGHT - 40%)
 *   │           ├── .section-header (search + stats)
 *   │           └── .members-grid
 *   │                 └── @for → <app-member-card>
 *   │
 *   └── section.settings-section-wrapper (collapsible)
 *         └── .settings-content (5 settings cards)
 *
 * MODAL TEMPLATES (ng-template, rendered by ModalService):
 *   - #inviteModalTpl - 2-step invite flow
 *   - #roleChangeModalTpl - Change member role
 *   - #removeModalTpl - Confirm member removal
 *   - #assignmentModalTpl - Manage reviewer assignments
 *   - #transferModalTpl - Transfer workspace ownership
 *   - #deleteModalTpl - Delete workspace (danger)
 *   - #activityDetailModalTpl - Activity detail view
 * ```
 *
 * ## CSS ANIMATION SYSTEM
 *
 * Uses CSS custom property `--delay` for staggered entry animations:
 * - `animate-slide-up` + `--delay: N` → slideUp with N*100ms delay
 * - `animate-scale-in` + `--delay: N` → scaleIn with N*100ms delay
 *
 * Example: style="--delay: 2" means animation starts after 200ms
 */
@Component({
    selector: 'app-workspace',
    standalone: true,
    imports: [RouterLink, CommonModule, MemberCardComponent, ActivityItemComponent, RoleChangeModalComponent, RemoveMemberModalComponent, DeleteWorkspaceModalComponent, TransferOwnershipModalComponent, InviteModalComponent, AssignmentsModalComponent, SettingsPanelComponent, ActivityDetailModalComponent, WeeklyDigestComponent],
    template: `
    <!-- ================================================================
         WORKSPACE PAGE CONTAINER
         - (click)="closeMemberMenu()" closes any open member dropdown
           when clicking outside the menu
         ================================================================ -->
    <div class="workspace-page" (click)="closeMemberMenu()">
      <!-- ============================================================
           SECTION 1: HEADER
           - Workspace logo (initials), name, plan badge
           - Invite button opens invite modal
           ============================================================ -->
      <header class="workspace-header animate-slide-up" style="--delay: 0">
        <div class="workspace-identity">
          <!-- Logo: First 2 letters of workspace name -->
          <div class="workspace-logo animate-scale-in" style="--delay: 1">{{ workspaceInitials() }}</div>
          <div class="workspace-info">
            <h1 class="workspace-name">{{ workspace().name }}</h1>
            <!-- Plan badge: Free, Starter, Professional, Enterprise -->
            <span class="workspace-plan">
              <span class="plan-badge">{{ planName() }}</span>
            </span>
          </div>
        </div>
        <div class="workspace-actions">
          <!-- Primary CTA: Opens 2-step invite modal -->
          <button class="btn-invite" (click)="openInviteModal()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
              <circle cx="8.5" cy="7" r="4"/>
              <path d="M20 8v6m3-3h-6"/>
            </svg>
            Invite
          </button>
        </div>
      </header>

      <!-- ============================================================
           SECTION 2: USAGE BANNER
           - Word count with progress bar (hidden for unlimited plans)
           - Quick links to playbooks and decisions
           - Billing cycle reset date
           ============================================================ -->
      <section class="section usage-banner animate-slide-up" style="--delay: 1">
        <div class="usage-main">
          <div class="usage-primary">
            <!-- usageStats() is a computed signal from WorkspaceService -->
            <span class="usage-number">{{ formatNumber(usageStats().wordsUsed) }}</span>
            <!-- Only show limit for non-unlimited plans -->
            @if (!usageStats().isUnlimited) {
              <span class="usage-separator">/</span>
              <span class="usage-total">{{ formatNumber(usageStats().wordLimit) }}</span>
            }
            <span class="usage-unit">words</span>
          </div>
          <!-- Progress bar (hidden for Enterprise/unlimited) -->
          @if (!usageStats().isUnlimited) {
            <div class="usage-progress-inline">
              <div class="progress-bar-inline">
                <div class="progress-fill-inline" [style.width.%]="usageStats().wordsPercentage"></div>
              </div>
              <span class="usage-percentage">{{ usageStats().wordsPercentage }}%</span>
            </div>
          }
        </div>
        <!-- Quick stats row with links -->
        <div class="usage-meta">
          <span class="meta-item">Resets {{ nextBillingDate() }}</span>
          <span class="meta-dot"></span>
          <a class="meta-item meta-link" routerLink="/playbooks">{{ playbookCount() }} playbooks</a>
          <span class="meta-dot"></span>
          <a class="meta-item meta-link" routerLink="/records">{{ recordCount() }} records</a>
        </div>
      </section>

      <!-- ============================================================
           SECTION 2b: RECORDS ANALYTICS
           - Granularity breakdown (TERM / PHRASE / SENTENCE)
           - Usage stats, stale records warning
           ============================================================ -->
      @if (recordAnalytics().active > 0) {
        <section class="section records-analytics animate-slide-up" style="--delay: 1">
          <div class="section-header-stacked">
            <div class="section-title-row">
              <span class="label-editorial">Records</span>
              <a routerLink="/records" class="view-all-link">View all</a>
            </div>
          </div>
          <div class="analytics-grid">
            <div class="analytics-stat">
              <span class="stat-number">{{ recordAnalytics().active }}</span>
              <span class="stat-label">Active</span>
            </div>
            <div class="analytics-stat">
              <span class="stat-number">{{ recordAnalytics().terms }}</span>
              <span class="stat-label">Terms</span>
            </div>
            <div class="analytics-stat">
              <span class="stat-number">{{ recordAnalytics().phrases }}</span>
              <span class="stat-label">Phrases</span>
            </div>
            <div class="analytics-stat">
              <span class="stat-number">{{ recordAnalytics().sentences }}</span>
              <span class="stat-label">Sentences</span>
            </div>
            <div class="analytics-stat">
              <span class="stat-number">{{ recordAnalytics().totalUsage }}</span>
              <span class="stat-label">Matches</span>
            </div>
            @if (recordAnalytics().disabled > 0) {
              <div class="analytics-stat analytics-stat--muted">
                <span class="stat-number">{{ recordAnalytics().disabled }}</span>
                <span class="stat-label">Disabled</span>
              </div>
            }
          </div>
          @if (recordAnalytics().topRecord && recordAnalytics().topRecord!.count > 0) {
            <div class="analytics-meta">
              <span class="meta-highlight">Top record:</span>
              "{{ recordAnalytics().topRecord!.sourceText }}" ({{ recordAnalytics().topRecord!.count }}&times;)
            </div>
          }
          @if (recordAnalytics().staleCount > 0) {
            <div class="analytics-warning">
              <span class="warning-dot"></span>
              {{ recordAnalytics().staleCount }} stale record{{ recordAnalytics().staleCount !== 1 ? 's' : '' }} (unused &gt;6 months)
              <a routerLink="/records" [queryParams]="{filter: 'stale'}" class="warning-action">Review</a>
            </div>
          }
        </section>
      }

      <!-- ============================================================
           SECTION 3: TWO-COLUMN LAYOUT
           - Left (60%): Activity feed with category filters
           - Right (40%): Team members grid with search
           ============================================================ -->
      <div class="two-column-layout">

        <!-- ========================================================
             ACTIVITY SECTION (Left Column)
             - Filter chips: All, Translation, Decision, Playbook, Team
             - Activity list using shared ActivityItemComponent
             ======================================================== -->
        <section class="section activity-section animate-slide-up" style="--delay: 2">
          <div class="section-header-stacked">
            <div class="section-title-row">
              <span class="label-editorial">Activity</span>
              <!-- Links to full activity page (/workspace/activity) -->
              <a routerLink="/workspace/activity" class="view-all-link">View all</a>
            </div>
            <!-- Filter chips - activityFilter is a signal -->
            <div class="activity-filters" role="radiogroup" aria-label="Activity category filter">
              @for (filter of activityFilters; track filter.value; let i = $index) {
                <button
                  class="filter-chip"
                  role="radio"
                  [attr.aria-checked]="activityFilter() === filter.value"
                  [class.active]="activityFilter() === filter.value"
                  [attr.tabindex]="activityFilter() === filter.value ? 0 : -1"
                  (click)="activityFilter.set(filter.value)"
                  (keydown.arrowRight)="focusNextFilter(i, $event)"
                  (keydown.arrowLeft)="focusPrevFilter(i, $event)"
                >
                  {{ filter.label }}
                </button>
              }
            </div>
          </div>

          <!-- Weekly Digest Summary -->
          <app-weekly-digest />

          <!-- Activity list - uses filteredActivities computed signal -->
          @if (filteredActivities().length > 0) {
            <div class="activity-list" role="list" aria-label="Recent activity">
              @for (activity of filteredActivities(); track activity.id) {
                <!-- SHARED COMPONENT: app-activity-item
                     - Handles icon, description, timestamp formatting
                     - variant="compact" for dashboard view -->
                <app-activity-item [activity]="activity" variant="compact" />
              }
            </div>
          } @else {
            <!-- Empty state when no activities match filter -->
            <div class="empty-state-editorial">
              <div class="empty-icon">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                  <path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
                </svg>
              </div>
              @if (activityFilter() === 'all') {
                <p class="empty-title">Your team's first week together</p>
                <p class="empty-subtitle">Start translating to see activity appear here.</p>
                <a routerLink="/translate" class="empty-cta">Create First Translation</a>
              } @else {
                <p class="empty-title">No {{ activityFilter() }} activity</p>
                <p class="empty-subtitle">No recent activity in this category.</p>
              }
            </div>
          }
        </section>

        <!-- Team Section (Right - Secondary) -->
        <section class="section team-section animate-slide-up" style="--delay: 3">
          <div class="section-header-stacked">
            <div class="section-title-row">
              <span class="label-editorial">Team</span>
              <a routerLink="/workspace/team" class="view-all-link">View all</a>
            </div>
            <div class="team-stats">
              <span class="stat-pill">{{ totalMemberCount() }} members</span>
              <span class="stat-pill reviewers">{{ totalReviewerCount() }} reviewers</span>
              <a routerLink="/workspace/groups" class="stat-pill groups">Groups</a>
            </div>
          </div>

          <!-- Member Search -->
          <div class="member-search-container">
            <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="11" cy="11" r="8"/>
              <path d="M21 21l-4.35-4.35"/>
            </svg>
            <input
              type="text"
              class="member-search-input"
              placeholder="Search members by name or email..."
              aria-label="Search members by name or email"
              [value]="memberSearchQuery()"
              (input)="onMemberSearchInput(getInputValue($event))"
            />
            @if (memberSearchQuery()) {
              <button class="search-clear" (click)="onMemberSearchInput('')" aria-label="Clear search">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            }
          </div>

          <div class="team-list" role="list" aria-label="Team members">
            @for (member of displayedMembers(); track member.id) {
              <app-member-card
                [member]="member"
                [currentUserId]="currentUserId()"
                [showAssignments]="true"
                [menuOpen]="activeMemberMenu() === member.id"
                [isSelected]="selectedMember()?.id === member.id"
                (select)="selectMember($event)"
                (menuToggle)="toggleMemberMenu($event.memberId, $event.event)"
                (menuClose)="closeMemberMenu()"
                (changeRole)="openRoleChangeModal($event)"
                (toggleReviewer)="toggleReviewerStatus($event)"
                (manageAssignments)="openAssignmentModal($event)"
                (removeMember)="confirmRemoveMember($event)"
                (transferOwnership)="openTransferDialog()"
              />
            }

            <!-- Show more / Search results info -->
            @if (memberSearchQuery()) {
              <div class="search-results-info" aria-live="polite">
                {{ displayedMembers().length }} result{{ displayedMembers().length === 1 ? '' : 's' }} for "{{ memberSearchQuery() }}"
              </div>
            } @else if (totalMemberCount() > displayedMembers().length) {
              <div class="show-more-hint">
                Showing {{ displayedMembers().length }} of {{ totalMemberCount() }} members. Use search to find specific people.
              </div>
            }

            <!-- Pending Invitations -->
            @if (pendingInvitations().length > 0 && !memberSearchQuery()) {
              <div class="pending-divider">
                <span>Pending Invitations ({{ pendingInvitations().length }})</span>
              </div>
              @for (member of pendingInvitations(); track member.id) {
                <app-member-card
                  [member]="member"
                  [currentUserId]="currentUserId()"
                  [isPending]="true"
                  (resendInvite)="resendInvitation($event)"
                  (cancelInvite)="cancelInvitation($event)"
                />
              }
            }

            <!-- Empty team state -->
            @if (totalMemberCount() === 1 && !memberSearchQuery()) {
              <div class="team-empty-hint">
                <p>You're the only member.</p>
                <button class="empty-invite-btn" (click)="openInviteModal()">Invite your team</button>
              </div>
            }

            <!-- No search results -->
            @if (memberSearchQuery() && displayedMembers().length === 0) {
              <div class="no-results">
                <p>No members found matching "{{ memberSearchQuery() }}"</p>
              </div>
            }
          </div>
        </section>
      </div>

      <!-- Settings Section -->
      <app-settings-panel
        [workspace]="workspace()"
        [totalMemberCount]="totalMemberCount()"
        [transferableMembers]="transferableMembers()"
        (transferRequested)="openTransferDialog()"
        (deleteRequested)="openDeleteDialog()"
        (nameUpdated)="onWorkspaceNameUpdated($event)"
        (planUpgradeRequested)="upgradePlan()"
      />

    </div>

    <!-- Modal Templates (rendered via ModalService at app root) -->

    <!-- Transfer Ownership Modal Template -->
    <ng-template #transferModalTpl>
      <app-transfer-ownership-modal
        [workspaceName]="workspace().name"
        [transferableMembers]="transferableMembers()"
        [isTransferring]="isTransferring()"
        (cancel)="closeTransferDialog()"
        (confirmTransfer)="onTransferConfirm($event)"
      />
    </ng-template>

    <!-- Delete Workspace Modal Template -->
    <ng-template #deleteModalTpl>
      <app-delete-workspace-modal
        [workspace]="workspace()"
        [memberCount]="totalMemberCount()"
        [isDeleting]="isDeleting()"
        (cancel)="closeDeleteDialog()"
        (confirmDelete)="deleteWorkspace()"
      />
    </ng-template>

    <!-- Invite Modal Header Steps -->
    <ng-template #inviteHeaderStepsTpl>
      <!-- Delegated to invite modal child component -->
    </ng-template>

    <!-- Invite Modal Template -->
    <ng-template #inviteModalTpl>
      <app-invite-modal
        #inviteModalChild
        [allPlaybooks]="allPlaybooks()"
        (close)="closeInviteModal()"
        (inviteSent)="onInviteSent($event)"
        (csvInvitesSent)="onCsvInvitesSent($event)"
      />
    </ng-template>

    <!-- Role Change Modal Template -->
    <ng-template #roleChangeModalTpl>
      @if (selectedMember(); as member) {
        <app-role-change-modal
          [member]="member"
          (cancel)="closeRoleChangeModal()"
          (confirm)="onRoleChangeConfirm($event)"
        />
      }
    </ng-template>

    <!-- Remove Member Modal Template -->
    <ng-template #removeModalTpl>
      @if (selectedMember(); as member) {
        <app-remove-member-modal
          [member]="member"
          (cancel)="closeRemoveModal()"
          (confirm)="removeMember()"
        />
      }
    </ng-template>

    <!-- Member Assignment Modal Template -->
    <ng-template #assignmentModalTpl>
      @if (assignmentMember(); as member) {
        <app-assignments-modal
          #assignmentModalChild
          [member]="member"
          (done)="closeAssignmentModal()"
        />
      }
    </ng-template>

    <!-- Activity Detail Modal Template -->
    <ng-template #activityDetailModalTpl>
      @if (selectedActivity(); as activity) {
        <app-activity-detail-modal
          [activity]="activity"
          (close)="closeActivityDetailModal()"
        />
      }
    </ng-template>
  `,
    styleUrl: './workspace.component.css'
})
export class WorkspaceComponent implements OnInit, OnDestroy {

    // ============================================================================
    // DEPENDENCY INJECTION
    // ============================================================================
    // Using Angular 17+ inject() function instead of constructor injection
    // Benefits: Less boilerplate, works in field initializers

    /** Core workspace state and API operations */
    private workspaceService = inject(WorkspaceService);

    /** Translation decision data (for decision count) */
    private recordService = inject(RecordService);

    /** Playbook data (for playbook count and assignment options) */
    private playbookService = inject(PlaybookService);

    /** Current user authentication state */
    private authService = inject(AuthService);

    /** Toast notification service */
    private toastService = inject(ToastService);

    /** Global modal service (renders modals at app root) */
    private modalService = inject(ModalService);


    /** Router for programmatic navigation */
    private router = inject(Router);

    /** Route for query parameter handling */
    private route = inject(ActivatedRoute);

    /** Destroy reference for RxJS subscription cleanup */
    private destroyRef = inject(DestroyRef);

    // ============================================================================
    // VIEW CHILD REFERENCES
    // ============================================================================
    // Template references for modals (ng-template elements)
    // These are rendered by ModalService at app root level

    /** Invite modal template (2-step flow) */
    @ViewChild('inviteModalTpl') inviteModalTpl!: TemplateRef<any>;

    /** Invite modal header with step indicators */
    @ViewChild('inviteHeaderStepsTpl') inviteHeaderStepsTpl!: TemplateRef<any>;

    /** Invite modal child component reference */
    @ViewChild('inviteModalChild') inviteModalChild?: InviteModalComponent;

    /** Role change confirmation modal */
    @ViewChild('roleChangeModalTpl') roleChangeModalTpl!: TemplateRef<any>;

    /** Member removal confirmation modal */
    @ViewChild('removeModalTpl') removeModalTpl!: TemplateRef<any>;

    /** Reviewer assignment management modal */
    @ViewChild('assignmentModalTpl') assignmentModalTpl!: TemplateRef<any>;
    @ViewChild('assignmentModalChild') assignmentModalChild?: AssignmentsModalComponent;

    /** Ownership transfer modal */
    @ViewChild('transferModalTpl') transferModalTpl!: TemplateRef<any>;

    /** Workspace deletion modal (danger zone) */
    @ViewChild('deleteModalTpl') deleteModalTpl!: TemplateRef<any>;

    /** Activity detail view modal */
    @ViewChild('activityDetailModalTpl') activityDetailModalTpl!: TemplateRef<any>;

    // ============================================================================
    // LIFECYCLE HOOKS
    // ============================================================================

    /**
     * ngOnInit - Handle deep links with query parameters
     *
     * Supports URLs like:
     * - /workspace?action=invite → Opens invite modal
     * - /workspace?action=transfer → Opens transfer dialog
     * - /workspace?action=assignments&memberId=123 → Opens assignment modal
     *
     * This allows other parts of the app to link directly to actions.
     */
    ngOnInit(): void {
        // Debounced server-side member search for large workspaces
        this.memberSearchSubject.pipe(
            debounceTime(300),
            distinctUntilChanged(),
            switchMap(query => {
                if (!query.trim()) { this.serverSearchResults.set([]); return []; }
                return from(this.workspaceService.searchMembersAsync(query, 20));
            }),
            takeUntilDestroyed(this.destroyRef),
        ).subscribe(results => {
            if (Array.isArray(results)) this.serverSearchResults.set(results);
        });

        this.route.queryParams
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(params => {
                const action = params['action'];
                if (!action) return;

                // Small delay to ensure ViewChild templates are ready
                setTimeout(() => {
                    if (action === 'invite') {
                        this.openInviteModal();
                    } else if (action === 'transfer') {
                        this.openTransferDialog();
                    } else if (action === 'assignments' && params['memberId']) {
                        const member = this.activeMembers().find(m => m.id === params['memberId']);
                        if (member) {
                            this.openAssignmentModal(member);
                        }
                    }
                }, 100);

                // Clear the query param to prevent re-triggering on navigation
                this.router.navigate([], {
                    relativeTo: this.route,
                    queryParams: {},
                    replaceUrl: true
                });
            });
    }

    ngOnDestroy(): void {
        // Cleanup handled by takeUntilDestroyed
    }

    // ============================================================================
    // STATE: WORKSPACE DATA (from WorkspaceService)
    // ============================================================================
    // These are direct references to signals from WorkspaceService
    // They update automatically when the service state changes

    /** Current workspace object (name, plan, settings). */
    workspace = this.workspaceService.workspace;

    /** Active (non-pending) workspace members. */
    activeMembers = this.workspaceService.activeMembers;

    /** Members with pending invitation status. */
    pendingInvitations = this.workspaceService.pendingInvitations;

    /** Workspace usage statistics (words used, limit, percentage). */
    usageStats = this.workspaceService.usageStats;

    /** Recent workspace activity entries for the feed. */
    recentActivities = this.workspaceService.recentActivities;

    // ============================================================================
    // STATE: ACTIVITY FEED
    // ============================================================================

    /**
     * Current activity filter selection
     * Controls which activities are shown in the feed
     * @see filteredActivities for the computed filtered list
     */
    activityFilter = signal<'all' | 'translation' | 'memory' | 'playbook' | 'team'>('all');

    /**
     * Filter chip options for activity feed
     * Each maps to an activity category
     */
    activityFilters = [
        { value: 'all' as const, label: 'All' },
        { value: 'translation' as const, label: 'Translation' },
        { value: 'memory' as const, label: 'Memory' },
        { value: 'playbook' as const, label: 'Playbook' },
        { value: 'team' as const, label: 'Team' }
    ];

    /**
     * Computed: Filtered activities based on selected category
     *
     * Uses getActivityCategory() to map activity types to categories:
     * - translation: translation_completed, translation_started, etc.
     * - memory: memory_created, memory_updated, import_batch_completed, etc.
     * - playbook: playbook_created, playbook_updated, etc.
     * - team: member_joined, member_removed, role_changed, etc.
     */
    filteredActivities = computed(() => {
        const filter = this.activityFilter();
        const activities = this.recentActivities();

        if (filter === 'all') return activities;

        return activities.filter(activity => {
            const category = this.getActivityCategory(activity.type);
            return category === filter;
        });
    });

    // ============================================================================
    // STATE: TEAM MEMBERS
    // ============================================================================

    /** Total member count (for scalable pagination) */
    totalMemberCount = this.workspaceService.totalMemberCount;

    /** Total reviewer count (shown in stats) */
    totalReviewerCount = this.workspaceService.totalReviewerCount;

    /** Current authenticated user ID (for "You" badge, ownership checks) */
    currentUserId = this.authService.currentUserId;

    /** Playbook count from PlaybookService */
    playbookCount = computed(() => this.playbookService.userPlaybooks().length);

    /** Record count from RecordService */
    recordCount = this.recordService.recordCount;

    /** Records analytics computed from in-memory records */
    recordAnalytics = computed(() => {
        const records = this.recordService.records();
        const now = Date.now();
        const sixMonths = 6 * 30 * 24 * 60 * 60 * 1000;
        const staleThreshold = new Date(now - sixMonths).toISOString();

        const active = records.filter(r => !r.disabledAt);
        const staleCount = active.filter(r =>
            !r.lastUsedAt || r.lastUsedAt < staleThreshold,
        ).length;
        const totalUsage = active.reduce((sum, r) => sum + r.usageCount, 0);
        const topRecord = active.reduce<{ sourceText: string; count: number } | null>(
            (best, r) => (!best || r.usageCount > best.count)
                ? { sourceText: r.sourceText, count: r.usageCount } : best, null,
        );

        return {
            active: active.length,
            disabled: records.length - active.length,
            terms: active.filter(r => r.granularity === 'TERM').length,
            phrases: active.filter(r => r.granularity === 'PHRASE').length,
            sentences: active.filter(r => r.granularity === 'SENTENCE').length,
            totalUsage,
            staleCount,
            topRecord,
        };
    });

    /**
     * Member search query for filtering team list
     * Filters by name or email
     */
    memberSearchQuery = signal('');

    /** Server-side search results for large workspaces (50k+ members). */
    private serverSearchResults = signal<WorkspaceMember[]>([]);
    private memberSearchSubject = new Subject<string>();

    /** Maximum members shown without search (pagination) */
    readonly maxDisplayedMembers = 10;

    /**
     * Computed: Members to display in the grid
     *
     * Logic:
     * - If search query + server results: Show server results (large workspace)
     * - If search query + no server results: Filter local, limit to 20
     * - If no query: Show first 10 members
     */
    displayedMembers = computed(() => {
        const query = this.memberSearchQuery().toLowerCase().trim();
        const all = this.activeMembers();

        if (query) {
            const serverResults = this.serverSearchResults();
            if (serverResults.length > 0) return serverResults;
            return all.filter(m =>
                m.name.toLowerCase().includes(query) ||
                m.email.toLowerCase().includes(query)
            ).slice(0, 20);
        }

        return all.slice(0, this.maxDisplayedMembers);
    });

    // ============================================================================
    // STATE: LANGUAGE & PLAYBOOK DATA
    // ============================================================================

    /** All playbooks (for invite modal CSV handling) */
    allPlaybooks = this.playbookService.playbooks;

    // ============================================================================
    // HELPER METHODS: Language Formatting
    // ============================================================================


    // ============================================================================
    // COMPUTED: UI DISPLAY VALUES
    // ============================================================================

    /**
     * Workspace initials for logo display
     * @example "ACME Corp" → "AC", "Marketing" → "MA"
     */
    workspaceInitials = computed(() => {
        const name = this.workspace().name;
        if (!name || name.trim().length === 0) {
            return '??';
        }
        const words = name.trim().split(/\s+/);
        if (words.length >= 2 && words[0].length > 0 && words[1].length > 0) {
            return (words[0][0] + words[1][0]).toUpperCase();
        }
        return name.substring(0, Math.min(2, name.length)).toUpperCase();
    });

    /**
     * Plan display name
     * @example 'professional' → 'Professional'
     */
    planName = computed(() => PLAN_DISPLAY_NAMES[this.workspace().plan]);

    /**
     * Next billing date (1st of next month)
     * @example "Feb 1"
     */
    nextBillingDate = computed(() => {
        const now = new Date();
        const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        return nextMonth.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    });

    // ============================================================================
    // INVITE MODAL (delegated to InviteModalComponent)
    // ============================================================================

    /** Opens the 2-step invite modal and resets the child component state. */
    openInviteModal(): void {
        this.modalService.open({
            title: 'Invite Team Member',
            template: this.inviteModalTpl,
            headerExtra: this.inviteModalChild?.headerStepsTpl,
            size: 'wide'
        });
        // Reset child state after modal is opened (next tick so ViewChild is available)
        setTimeout(() => this.inviteModalChild?.reset(), 0);
    }

    /** Closes the invite modal. */
    closeInviteModal(): void {
        this.modalService.close();
    }

    /**
     * Processes a manual invite submission — invites each email and optionally
     * assigns reviewer playbooks/languages. Shows a success or error toast.
     *
     * @param data — Invite payload with emails, role, review flag, and assignments
     */
    async onInviteSent(data: { emails: string[]; role: InvitableRole; canReview: boolean; playbooks: string[]; languages: Array<{ source: string; target: string }> }): Promise<void> {
        const { emails, role, canReview, playbooks, languages } = data;
        let successCount = 0;
        const failedEmails: string[] = [];

        for (const email of emails) {
            const result = await this.workspaceService.inviteMember({ email, role, canReview });
            if (result.success) {
                successCount++;
                if (canReview && result.data) {
                    await this.workspaceService.updateMemberAssignments(result.data, { playbooks, languages });
                }
            } else {
                failedEmails.push(email);
            }
        }

        if (failedEmails.length > 0) {
            this.toastService.error(`Failed to invite: ${failedEmails.join(', ')}`);
        }

        if (successCount > 0) {
            this.modalService.transformToSuccess({
                title: successCount === 1 ? 'Invitation Sent' : `${successCount} Invitations Sent`,
                message: successCount === 1
                    ? `We've sent an invitation to ${emails[0]}`
                    : `We've sent invitations to ${successCount} people`,
                subMessage: canReview
                    ? `They'll be able to review translations for ${playbooks.length} playbook(s) and ${languages.length} language pair(s).`
                    : `They'll receive emails with instructions to join as ${this.getRoleDisplay(role)}.`,
                buttonText: 'Done'
            });
        }
    }

    /**
     * Processes a CSV-based bulk invite — resolves playbook names to keys,
     * invites each row, and assigns reviewer details. Shows aggregate results.
     *
     * @param rows — Parsed CSV rows with member details, roles, and assignments
     */
    async onCsvInvitesSent(rows: Array<{ firstName: string; lastName: string; email: string; role: InvitableRole; isReviewer: boolean; playbooks: string[]; languagePairs: Array<{ source: string; target: string }> }>): Promise<void> {
        let successCount = 0;
        const failedRows: string[] = [];

        for (const row of rows) {
            const playbookKeys = row.playbooks
                .map(name => {
                    const playbook = this.allPlaybooks().find(p => p.name.toLowerCase() === name.toLowerCase());
                    return playbook?.playbookKey;
                })
                .filter((key): key is string => !!key);

            const result = await this.workspaceService.inviteMember({ email: row.email, role: row.role, canReview: row.isReviewer });
            if (!result.success) {
                failedRows.push(row.email);
                continue;
            }

            if (row.isReviewer && result.data && (playbookKeys.length > 0 || row.languagePairs.length > 0)) {
                await this.workspaceService.updateMemberAssignments(result.data, { playbooks: playbookKeys, languages: row.languagePairs });
            }
            successCount++;
        }

        if (failedRows.length > 0) {
            this.toastService.error(`Failed to invite ${failedRows.length} member${failedRows.length !== 1 ? 's' : ''}: ${failedRows.join(', ')}`);
        }

        this.modalService.transformToSuccess({
            title: 'Invitations Sent',
            message: `Successfully sent ${successCount} invitation${successCount !== 1 ? 's' : ''}`,
            subMessage: failedRows.length > 0
                ? `${failedRows.length} invitation${failedRows.length !== 1 ? 's' : ''} failed. Team members will receive emails with instructions to join.`
                : 'Team members will receive emails with instructions to join.',
            buttonText: 'Done'
        });
    }

    // ── Member Actions ──

    /** ID of the member whose action menu is currently open, or null. */
    activeMemberMenu = signal<string | null>(null);

    /** Currently selected member for role-change or removal modals. */
    selectedMember = signal<WorkspaceMember | null>(null);

    /** Pending new role selection inside the role-change modal. */
    newRole = signal<MemberRole>('editor');

    /** Roles available for role-change operations (excludes 'owner'). */
    changeableRoles: MemberRole[] = ['admin', 'editor', 'viewer'];

    /** Closes any open member action menu on document click. */
    @HostListener('document:click')
    closeMemberMenu(): void {
        this.activeMemberMenu.set(null);
    }

    /**
     * Toggles the action dropdown menu for a specific member card.
     *
     * @param memberId — The member whose menu to toggle
     * @param event — Click event, stopped to prevent document-level close
     */
    toggleMemberMenu(memberId: string, event: MouseEvent): void {
        event.stopPropagation();
        this.activeMemberMenu.set(
            this.activeMemberMenu() === memberId ? null : memberId
        );
    }

    /**
     * Opens the role-change modal pre-filled with the member's current role.
     *
     * @param member — The member whose role is being changed
     */
    openRoleChangeModal(member: WorkspaceMember): void {
        this.selectedMember.set(member);
        this.newRole.set(member.role);
        this.activeMemberMenu.set(null);
        this.modalService.open({
            title: 'Change Role',
            template: this.roleChangeModalTpl,
            size: 'sm'
        });
    }

    /** Closes the role-change modal and clears the selected member. */
    closeRoleChangeModal(): void {
        this.modalService.close();
        this.selectedMember.set(null);
    }

    /**
     * Confirms and applies a role change for the selected member.
     *
     * @param newRole — The new role to assign
     */
    async onRoleChangeConfirm(newRole: MemberRole): Promise<void> {
        const member = this.selectedMember();
        if (!member || newRole === member.role) return;

        const result = await this.workspaceService.updateMemberRole(member.id, newRole);
        this.closeRoleChangeModal();
        if (result.success) {
            this.toastService.success(`${member.name}'s role updated to ${ROLE_DISPLAY_NAMES[newRole]}`);
        } else {
            this.toastService.error(result.error?.message ?? 'Failed');
        }
    }

    /**
     * Opens the member-removal confirmation modal.
     *
     * @param member — The member to be removed
     */
    confirmRemoveMember(member: WorkspaceMember): void {
        this.selectedMember.set(member);
        this.activeMemberMenu.set(null);
        this.modalService.open({
            title: 'Remove Team Member',
            template: this.removeModalTpl,
            size: 'sm'
        });
    }

    /** Closes the removal confirmation modal. */
    closeRemoveModal(): void {
        this.modalService.close();
        this.selectedMember.set(null);
    }

    /** Executes the removal of the currently selected member. */
    async removeMember(): Promise<void> {
        const member = this.selectedMember();
        if (!member) return;

        const result = await this.workspaceService.removeMember(member.id);
        this.closeRemoveModal();
        if (result.success) {
            this.toastService.success(`${member.name} has been removed from the workspace`);
        } else {
            this.toastService.error(result.error?.message ?? 'Failed');
        }
    }

    /**
     * Re-sends an invitation email to a pending member.
     *
     * @param member — The pending member to resend to
     */
    async resendInvitation(member: WorkspaceMember): Promise<void> {
        const result = await this.workspaceService.resendInvitation(member.id);
        if (result.success) {
            this.toastService.success(`Invitation resent to ${member.email}`);
        } else {
            this.toastService.error(result.error?.message ?? 'Failed');
        }
    }

    /**
     * Cancels a pending invitation.
     *
     * @param member — The pending member whose invite is cancelled
     */
    async cancelInvitation(member: WorkspaceMember): Promise<void> {
        const result = await this.workspaceService.cancelInvitation(member.id);
        if (result.success) {
            this.toastService.info(`Invitation to ${member.email} cancelled`);
        } else {
            this.toastService.error(result.error?.message ?? 'Failed');
        }
    }

    /**
     * Toggles selection of a member card (for future detail-panel use).
     *
     * @param member — The member to select or deselect
     */
    selectMember(member: WorkspaceMember): void {
        if (this.selectedMember()?.id === member.id) {
            this.selectedMember.set(null);
        } else {
            this.selectedMember.set(member);
        }
    }

    /**
     * Toggles a member's reviewer status and shows a toast notification.
     *
     * @param member — The member whose reviewer status is toggled
     */
    async toggleReviewerStatus(member: WorkspaceMember): Promise<void> {
        const result = await this.workspaceService.toggleReviewerStatus(member.id);
        if (result.success) {
            this.toastService.success(
                result.data
                    ? `${member.name} is now a reviewer`
                    : `${member.name} is no longer a reviewer`
            );
        } else {
            this.toastService.error(result.error?.message ?? 'Failed');
        }
        this.activeMemberMenu.set(null);
    }

    // ── Member Assignment Modal ──

    /** The member currently being managed in the assignments modal, or null. */
    assignmentMember = signal<WorkspaceMember | null>(null);

    /**
     * Opens the reviewer-assignment modal for a specific member.
     *
     * @param member — The member whose playbook/language assignments are managed
     */
    openAssignmentModal(member: WorkspaceMember): void {
        this.assignmentMember.set(member);
        this.activeMemberMenu.set(null);
        this.modalService.open({
            title: 'Manage Assignments',
            template: this.assignmentModalTpl,
            size: 'lg'
        });
        setTimeout(() => this.assignmentModalChild?.init(member), 0);
    }

    /** Closes the assignments modal and clears the assignment member. */
    closeAssignmentModal(): void {
        this.modalService.close();
        this.assignmentMember.set(null);
    }

    // ── Settings & Danger Zone ──

    /** Whether an ownership transfer is currently in progress. */
    isTransferring = signal(false);

    /** Whether a workspace deletion is currently in progress. */
    isDeleting = signal(false);

    /** Active, non-owner members eligible to receive workspace ownership. */
    transferableMembers = computed(() =>
        this.activeMembers().filter(m => m.status === 'active' && m.role !== 'owner')
    );

    /**
     * Persists a workspace name change and shows a success toast.
     *
     * @param name — The new workspace name
     */
    onWorkspaceNameUpdated(name: string): void {
        this.workspaceService.updateWorkspace({ name });
        this.toastService.success('Workspace name updated');
    }

    /** Opens the ownership-transfer modal. */
    openTransferDialog(): void {
        this.modalService.open({
            title: 'Transfer Ownership',
            template: this.transferModalTpl,
            size: 'md'
        });
    }

    /** Closes the ownership-transfer modal and resets the transferring flag. */
    closeTransferDialog(): void {
        this.modalService.close();
        this.isTransferring.set(false);
    }

    /** Opens the workspace-deletion confirmation modal. */
    openDeleteDialog(): void {
        this.modalService.open({
            title: `Delete "${this.workspace().name}"?`,
            template: this.deleteModalTpl,
            size: 'md'
        });
    }

    /** Closes the workspace-deletion modal and resets the deleting flag. */
    closeDeleteDialog(): void {
        this.modalService.close();
        this.isDeleting.set(false);
    }

    /**
     * Confirms ownership transfer to a new owner.
     *
     * @param newOwner — The member receiving ownership
     */
    async onTransferConfirm(newOwner: WorkspaceMember): Promise<void> {
        this.isTransferring.set(true);
        const result = await this.workspaceService.transferOwnership(newOwner.id);
        if (result.success) {
            this.toastService.success(`Ownership transferred to ${newOwner.name}`);
        } else {
            this.toastService.error(result.error?.message ?? 'Failed');
        }
        this.closeTransferDialog();
    }

    /** Executes workspace deletion and navigates to root on success. */
    deleteWorkspace(): void {
        this.isDeleting.set(true);
        const result = this.workspaceService.deleteWorkspace();
        if (result.success) {
            this.toastService.success('Workspace deleted');
            this.closeDeleteDialog();
            this.router.navigate(['/']);
        } else {
            this.toastService.error(result.error.message);
            this.isDeleting.set(false);
        }
    }

    /** Shows a placeholder toast for plan upgrade (not yet implemented). */
    upgradePlan(): void {
        this.toastService.info('Plan upgrades coming soon. Contact support for enterprise pricing.');
    }

    // ── Display Helpers ──

    /**
     * Returns the human-readable display name for a member role.
     *
     * @param role — The role key (e.g. 'admin', 'member')
     * @returns Display name (e.g. 'Admin', 'Member')
     */
    getRoleDisplay(role: MemberRole): string {
        return ROLE_DISPLAY_NAMES[role];
    }

    /**
     * Returns a short description of what a role can do.
     *
     * @param role — The role key
     * @returns One-line role description
     */
    getRoleDescription(role: MemberRole): string {
        switch (role) {
            case 'owner': return 'Full access, can delete workspace';
            case 'admin': return 'Can manage members and workspace settings';
            case 'member': return 'Can translate and contribute to the workspace';
            default: return '';
        }
    }

    /**
     * Formats a number with locale-appropriate separators.
     *
     * @param num — The number to format
     * @returns Formatted string (e.g. "12,450")
     */
    formatNumber(num: number): string {
        return num.toLocaleString();
    }

    /**
     * Formats a timestamp into a relative time string.
     *
     * @param timestamp — ISO 8601 timestamp
     * @returns Relative time string (e.g. "2 hours ago")
     */
    formatTime(timestamp: string): string {
        return formatRelativeTime(timestamp);
    }

    // ── Type-safe Event Handlers ──

    /** Handle member search input — updates signal + triggers debounced server search. */
    onMemberSearchInput(value: string): void {
        this.memberSearchQuery.set(value);
        this.serverSearchResults.set([]);
        this.memberSearchSubject.next(value.trim());
    }

    /**
     * Type-safe getter for input element value from event
     */
    getInputValue(event: Event): string {
        return (event.target as HTMLInputElement).value;
    }

    /**
     * Type-safe getter for checkbox checked state from event
     */
    getCheckboxChecked(event: Event): boolean {
        return (event.target as HTMLInputElement).checked;
    }

    /**
     * Type-safe getter for select element value from event
     */
    getSelectValue(event: Event): string {
        return (event.target as HTMLSelectElement).value;
    }


    /**
     * Maps an activity type to its category (translation, memory, playbook, team).
     *
     * @param type — The activity type enum value
     * @returns Category string for filter matching
     */
    getActivityCategory(type: WorkspaceActivity['type']): string {
        return getActivityCategoryUtil(type);
    }

    /**
     * Handles click on an activity feed item — navigates to the relevant
     * detail view or opens a detail modal depending on the activity type.
     *
     * @param activity — The clicked activity entry
     */
    handleActivityClick(activity: WorkspaceActivity): void {
        const meta = activity.metadata;

        switch (activity.type) {
            case 'translation_completed':
            case 'translation_approved':
            case 'translation_rejected':
                // Open translation detail modal
                this.selectedActivity.set(activity);
                this.modalService.open({
                    title: 'Translation Details',
                    template: this.activityDetailModalTpl,
                    size: 'lg'
                });
                break;

            case 'memory_created':
            case 'memory_learned':
            case 'memory_updated':
                // Navigate to decisions page
                this.router.navigate(['/decisions']);
                break;

            case 'playbook_created':
            case 'playbook_version_created':
                // Navigate to playbook detail
                const playbookMeta = meta as { playbookKey: string };
                this.router.navigate(['/playbooks', playbookMeta.playbookKey]);
                break;

            default:
                // For team activities, no action needed
                break;
        }
    }

    /** The activity currently displayed in the detail modal, or null. */
    selectedActivity = signal<WorkspaceActivity | null>(null);

    /** Closes the activity-detail modal and clears the selection. */
    closeActivityDetailModal(): void {
        this.modalService.close();
        this.selectedActivity.set(null);
    }

    // ============================================================================
    // KEYBOARD NAVIGATION
    // ============================================================================

    /** Cmd/Ctrl+I opens invite modal, / focuses search */
    @HostListener('document:keydown', ['$event'])
    onGlobalKeydown(event: KeyboardEvent): void {
        // Skip if modal is open or user is typing in an input
        if (this.modalService.isOpen()) return;
        const target = event.target as HTMLElement;
        const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

        if ((event.metaKey || event.ctrlKey) && event.key === 'i') {
            event.preventDefault();
            this.openInviteModal();
            return;
        }

        if (event.key === '/' && !isInput) {
            event.preventDefault();
            const searchInput = document.querySelector('.member-search-input') as HTMLInputElement;
            searchInput?.focus();
        }
    }

    /** Moves focus to the next filter chip (arrow right in radiogroup). */
    focusNextFilter(currentIndex: number, event: Event): void {
        event.preventDefault();
        const next = (currentIndex + 1) % this.activityFilters.length;
        this.activityFilter.set(this.activityFilters[next].value);
        this.focusFilterChip(next);
    }

    /** Moves focus to the previous filter chip (arrow left in radiogroup). */
    focusPrevFilter(currentIndex: number, event: Event): void {
        event.preventDefault();
        const prev = (currentIndex - 1 + this.activityFilters.length) % this.activityFilters.length;
        this.activityFilter.set(this.activityFilters[prev].value);
        this.focusFilterChip(prev);
    }

    /** Focuses a filter chip by index within the activity-filters container. */
    private focusFilterChip(index: number): void {
        setTimeout(() => {
            const chips = document.querySelectorAll('.activity-filters .filter-chip');
            (chips[index] as HTMLElement)?.focus();
        });
    }

}
