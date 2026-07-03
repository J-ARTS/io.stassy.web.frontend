// ============================================================================
// APP HEADER BAR — Top utility actions (Brand Book v3)
// ============================================================================
// Spans the full width of the main content area. Shows utility icons and the
// user avatar.

import { Component, computed, inject, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../features/auth/auth.service';
import { NotificationService } from '../core/notifications/notification.service';
import { NotificationPanelComponent } from './notification-panel/notification-panel.component';

@Component({
  selector: 'app-header-bar',
  standalone: true,
  imports: [CommonModule, NotificationPanelComponent],
  template: `
    <header class="app-header-bar">
      <!-- Right cluster: icons · avatar -->
      <div class="hb-right">
        <button class="hb-icon-btn" title="Apps" aria-label="Apps">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <rect x="3" y="3" width="6" height="6" rx="1.2"/>
            <rect x="15" y="3" width="6" height="6" rx="1.2"/>
            <rect x="3" y="15" width="6" height="6" rx="1.2"/>
            <rect x="15" y="15" width="6" height="6" rx="1.2"/>
          </svg>
        </button>

        <div class="hb-notif-anchor" (click)="$event.stopPropagation()">
          <button class="hb-icon-btn" title="Notifications" aria-label="Notifications"
                  (click)="notificationToggle.emit()">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/>
            </svg>
            @if (notificationSvc.unreadCount() > 0) {
              <span class="hb-notif-dot"></span>
            }
          </button>
          <app-notification-panel [open]="notificationOpen()" />
        </div>

        <button class="hb-avatar" title="Account" type="button">
          {{ initials() }}
        </button>
      </div>
    </header>
  `,
  styles: [`
    :host {
      display: block;
      flex-shrink: 0;
    }

    .app-header-bar {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 1.5rem;
      max-width: 1480px;
      margin: 0 auto;
      width: 100%;
      padding: 1rem var(--space-6) 0.75rem;
      background: transparent;
    }

    /* ===== Right cluster ===== */
    .hb-right {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    /* Icon buttons */
    .hb-icon-btn {
      position: relative;
      width: 34px;
      height: 34px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: transparent;
      border: none;
      border-radius: 50%;
      color: var(--stone);
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .hb-icon-btn:hover {
      background: var(--warm-100);
      color: var(--copper);
    }

    .hb-notif-dot {
      position: absolute;
      top: 8px;
      right: 9px;
      width: 6px;
      height: 6px;
      background: var(--copper);
      border-radius: 50%;
      border: 1.5px solid var(--warm-50);
    }

    .hb-notif-anchor {
      position: relative;
    }

    /* Avatar — Copper gradient (Brand: copper as primary signal) */
    .hb-avatar {
      width: 34px;
      height: 34px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: 50%;
      background: linear-gradient(135deg, var(--copper-300), var(--copper-500));
      color: var(--white-glass);
      font-family: var(--font-ui);
      font-size: 0.75rem;
      font-weight: 500;
      letter-spacing: 0.04em;
      cursor: pointer;
      margin-left: 0.25rem;
      box-shadow: 0 2px 6px rgba(184, 115, 51, 0.20);
      transition: filter var(--motion-detection) var(--ease-detection);
    }

    .hb-avatar:hover {
      filter: brightness(1.06);
    }
  `]
})
/**
 * AppHeaderBarComponent — The top horizontal bar shown above the main content.
 *
   * - Right: apps/notification icon buttons, user avatar
   */
export class AppHeaderBarComponent {
  private authService = inject(AuthService);
  readonly notificationSvc = inject(NotificationService);

  /** Whether the notification panel is currently open. */
  notificationOpen = input<boolean>(false);

  /** Emits when the user clicks the bell to toggle the notification panel. */
  notificationToggle = output<void>();

  /** Current user's initials for the avatar. */
  initials = computed(() => this.authService.currentUserInitials() || 'SB');
}
