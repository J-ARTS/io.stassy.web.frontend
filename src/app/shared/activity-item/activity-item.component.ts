import { Component, computed, inject, input, ChangeDetectionStrategy } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import {
    WorkspaceActivity,
    getActivityIcon,
    getActivityDescription
} from '../models';
import { formatRelativeTime, getActivityCategory, getAvatarGradient } from '../utils/formatting.utils';
import { isSafeSvg } from '../utils/safe-html.utils';

/**
 * Reusable activity item component for displaying workspace activities.
 * Used in workspace dashboard (compact) and activity page (full).
 *
 * Variants:
 * - compact: Workspace dashboard style - smaller avatar, no icon background
 * - full: Activity page style - larger avatar, colored icon backgrounds
 */
@Component({
    selector: 'app-activity-item',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div
            class="activity-item"
            [class.variant-full]="variant() === 'full'"
            [class]="'activity-type-' + category()"
        >
            <div
                class="activity-avatar"
                [style.background]="avatarGradient()"
            >
                {{ activity().actorInitials }}
            </div>
            <div class="activity-content">
                <div class="activity-text">
                    <span class="activity-actor">{{ activity().actorName }}</span>
                    <span class="activity-description">{{ description() }}</span>
                </div>
                <div class="activity-time">{{ formattedTime() }}</div>
            </div>
            <div
                class="activity-icon"
                [class]="'icon-' + category()"
                [innerHTML]="safeIcon()"
                role="img"
                aria-hidden="true"
            ></div>
        </div>
    `,
    styles: [`
        .activity-item {
            display: flex;
            align-items: flex-start;
            gap: var(--space-3);
            padding: var(--space-3);
            border-radius: 0.5rem;
            transition: background var(--duration-fast);
        }

        .activity-item:hover {
            background: var(--warm-50);
        }

        /* Compact variant (default) - workspace dashboard */
        .activity-avatar {
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 8px;
            color: var(--white);
            font-family: var(--font-ui);
            font-size: 0.6875rem;
            font-weight: 600;
            flex-shrink: 0;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
        }

        .activity-content {
            flex: 1;
            min-width: 0;
        }

        .activity-text {
            font-family: var(--font-ui);
            font-size: var(--text-sm);
            color: var(--stone);
            line-height: 1.4;
        }

        .activity-actor {
            font-weight: 500;
            color: var(--charcoal);
            margin-right: 0.25em;
        }

        .activity-time {
            font-family: var(--font-ui);
            font-size: var(--text-xs);
            color: var(--muted);
            margin-top: var(--space-1);
        }

        .activity-icon {
            width: 24px;
            height: 24px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }

        /* Icon category colors - compact variant */
        .activity-icon.icon-translation {
            color: var(--copper);
        }

        .activity-icon.icon-memory {
            color: var(--activity-teal);
        }

        .activity-icon.icon-playbook {
            color: var(--activity-purple);
        }

        .activity-icon.icon-team {
            color: var(--activity-blue);
        }

        /* Full variant - activity page */
        .activity-item.variant-full {
            padding: var(--space-4);
        }

        .variant-full .activity-avatar {
            width: 36px;
            height: 36px;
            border-radius: 50%;
            font-size: var(--text-xs);
            font-weight: 500;
        }

        .variant-full .activity-text {
            color: var(--charcoal);
            line-height: 1.5;
        }

        .variant-full .activity-description {
            color: var(--muted);
        }

        .variant-full .activity-time {
            color: var(--warm-400);
        }

        .variant-full .activity-icon {
            width: 32px;
            height: 32px;
            border-radius: 0.5rem;
        }

        /* Icon category colors - full variant only */
        .variant-full .activity-icon.icon-translation {
            color: var(--copper);
            background: rgba(184, 115, 51, 0.1);
        }

        .variant-full .activity-icon.icon-memory {
            color: var(--success);
            background: rgba(16, 185, 129, 0.1);
        }

        .variant-full .activity-icon.icon-playbook {
            color: var(--info);
            background: rgba(59, 130, 246, 0.1);
        }

        .variant-full .activity-icon.icon-team {
            color: var(--warning);
            background: rgba(245, 158, 11, 0.1);
        }
    `]
})
export class ActivityItemComponent {
    private readonly sanitizer = inject(DomSanitizer);

    // Inputs
    activity = input.required<WorkspaceActivity>();
    variant = input<'compact' | 'full'>('compact');

    // Computed
    category = computed(() => getActivityCategory(this.activity().type));

    description = computed(() => getActivityDescription(this.activity()));

    icon = computed(() => getActivityIcon(this.activity().type));

    /**
     * Safely render SVG icon with validation.
     * Only renders if SVG passes security validation.
     */
    safeIcon = computed(() => {
        const svg = this.icon();
        // Validate SVG before bypassing security
        if (!isSafeSvg(svg)) {
            return '';
        }
        return this.sanitizer.bypassSecurityTrustHtml(svg);
    });

    avatarGradient = computed(() => getAvatarGradient(this.activity().actorInitials));

    formattedTime = computed(() => formatRelativeTime(this.activity().createdAt));
}
