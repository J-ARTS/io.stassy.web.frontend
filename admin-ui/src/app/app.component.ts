// ============================================================================
// PROMPT STUDIO ADMIN — Root component (minimal admin shell)
// ============================================================================

import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './core/services/auth.service';

@Component({
    selector: 'app-root',
    standalone: true,
    imports: [RouterOutlet],
    template: `
        @if (isLoading()) {
            <div class="admin-loading">
                <div class="admin-loading-spinner"></div>
                <p>Authenticating...</p>
            </div>
        } @else if (authFailed()) {
            <div class="admin-error">
                <h2>Authentication Failed</h2>
                <p>Could not establish a session. Please log in to STASSY first, then reload this page.</p>
                <button (click)="retry()">Retry</button>
            </div>
        } @else {
            <div class="admin-shell">
                <!-- Minimal header -->
                <header class="admin-header">
                    <div class="admin-header-left">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                            <path d="M8 9l3 3-3 3"/>
                            <path d="M13 15h3"/>
                            <rect x="3" y="4" width="18" height="16" rx="2"/>
                        </svg>
                        <span class="admin-title">Prompt Studio</span>
                        <span class="admin-badge">Admin</span>
                    </div>
                    <div class="admin-header-right">
                        <span class="admin-user">{{ auth.currentUserName() }}</span>
                        <span class="admin-avatar">{{ auth.currentUserInitials() }}</span>
                    </div>
                </header>

                <!-- Content -->
                <main class="admin-main">
                    <router-outlet />
                </main>
            </div>
        }
    `,
    styles: [`
        /* ── Loading ─────────────────────────────────── */

        .admin-loading {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            height: 100vh;
            gap: 1rem;
            color: var(--muted);
            font-size: 0.875rem;
        }

        .admin-loading-spinner {
            width: 32px;
            height: 32px;
            border: 2px solid var(--warm-200);
            border-top-color: var(--copper);
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
            to { transform: rotate(360deg); }
        }

        /* ── Error ───────────────────────────────────── */

        .admin-error {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            height: 100vh;
            gap: 1rem;
            text-align: center;
            padding: 2rem;
        }

        .admin-error h2 {
            font-family: var(--font-display);
            font-size: 1.25rem;
            font-weight: 600;
            color: var(--charcoal);
        }

        .admin-error p {
            color: var(--muted);
            font-size: 0.875rem;
            max-width: 400px;
        }

        .admin-error button {
            padding: 0.5rem 1.5rem;
            background: var(--copper);
            color: white;
            border-radius: 8px;
            font-weight: 500;
            font-size: 0.8125rem;
            transition: background 0.15s;
        }

        .admin-error button:hover {
            background: var(--copper-dark);
        }

        /* ── Shell ───────────────────────────────────── */

        .admin-shell {
            display: flex;
            flex-direction: column;
            height: 100vh;
        }

        /* ── Header ──────────────────────────────────── */

        .admin-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 2rem;
            height: 56px;
            background: var(--white);
            border-bottom: 1px solid var(--border-subtle);
            flex-shrink: 0;
        }

        .admin-header-left {
            display: flex;
            align-items: center;
            gap: 0.625rem;
            color: var(--charcoal);
        }

        .admin-title {
            font-family: var(--font-display);
            font-size: 1rem;
            font-weight: 600;
            letter-spacing: -0.01em;
        }

        .admin-badge {
            font-size: 0.625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--copper);
            background: rgba(184, 115, 51, 0.08);
            padding: 0.125rem 0.5rem;
            border-radius: 4px;
        }

        .admin-header-right {
            display: flex;
            align-items: center;
            gap: 0.75rem;
        }

        .admin-user {
            font-size: 0.8125rem;
            color: var(--muted);
        }

        .admin-avatar {
            width: 28px;
            height: 28px;
            border-radius: 50%;
            background: var(--warm-200);
            color: var(--stone);
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.625rem;
            font-weight: 600;
        }

        /* ── Main ────────────────────────────────────── */

        .admin-main {
            flex: 1;
            overflow: hidden;
        }
    `],
})
export class AppComponent implements OnInit {
    readonly auth = inject(AuthService);

    isLoading = signal(true);
    authFailed = signal(false);

    async ngOnInit(): Promise<void> {
        try {
            const success = await this.auth.autoLogin();
            if (!success) {
                this.authFailed.set(true);
            }
        } catch {
            this.authFailed.set(true);
        } finally {
            this.isLoading.set(false);
        }
    }

    retry(): void {
        this.authFailed.set(false);
        this.isLoading.set(true);
        this.ngOnInit();
    }
}
