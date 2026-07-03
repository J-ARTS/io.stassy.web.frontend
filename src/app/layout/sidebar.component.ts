// ============================================================================
// SIDEBAR COMPONENT — Icon Rail (Brand Book v3)
// ============================================================================
// Narrow icon-only rail with floating capsule groups.

import { Component, signal, output, input, inject, computed } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { DomSanitizer } from '@angular/platform-browser';
import { AuthService } from '../features/auth/auth.service';
import { ReviewService } from '../features/review/review.service';
import { NotificationService } from '../core/notifications/notification.service';
import { NotificationPanelComponent } from './notification-panel/notification-panel.component';
import { isSafeSvg } from '../shared/utils/safe-html.utils';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, CommonModule, NotificationPanelComponent],
  template: `
    <aside class="sidebar-rail">
      <!-- Navigation Rail -->
      <nav class="rail-nav" aria-label="Primary navigation">
        <div class="rail-group rail-group--primary">
          @for (item of railNav(); track item.label) {
            <a [routerLink]="item.route"
               routerLinkActive="rail-item--active"
               #navActive="routerLinkActive"
               class="rail-item"
               [style.background]="navActive.isActive ? '#6b7078' : null"
               [style.color]="navActive.isActive ? '#ffffff' : null"
               [style.box-shadow]="navActive.isActive ? '0 14px 24px rgba(107, 112, 120, 0.24), 0 4px 10px rgba(107, 112, 120, 0.20), inset 0 1px 0 rgba(255, 255, 255, 0.16)' : null"
               [title]="item.label"
               [attr.aria-label]="item.label">
              <span class="rail-icon" [innerHTML]="safeIcon(item.icon)"></span>
              <span class="rail-label">{{ item.label }}</span>
            </a>
          }

          @if (canReview()) {
            <a routerLink="/review"
               routerLinkActive="rail-item--active"
               #reviewActive="routerLinkActive"
               class="rail-item"
               [style.background]="reviewActive.isActive ? '#6b7078' : null"
               [style.color]="reviewActive.isActive ? '#ffffff' : null"
               [style.box-shadow]="reviewActive.isActive ? '0 14px 24px rgba(107, 112, 120, 0.24), 0 4px 10px rgba(107, 112, 120, 0.20), inset 0 1px 0 rgba(255, 255, 255, 0.16)' : null"
               title="Review"
               aria-label="Review">
              <span class="rail-icon" [innerHTML]="safeIcon(reviewIcon)"></span>
              <span class="rail-label">Review</span>
              @if (reviewQueueCount() > 0) {
                <span class="rail-badge">{{ reviewQueueCount() }}</span>
              }
            </a>
          }
        </div>

        <div class="rail-group rail-group--secondary" aria-label="Utility actions">
          <button type="button" class="rail-item rail-action" title="Apps" aria-label="Apps">
            <span class="rail-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <rect x="3" y="3" width="6" height="6" rx="1.2"/>
                <rect x="15" y="3" width="6" height="6" rx="1.2"/>
                <rect x="3" y="15" width="6" height="6" rx="1.2"/>
                <rect x="15" y="15" width="6" height="6" rx="1.2"/>
              </svg>
            </span>
            <span class="rail-label">Apps</span>
          </button>

          <div class="rail-notif-anchor" (click)="$event.stopPropagation()">
            <button type="button"
                    class="rail-item rail-action"
                    title="Notifications"
                    aria-label="Notifications"
                    (click)="notificationToggle.emit()">
              <span class="rail-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/>
                </svg>
              </span>
              <span class="rail-label">Notifications</span>
              @if (notificationSvc.unreadCount() > 0) {
                <span class="rail-notif-dot"></span>
              }
            </button>
            <app-notification-panel [open]="notificationOpen()" />
          </div>

          <button type="button" class="rail-item rail-action rail-action--avatar" title="Account" aria-label="Account">
            {{ initials() }}
          </button>
        </div>
      </nav>

    </aside>
  `,
  styles: [`
    /* ============================================
       SIDEBAR RAIL — Brand Book v3
       ============================================ */

    .sidebar-rail {
      position: sticky;
      top: 0;
      flex-shrink: 0;
      width: 84px;
      height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 1.25rem 0.25rem 1rem 1rem;
      background: transparent;
      overflow: visible;
    }

    /* ===== Nav rail ===== */
    .rail-nav {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 1.5rem;
      flex: 1;
      align-items: center;
      width: 100%;
      margin-top: 1.125rem;
      padding: 0 0 0.5rem;
    }

    .rail-group {
      width: 64px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2rem;
      padding: 0.875rem 0;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.82);
      border: 1px solid rgba(23, 25, 26, 0.04);
      box-shadow:
        0 18px 36px rgba(23, 25, 26, 0.06),
        0 2px 8px rgba(23, 25, 26, 0.04),
        inset 0 1px 0 rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(18px);
    }

    .rail-group--primary {
      gap: 0.625rem;
      padding-top: 0.75rem;
      padding-bottom: 0.75rem;
    }

    .rail-group--secondary {
      gap: 0.875rem;
      padding-top: 1.25rem;
      padding-bottom: 1.25rem;
    }

    .rail-item {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      padding: 0;
      border: none;
      border-radius: 50%;
      text-decoration: none;
      color: #2f3437;
      background: transparent;
      cursor: pointer;
      font: inherit;
      transition:
        background 0.2s ease,
        color 0.2s ease,
        box-shadow 0.2s ease,
        transform 0.2s ease;
    }

    .rail-item:hover {
      color: #17191a;
      background: rgba(239, 234, 227, 0.72);
      transform: translateY(-1px);
    }

    .rail-item .rail-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 18px !important;
      height: 18px !important;
      flex-shrink: 0;
    }

    :host ::ng-deep .rail-item .rail-icon svg {
      display: block;
      width: 20px !important;
      height: 20px !important;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .rail-item .rail-label {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
      border: 0;
    }

    .rail-item.rail-item--active {
      background: #6b7078 !important;
      color: #ffffff !important;
      box-shadow:
        0 14px 24px rgba(107, 112, 120, 0.24),
        0 4px 10px rgba(107, 112, 120, 0.20),
        inset 0 1px 0 rgba(255, 255, 255, 0.16) !important;
    }

    .rail-item.rail-item--active .rail-icon {
      color: #ffffff !important;
      filter: none;
    }

    .rail-badge {
      position: absolute;
      top: 8px;
      right: 8px;
      width: 10px;
      height: 10px;
      min-width: 0;
      padding: 0;
      overflow: hidden;
      text-indent: 999px;
      background: #ff6d0d;
      border: 2px solid rgba(255, 255, 255, 0.9);
      border-radius: 999px;
    }

    .rail-action--avatar {
      background: #9a5f27;
      color: var(--white-glass);
      font-family: var(--font-ui);
      font-size: 0.75rem;
      font-weight: 500;
      letter-spacing: 0.04em;
      box-shadow: 0 6px 16px rgba(184, 115, 51, 0.18);
    }

    .rail-action--avatar:hover {
      background: #9a5f27;
      color: var(--white-glass);
      filter: brightness(1.06);
    }

    .rail-notif-anchor {
      position: relative;
    }

    .rail-notif-dot {
      position: absolute;
      top: 9px;
      right: 10px;
      width: 7px;
      height: 7px;
      background: #ff6d0d;
      border: 1.5px solid rgba(255, 255, 255, 0.92);
      border-radius: 999px;
    }

    :host ::ng-deep .rail-notif-anchor app-notification-panel .notif-panel {
      top: 0;
      right: auto;
      left: calc(100% + 14px);
    }

    @media (max-height: 760px) {
      .rail-group {
        gap: 0.75rem;
      }

      .rail-group--primary {
        padding-bottom: 1.25rem;
      }
    }

    @media (max-width: 640px) {
      .sidebar-rail {
        width: 64px;
        padding: 0.85rem 0.35rem 0.85rem 0.5rem;
      }

      .rail-nav {
        margin-top: 0.75rem;
        gap: 1rem;
      }

      .rail-group {
        width: 52px;
        gap: 0.55rem;
        padding: 0.55rem 0;
      }

      .rail-group--secondary {
        gap: 0.55rem;
        padding-top: 0.75rem;
        padding-bottom: 0.75rem;
      }

      .rail-item {
        width: 40px;
        height: 40px;
      }

      .rail-item .rail-icon {
        width: 18px !important;
        height: 18px !important;
      }

      :host ::ng-deep .rail-item .rail-icon svg {
        width: 20px !important;
        height: 20px !important;
      }
    }

  `]
})
/**
 * SidebarComponent — Narrow icon rail with floating capsule groups.
 *
 * - All nav items show as icon-only controls with title/ARIA labels
 * - The active item uses a muted circular surface with white icon colour
 */
export class SidebarComponent {
  private sanitizer = inject(DomSanitizer);
  private authService = inject(AuthService);
  private reviewService = inject(ReviewService);
  readonly notificationSvc = inject(NotificationService);

  /** Emits the collapsed state (kept for compatibility with app shell). */
  sidebarToggled = output<boolean>();

  /** Whether the notification panel is currently open. */
  notificationOpen = input<boolean>(false);

  /** Emits when the user clicks the bell to toggle the notification panel. */
  notificationToggle = output<void>();

  /** Whether the user has review permissions. */
  canReview = this.reviewService.canReview;

  /** Number of items in the review queue (shown as a badge). */
  reviewQueueCount = this.reviewService.queueCount;

  /** Current user's initials for the avatar. */
  initials = computed(() => this.authService.currentUserInitials() || 'SB');

  /** Inline SVG markup for the review nav icon. */
  reviewIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 12l2 2 4-4"/><path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"/></svg>';

  /** Sanitizes an SVG icon string for safe innerHTML binding. */
  safeIcon(icon: string) {
    if (!isSafeSvg(icon)) return '';
    return this.sanitizer.bypassSecurityTrustHtml(icon);
  }

  /** Icon-rail navigation — sparkle for Translate plus a compact set of feature icons. */
  railNav = signal([
    {
      label: 'Workspace',
      route: '/workspace',
      icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="7" height="9" rx="1.4"/><rect x="14" y="3" width="7" height="5" rx="1.4"/><rect x="14" y="12" width="7" height="9" rx="1.4"/><rect x="3" y="16" width="7" height="5" rx="1.4"/></svg>'
    },
    {
      label: 'Translate',
      route: '/translate',
      icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5 13.6 10.4 22.5 12l-8.9 1.6L12 22.5l-1.6-8.9L1.5 12l8.9-1.6L12 1.5z"/></svg>'
    },
    {
      label: 'Documents',
      route: '/documents',
      icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/></svg>'
    },
    {
      label: 'Records',
      route: '/records',
      icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v6c0 1.66 4 3 9 3s9-1.34 9-3V5"/><path d="M3 11v6c0 1.66 4 3 9 3s9-1.34 9-3v-6"/></svg>'
    },
    {
      label: 'Playbooks',
      route: '/playbooks',
      icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>'
    },
    {
      label: 'Audit',
      route: '/audit',
      icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'
    },
    {
      label: 'Analytics',
      route: '/analytics',
      icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="3" y1="22" x2="21" y2="22"/></svg>'
    },
  ]);
}
