// ============================================================================
// PROMPT LIBRARY — Main listing page with search, filter, and sort
// ============================================================================

import { Component, inject, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { PromptStudioStateService } from '../../services/prompt-studio-state.service';
import { PromptCardComponent } from '../prompt-card/prompt-card.component';
import type { PromptPair, LibrarySort } from '../../prompt-studio.models';

@Component({
    selector: 'app-prompt-library',
    standalone: true,
    imports: [FormsModule, PromptCardComponent],
    template: `
        <div class="pl-container">
            <!-- Header -->
            <div class="pl-header">
                <div class="pl-search-row">
                    <div class="pl-search-wrapper">
                        <svg class="pl-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
                        </svg>
                        <input
                            type="text"
                            class="pl-search"
                            placeholder="Search prompts... (Ctrl+K)"
                            [ngModel]="searchQuery()"
                            (ngModelChange)="searchQuery.set($event)"
                        />
                        @if (searchQuery()) {
                            <button class="pl-search-clear" (click)="searchQuery.set('')">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M18 6L6 18M6 6l12 12"/>
                                </svg>
                            </button>
                        }
                    </div>

                    <select class="pl-sort" [ngModel]="sortBy()" (ngModelChange)="sortBy.set($event)">
                        <option value="updated">Last Updated</option>
                        <option value="name">Name A-Z</option>
                        <option value="slug">Slug A-Z</option>
                        <option value="variables">Most Variables</option>
                    </select>
                </div>

                <!-- Label filters -->
                @if (state.labels().length > 0) {
                    <div class="pl-labels">
                        @for (label of state.labels(); track label.slug) {
                            <button
                                class="pl-label-chip"
                                [class.pl-label-active]="activeLabels().has(label.slug)"
                                [style.--chip-color]="label.color || '#6B7280'"
                                (click)="toggleLabel(label.slug)">
                                {{ label.name }}
                                @if (state.labelCounts().get(label.slug); as count) {
                                    <span class="pl-label-count">{{ count }}</span>
                                }
                            </button>
                        }
                        @if (activeLabels().size > 0) {
                            <button class="pl-label-clear" (click)="clearLabels()">
                                Clear filters
                            </button>
                        }
                    </div>
                }

                <!-- Result count -->
                <div class="pl-result-count">
                    {{ filteredPairs().length }} of {{ state.promptPairs().length }} templates
                </div>
            </div>

            <!-- Loading -->
            @if (state.isLoading()) {
                <div class="pl-loading">
                    <div class="pl-spinner"></div>
                    Loading prompt library...
                </div>
            }

            <!-- Error -->
            @if (state.error(); as error) {
                <div class="pl-error">
                    <span>{{ error }}</span>
                    <button (click)="state.loadAll()">Retry</button>
                </div>
            }

            <!-- Grid -->
            @if (!state.isLoading()) {
                <div class="pl-grid">
                    @for (pair of filteredPairs(); track pair.slug) {
                        <app-prompt-card
                            [pair]="pair"
                            (cardClick)="openEditor(pair)"
                        />
                    }

                    @if (filteredPairs().length === 0 && !state.isLoading()) {
                        <div class="pl-empty">
                            @if (searchQuery() || activeLabels().size > 0) {
                                <p>No prompts match your filters.</p>
                                <button class="pl-empty-btn" (click)="clearAll()">Clear all filters</button>
                            } @else {
                                <p>No prompt templates found.</p>
                            }
                        </div>
                    }
                </div>
            }
        </div>
    `,
    styles: [`
        .pl-container {
            max-width: 1200px;
            margin: 0 auto;
        }

        /* ── Header ──────────────────────────────────── */

        .pl-header {
            display: flex;
            flex-direction: column;
            gap: 1rem;
            margin-bottom: 1.5rem;
        }

        .pl-search-row {
            display: flex;
            align-items: center;
            gap: 0.75rem;
        }

        .pl-search-wrapper {
            flex: 1;
            position: relative;
            display: flex;
            align-items: center;
        }

        .pl-search-icon {
            position: absolute;
            left: 0.875rem;
            color: var(--muted);
            pointer-events: none;
        }

        .pl-search {
            width: 100%;
            padding: 0.625rem 2.25rem 0.625rem 2.5rem;
            font-size: 0.875rem;
            border: 1px solid var(--border-subtle);
            border-radius: 10px;
            background: var(--white);
            color: var(--charcoal);
            outline: none;
            transition: border-color 0.15s ease;
        }

        .pl-search:focus {
            border-color: var(--copper);
        }

        .pl-search::placeholder {
            color: var(--warm-300);
        }

        .pl-search-clear {
            position: absolute;
            right: 0.625rem;
            background: none;
            border: none;
            color: var(--muted);
            cursor: pointer;
            padding: 0.25rem;
            border-radius: 4px;
            display: flex;
        }

        .pl-search-clear:hover {
            color: var(--charcoal);
            background: var(--warm-100);
        }

        .pl-sort {
            padding: 0.625rem 1rem;
            font-size: 0.8125rem;
            border: 1px solid var(--border-subtle);
            border-radius: 10px;
            background: var(--white);
            color: var(--charcoal);
            cursor: pointer;
            outline: none;
            min-width: 160px;
        }

        .pl-sort:focus {
            border-color: var(--copper);
        }

        /* ── Label chips ─────────────────────────────── */

        .pl-labels {
            display: flex;
            flex-wrap: wrap;
            gap: 0.375rem;
            align-items: center;
        }

        .pl-label-chip {
            display: flex;
            align-items: center;
            gap: 0.375rem;
            padding: 0.3125rem 0.625rem;
            font-size: 0.6875rem;
            font-weight: 500;
            border: 1px solid var(--border-subtle);
            border-radius: 100px;
            background: var(--white);
            color: var(--stone);
            cursor: pointer;
            transition: all 0.15s ease;
        }

        .pl-label-chip:hover {
            border-color: var(--chip-color);
            color: var(--chip-color);
        }

        .pl-label-active {
            border-color: var(--chip-color) !important;
            background: color-mix(in srgb, var(--chip-color) 10%, transparent) !important;
            color: var(--chip-color) !important;
        }

        .pl-label-count {
            font-size: 0.5625rem;
            font-weight: 600;
            opacity: 0.7;
        }

        .pl-label-clear {
            font-size: 0.6875rem;
            color: var(--muted);
            background: none;
            border: none;
            cursor: pointer;
            text-decoration: underline;
            padding: 0.25rem;
        }

        .pl-label-clear:hover {
            color: var(--charcoal);
        }

        /* ── Result count ────────────────────────────── */

        .pl-result-count {
            font-size: 0.75rem;
            color: var(--muted);
        }

        /* ── Grid ────────────────────────────────────── */

        .pl-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
            gap: 1rem;
        }

        /* ── Loading / Error / Empty ─────────────────── */

        .pl-loading {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.75rem;
            padding: 4rem 2rem;
            color: var(--muted);
            font-size: 0.875rem;
        }

        .pl-spinner {
            width: 20px;
            height: 20px;
            border: 2px solid var(--warm-200);
            border-top-color: var(--copper);
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
            to { transform: rotate(360deg); }
        }

        .pl-error {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 1rem;
            padding: 2rem;
            background: rgba(239, 68, 68, 0.05);
            border: 1px solid rgba(239, 68, 68, 0.2);
            border-radius: 10px;
            color: #EF4444;
            font-size: 0.875rem;
        }

        .pl-error button {
            padding: 0.375rem 0.75rem;
            font-size: 0.8125rem;
            background: var(--white);
            border: 1px solid rgba(239, 68, 68, 0.3);
            border-radius: 6px;
            color: #EF4444;
            cursor: pointer;
        }

        .pl-empty {
            grid-column: 1 / -1;
            text-align: center;
            padding: 4rem 2rem;
            color: var(--muted);
        }

        .pl-empty p {
            font-size: 0.875rem;
            margin-bottom: 0.75rem;
        }

        .pl-empty-btn {
            padding: 0.5rem 1rem;
            font-size: 0.8125rem;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            color: var(--copper);
            cursor: pointer;
            transition: all 0.15s ease;
        }

        .pl-empty-btn:hover {
            border-color: var(--copper);
            background: rgba(184, 115, 51, 0.04);
        }
    `],
})
export class PromptLibraryComponent {
    state = inject(PromptStudioStateService);
    private router = inject(Router);

    searchQuery = signal('');
    sortBy = signal<LibrarySort>('updated');
    activeLabels = signal(new Set<string>());

    filteredPairs = computed(() => {
        let pairs = this.state.promptPairs();
        const query = this.searchQuery().toLowerCase().trim();
        const labels = this.activeLabels();

        // Search filter
        if (query) {
            pairs = pairs.filter(p =>
                p.slug.toLowerCase().includes(query) ||
                p.name.toLowerCase().includes(query) ||
                (p.description || '').toLowerCase().includes(query) ||
                (p.system?.templateText || '').toLowerCase().includes(query) ||
                (p.user?.templateText || '').toLowerCase().includes(query),
            );
        }

        // Label filter (AND)
        if (labels.size > 0) {
            pairs = pairs.filter(p => {
                const pairLabels = new Set(p.labels.map(l => l.slug));
                for (const slug of labels) {
                    if (!pairLabels.has(slug)) return false;
                }
                return true;
            });
        }

        // Sort
        const sort = this.sortBy();
        switch (sort) {
            case 'name':
                pairs = [...pairs].sort((a, b) => a.name.localeCompare(b.name));
                break;
            case 'slug':
                pairs = [...pairs].sort((a, b) => a.slug.localeCompare(b.slug));
                break;
            case 'variables':
                pairs = [...pairs].sort((a, b) => b.allVariables.length - a.allVariables.length);
                break;
            case 'updated':
            default:
                // Already sorted by lastUpdated in state service
                break;
        }

        return pairs;
    });

    toggleLabel(slug: string): void {
        const current = new Set(this.activeLabels());
        if (current.has(slug)) {
            current.delete(slug);
        } else {
            current.add(slug);
        }
        this.activeLabels.set(current);
    }

    clearLabels(): void {
        this.activeLabels.set(new Set());
    }

    clearAll(): void {
        this.searchQuery.set('');
        this.activeLabels.set(new Set());
    }

    openEditor(pair: PromptPair): void {
        this.router.navigate(['/', pair.slug]);
    }
}
