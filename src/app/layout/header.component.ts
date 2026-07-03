// ============================================================================
// HEADER COMPONENT — Top Navigation Bar
// ============================================================================
// Renders the top header bar with route-aware section labelling, usage
// statistics, and action buttons (notifications, help). The section number
// and name update reactively as the user navigates between features.

import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { WorkspaceContextService } from '../core/services/workspace-context.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [],
  template: `
    <header class="header">
      <div class="header-content">
        <!-- Breadcrumb-style section label (calm, lowercase Inter) -->
        <div class="header-left">
          <span class="section-label">{{ sectionInfo().name }}</span>
        </div>

        <!-- Stats & Actions -->
        <div class="header-right">
          <!-- Usage pill -->
          <div class="usage-pill" title="Words used this month">
            <span class="usage-current">{{ usageDisplay() }}</span>
            <span class="usage-divider">/</span>
            <span class="usage-total">100.000</span>
            <div class="usage-bar-bg" aria-hidden="true">
              <div class="usage-bar-fill" style="width: 24.9%"></div>
            </div>
          </div>

          <!-- View / utility actions -->
          <div class="header-actions">
            <button class="header-btn" title="Insights" aria-label="Insights">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <path d="M3 3v18h18"/>
                <path d="M7 14l4-4 3 3 5-6"/>
              </svg>
            </button>

            <button class="header-btn" title="Apps" aria-label="Apps">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <rect x="3" y="3" width="6" height="6" rx="1"/>
                <rect x="15" y="3" width="6" height="6" rx="1"/>
                <rect x="3" y="15" width="6" height="6" rx="1"/>
                <rect x="15" y="15" width="6" height="6" rx="1"/>
              </svg>
            </button>

            <button class="header-btn" title="Notifications" aria-label="Notifications">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/>
              </svg>
              <span class="notification-dot" aria-hidden="true"></span>
            </button>
          </div>
        </div>
      </div>
    </header>
  `,
  styles: [`
    :host {
      display: block;
      flex-shrink: 0;
    }

    .header {
      height: 4.5rem;
      background: transparent;
      border-bottom: 1px solid var(--border-subtle);
    }

    .header-content {
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 var(--space-8);
    }

    .header-left {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }

    .section-label {
      font-family: var(--font-ui);
      font-size: 0.8125rem;
      font-weight: 500;
      color: var(--stone);
      letter-spacing: 0.01em;
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: var(--space-5);
    }

    .usage-pill {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.4rem 0.875rem;
      background: var(--white);
      border-radius: 999px;
      border: 1px solid var(--border-subtle);
      font-size: 0.75rem;
      box-shadow: var(--shadow-xs);
    }

    .usage-current {
      font-weight: 600;
      color: var(--copper);
      letter-spacing: 0.01em;
    }

    .usage-divider {
      color: var(--warm-300);
    }

    .usage-total {
      color: var(--muted);
      font-weight: 500;
    }

    .usage-bar-bg {
      width: 32px;
      height: 4px;
      background: var(--warm-200);
      border-radius: 2px;
      overflow: hidden;
      margin-left: 0.25rem;
    }

    .usage-bar-fill {
      height: 100%;
      background: var(--copper);
      border-radius: 2px;
      transition: width var(--duration-slow);
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: var(--space-1);
    }

    .header-btn {
      position: relative;
      width: 2.25rem;
      height: 2.25rem;
      display: flex;
      align-items: center;
      justify-content: center;
      background: transparent;
      border: none;
      border-radius: 0.5rem;
      color: var(--muted);
      cursor: pointer;
      transition: all var(--duration-fast);
    }

    .header-btn:hover {
      background: var(--warm-100);
      color: var(--copper);
    }

    .notification-dot {
      position: absolute;
      top: 6px;
      right: 6px;
      width: 6px;
      height: 6px;
      background: var(--copper);
      border-radius: 50%;
      border: 2px solid var(--warm-50);
    }
  `]
})
/**
 * HeaderComponent — Top navigation bar displaying section context and usage stats.
 *
 * - Displays the current section number and name based on the active route
 * - Shows workspace word-usage statistics with a progress bar
 * - Provides notification and help action buttons
 */
export class HeaderComponent {
  private router = inject(Router);
  private workspaceContext = inject(WorkspaceContextService);

  /**
   * Lookup table mapping first-level route segments to their editorial
   * section number and display name.
   */
  private readonly sections: Record<string, { number: string; name: string }> = {
    'workspace': { number: '01', name: 'Workspace' },
    'dashboard': { number: '01', name: 'Dashboard' },
    'translate': { number: '02', name: 'Translate' },
    'doc-translate': { number: '03', name: 'Doc Translate' },
    'documents': { number: '04', name: 'Documents' },
    'playbooks': { number: '05', name: 'Playbooks' },
    'records': { number: '06', name: 'Records' },
    'analytics': { number: '07', name: 'Analytics' },
    'review': { number: '08', name: 'Review' },
    'audit': { number: '—', name: 'Audit Log' },
    'settings': { number: '—', name: 'Settings' },
  };

  /** Live workspace usage figure, formatted as locale string (e.g. "24.850"). */
  readonly usageDisplay = computed(() => {
    const ws = this.workspaceContext.workspace();
    const used = ws?.wordsUsedThisMonth ?? 0;
    return used.toLocaleString('de-DE');
  });

  /** First-level route segment converted to a signal via router events. */
  private currentRoute = toSignal(
    this.router.events.pipe(
      map(() => {
        const url = this.router.url;
        const segment = url.split('/').filter(s => s)[0] || 'dashboard';
        return segment;
      })
    ),
    { initialValue: this.getInitialRoute() }
  );

  /** Section number and name derived from the current route — drives the header label. */
  sectionInfo = computed(() => {
    const route = this.currentRoute();
    return this.sections[route] || { number: '01', name: 'Dashboard' };
  });

  /**
   * Extracts the initial route segment from the current URL at component
   * creation time, before any router events have fired.
   *
   * @returns The first URL segment, or 'dashboard' as the default
   */
  private getInitialRoute(): string {
    const url = this.router.url;
    return url.split('/').filter(s => s)[0] || 'dashboard';
  }
}
