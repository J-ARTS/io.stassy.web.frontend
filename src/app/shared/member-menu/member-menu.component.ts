import { Component, computed, input, output, ChangeDetectionStrategy, ElementRef, inject } from '@angular/core';
import { WorkspaceMember } from '../models';

/**
 * Reusable 3-dot menu component for workspace members.
 * Handles different menu options based on member role and relationship to current user.
 *
 * Menu Types:
 * - 'owner-self': Owner viewing themselves - limited to assignments
 * - 'full': Non-owner member - full management options
 * - 'none': Owner viewing others or self viewing (no menu)
 */
@Component({
    selector: 'app-member-menu',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (menuType() !== 'none') {
            <div class="member-menu-container">
                <button
                    class="member-menu-btn"
                    (click)="onToggle($event)"
                    aria-label="Member options"
                    [attr.aria-expanded]="isOpen()"
                    aria-haspopup="menu"
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="1"/>
                        <circle cx="12" cy="5" r="1"/>
                        <circle cx="12" cy="19" r="1"/>
                    </svg>
                </button>

                @if (isOpen()) {
                    <div class="member-dropdown" role="menu"
                        (click)="$event.stopPropagation()"
                        (keydown.escape)="closeMenu($event)"
                        (keydown.arrowdown)="focusNextItem($event)"
                        (keydown.arrowup)="focusPrevItem($event)"
                    >
                        @if (menuType() === 'owner-self') {
                            <!-- Owner's Self Menu - Limited to assignments -->
                            <button class="dropdown-item" role="menuitem" (click)="manageAssignments.emit(member())">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
                                </svg>
                                Manage My Assignments
                            </button>
                            <button class="dropdown-item" role="menuitem" (click)="transferOwnership.emit()">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
                                    <circle cx="8.5" cy="7" r="4"/>
                                    <path d="M20 8v6m3-3h-6"/>
                                </svg>
                                Transfer Ownership
                            </button>
                        } @else {
                            <!-- Full Menu - For managing other non-owner members -->
                            <button class="dropdown-item" role="menuitem" (click)="changeRole.emit(member())">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M12 20h9m-9-4v4m0-4a4 4 0 100-8 4 4 0 000 8zM3 20h.01M7 20h.01"/>
                                </svg>
                                Change Role
                            </button>
                            <button class="dropdown-item" role="menuitem" (click)="toggleReviewer.emit(member())">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    @if (member().canReview) {
                                        <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
                                    } @else {
                                        <circle cx="12" cy="12" r="10"/>
                                        <path d="M9 12l2 2 4-4"/>
                                    }
                                </svg>
                                {{ member().canReview ? 'Remove Reviewer' : 'Make Reviewer' }}
                            </button>
                            @if (showAssignments()) {
                                <button class="dropdown-item" role="menuitem" (click)="manageAssignments.emit(member())">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
                                    </svg>
                                    Manage Assignments
                                </button>
                            }
                            <button class="dropdown-item dropdown-danger" role="menuitem" (click)="removeMember.emit(member())">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
                                    <circle cx="8.5" cy="7" r="4"/>
                                    <path d="M18 8l5 5m0-5l-5 5"/>
                                </svg>
                                Remove
                            </button>
                        }
                    </div>
                }
            </div>
        }
    `,
    styles: [`
        .member-menu-container {
            position: relative;
        }

        .member-menu-btn {
            width: 28px;
            height: 28px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: transparent;
            border: none;
            border-radius: 6px;
            color: var(--muted);
            opacity: 0.5;
            cursor: pointer;
            transition:
                background 0.15s ease,
                color 0.15s ease,
                opacity 0.15s ease,
                transform 0.15s cubic-bezier(0.16, 1, 0.3, 1);
        }

        :host-context(.member-card:hover) .member-menu-btn,
        :host-context(.member-card:focus-within) .member-menu-btn,
        .member-menu-btn:focus-visible {
            opacity: 1;
        }

        .member-menu-btn:hover {
            background: var(--warm-100);
            color: var(--charcoal);
            transform: scale(1.1);
        }

        .member-menu-btn:active {
            transform: scale(0.95);
        }

        /* Member Dropdown — Glass Floating */
        .member-dropdown {
            position: absolute;
            right: 0;
            top: 100%;
            margin-top: var(--space-1);
            background: var(--glass-floating);
            backdrop-filter: blur(var(--glass-blur-lg));
            -webkit-backdrop-filter: blur(var(--glass-blur-lg));
            border: 1px solid var(--glass-floating-border);
            border-radius: 10px;
            box-shadow: var(--shadow-lg);
            min-width: 160px;
            z-index: 100;
            animation: dropdownReveal 0.2s cubic-bezier(0.16, 1, 0.3, 1);
            transform-origin: top right;
        }

        .dropdown-item {
            position: relative;
            display: flex;
            align-items: center;
            gap: var(--space-2);
            width: 100%;
            padding: var(--space-3) var(--space-4);
            background: none;
            border: none;
            font-family: var(--font-ui);
            font-size: var(--text-sm);
            color: var(--charcoal);
            cursor: pointer;
            text-align: left;
            overflow: hidden;
            opacity: 0;
            animation: dropdownItemIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            transition: background 0.15s ease;
        }

        .dropdown-item:nth-child(1) { animation-delay: 0ms; }
        .dropdown-item:nth-child(2) { animation-delay: 30ms; }
        .dropdown-item:nth-child(3) { animation-delay: 60ms; }
        .dropdown-item:nth-child(4) { animation-delay: 90ms; }
        .dropdown-item:nth-child(5) { animation-delay: 120ms; }

        .dropdown-item::before {
            content: '';
            position: absolute;
            left: 0;
            top: 0;
            width: 3px;
            height: 100%;
            background: var(--copper);
            transform: scaleY(0);
            transition: transform 0.15s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .dropdown-item:first-child {
            border-radius: 7px 7px 0 0;
        }

        .dropdown-item:last-child {
            border-radius: 0 0 7px 7px;
        }

        .dropdown-item:hover {
            background: var(--warm-50);
        }

        .dropdown-item:focus-visible {
            box-shadow: var(--focus-ring);
            outline: none;
            background: var(--warm-50);
        }

        .dropdown-item:hover::before {
            transform: scaleY(1);
        }

        .dropdown-item svg {
            color: var(--muted);
            transition: color 0.15s ease;
        }

        .dropdown-item:hover svg {
            color: var(--copper);
        }

        .dropdown-danger {
            color: var(--status-error);
        }

        .dropdown-danger::before {
            background: var(--status-error);
        }

        .dropdown-danger svg {
            color: var(--status-error);
        }

        .dropdown-danger:hover {
            background: var(--status-error-bg);
        }

        @keyframes dropdownReveal {
            from {
                opacity: 0;
                transform: scale(0.95) translateY(-4px);
            }
            to {
                opacity: 1;
                transform: scale(1) translateY(0);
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
    `]
})
export class MemberMenuComponent {
    private readonly el = inject(ElementRef);

    // Inputs
    member = input.required<WorkspaceMember>();
    currentUserId = input.required<string>();
    showAssignments = input<boolean>(false);
    isOpen = input<boolean>(false);

    // Outputs
    toggle = output<MouseEvent>();
    close = output<void>();
    changeRole = output<WorkspaceMember>();
    toggleReviewer = output<WorkspaceMember>();
    manageAssignments = output<WorkspaceMember>();
    removeMember = output<WorkspaceMember>();
    transferOwnership = output<void>();

    /**
     * Determines which menu type to show based on member role and relationship to current user.
     * - 'owner-self': Current user is the owner viewing themselves
     * - 'full': Current user (admin/owner) viewing a non-owner member
     * - 'none': No menu should be shown (owner viewing other owners, or self viewing as non-owner)
     */
    menuType = computed(() => {
        const member = this.member();
        const isOwner = member.role === 'owner';
        const isSelf = member.userId === this.currentUserId();

        if (isOwner && isSelf) {
            return 'owner-self';
        }
        if (isOwner || isSelf) {
            return 'none';
        }
        return 'full';
    });

    onToggle(event: MouseEvent): void {
        event.stopPropagation();
        this.toggle.emit(event);
    }

    /** Closes the menu and returns focus to the trigger button. */
    closeMenu(event: Event): void {
        event.preventDefault();
        event.stopPropagation();
        this.close.emit();
        const btn = this.el.nativeElement.querySelector('.member-menu-btn') as HTMLElement;
        btn?.focus();
    }

    /** Moves focus to the next menu item. */
    focusNextItem(event: Event): void {
        event.preventDefault();
        const items = this.getMenuItems();
        const current = items.indexOf(document.activeElement as HTMLElement);
        const next = current < items.length - 1 ? current + 1 : 0;
        items[next]?.focus();
    }

    /** Moves focus to the previous menu item. */
    focusPrevItem(event: Event): void {
        event.preventDefault();
        const items = this.getMenuItems();
        const current = items.indexOf(document.activeElement as HTMLElement);
        const prev = current > 0 ? current - 1 : items.length - 1;
        items[prev]?.focus();
    }

    private getMenuItems(): HTMLElement[] {
        return Array.from(this.el.nativeElement.querySelectorAll('.dropdown-item'));
    }
}
