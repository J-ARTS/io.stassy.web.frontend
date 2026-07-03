// ============================================================================
// PROMPT STUDIO — Shell component with sub-navigation
// ============================================================================

import { Component, inject, OnInit } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { PromptStudioStateService } from './services/prompt-studio-state.service';
import { SearchPaletteComponent } from './components/search-palette/search-palette.component';

@Component({
    selector: 'app-prompt-studio',
    standalone: true,
    imports: [RouterOutlet, RouterLink, RouterLinkActive, SearchPaletteComponent],
    template: `
        <div class="prompt-studio">
            <!-- Sub-navigation tabs -->
            <div class="ps-subnav">
                <a routerLink="/"
                   routerLinkActive="ps-subnav-active"
                   [routerLinkActiveOptions]="{ exact: true }"
                   class="ps-subnav-item">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M4 6h16M4 12h16M4 18h7"/>
                    </svg>
                    Library
                </a>
                <a routerLink="/pipelines"
                   routerLinkActive="ps-subnav-active"
                   class="ps-subnav-item">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M13 10V3L4 14h7v7l9-11h-7z"/>
                    </svg>
                    Pipelines
                </a>
                <a routerLink="/sandbox"
                   routerLinkActive="ps-subnav-active"
                   class="ps-subnav-item">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
                    </svg>
                    Sandbox
                </a>
                <a routerLink="/lab"
                   routerLinkActive="ps-subnav-active"
                   class="ps-subnav-item">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M9 3v6l-2 4v2a2 2 0 002 2h6a2 2 0 002-2v-2l-2-4V3"/>
                        <path d="M7 3h10"/>
                    </svg>
                    Lab
                </a>
                <a routerLink="/records"
                   routerLinkActive="ps-subnav-active"
                   class="ps-subnav-item">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M4 7v10c0 2 2 3 8 3s8-1 8-3V7"/>
                        <ellipse cx="12" cy="7" rx="8" ry="3"/>
                        <path d="M4 12c0 2 2 3 8 3s8-1 8-3"/>
                    </svg>
                    Records
                </a>
                <a routerLink="/records-lab"
                   routerLinkActive="ps-subnav-active"
                   class="ps-subnav-item">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M10 2v6l-2 4v4a2 2 0 002 2h4a2 2 0 002-2v-4l-2-4V2"/>
                        <path d="M8.5 2h7"/>
                        <path d="M7 16h10"/>
                    </svg>
                    Records Lab
                </a>
                <a routerLink="/providers"
                   routerLinkActive="ps-subnav-active"
                   class="ps-subnav-item">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/>
                        <circle cx="12" cy="12" r="3"/>
                    </svg>
                    Providers
                </a>
                <a routerLink="/quality-gate"
                   routerLinkActive="ps-subnav-active"
                   class="ps-subnav-item">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                    </svg>
                    Quality Gate
                </a>
                <a routerLink="/health"
                   routerLinkActive="ps-subnav-active"
                   class="ps-subnav-item">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M22 12h-4l-3 9L9 3l-3 9H2"/>
                    </svg>
                    Health
                </a>
            </div>

            <!-- Content area -->
            <div class="ps-content">
                <router-outlet />
            </div>

            <!-- Global search palette (Ctrl+K) -->
            <app-search-palette />
        </div>
    `,
    styles: [`
        .prompt-studio {
            display: flex;
            flex-direction: column;
            height: 100%;
            min-height: 0;
        }

        /* ── Sub-navigation ──────────────────────────── */

        .ps-subnav {
            display: flex;
            align-items: center;
            gap: 0.25rem;
            padding: 0.75rem 2rem;
            background: var(--white);
            border-bottom: 1px solid var(--border-subtle);
            flex-shrink: 0;
        }

        .ps-subnav-item {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.5rem 1rem;
            font-size: 0.8125rem;
            font-weight: 500;
            color: var(--muted);
            text-decoration: none;
            border-radius: 8px;
            transition: all 0.15s ease;
        }

        .ps-subnav-item:hover {
            color: var(--charcoal);
            background: var(--warm-50);
        }

        .ps-subnav-active {
            color: var(--copper) !important;
            background: rgba(184, 115, 51, 0.08) !important;
        }

        /* ── Content ─────────────────────────────────── */

        .ps-content {
            flex: 1;
            overflow-y: auto;
            overflow-x: hidden;
            padding: 2rem;
        }
    `],
})
export class PromptStudioComponent implements OnInit {
    private state = inject(PromptStudioStateService);

    ngOnInit(): void {
        this.state.loadAll();
    }
}
