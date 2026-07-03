import { Component, inject, signal, PLATFORM_ID, HostListener } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, NavigationEnd, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs/operators';
import { SidebarComponent } from './layout/sidebar.component';
// Header removed — usage stats + notifications moved to content area
import { ToastComponent } from './shared/toast/toast.component';
import { ModalContainerComponent } from './shared/modal/modal-container.component';
import { AuthService } from './features/auth/auth.service';
import { WorkspaceService } from './features/workspace/workspace.service';
import { PlaybookService } from './features/playbooks/playbook.service';
import { ContentTypeService } from './features/playbooks/content-type.service';
import { LlmConfigService } from './features/playbooks/llm/llm-config.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent, ToastComponent, ModalContainerComponent],
  template: `
    @if (appReady()) {
      <div class="app-layout">
        <!-- Sidebar -->
        <app-sidebar
          [notificationOpen]="notificationOpen()"
          (notificationToggle)="toggleNotifications()" />

        <!-- Main Content -->
        <div class="app-main">
          <main class="app-content">
            <router-outlet />
          </main>
        </div>
      </div>

      <!-- Global Modal Container - rendered outside layout for full-screen blur -->
      <app-modal-container />

      <!-- Global Toast Notifications -->
      <app-toast />
    } @else {
      <div class="app-loading">
        <div class="app-loading-spinner"></div>
        <p>Loading STASSY...</p>
      </div>
    }
  `,
  styles: [`
    :host {
      display: block;
      height: 100vh;
      overflow: hidden;
    }

    .app-layout {
      height: 100%;
      display: flex;
      background: transparent;
      overflow: hidden;
    }

    .app-main {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      height: 100%;
      overflow: hidden;
      position: relative;
    }

    .app-content {
      flex: 1;
      padding: 1.875rem var(--space-6) var(--space-5);
      overflow-y: auto;
      overflow-x: hidden;
    }

    /* Full-page forms (playbook create/edit) get no padding */
    .app-main:has(.full-page-form) > .app-content {
      padding: 0;
    }

    @media (max-width: 640px) {
      .app-content {
        padding: 1rem 0.75rem 1rem;
      }
    }

    .app-loading {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100vh;
      gap: var(--space-4, 16px);
      color: var(--stone, #888);
      font-family: 'DM Sans', sans-serif;
    }

    .app-loading p {
      font-size: var(--text-sm, 14px);
      margin: 0;
    }

    .app-loading-spinner {
      width: 32px;
      height: 32px;
      border: 3px solid rgba(184, 115, 51, 0.15);
      border-top-color: var(--copper, #B87333);
      border-radius: 50%;
      animation: app-spin 0.8s linear infinite;
    }

    @keyframes app-spin {
      to { transform: rotate(360deg); }
    }
  `]
})
export class AppComponent {
  title = 'STASSY';

  private platformId = inject(PLATFORM_ID);
  private router = inject(Router);
  private authService = inject(AuthService);
  private workspaceService = inject(WorkspaceService);

  readonly notificationOpen = signal(false);

  readonly usageStats = this.workspaceService.usageStats;

  toggleNotifications(): void {
    this.notificationOpen.update(v => !v);
  }

  @HostListener('document:click')
  onDocClick(): void {
    if (this.notificationOpen()) this.notificationOpen.set(false);
  }

  formatNumber(num: number): string {
    return num.toLocaleString('de-DE');
  }
  private playbookService = inject(PlaybookService);
  private contentTypeService = inject(ContentTypeService);
  private llmConfigService = inject(LlmConfigService);

  /** Current URL as signal — updates on every NavigationEnd */
  private currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(e => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Hide the global header on full-page form routes (playbook create/edit) */
  /** App is ready when auth + data are loaded */
  readonly appReady = signal(false);

  constructor() {
    // Only bootstrap in browser (skip SSR)
    if (isPlatformBrowser(this.platformId)) {
      this.bootstrap();
    } else {
      // SSR: show content immediately
      this.appReady.set(true);
    }
  }

  private async bootstrap(): Promise<void> {
    try {
      // 1. Authenticate (restore session from stored tokens)
      await this.authService.autoLogin();

      // 2. Load playbooks + LLM status + custom content types in parallel
      await Promise.all([
        this.playbookService.loadPlaybooks(),
        this.contentTypeService.loadCustomTypes(),
        this.llmConfigService.fetchBackendStatus(),
      ]);
    } catch (error) {
      console.error('App bootstrap failed');
      // Still show the app — it will work in degraded mode
    }

    this.appReady.set(true);
  }
}
