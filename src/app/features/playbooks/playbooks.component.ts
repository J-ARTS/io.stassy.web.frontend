/**
 * PlaybooksComponent -- Library listing page for all user playbooks.
 *
 * Displays playbooks grouped by content type (Marketing, App-UI, Support, Legal)
 * in a card grid layout. Provides:
 * - Full-text search across name, description (manifesto), and content type
 * - Dropdown filters for status (Active/Draft/Locked) and content type
 * - Delete confirmation modal with ownership check (primary owner only)
 * - "New Playbook" button that navigates to the creation wizard
 *
 * All state is signal-based and fully reactive. The component consumes
 * `PlaybookService.userPlaybooks` (excludes system defaults) and derives
 * filtered/grouped views via computed signals.
 */
import { ChangeDetectionStrategy, Component, computed, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PlaybookService } from './playbook.service';
import { Playbook, PlaybookLifecycleStatus } from './playbook.models';
import { ClickOutsideDirective } from '../../shared/directives/click-outside.directive';
import { getTranslationModeLabel } from '../../shared/utils/formatting.utils';

type PlaybookSortKey = 'playbook' | 'status' | 'type' | 'mode' | 'version';
type SortDirection = 'asc' | 'desc';

interface PlaybookSortState {
  key: PlaybookSortKey;
  direction: SortDirection;
}

/**
 * B2: Flattened playbook shape used for template rendering and grouping.
 * Maps nested Playbook model fields into flat properties for simpler bindings.
 */
interface PlaybookListItem {
  /** Unique playbook key used for routing and API calls */
  id: string;
  /** Display name of the playbook */
  name: string;
  /** Content type category (e.g., "Marketing", "App-ui") */
  contentType: string;
  /** Governance status: "Active", "Draft", or "Locked" */
  status: PlaybookLifecycleStatus;
  /** Semantic version string (e.g., "1.0") */
  version: string;
  /** Playbook manifesto — used for search matching (not displayed on card) */
  description: string;
  /** Short tagline displayed as subtitle on the compact card */
  headline: string;
  /** Human-readable translation mode label */
  mode: string;
  /** Number of team members with access/review roles */
  teamCount: number;
}

@Component({
  selector: 'app-playbooks',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ClickOutsideDirective],
  template: `
    <section class="playbooks-card" aria-label="Playbooks">
      <div class="playbooks-table" role="table" aria-label="Playbooks">
        <div class="table-toolbar">
          <label class="search-field">
            <span class="sr-only">Search playbooks</span>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <path d="M20 20l-3.5-3.5"></path>
            </svg>
            <input
              type="search"
              placeholder="Search playbooks"
              [value]="searchQuery()"
              (input)="onSearchInput($event)">
          </label>

          <div class="table-toolbar-actions">
            <div class="status-dropdown" [class.status-dropdown--open]="showStatusDropdown()" (appClickOutside)="showStatusDropdown.set(false)">
              <button
                class="status-dropdown__trigger"
                type="button"
                aria-haspopup="listbox"
                [attr.aria-expanded]="showStatusDropdown()"
                (click)="toggleStatusDropdown(); $event.stopPropagation()">
                <span>{{ statusFilter() || 'All Status' }}</span>
                <svg class="status-dropdown__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                  <path d="M6 9l6 6 6-6"></path>
                </svg>
              </button>

              @if (showStatusDropdown()) {
                <div class="status-dropdown__menu" role="listbox" aria-label="Filter playbook status" (click)="$event.stopPropagation()">
                  <button
                    class="status-dropdown__option"
                    [class.status-dropdown__option--active]="!statusFilter()"
                    type="button"
                    role="option"
                    [attr.aria-selected]="!statusFilter()"
                    (click)="selectStatus(null)">
                    <span>All Status</span>
                    @if (!statusFilter()) {
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path d="M20 6L9 17l-5-5"></path>
                      </svg>
                    }
                  </button>
                  @for (status of statusOptions; track status) {
                    <button
                      class="status-dropdown__option"
                      [class.status-dropdown__option--active]="statusFilter() === status"
                      type="button"
                      role="option"
                      [attr.aria-selected]="statusFilter() === status"
                      (click)="selectStatus(status)">
                      <span>{{ status }}</span>
                      @if (statusFilter() === status) {
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                          <path d="M20 6L9 17l-5-5"></path>
                        </svg>
                      }
                    </button>
                  }
                </div>
              }
            </div>

            <div class="status-dropdown" [class.status-dropdown--open]="showTypeDropdown()" (appClickOutside)="showTypeDropdown.set(false)">
              <button
                class="status-dropdown__trigger"
                type="button"
                aria-haspopup="listbox"
                [attr.aria-expanded]="showTypeDropdown()"
                (click)="toggleTypeDropdown(); $event.stopPropagation()">
                <span>{{ typeFilter() || 'All Types' }}</span>
                <svg class="status-dropdown__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                  <path d="M6 9l6 6 6-6"></path>
                </svg>
              </button>

              @if (showTypeDropdown()) {
                <div class="status-dropdown__menu" role="listbox" aria-label="Filter playbook type" (click)="$event.stopPropagation()">
                  <button
                    class="status-dropdown__option"
                    [class.status-dropdown__option--active]="!typeFilter()"
                    type="button"
                    role="option"
                    [attr.aria-selected]="!typeFilter()"
                    (click)="selectType(null)">
                    <span>All Types</span>
                    @if (!typeFilter()) {
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path d="M20 6L9 17l-5-5"></path>
                      </svg>
                    }
                  </button>
                  @for (type of contentTypeOptions(); track type) {
                    <button
                      class="status-dropdown__option"
                      [class.status-dropdown__option--active]="typeFilter() === type"
                      type="button"
                      role="option"
                      [attr.aria-selected]="typeFilter() === type"
                      (click)="selectType(type)">
                      <span>{{ type }}</span>
                      @if (typeFilter() === type) {
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                          <path d="M20 6L9 17l-5-5"></path>
                        </svg>
                      }
                    </button>
                  }
                </div>
              }
            </div>

            <button class="btn btn-primary" type="button" (click)="createNew()">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 5v14"></path>
                <path d="M5 12h14"></path>
              </svg>
              <span>New Playbook</span>
            </button>
          </div>
        </div>

        @if (rawPlaybooks().length === 0) {
          <div class="state-panel empty-state">
            <div class="empty-icon" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
              </svg>
            </div>
            <h2>No playbooks yet</h2>
            <p>Create your first playbook to define how content should be translated.</p>
            <button class="btn btn-primary" type="button" (click)="createNew()">Create Playbook</button>
          </div>
        } @else if (filteredPlaybooks().length === 0) {
          <div class="state-panel empty-state">
            <div class="empty-icon" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <circle cx="11" cy="11" r="7"></circle>
                <path d="M20 20l-3.5-3.5"></path>
              </svg>
            </div>
            <h2>No playbooks found</h2>
            <p>No playbooks match the current filters.</p>
            <button class="btn btn-secondary" type="button" (click)="clearFilters()">Clear filters</button>
          </div>
        } @else {
          <div class="playbook-table-head" role="row">
            <span class="playbook-table-cell playbook-table-cell--select" role="columnheader">
              <button
                class="playbook-select-shell playbook-select-shell--header"
                [class.playbook-select-shell--checked]="allVisibleSelected()"
                [class.playbook-select-shell--mixed]="someVisibleSelected()"
                type="button"
                role="checkbox"
                [attr.aria-checked]="allVisibleSelected() ? 'true' : someVisibleSelected() ? 'mixed' : 'false'"
                aria-label="Select all playbooks on this page"
                (click)="toggleVisiblePlaybooks()">
              </button>
            </span>
            <span class="playbook-table-cell playbook-table-cell--playbook" role="columnheader" [attr.aria-sort]="sortAriaSort('playbook')">
              <button
                class="sort-header"
                type="button"
                [class.sort-header--active]="isSortedBy('playbook')"
                [class.sort-header--desc]="sortDirection('playbook') === 'desc'"
                (click)="sortBy('playbook')">
                <span>Playbook</span>
                <span class="sort-indicator" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 19V5"></path>
                    <path d="M5 12l7-7 7 7"></path>
                  </svg>
                </span>
              </button>
            </span>
            <span class="playbook-table-cell" role="columnheader" [attr.aria-sort]="sortAriaSort('status')">
              <button
                class="sort-header"
                type="button"
                [class.sort-header--active]="isSortedBy('status')"
                [class.sort-header--desc]="sortDirection('status') === 'desc'"
                (click)="sortBy('status')">
                <span>Status</span>
                <span class="sort-indicator" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 19V5"></path>
                    <path d="M5 12l7-7 7 7"></path>
                  </svg>
                </span>
              </button>
            </span>
            <span class="playbook-table-cell" role="columnheader" [attr.aria-sort]="sortAriaSort('type')">
              <button
                class="sort-header"
                type="button"
                [class.sort-header--active]="isSortedBy('type')"
                [class.sort-header--desc]="sortDirection('type') === 'desc'"
                (click)="sortBy('type')">
                <span>Type</span>
                <span class="sort-indicator" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 19V5"></path>
                    <path d="M5 12l7-7 7 7"></path>
                  </svg>
                </span>
              </button>
            </span>
            <span class="playbook-table-cell" role="columnheader" [attr.aria-sort]="sortAriaSort('mode')">
              <button
                class="sort-header"
                type="button"
                [class.sort-header--active]="isSortedBy('mode')"
                [class.sort-header--desc]="sortDirection('mode') === 'desc'"
                (click)="sortBy('mode')">
                <span>Mode</span>
                <span class="sort-indicator" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 19V5"></path>
                    <path d="M5 12l7-7 7 7"></path>
                  </svg>
                </span>
              </button>
            </span>
            <span class="playbook-table-cell playbook-table-cell--version" role="columnheader" [attr.aria-sort]="sortAriaSort('version')">
              <button
                class="sort-header"
                type="button"
                [class.sort-header--active]="isSortedBy('version')"
                [class.sort-header--desc]="sortDirection('version') === 'desc'"
                (click)="sortBy('version')">
                <span>Version</span>
                <span class="sort-indicator" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 19V5"></path>
                    <path d="M5 12l7-7 7 7"></path>
                  </svg>
                </span>
              </button>
            </span>
          </div>

          <div class="playbook-list" role="rowgroup">
            @for (book of paginatedPlaybooks(); track book.id) {
              <div
                class="playbook-row"
                role="row"
                tabindex="0"
                [class.playbook-row--selected]="isSelected(book.id)"
                (click)="openPlaybook(book.id)"
                (keydown.enter)="openPlaybook(book.id)"
                (keydown.space)="openPlaybook(book.id); $event.preventDefault()">
                <div class="playbook-table-cell playbook-table-cell--select" role="cell">
                  <button
                    class="playbook-select-shell"
                    [class.playbook-select-shell--checked]="isSelected(book.id)"
                    type="button"
                    role="checkbox"
                    [attr.aria-checked]="isSelected(book.id)"
                    [attr.aria-label]="'Select ' + book.name"
                    (click)="togglePlaybookSelection(book.id); $event.stopPropagation()"
                    (keydown.enter)="$event.stopPropagation()"
                    (keydown.space)="$event.stopPropagation()">
                  </button>
                </div>
                <div class="playbook-table-cell playbook-table-cell--playbook playbook-main" role="cell">
                  <div class="playbook-file-mark" aria-hidden="true">
                    <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                    </svg>
                  </div>
                  <div class="playbook-info">
                    <span class="playbook-name">{{ book.name }}</span>
                    <span class="playbook-meta">
                      @if (book.headline) {
                        <span>{{ book.headline }}</span>
                      } @else {
                        <span>{{ book.description || 'No description' }}</span>
                      }
                      <span>{{ book.teamCount }} member{{ book.teamCount === 1 ? '' : 's' }}</span>
                    </span>
                  </div>
                </div>

                <div class="playbook-table-cell" role="cell">
                  <span class="status-badge" [ngClass]="'status-badge--' + statusClass(book.status)">
                    <span class="status-dot" aria-hidden="true"></span>
                    {{ book.status }}
                  </span>
                </div>

                <div class="playbook-table-cell playbook-type" role="cell">
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                    <path d="M20 7h-9"></path>
                    <path d="M14 17H5"></path>
                    <circle cx="17" cy="17" r="3"></circle>
                    <circle cx="7" cy="7" r="3"></circle>
                  </svg>
                  <span>{{ book.contentType }}</span>
                </div>

                <div class="playbook-table-cell playbook-mode" role="cell">{{ book.mode }}</div>
                <div class="playbook-table-cell playbook-version" role="cell">v{{ book.version }}</div>
              </div>
            }
          </div>

          <div class="table-pagination" aria-label="Playbook pagination">
            <div class="pagination-summary">
              <span>{{ paginationStart() }}-{{ paginationEnd() }} of {{ sortedPlaybooks().length }}</span>
            </div>

            <div class="pagination-controls">
              <button
                class="pagination-btn"
                type="button"
                aria-label="Previous page"
                [disabled]="currentPage() === 0"
                (click)="previousPage()">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M15 18l-6-6 6-6"></path>
                </svg>
              </button>

              @for (page of paginationPages(); track page) {
                <button
                  class="pagination-page"
                  [class.pagination-page--active]="currentPage() === page"
                  type="button"
                  [attr.aria-current]="currentPage() === page ? 'page' : null"
                  (click)="goToPage(page)">
                  {{ page + 1 }}
                </button>
              }

              <button
                class="pagination-btn"
                type="button"
                aria-label="Next page"
                [disabled]="currentPage() >= totalPages() - 1"
                (click)="nextPage()">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9 18l6-6-6-6"></path>
                </svg>
              </button>
            </div>
          </div>
        }
      </div>

      @if (selectedPlaybookCount() > 0) {
        <div class="playbooks-actionbar" role="toolbar" aria-label="Selected playbook actions">
          <div class="playbooks-actionbar__summary" aria-live="polite">
            <span class="playbooks-actionbar__mark" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20 6L9 17l-5-5"></path>
              </svg>
            </span>
            <span class="playbooks-actionbar__label"><strong>{{ selectedPlaybookCount() }}</strong> selected</span>
          </div>

          <span class="playbooks-actionbar__divider" aria-hidden="true"></span>

          <div class="playbooks-actionbar__actions">
            <button
              class="playbooks-actionbar__button"
              type="button"
              [disabled]="deleting()"
              (click)="exportSelectedPlaybooks()">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <path d="M7 10l5 5 5-5"></path>
                <path d="M12 15V3"></path>
              </svg>
              <span>Export</span>
            </button>
            <button
              class="playbooks-actionbar__button playbooks-actionbar__button--danger"
              type="button"
              [disabled]="deleting() || selectedDeletablePlaybookCount() === 0"
              (click)="deleteSelectedPlaybooks()">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18"></path>
                <path d="M8 6V4h8v2"></path>
                <path d="M19 6l-1 14H6L5 6"></path>
              </svg>
              <span>{{ deleting() ? 'Deleting...' : 'Delete' }}</span>
            </button>
          </div>
        </div>
      }
    </section>
  `,
  styleUrl: './playbooks.component.css'
})
export class PlaybooksComponent {

  // ============================================================
  // Injected Services
  // ============================================================

  private playbookService = inject(PlaybookService);
  private router = inject(Router);

  // ============================================================
  // Signals -- Data & Filter State
  // ============================================================

  /** All user-owned playbooks (excludes system defaults) from the PlaybookService */
  rawPlaybooks = this.playbookService.userPlaybooks;

  /** Current search query string bound to the search input */
  searchQuery = signal('');

  /** Active status filter selection (null = "All Status") */
  statusFilter = signal<string | null>(null);

  /** Active content-type filter selection (null = "All Types") */
  typeFilter = signal<string | null>(null);

  /** Whether the status filter dropdown is visible */
  showStatusDropdown = signal(false);

  /** Whether the content-type filter dropdown is visible */
  showTypeDropdown = signal(false);

  /** Current table sort state */
  sortState = signal<PlaybookSortState>({ key: 'playbook', direction: 'asc' });

  /** Table pagination mirrors the Documents page pattern. */
  currentPage = signal(0);
  readonly pageSize = signal(50);

  /** Playbook rows selected in the table. */
  selectedPlaybookIds = signal<Set<string>>(new Set());

  /** Static list of available status filter options */
  statusOptions: PlaybookLifecycleStatus[] = ['Active', 'Draft', 'Locked'];


  // ============================================================
  // Computed Signals -- Derived Views
  // ============================================================

  /**
   * B4(R4): Distinct content-type options derived from existing playbooks.
   * Filters out empty/whitespace-only values. Used to populate the type filter dropdown.
   */
  contentTypeOptions = computed(() => {
    const types = new Set<string>();
    this.rawPlaybooks().forEach(book => {
      const type = book.content.type?.trim();
      if (type) {
        types.add(type.charAt(0).toUpperCase() + type.slice(1));
      }
    });
    return Array.from(types).sort();
  });

  /**
   * Playbooks filtered by search query, status, and content type.
   * Search matches against name, manifesto (description), and content type.
   */
  filteredPlaybooks = computed(() => {
    let books = this.rawPlaybooks();
    const query = this.searchQuery().toLowerCase().trim();
    const status = this.statusFilter();
    const type = this.typeFilter();

    // Apply search filter
    if (query) {
      books = books.filter(book =>
        book.name.toLowerCase().includes(query) ||
        book.manifesto.toLowerCase().includes(query) ||
        book.content.type.toLowerCase().includes(query)
      );
    }

    // Apply status filter
    if (status) {
      books = books.filter(book => this.displayStatus(book) === status);
    }

    // Apply type filter
    if (type) {
      books = books.filter(book =>
        book.content.type.toLowerCase() === type.toLowerCase()
      );
    }

    return books;
  });

  /** Flat row model used by the table. */
  playbookRows = computed(() => this.filteredPlaybooks().map(book => this.toListItem(book)));

  /** Sorted table rows. */
  sortedPlaybooks = computed(() => {
    const { key, direction } = this.sortState();
    const multiplier = direction === 'asc' ? 1 : -1;
    const valueFor = (book: PlaybookListItem): string | number => {
      switch (key) {
        case 'playbook':
          return book.name;
        case 'status':
          return book.status;
        case 'type':
          return book.contentType;
        case 'mode':
          return book.mode;
        case 'version':
          return book.version;
      }
    };

    return [...this.playbookRows()].sort((a, b) => {
      const valueA = valueFor(a);
      const valueB = valueFor(b);
      return String(valueA).localeCompare(String(valueB), undefined, { numeric: true, sensitivity: 'base' }) * multiplier;
    });
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.sortedPlaybooks().length / this.pageSize())));
  readonly paginatedPlaybooks = computed(() => {
    const start = this.currentPage() * this.pageSize();
    return this.sortedPlaybooks().slice(start, start + this.pageSize());
  });
  readonly paginationStart = computed(() => this.sortedPlaybooks().length === 0 ? 0 : this.currentPage() * this.pageSize() + 1);
  readonly paginationEnd = computed(() => {
    const total = this.sortedPlaybooks().length;
    if (total === 0) return 0;
    return Math.min(this.paginationStart() + this.paginatedPlaybooks().length - 1, total);
  });
  readonly paginationPages = computed(() => {
    const total = this.totalPages();
    const current = this.currentPage();
    const start = Math.max(0, Math.min(current - 2, total - 5));
    const end = Math.min(total, start + 5);
    return Array.from({ length: end - start }, (_, i) => start + i);
  });

  readonly visiblePlaybookIds = computed(() => this.paginatedPlaybooks().map(book => book.id));
  readonly allVisibleSelected = computed(() => {
    const ids = this.visiblePlaybookIds();
    const selected = this.selectedPlaybookIds();
    return ids.length > 0 && ids.every(id => selected.has(id));
  });
  readonly someVisibleSelected = computed(() => {
    const ids = this.visiblePlaybookIds();
    const selected = this.selectedPlaybookIds();
    return ids.some(id => selected.has(id)) && !this.allVisibleSelected();
  });
  readonly selectedPlaybookCount = computed(() => this.selectedPlaybookIds().size);
  readonly selectedDeletablePlaybookCount = computed(() => {
    const selected = this.selectedPlaybookIds();
    return this.rawPlaybooks().filter(book => selected.has(book.playbookKey) && this.canDelete(book.playbookKey)).length;
  });

  /** Whether any filter (search, status, or type) is currently active */
  hasActiveFilters = computed(() => {
    return !!(this.searchQuery() || this.statusFilter() || this.typeFilter());
  });

  /**
   * Filtered playbooks grouped by content type for the card grid display.
   * Groups are sorted in a predefined order: Marketing, App-ui, Support, Legal.
   * Unlisted types appear at the end in alphabetical order.
   */
  filteredGroupedPlaybooks = computed(() => {
    const books = this.filteredPlaybooks();
    const groups = new Map<string, PlaybookListItem[]>();

    books.forEach(book => {
      const type = book.content.type || 'Other';
      // Mapping for the UI - flat properties for template
      const uiBook: PlaybookListItem = {
        id: book.playbookKey,
        name: book.name,
        contentType: this.formatContentType(book.content.type),
        status: this.displayStatus(book),
        version: book.governance.version,
        description: book.manifesto,
        headline: book.headline || '',
        mode: this.formatMode(book.translationIntent.mode),
        teamCount: book.team?.members.length ?? 1
      };

      const groupKey = uiBook.contentType.charAt(0).toUpperCase() + uiBook.contentType.slice(1);

      if (!groups.has(groupKey)) {
        groups.set(groupKey, []);
      }
      groups.get(groupKey)!.push(uiBook);
    });

    // Custom sort order for types
    const order = ['Marketing', 'App-ui', 'Support', 'Legal'];
    return Array.from(groups.entries())
      .map(([type, books]) => ({ type, books }))
      .sort((a, b) => {
        const idxA = order.indexOf(a.type);
        const idxB = order.indexOf(b.type);
        return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
      });
  });

  // ============================================================
  // Methods -- Actions & Event Handlers
  // ============================================================

  /**
   * M1(R5): Format a raw translation mode key into a human-readable label.
   * @param mode - Raw mode key (e.g., "balanced", "strict")
   * @returns Human-readable label (e.g., "Balanced", "Strict")
   */
  formatMode(mode: string): string {
    return getTranslationModeLabel(mode);
  }

  private toListItem(book: Playbook): PlaybookListItem {
    return {
      id: book.playbookKey,
      name: book.name || 'Untitled playbook',
      contentType: this.formatContentType(book.content.type),
      status: this.displayStatus(book),
      version: book.governance.version || '1.0.0',
      description: book.manifesto || '',
      headline: book.headline || '',
      mode: this.formatMode(book.translationIntent.mode),
      teamCount: book.team?.members.length ?? 1
    };
  }

  formatContentType(type: string): string {
    const clean = type?.trim() || 'Other';
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  statusClass(status: string): string {
    return status.toLowerCase();
  }

  private displayStatus(book: Playbook): PlaybookLifecycleStatus {
    if (book.governance.locked) return 'Locked';
    return book.governance.status === 'Active' ? 'Active' : 'Draft';
  }

  /** Navigate to the playbook creation wizard (/playbooks/new) */
  createNew() {
    this.router.navigate(['/playbooks/new']);
  }

  openPlaybook(id: string): void {
    this.router.navigate(['/playbooks', id]);
  }

  /**
   * Update the search query signal from the input binding.
   * @param value - Current search input value
   */
  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.currentPage.set(0);
  }

  onSearchInput(event: Event): void {
    this.onSearchChange((event.target as HTMLInputElement).value);
  }

  /** Reset the search query to empty */
  clearSearch(): void {
    this.searchQuery.set('');
  }

  /** Toggle the status filter dropdown (closes the type dropdown if open) */
  toggleStatusDropdown(): void {
    this.showStatusDropdown.update(v => !v);
    this.showTypeDropdown.set(false);
  }

  /** Toggle the content-type filter dropdown (closes the status dropdown if open) */
  toggleTypeDropdown(): void {
    this.showTypeDropdown.update(v => !v);
    this.showStatusDropdown.set(false);
  }

  /**
   * Apply a status filter and close the dropdown.
   * @param status - Status to filter by, or null for "All Status"
   */
  selectStatus(status: string | null): void {
    this.statusFilter.set(status);
    this.showStatusDropdown.set(false);
    this.currentPage.set(0);
  }

  /**
   * Apply a content-type filter and close the dropdown.
   * @param type - Content type to filter by, or null for "All Types"
   */
  selectType(type: string | null): void {
    this.typeFilter.set(type);
    this.showTypeDropdown.set(false);
    this.currentPage.set(0);
  }

  /** Reset all filters (search, status, type) to their default empty state */
  clearFilters(): void {
    this.searchQuery.set('');
    this.statusFilter.set(null);
    this.typeFilter.set(null);
    this.currentPage.set(0);
  }

  sortBy(key: PlaybookSortKey): void {
    this.sortState.update(current => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc'
    }));
    this.currentPage.set(0);
  }

  isSortedBy(key: PlaybookSortKey): boolean {
    return this.sortState().key === key;
  }

  sortDirection(key: PlaybookSortKey): SortDirection {
    return this.isSortedBy(key) ? this.sortState().direction : 'asc';
  }

  sortAriaSort(key: PlaybookSortKey): 'ascending' | 'descending' | 'none' {
    if (!this.isSortedBy(key)) return 'none';
    return this.sortState().direction === 'asc' ? 'ascending' : 'descending';
  }

  previousPage(): void {
    this.currentPage.update(page => Math.max(0, page - 1));
  }

  nextPage(): void {
    this.currentPage.update(page => Math.min(this.totalPages() - 1, page + 1));
  }

  goToPage(page: number): void {
    this.currentPage.set(Math.max(0, Math.min(this.totalPages() - 1, page)));
  }

  isSelected(id: string): boolean {
    return this.selectedPlaybookIds().has(id);
  }

  togglePlaybookSelection(id: string): void {
    this.selectedPlaybookIds.update(current => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  toggleVisiblePlaybooks(): void {
    const visibleIds = this.visiblePlaybookIds();
    if (visibleIds.length === 0) return;

    this.selectedPlaybookIds.update(current => {
      const next = new Set(current);
      const shouldClear = visibleIds.every(id => next.has(id));
      visibleIds.forEach(id => {
        if (shouldClear) {
          next.delete(id);
        } else {
          next.add(id);
        }
      });
      return next;
    });
  }

  exportSelectedPlaybooks(): void {
    const selectedIds = this.selectedPlaybookIds();
    const selectedPlaybooks = this.rawPlaybooks().filter(book => selectedIds.has(book.playbookKey));
    if (selectedPlaybooks.length === 0) return;

    const blob = new Blob([JSON.stringify(selectedPlaybooks, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = selectedPlaybooks.length === 1
      ? `${selectedPlaybooks[0].playbookKey}.json`
      : `playbooks-${selectedPlaybooks.length}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async deleteSelectedPlaybooks(): Promise<void> {
    if (this.deleting()) return;

    const selectedIds = Array.from(this.selectedPlaybookIds());
    const deletableIds = selectedIds.filter(id => this.canDelete(id));
    if (deletableIds.length === 0) return;

    const confirmed = window.confirm(`Delete ${deletableIds.length} selected playbook${deletableIds.length === 1 ? '' : 's'}? This cannot be undone.`);
    if (!confirmed) return;

    this.deleting.set(true);
    try {
      for (const id of deletableIds) {
        await this.playbookService.deletePlaybook(id);
      }
      this.selectedPlaybookIds.update(current => {
        const next = new Set(current);
        deletableIds.forEach(id => next.delete(id));
        return next;
      });
    } catch (err) {
      console.error('Failed to delete selected playbooks:', err);
    } finally {
      this.deleting.set(false);
    }
  }

  // ========================================
  // Card Actions
  // ========================================

  /** Check if the current user can delete a playbook (primary owner only) */
  canDelete(playbookKey: string): boolean {
    return this.playbookService.canDeletePlaybook(playbookKey);
  }

  /** The playbook targeted for deletion (null = modal hidden) */
  deleteTarget = signal<{ id: string; name: string } | null>(null);

  /** Whether a delete operation is in progress */
  deleting = signal(false);

  /**
   * Show the delete confirmation modal for a specific playbook.
   * @param id - Playbook key to delete
   * @param name - Playbook name to display in the confirmation dialog
   */
  openDeleteConfirm(id: string, name: string): void {
    this.deleteTarget.set({ id, name });
  }

  /** Dismiss the delete confirmation modal (no-op while deletion is in progress) */
  cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteTarget.set(null);
  }

  /** Execute the deletion of the targeted playbook and close the modal on success */
  async confirmDelete(): Promise<void> {
    const target = this.deleteTarget();
    if (!target || this.deleting()) return;

    this.deleting.set(true);
    try {
      await this.playbookService.deletePlaybook(target.id);
      this.deleteTarget.set(null);
    } catch (err) {
      console.error('Failed to delete playbook:', err);
    } finally {
      this.deleting.set(false);
    }
  }
}
