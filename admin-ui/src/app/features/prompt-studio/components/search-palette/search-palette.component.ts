// ============================================================================
// SEARCH PALETTE — Ctrl+K Quick-Search Modal for prompt templates
// ============================================================================
// VS-Code-style command palette that filters prompt pairs by slug, name,
// description, and template text. Navigates to the editor on selection.

import {
    Component,
    inject,
    signal,
    computed,
    OnInit,
    OnDestroy,
    PLATFORM_ID,
    ElementRef,
    viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { PromptStudioStateService } from '../../services/prompt-studio-state.service';
import type { PromptPair } from '../../prompt-studio.models';

@Component({
    selector: 'app-search-palette',
    standalone: true,
    imports: [FormsModule],
    template: `
        @if (isOpen()) {
            <div class="sp-backdrop" (click)="close()">
                <div class="sp-modal" (click)="$event.stopPropagation()" role="dialog" aria-label="Search prompts">
                    <!-- Search input -->
                    <div class="sp-search-wrapper">
                        <svg class="sp-search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
                        </svg>
                        <input
                            #searchInput
                            type="text"
                            class="sp-search"
                            placeholder="Search prompts by slug, name, or content..."
                            [ngModel]="query()"
                            (ngModelChange)="query.set($event)"
                            (keydown)="onKeydown($event)"
                        />
                        <span class="sp-shortcut">ESC</span>
                    </div>

                    <!-- Results -->
                    <div class="sp-results">
                        @if (filteredPairs().length === 0 && query()) {
                            <div class="sp-empty">No prompts match &ldquo;{{ query() }}&rdquo;</div>
                        }
                        @for (pair of filteredPairs(); track pair.slug; let i = $index) {
                            <button
                                class="sp-result"
                                [class.sp-result-active]="activeIndex() === i"
                                (click)="select(pair)"
                                (mouseenter)="activeIndex.set(i)">
                                <div class="sp-result-main">
                                    <span class="sp-result-slug">{{ pair.slug }}</span>
                                    <span class="sp-result-name">{{ pair.name }}</span>
                                </div>
                                <div class="sp-result-meta">
                                    @if (pair.system) { <span class="sp-role-badge">system</span> }
                                    @if (pair.user) { <span class="sp-role-badge sp-role-user">user</span> }
                                    <span class="sp-result-vars">{{ pair.allVariables.length }} vars</span>
                                </div>
                            </button>
                        }
                        @if (!query()) {
                            <div class="sp-hint">Start typing to search {{ state.promptPairs().length }} prompt templates</div>
                        }
                    </div>

                    <!-- Footer -->
                    <div class="sp-footer">
                        <span class="sp-footer-hint"><kbd>&uarr;</kbd><kbd>&darr;</kbd> Navigate</span>
                        <span class="sp-footer-hint"><kbd>Enter</kbd> Open</span>
                        <span class="sp-footer-hint"><kbd>Esc</kbd> Close</span>
                    </div>
                </div>
            </div>
        }
    `,
    styles: [`
        .sp-backdrop {
            position: fixed;
            inset: 0;
            z-index: 1000;
            background: rgba(0, 0, 0, 0.4);
            display: flex;
            align-items: flex-start;
            justify-content: center;
            padding-top: 15vh;
            backdrop-filter: blur(2px);
        }

        .sp-modal {
            width: 100%;
            max-width: 560px;
            background: var(--white);
            border-radius: 14px;
            box-shadow: 0 16px 48px rgba(0, 0, 0, 0.2);
            overflow: hidden;
            animation: sp-slide-in 0.12s ease-out;
        }

        @keyframes sp-slide-in {
            from { transform: translateY(-8px); opacity: 0.8; }
            to { transform: translateY(0); opacity: 1; }
        }

        /* ── Search ─────────────────────────────────── */

        .sp-search-wrapper {
            display: flex;
            align-items: center;
            padding: 0.875rem 1rem;
            border-bottom: 1px solid var(--border-subtle);
            gap: 0.75rem;
        }

        .sp-search-icon {
            flex-shrink: 0;
            color: var(--muted);
        }

        .sp-search {
            flex: 1;
            font-size: 0.9375rem;
            border: none;
            outline: none;
            background: transparent;
            color: var(--charcoal);
        }

        .sp-search::placeholder {
            color: var(--warm-300);
        }

        .sp-shortcut {
            flex-shrink: 0;
            font-size: 0.5625rem;
            font-weight: 600;
            color: var(--muted);
            background: var(--warm-100);
            padding: 0.125rem 0.375rem;
            border-radius: 4px;
            text-transform: uppercase;
        }

        /* ── Results ────────────────────────────────── */

        .sp-results {
            max-height: 320px;
            overflow-y: auto;
            padding: 0.375rem;
        }

        .sp-result {
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0.625rem 0.75rem;
            border: none;
            background: none;
            border-radius: 8px;
            cursor: pointer;
            transition: background 0.08s;
            text-align: left;
        }

        .sp-result:hover,
        .sp-result-active {
            background: var(--warm-50);
        }

        .sp-result-main {
            display: flex;
            align-items: center;
            gap: 0.625rem;
            min-width: 0;
        }

        .sp-result-slug {
            font-family: var(--font-mono, monospace);
            font-size: 0.8125rem;
            font-weight: 600;
            color: var(--charcoal);
            white-space: nowrap;
        }

        .sp-result-name {
            font-size: 0.75rem;
            color: var(--muted);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .sp-result-meta {
            display: flex;
            align-items: center;
            gap: 0.375rem;
            flex-shrink: 0;
        }

        .sp-role-badge {
            font-size: 0.5625rem;
            font-weight: 600;
            text-transform: uppercase;
            padding: 0.0625rem 0.375rem;
            border-radius: 4px;
            background: rgba(59, 130, 246, 0.1);
            color: #3B82F6;
        }

        .sp-role-user {
            background: rgba(16, 185, 129, 0.1);
            color: #10B981;
        }

        .sp-result-vars {
            font-size: 0.625rem;
            color: var(--warm-400);
        }

        .sp-empty {
            text-align: center;
            padding: 2rem;
            color: var(--muted);
            font-size: 0.8125rem;
        }

        .sp-hint {
            text-align: center;
            padding: 1.5rem;
            color: var(--warm-300);
            font-size: 0.8125rem;
        }

        /* ── Footer ─────────────────────────────────── */

        .sp-footer {
            display: flex;
            align-items: center;
            gap: 1rem;
            padding: 0.5rem 1rem;
            border-top: 1px solid var(--border-subtle);
            background: var(--warm-50);
        }

        .sp-footer-hint {
            font-size: 0.625rem;
            color: var(--warm-400);
            display: flex;
            align-items: center;
            gap: 0.25rem;
        }

        .sp-footer-hint kbd {
            font-family: var(--font-mono, monospace);
            font-size: 0.5625rem;
            padding: 0.0625rem 0.25rem;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 3px;
        }
    `],
})
export class SearchPaletteComponent implements OnInit, OnDestroy {
    state = inject(PromptStudioStateService);
    private router = inject(Router);
    private platformId = inject(PLATFORM_ID);
    private searchInputRef = viewChild<ElementRef<HTMLInputElement>>('searchInput');

    isOpen = signal(false);
    query = signal('');
    activeIndex = signal(0);

    filteredPairs = computed(() => {
        const q = this.query().toLowerCase().trim();
        if (!q) return [];

        return this.state.promptPairs().filter(p =>
            p.slug.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q) ||
            (p.description || '').toLowerCase().includes(q) ||
            (p.system?.templateText || '').toLowerCase().includes(q) ||
            (p.user?.templateText || '').toLowerCase().includes(q),
        ).slice(0, 20);
    });

    private globalKeyHandler = (e: KeyboardEvent) => {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.key === 'k') {
            e.preventDefault();
            this.toggle();
        }
        if (e.key === 'Escape' && this.isOpen()) {
            e.preventDefault();
            this.close();
        }
    };

    ngOnInit(): void {
        if (isPlatformBrowser(this.platformId)) {
            document.addEventListener('keydown', this.globalKeyHandler);
        }
    }

    ngOnDestroy(): void {
        if (isPlatformBrowser(this.platformId)) {
            document.removeEventListener('keydown', this.globalKeyHandler);
        }
    }

    toggle(): void {
        if (this.isOpen()) {
            this.close();
        } else {
            this.open();
        }
    }

    open(): void {
        this.isOpen.set(true);
        this.query.set('');
        this.activeIndex.set(0);
        // Focus after render
        setTimeout(() => this.searchInputRef()?.nativeElement?.focus(), 10);
    }

    close(): void {
        this.isOpen.set(false);
        this.query.set('');
        this.activeIndex.set(0);
    }

    select(pair: PromptPair): void {
        this.close();
        this.router.navigate(['/', pair.slug]);
    }

    onKeydown(e: KeyboardEvent): void {
        const pairs = this.filteredPairs();
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            this.activeIndex.update(i => Math.min(i + 1, pairs.length - 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            this.activeIndex.update(i => Math.max(i - 1, 0));
        } else if (e.key === 'Enter' && pairs.length > 0) {
            e.preventDefault();
            this.select(pairs[this.activeIndex()]);
        }
    }
}
