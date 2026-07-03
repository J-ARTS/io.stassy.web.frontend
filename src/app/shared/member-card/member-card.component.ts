import { Component, computed, input, output, signal, ChangeDetectionStrategy, OnDestroy } from '@angular/core';
import { WorkspaceMember } from '../models';
import { MemberMenuComponent } from '../member-menu/member-menu.component';
import { formatRelativeTime, getAvatarGradient } from '../utils/formatting.utils';

/**
 * Reusable member card component for displaying workspace members.
 * Used in workspace dashboard (compact) and team view (full).
 *
 * Variants:
 * - compact: Workspace dashboard style - smaller, simpler
 * - full: Team view style - shows assignments, different role badge styling
 */
@Component({
    selector: 'app-member-card',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MemberMenuComponent],
    template: `
        <div
            class="member-card"
            role="listitem"
            [attr.tabindex]="isPending() ? -1 : 0"
            [class.is-you]="isSelf()"
            [class.is-selected]="isSelected()"
            [class.is-pending]="isPending()"
            [class.variant-full]="variant() === 'full'"
            (click)="onCardClick()"
            (keydown.enter)="onCardClick()"
            (keydown.space)="onCardClick(); $event.preventDefault()"
        >
            <div
                class="member-avatar"
                [class.pending]="isPending()"
                [style.background]="isPending() ? null : avatarGradient()"
            >
                {{ member().initials }}
            </div>
            <div class="member-info">
                <div class="member-name">
                    @if (isPending()) {
                        {{ member().email }}
                    } @else {
                        {{ member().name }}
                    }
                    @if (isSelf() && !isPending()) {
                        <span class="you-badge">you</span>
                    }
                    @if (member().canReview) {
                        <span class="reviewer-badge">Reviewer</span>
                    }
                </div>
                @if (!isPending()) {
                    <div class="member-email">{{ member().email }}</div>
                } @else {
                    <div class="member-email">Invitation sent {{ formatTime(member().invitedAt) }}</div>
                }
                @if (showAssignments() && variant() === 'full' && hasAssignments()) {
                    <div class="member-assignments">
                        @if (member().reviewerPlaybooks.length > 0) {
                            <span class="assignment-tag">{{ member().reviewerPlaybooks.length }} playbook{{ member().reviewerPlaybooks.length > 1 ? 's' : '' }}</span>
                        }
                        @if (member().reviewerLanguagePairs.length > 0) {
                            <span class="assignment-tag">{{ member().reviewerLanguagePairs.length }} language pair{{ member().reviewerLanguagePairs.length > 1 ? 's' : '' }}</span>
                        }
                    </div>
                }
            </div>
            <div class="member-role">
                <span class="role-badge" [class]="'role-' + (isPending() ? 'pending' : member().role)">
                    {{ getRoleDisplay(member().role) }}
                </span>
            </div>

            @if (isPending()) {
                <div class="pending-actions">
                    <button class="pending-action-btn" (click)="onResendInvite($event)" title="Resend invitation" aria-label="Resend invitation">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                            <path d="M23 4v6h-6M1 20v-6h6"/>
                            <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
                        </svg>
                    </button>
                    @if (confirmingCancel()) {
                        <button class="pending-action-btn cancel confirming" (click)="onConfirmCancel($event)" title="Confirm cancel" aria-label="Confirm cancel invitation">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                <path d="M5 13l4 4L19 7"/>
                            </svg>
                        </button>
                    } @else {
                        <button class="pending-action-btn cancel" (click)="onCancelInvite($event)" title="Cancel invitation" aria-label="Cancel invitation">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                <path d="M18 6L6 18M6 6l12 12"/>
                            </svg>
                        </button>
                    }
                </div>
            } @else {
                <app-member-menu
                    [member]="member()"
                    [currentUserId]="currentUserId()"
                    [showAssignments]="showAssignments()"
                    [isOpen]="menuOpen()"
                    (toggle)="onMenuToggle($event)"
                    (close)="menuClose.emit()"
                    (changeRole)="changeRole.emit($event)"
                    (toggleReviewer)="toggleReviewer.emit($event)"
                    (manageAssignments)="manageAssignments.emit($event)"
                    (removeMember)="removeMember.emit($event)"
                    (transferOwnership)="transferOwnership.emit()"
                />
            }
        </div>
    `,
    styles: [`
        .member-card {
            display: flex;
            align-items: center;
            gap: var(--space-3);
            padding: var(--space-3);
            background: rgba(255, 255, 255, 0.4);
            border: 1px solid rgba(255, 255, 255, 0.25);
            border-radius: 0.75rem;
            transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .member-card.removing {
            opacity: 0;
            transform: translateX(-20px);
        }

        .member-card:hover {
            background: rgba(255, 255, 255, 0.6);
            box-shadow: var(--shadow-sm);
            transform: translateY(-1px);
        }

        .member-card.is-you {
            background: rgba(184, 115, 51, 0.05);
        }

        .member-card.is-you:hover {
            background: rgba(184, 115, 51, 0.08);
        }

        .member-card.is-selected {
            background: var(--warm-100);
            border-color: var(--copper);
        }

        .member-card.is-pending {
            opacity: 0.7;
        }

        /* Full variant (team view) specific styles */
        .member-card.variant-full {
            padding: var(--space-4);
            border: 1px solid var(--glass-surface-border);
            border-radius: 1rem;
            background: rgba(255, 255, 255, 0.55);
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
        }

        .member-card.variant-full:hover {
            background: rgba(255, 255, 255, 0.75);
            border-color: rgba(184, 115, 51, 0.15);
            box-shadow: var(--shadow-md);
            transform: translateY(-2px);
        }

        .member-card.variant-full.is-you {
            border-color: rgba(184, 115, 51, 0.15);
            background: rgba(184, 115, 51, 0.04);
        }

        .member-avatar {
            width: 36px;
            height: 36px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 10px;
            color: var(--white);
            font-family: var(--font-ui);
            font-size: var(--text-xs);
            font-weight: 600;
            flex-shrink: 0;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
        }

        .variant-full .member-avatar {
            width: 44px;
            height: 44px;
            border-radius: 0.75rem;
            font-size: var(--text-sm);
        }

        .member-avatar.pending {
            background: var(--warm-300) !important;
        }

        .member-info {
            flex: 1;
            min-width: 0;
        }

        .member-name {
            font-family: var(--font-ui);
            font-size: var(--text-sm);
            font-weight: 500;
            color: var(--charcoal);
            display: flex;
            align-items: center;
            gap: var(--space-2);
        }

        .you-badge {
            font-size: 0.5625rem;
            font-weight: 500;
            padding: 0.125rem 0.375rem;
            background: var(--copper);
            color: var(--white);
            border-radius: 4px;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }

        .reviewer-badge {
            display: inline-flex;
            align-items: center;
            padding: 0.125rem 0.375rem;
            background: var(--status-success-bg);
            color: var(--status-success);
            font-family: var(--font-ui);
            font-size: 0.625rem;
            font-weight: 500;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            border-radius: 4px;
            margin-left: var(--space-2);
        }

        .member-email {
            font-family: var(--font-ui);
            font-size: var(--text-xs);
            color: var(--muted);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            margin-top: 2px;
        }

        .member-assignments {
            display: flex;
            gap: var(--space-2);
            margin-top: var(--space-2);
        }

        .assignment-tag {
            padding: 2px 8px;
            background: var(--warm-100);
            color: var(--muted);
            font-size: 10px;
            border-radius: 4px;
        }

        .member-role {
            flex-shrink: 0;
        }

        /* Compact variant role badges */
        .role-badge {
            display: inline-block;
            padding: 0.25rem 0.5rem;
            font-family: var(--font-ui);
            font-size: 0.5625rem;
            font-weight: 500;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            border-radius: 4px;
        }

        .role-owner {
            background: rgba(184, 115, 51, 0.15);
            color: var(--copper-dark);
        }

        .role-admin {
            background: rgba(80, 72, 64, 0.1);
            color: var(--stone);
        }

        .role-member {
            background: rgba(80, 72, 64, 0.08);
            color: var(--stone);
        }

        .role-pending {
            background: var(--warm-200);
            color: var(--muted);
        }

        /* Full variant role badges - pill style */
        .variant-full .role-badge {
            padding: var(--space-1) var(--space-3);
            border-radius: 9999px;
            font-size: var(--text-xs);
        }

        .variant-full .role-badge.role-owner {
            background: linear-gradient(135deg, var(--copper), var(--copper-light));
            color: var(--white);
        }

        .variant-full .role-badge.role-admin {
            background: rgba(99, 102, 241, 0.1);
            color: #6366f1;
        }

        .variant-full .role-badge.role-member {
            background: var(--warm-100);
            color: var(--muted);
        }

        /* Pending Actions */
        .pending-actions {
            display: flex;
            gap: var(--space-2);
        }

        .pending-action-btn {
            width: 26px;
            height: 26px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: var(--white);
            border: 1px solid var(--border-light);
            border-radius: 6px;
            color: var(--muted);
            cursor: pointer;
            transition: all var(--duration-fast);
        }

        .pending-action-btn:hover {
            border-color: var(--copper);
            color: var(--copper);
        }

        .pending-action-btn.cancel:hover {
            border-color: var(--status-error);
            color: var(--status-error);
        }

        .pending-action-btn.confirming {
            background: rgba(196, 91, 71, 0.1);
            border-color: var(--status-error);
            color: var(--status-error);
        }
    `]
})
export class MemberCardComponent implements OnDestroy {
    // Inputs
    member = input.required<WorkspaceMember>();
    currentUserId = input.required<string>();
    variant = input<'compact' | 'full'>('compact');
    showAssignments = input<boolean>(false);
    isPending = input<boolean>(false);
    isSelected = input<boolean>(false);
    menuOpen = input<boolean>(false);

    // Outputs
    select = output<WorkspaceMember>();
    menuToggle = output<{ memberId: string; event: MouseEvent }>();
    menuClose = output<void>();
    changeRole = output<WorkspaceMember>();
    toggleReviewer = output<WorkspaceMember>();
    manageAssignments = output<WorkspaceMember>();
    removeMember = output<WorkspaceMember>();
    transferOwnership = output<void>();
    resendInvite = output<WorkspaceMember>();
    cancelInvite = output<WorkspaceMember>();

    // Cancel confirmation state
    confirmingCancel = signal(false);
    private cancelConfirmTimer: ReturnType<typeof setTimeout> | null = null;

    // Computed
    isSelf = computed(() => this.member().userId === this.currentUserId());

    avatarGradient = computed(() => getAvatarGradient(this.member().name));

    hasAssignments = computed(() => {
        const m = this.member();
        return m.reviewerPlaybooks.length > 0 || m.reviewerLanguagePairs.length > 0;
    });

    getRoleDisplay(role: string): string {
        const displayNames: Record<string, string> = {
            owner: 'Owner',
            admin: 'Admin',
            member: 'Member'
        };
        return displayNames[role] ?? role;
    }

    formatTime(dateStr: string | undefined): string {
        return formatRelativeTime(dateStr);
    }

    onCardClick(): void {
        if (!this.isPending()) {
            this.select.emit(this.member());
        }
    }

    onMenuToggle(event: MouseEvent): void {
        this.menuToggle.emit({ memberId: this.member().id, event });
    }

    onResendInvite(event: MouseEvent): void {
        event.stopPropagation();
        this.resendInvite.emit(this.member());
    }

    onCancelInvite(event: MouseEvent): void {
        event.stopPropagation();
        // First click: show confirmation state
        this.confirmingCancel.set(true);
        this.cancelConfirmTimer = setTimeout(() => {
            this.confirmingCancel.set(false);
        }, 3000);
    }

    onConfirmCancel(event: MouseEvent): void {
        event.stopPropagation();
        this.clearCancelTimer();
        this.confirmingCancel.set(false);
        this.cancelInvite.emit(this.member());
    }

    ngOnDestroy(): void {
        this.clearCancelTimer();
    }

    private clearCancelTimer(): void {
        if (this.cancelConfirmTimer) {
            clearTimeout(this.cancelConfirmTimer);
            this.cancelConfirmTimer = null;
        }
    }
}
