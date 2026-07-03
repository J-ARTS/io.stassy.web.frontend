// ============================================================================
// ACTIVITY COMPONENT — Workspace Activity Feed
// ============================================================================
// Full-page activity feed accessible from /workspace/activity. Displays all
// workspace activity entries with category filtering (translation, memory,
// playbook, team) and text search. Uses the shared ActivityItemComponent
// for consistent rendering across the dashboard and this dedicated view.

import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { WorkspaceService } from './workspace.service';
import { ActivityItemComponent } from '../../shared/activity-item/activity-item.component';
import { WorkspaceActivity, getActivityDescription } from './workspace.models';
import { getActivityCategory } from '../../shared/utils/formatting.utils';

@Component({
    selector: 'app-activity',
    standalone: true,
    imports: [CommonModule, RouterLink, ActivityItemComponent],
    template: `
    <div class="activity-page">
      <!-- Page Header -->
      <header class="page-header animate-slide-up" style="--delay: 0">
        <div class="page-header-left">
          <a routerLink="/workspace" class="back-link">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
            Back to Workspace
          </a>
          <h1 class="page-title">Activity</h1>
          <p class="page-subtitle">All workspace activity and events</p>
        </div>
      </header>

      <!-- Filters & Search -->
      <div class="filters-bar animate-slide-up" style="--delay: 1">
        <div class="activity-filters" role="radiogroup" aria-label="Activity category filter">
          @for (filter of activityFilters; track filter.value; let i = $index) {
            <button
              class="filter-chip"
              role="radio"
              [attr.aria-checked]="activityFilter() === filter.value"
              [class.active]="activityFilter() === filter.value"
              [attr.tabindex]="activityFilter() === filter.value ? 0 : -1"
              (click)="activityFilter.set(filter.value)"
              (keydown.arrowRight)="focusNextFilter(i, $event)"
              (keydown.arrowLeft)="focusPrevFilter(i, $event)"
            >
              {{ filter.label }}
            </button>
          }
        </div>
        <div class="search-wrapper">
          <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"/>
            <path d="M21 21l-4.35-4.35"/>
          </svg>
          <input
            type="text"
            class="search-input"
            placeholder="Search activity..."
            aria-label="Search activity"
            [value]="searchQuery()"
            (input)="searchQuery.set($any($event.target).value)"
          />
          @if (searchQuery()) {
            <button class="search-clear" (click)="searchQuery.set('')" aria-label="Clear search">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M18 6L6 18M6 6l12 12"/>
              </svg>
            </button>
          }
        </div>
      </div>

      <!-- Search results announcement for screen readers -->
      @if (searchQuery()) {
        <span class="sr-only" aria-live="polite">
          {{ filteredActivities().length }} activit{{ filteredActivities().length === 1 ? 'y' : 'ies' }} found
        </span>
      }

      <!-- Activity List -->
      @if (filteredActivities().length > 0) {
        <div class="activity-list animate-slide-up" role="list" aria-label="Activity feed" style="--delay: 2">
          @for (activity of filteredActivities(); track activity.id) {
            <app-activity-item [activity]="activity" variant="full" />
          }
        </div>
      } @else {
        <div class="empty-state animate-slide-up" style="--delay: 2">
          <div class="empty-icon">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
              <path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
          </div>
          @if (activityFilter() === 'all') {
            <p class="empty-title">No activity yet</p>
            <p class="empty-subtitle">Start translating to see activity appear here.</p>
          } @else {
            <p class="empty-title">No {{ activityFilter() }} activity</p>
            <p class="empty-subtitle">Try selecting a different filter.</p>
          }
        </div>
      }
    </div>
  `,
    styles: [`
    /* Entry Animations */
    @keyframes slideUp {
      from {
        opacity: 0;
        transform: translateY(30px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes fadeSlideIn {
      from {
        opacity: 0;
        transform: translateX(-12px);
      }
      to {
        opacity: 1;
        transform: translateX(0);
      }
    }

    @keyframes chipSelect {
      0% { transform: scale(1); }
      50% { transform: scale(1.06); }
      100% { transform: scale(1); }
    }

    .animate-slide-up {
      opacity: 0;
      animation: slideUp 0.7s cubic-bezier(0.16, 1, 0.3, 1) forwards;
      animation-delay: calc(var(--delay, 0) * 100ms);
    }

    /* Activity item stagger */
    .activity-item {
      opacity: 0;
      animation: fadeSlideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .activity-item:nth-child(1) { animation-delay: 300ms; }
    .activity-item:nth-child(2) { animation-delay: 350ms; }
    .activity-item:nth-child(3) { animation-delay: 400ms; }
    .activity-item:nth-child(4) { animation-delay: 450ms; }
    .activity-item:nth-child(5) { animation-delay: 500ms; }
    .activity-item:nth-child(6) { animation-delay: 550ms; }
    .activity-item:nth-child(7) { animation-delay: 600ms; }
    .activity-item:nth-child(8) { animation-delay: 650ms; }
    .activity-item:nth-child(9) { animation-delay: 700ms; }
    .activity-item:nth-child(10) { animation-delay: 750ms; }

    /* Reduced motion support */
    @media (prefers-reduced-motion: reduce) {
      .animate-slide-up,
      .activity-item,
      .filter-chip.active {
        animation: none;
        opacity: 1;
        transform: none;
      }
    }

    .activity-page {
      padding: var(--space-6);
    }

    .page-header {
      margin-bottom: var(--space-6);
    }

    .page-header-left {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--muted);
      text-decoration: none;
      margin-bottom: var(--space-2);
      transition: color var(--duration-fast);
    }

    .back-link:hover {
      color: var(--copper);
    }

    .page-title {
      font-family: var(--font-display);
      font-size: var(--text-2xl);
      font-weight: 400;
      color: var(--charcoal);
      margin: 0;
    }

    .page-subtitle {
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--muted);
      margin: 0;
    }

    .filters-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-4);
      margin-bottom: var(--space-6);
    }

    .activity-filters {
      display: flex;
      gap: var(--space-2);
    }

    .filter-chip {
      padding: var(--space-2) var(--space-4);
      background: transparent;
      border: 1px solid var(--border-subtle);
      border-radius: 9999px;
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--muted);
      cursor: pointer;
      transition:
        background 0.15s ease,
        border-color 0.15s ease,
        color 0.15s ease,
        transform 0.15s cubic-bezier(0.16, 1, 0.3, 1),
        box-shadow 0.15s ease;
    }

    .filter-chip:hover:not(.active) {
      border-color: var(--copper);
      color: var(--copper);
      transform: translateY(-1px);
      box-shadow: 0 2px 8px rgba(184, 115, 51, 0.15);
    }

    .filter-chip:active {
      transform: scale(0.97);
    }

    .filter-chip.active {
      background: var(--copper);
      border-color: var(--copper);
      color: var(--white);
      animation: chipSelect 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
    }

    /* Search */
    .search-wrapper {
      position: relative;
      flex: 1;
      max-width: 320px;
    }

    .search-icon {
      position: absolute;
      left: var(--space-3);
      top: 50%;
      transform: translateY(-50%);
      color: var(--muted);
      pointer-events: none;
      transition: color 0.2s ease;
    }

    .search-wrapper:focus-within .search-icon {
      color: var(--copper);
    }

    .search-input {
      width: 100%;
      padding: var(--space-2) var(--space-3) var(--space-2) var(--space-10);
      border: 1px solid var(--border-subtle);
      border-radius: 0.5rem;
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--charcoal);
      background: var(--white);
      transition:
        border-color 0.2s ease,
        box-shadow 0.2s ease;
    }

    .search-input:focus {
      outline: none;
      border-color: var(--copper);
      box-shadow: 0 0 0 3px rgba(184, 115, 51, 0.1);
    }

    .search-input::placeholder {
      color: var(--muted);
    }

    .search-clear {
      position: absolute;
      right: var(--space-2);
      top: 50%;
      transform: translateY(-50%);
      padding: var(--space-1);
      background: transparent;
      border: none;
      color: var(--muted);
      cursor: pointer;
      border-radius: 0.25rem;
      transition: all 0.15s ease;
    }

    .search-clear:hover {
      color: var(--charcoal);
      background: var(--warm-100);
    }

    .activity-list {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      background: var(--white);
      border: 1px solid var(--border-subtle);
      border-radius: 1rem;
      padding: var(--space-4);
    }

    .empty-state {
      text-align: center;
      padding: var(--space-16) var(--space-6);
      background: var(--white);
      border: 1px solid var(--border-subtle);
      border-radius: 1rem;
    }

    .empty-icon {
      margin-bottom: var(--space-4);
      color: var(--warm-300);
    }

    .empty-title {
      font-family: var(--font-display);
      font-size: var(--text-lg);
      color: var(--charcoal);
      margin: 0 0 var(--space-2);
    }

    .empty-subtitle {
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--muted);
      margin: 0;
    }
  `]
})
/**
 * ActivityComponent — Full-page workspace activity feed with filtering and search.
 *
 * - Displays all workspace activity entries with staggered entry animations
 * - Provides category filter chips (All, Translation, Memory, Playbook, Team)
 * - Supports text search across activity descriptions and actor names
 * - Renders each entry via the shared ActivityItemComponent in "full" variant
 */
export class ActivityComponent {
    private readonly workspaceService = inject(WorkspaceService);

    /** All recent workspace activities from the WorkspaceService. */
    recentActivities = this.workspaceService.recentActivities;

    /** Currently selected activity category filter. */
    activityFilter = signal<'all' | 'translation' | 'memory' | 'playbook' | 'team'>('all');

    /** Text search query for filtering activities by description or actor name. */
    searchQuery = signal('');

    /** Filter chip options displayed above the activity list. */
    activityFilters = [
        { value: 'all' as const, label: 'All' },
        { value: 'translation' as const, label: 'Translation' },
        { value: 'memory' as const, label: 'Memory' },
        { value: 'playbook' as const, label: 'Playbook' },
        { value: 'team' as const, label: 'Team' }
    ];

    /**
     * Activities filtered by the selected category and search query.
     *
     * Applies category filtering via `getActivityCategory()` first, then
     * narrows results by matching the search query against the activity
     * description and actor name.
     */
    /** Moves focus to the next filter chip. */
    focusNextFilter(currentIndex: number, event: Event): void {
        event.preventDefault();
        const next = (currentIndex + 1) % this.activityFilters.length;
        this.activityFilter.set(this.activityFilters[next].value);
        setTimeout(() => {
            const chips = document.querySelectorAll('.activity-filters .filter-chip');
            (chips[next] as HTMLElement)?.focus();
        });
    }

    /** Moves focus to the previous filter chip. */
    focusPrevFilter(currentIndex: number, event: Event): void {
        event.preventDefault();
        const prev = (currentIndex - 1 + this.activityFilters.length) % this.activityFilters.length;
        this.activityFilter.set(this.activityFilters[prev].value);
        setTimeout(() => {
            const chips = document.querySelectorAll('.activity-filters .filter-chip');
            (chips[prev] as HTMLElement)?.focus();
        });
    }

    filteredActivities = computed(() => {
        const filter = this.activityFilter();
        const search = this.searchQuery().toLowerCase().trim();
        let activities = this.recentActivities();

        // Filter by category using shared utility
        if (filter !== 'all') {
            activities = activities.filter(activity => {
                const category = getActivityCategory(activity.type);
                return category === filter;
            });
        }

        // Filter by search query
        if (search) {
            activities = activities.filter(activity => {
                const description = getActivityDescription(activity).toLowerCase();
                const actorName = activity.actorName.toLowerCase();
                return description.includes(search) || actorName.includes(search);
            });
        }

        return activities;
    });
}
