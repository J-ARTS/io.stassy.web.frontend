// ============================================================================
// PROMPT CARD — Presentational card for a prompt pair
// ============================================================================

import { Component, input, output, computed } from '@angular/core';
import type { PromptPair } from '../../prompt-studio.models';

@Component({
    selector: 'app-prompt-card',
    standalone: true,
    template: `
        <div class="pc-card" (click)="cardClick.emit()" tabindex="0"
             (keydown.enter)="cardClick.emit()"
             role="button"
             [attr.aria-label]="'Open prompt ' + pair().slug">
            <!-- Header: slug + roles -->
            <div class="pc-header">
                <span class="pc-slug">{{ pair().slug }}</span>
                <div class="pc-roles">
                    @if (pair().system) {
                        <span class="pc-role pc-role-system">system</span>
                    }
                    @if (pair().user) {
                        <span class="pc-role pc-role-user">user</span>
                    }
                </div>
            </div>

            <!-- Name -->
            <div class="pc-name">{{ pair().name }}</div>

            <!-- Labels -->
            @if (pair().labels.length > 0) {
                <div class="pc-labels">
                    @for (label of pair().labels; track label.slug) {
                        <span class="pc-label" [style.--label-color]="label.color || '#6B7280'">
                            {{ label.name }}
                        </span>
                    }
                </div>
            }

            <!-- Stats -->
            <div class="pc-stats">
                <span class="pc-stat">v{{ primaryVersion() }}</span>
                <span class="pc-stat-sep"></span>
                <span class="pc-stat">{{ pair().allVariables.length }} vars</span>
                <span class="pc-stat-sep"></span>
                <span class="pc-stat">{{ totalChars() }} ch</span>
            </div>

            <!-- Footer: last updated -->
            <div class="pc-footer">
                Updated {{ relativeTime() }}
            </div>
        </div>
    `,
    styles: [`
        .pc-card {
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 1.25rem;
            cursor: pointer;
            transition: all 0.2s ease;
            display: flex;
            flex-direction: column;
            gap: 0.625rem;
        }

        .pc-card:hover {
            border-color: var(--copper);
            box-shadow: 0 2px 12px rgba(184, 115, 51, 0.08);
            transform: translateY(-1px);
        }

        .pc-card:focus-visible {
            outline: 2px solid var(--copper);
            outline-offset: 2px;
        }

        .pc-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
        }

        .pc-slug {
            font-family: var(--font-mono, 'SF Mono', 'Fira Code', monospace);
            font-size: 0.6875rem;
            color: var(--muted);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .pc-roles {
            display: flex;
            gap: 0.25rem;
            flex-shrink: 0;
        }

        .pc-role {
            font-size: 0.5625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            padding: 0.125rem 0.375rem;
            border-radius: 4px;
        }

        .pc-role-system {
            background: rgba(59, 130, 246, 0.1);
            color: #3B82F6;
        }

        .pc-role-user {
            background: rgba(16, 185, 129, 0.1);
            color: #10B981;
        }

        .pc-name {
            font-size: 0.9375rem;
            font-weight: 600;
            color: var(--charcoal);
            line-height: 1.3;
        }

        .pc-labels {
            display: flex;
            flex-wrap: wrap;
            gap: 0.375rem;
        }

        .pc-label {
            font-size: 0.625rem;
            font-weight: 500;
            padding: 0.1875rem 0.5rem;
            border-radius: 100px;
            background: color-mix(in srgb, var(--label-color) 12%, transparent);
            color: var(--label-color);
        }

        .pc-stats {
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }

        .pc-stat {
            font-size: 0.6875rem;
            color: var(--muted);
        }

        .pc-stat-sep {
            width: 3px;
            height: 3px;
            border-radius: 50%;
            background: var(--warm-300);
        }

        .pc-footer {
            font-size: 0.6875rem;
            color: var(--warm-400);
        }
    `],
})
export class PromptCardComponent {
    pair = input.required<PromptPair>();
    cardClick = output<void>();

    primaryVersion = computed(() => {
        const p = this.pair();
        return p.system?.version || p.user?.version || 1;
    });

    totalChars = computed(() => {
        const p = this.pair();
        return (p.system?.templateText.length || 0) + (p.user?.templateText.length || 0);
    });

    relativeTime = computed(() => {
        const date = this.pair().lastUpdated;
        if (!date) return 'never';
        const time = new Date(date).getTime();
        if (isNaN(time)) return 'unknown';
        const diff = Date.now() - time;
        const mins = Math.floor(diff / 60_000);
        if (mins < 1) return 'just now';
        if (mins < 60) return `${mins}m ago`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        if (days < 30) return `${days}d ago`;
        return new Date(date).toLocaleDateString();
    });
}
