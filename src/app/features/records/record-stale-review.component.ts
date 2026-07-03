// ============================================================================
// RECORD STALE REVIEW COMPONENT — Drawer panel for reviewing stale records
// ============================================================================
// Standalone drawer that loads stale records from the API, supports category
// filtering (never-used, unused 90d+), selection, and bulk disable/delete.

import { Component, inject, input, output, signal, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RecordApiService } from './record-api.service';
import { ToastService } from '../../shared/toast/toast.service';
import { StaleRecord, StaleSummary } from './record.models';

@Component({
    selector: 'app-record-stale-review',
    standalone: true,
    imports: [CommonModule],
    template: `
    @if (visible()) {
      <div class="drawer-backdrop" (click)="onClose()"></div>
      <div class="drawer">
        <div class="drawer-header">
          <h3>Stale Records Review</h3>
          <div class="drawer-actions">
            <button class="btn-icon-sm" (click)="onClose()" title="Close" aria-label="Close stale records review">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
        </div>
        <div class="drawer-body">
          <!-- Summary Cards -->
          @if (staleData(); as data) {
            <div class="stale-summary-cards">
              <div class="stale-summary-card">
                <span class="stale-summary-count">{{ data.summary.neverUsed30d }}</span>
                <span class="stale-summary-label">Never used (30d+)</span>
              </div>
              <div class="stale-summary-card">
                <span class="stale-summary-count">{{ data.summary.unused90d }}</span>
                <span class="stale-summary-label">Unused 90d+</span>
              </div>
            </div>

            <!-- Category Filter -->
            <div class="stale-category-bar">
              <button class="stale-category-btn" [class.active]="staleCategory() === 'all'" (click)="setStaleCategory('all')">All</button>
              <button class="stale-category-btn" [class.active]="staleCategory() === 'never_used_30d'" (click)="setStaleCategory('never_used_30d')">Never Used</button>
              <button class="stale-category-btn" [class.active]="staleCategory() === 'unused_90d'" (click)="setStaleCategory('unused_90d')">Unused 90d+</button>
            </div>

            <!-- Bulk Actions -->
            @if (staleSelectedIds().size > 0) {
              <div class="stale-bulk-bar">
                <span class="stale-bulk-count">{{ staleSelectedIds().size }} selected</span>
                <button class="btn-secondary btn-sm" (click)="bulkStaleAction('disable')">Disable Selected</button>
                <button class="btn-danger btn-sm" (click)="bulkStaleAction('delete')">Delete Selected</button>
              </div>
            }

            <!-- Stale Record List -->
            @if (data.data.length === 0) {
              <div class="empty-state">
                <p>No stale records found in this category.</p>
              </div>
            } @else {
              <!-- R12-U03: Show total count so user knows when the list is capped. -->
              @if (data.total > data.data.length) {
                <div class="stale-truncation-note">
                  Showing {{ data.data.length }} of {{ data.total }} stale records.
                  Bulk-disable or delete these, then reload to see more.
                </div>
              }
              <div class="stale-select-all">
                <label class="checkbox-item">
                  <input type="checkbox"
                    [checked]="data.data.length > 0 && staleSelectedIds().size === data.data.length"
                    (change)="toggleStaleSelectAll()" />
                  <span>Select all ({{ data.data.length }})</span>
                </label>
              </div>
              @for (rec of data.data; track rec.id) {
                <div class="record-card stale-record-card">
                  <div class="stale-record-row">
                    <input type="checkbox"
                      [checked]="staleSelectedIds().has(rec.id)"
                      (change)="toggleStaleSelect(rec.id)" />
                    <div class="record-texts">
                      <span class="record-source">{{ rec.sourceText }}</span>
                      <span class="record-arrow">&rarr;</span>
                      <span class="record-target">{{ rec.targetText }}</span>
                    </div>
                  </div>
                  <div class="record-meta">
                    <span class="stale-reason-badge">
                      @if (rec.staleReason === 'never_used_30d') {
                        Never used
                      } @else {
                        Unused 90d+
                      }
                    </span>
                    <span class="record-lang">{{ rec.sourceLang }}&rarr;{{ rec.targetLang }}</span>
                    @if (rec.usageCount > 0) {
                      <span class="record-lang">{{ rec.usageCount }}x used</span>
                    }
                  </div>
                </div>
              }
            }
          } @else if (staleLoading()) {
            <div class="loading-state">
              <svg class="spinner" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              <span>Loading stale records...</span>
            </div>
          }
        </div>
      </div>
    }
    `,
    styles: [`
    /* ── Drawer Layout ── */
    .drawer-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,0.2);
      z-index: 1110;
    }
    .drawer {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      width: 420px;
      max-width: 90vw;
      background: var(--white);
      box-shadow: -4px 0 16px rgba(0,0,0,0.1);
      z-index: 1111;
      display: flex;
      flex-direction: column;
    }
    .drawer-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      border-bottom: 1px solid var(--border-light, rgba(26, 21, 18, 0.1));
    }
    .drawer-header h3 { margin: 0; font-size: 1rem; font-weight: 600; }
    .drawer-actions { display: flex; gap: 8px; align-items: center; }
    .drawer-body {
      flex: 1;
      overflow-y: auto;
      padding: 16px 20px;
    }

    /* ── Buttons ── */
    .btn-icon-sm {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      flex: 0 0 48px;
      border: 1px solid rgba(26, 21, 18, 0.09);
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.72);
      color: #1f232b;
      cursor: pointer;
      box-shadow: 0 8px 22px rgba(31, 26, 20, 0.06);
      transition: background-color var(--duration-fast, 150ms) ease, border-color var(--duration-fast, 150ms) ease, transform var(--duration-fast, 150ms) ease;
    }
    .btn-icon-sm svg { width: 22px; height: 22px; }
    .btn-icon-sm:hover {
      background: var(--white, #fff);
      border-color: rgba(26, 21, 18, 0.16);
      transform: translateY(-1px);
    }

    .btn-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      min-height: 2.75rem;
    padding: 0 1rem;
      font-family: var(--font-ui);
      font-size: var(--doc-control-font, var(--record-control-font));
      font-weight: 700;
      color: #6b7078;
      background: rgba(255, 255, 255, 0.72);
      border: 1px solid var(--glass-surface-border);
      border-radius: 9999px;
      cursor: pointer;
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
      transition: all var(--duration-fast);
    }
    .btn-secondary:hover {
      border-color: var(--glass-surface-border);
      color: #6b7078;
      background: rgba(255, 255, 255, 0.72);
    }

    .btn-danger {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-5);
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      font-weight: 500;
      color: var(--white);
      background: var(--status-error);
      border: none;
      border-radius: 9999px;
      cursor: pointer;
      transition: background-color var(--duration-fast) ease;
    }
    .btn-danger:hover { background: var(--status-error-light); }

    .btn-sm { padding: var(--space-2) var(--space-4); font-size: var(--text-xs); }

    /* ── Summary Cards ── */
    .stale-summary-cards {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 16px;
    }
    .stale-summary-card {
      background: var(--bg-subtle, #f9f7f5);
      border: 1px solid var(--border-light, #e8e4e0);
      border-radius: 8px;
      padding: 16px;
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .stale-summary-count {
      font-size: 1.75rem;
      font-weight: 700;
      color: var(--text-primary, #1A1512);
      line-height: 1;
    }
    .stale-summary-label {
      font-size: 0.75rem;
      color: var(--text-secondary, #6b6560);
      font-weight: 500;
    }

    /* ── Category Bar ── */
    .stale-category-bar {
      display: flex;
      gap: 6px;
      margin-bottom: 16px;
    }
    .stale-category-btn {
      padding: 6px 14px;
      border-radius: 6px;
      border: 1px solid var(--border-light, #e8e4e0);
      background: var(--white);
      font-size: 0.8rem;
      font-weight: 500;
      color: var(--text-secondary, #6b6560);
      cursor: pointer;
      transition: background-color var(--duration-fast) ease, color var(--duration-fast) ease, border-color var(--duration-fast) ease;
    }
    .stale-category-btn:hover { background: var(--bg-subtle, #f9f7f5); }
    .stale-category-btn.active {
      background: var(--copper);
      color: var(--white);
      border-color: var(--copper);
    }

    /* ── Bulk Bar ── */
    .stale-bulk-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      background: var(--bg-subtle, #f9f7f5);
      border: 1px solid var(--border-light, #e8e4e0);
      border-radius: 8px;
      margin-bottom: 12px;
    }
    .stale-bulk-count {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--text-primary, #1A1512);
      margin-right: auto;
    }

    /* ── Selection ── */
    .stale-select-all {
      margin-bottom: 8px;
      padding: 4px 0;
    }
    .stale-select-all .checkbox-item {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.8rem;
      color: var(--text-secondary, #6b6560);
      cursor: pointer;
    }

    /* ── Record Cards ── */
    .record-card {
      padding: 12px;
      border: 1px solid var(--border-light, rgba(26, 21, 18, 0.1));
      border-radius: 8px;
      margin-bottom: 8px;
    }
    .stale-record-card { position: relative; }
    .stale-record-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .stale-record-row input[type="checkbox"] {
      margin-top: 3px;
      flex-shrink: 0;
    }
    .record-texts {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 6px;
    }
    .record-source { font-weight: 500; }
    .record-arrow { color: var(--text-secondary); }
    .record-target { color: var(--copper); }
    .record-meta {
      display: flex;
      gap: 8px;
      align-items: center;
      font-size: 0.75rem;
      color: var(--text-secondary);
      margin-bottom: 8px;
    }
    .record-lang { /* inherits from record-meta */ }
    .stale-reason-badge {
      background: #fef3cd;
      color: #856404;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 0.7rem;
      font-weight: 600;
    }
    .stale-truncation-note {
      font-size: 0.75rem;
      color: var(--text-secondary, #6b6560);
      background: var(--bg-subtle, #f9f7f5);
      padding: 8px 12px;
      border-radius: 6px;
      margin-bottom: 8px;
    }

    /* ── States ── */
    .empty-state {
      text-align: center;
      padding: 32px 0;
      color: var(--text-secondary);
      font-size: 0.85rem;
    }
    .loading-state {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 24px 0;
      justify-content: center;
      color: var(--text-secondary);
      font-size: 0.85rem;
    }
    .spinner {
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    `],
})
export class RecordStaleReviewComponent {
    private destroyRef = inject(DestroyRef);
    private recordApiService = inject(RecordApiService);
    private toastService = inject(ToastService);

    /** Whether the drawer is visible. Controlled by parent. */
    readonly visible = input.required<boolean>();
    /** Workspace ID for API calls — not used directly since RecordApiService has its own wsId. */
    readonly wsId = input.required<string>();

    /** Emitted when the drawer should close. */
    readonly close = output<void>();
    /** Emitted after a bulk action completes so the parent can refresh its data. */
    readonly actioned = output<void>();

    // ── Internal State ──

    /** Data returned from the enhanced stale records API. */
    readonly staleData = signal<{ data: StaleRecord[]; total: number; summary: StaleSummary } | null>(null);
    /** Active stale category filter. */
    readonly staleCategory = signal<string>('all');
    /** IDs selected for bulk stale actions. */
    readonly staleSelectedIds = signal<Set<string>>(new Set());
    /** Whether stale data is currently loading. */
    readonly staleLoading = signal(false);

    /** Tracks whether we have loaded at least once (to avoid reloading on every input change). */
    private loaded = false;

    /** Called by the parent when the drawer opens. Resets state and loads data. */
    open(): void {
        this.staleCategory.set('all');
        this.staleSelectedIds.set(new Set());
        this.loaded = true;
        this.loadStaleRecords();
    }

    /** Close the drawer — emit event and reset state. */
    onClose(): void {
        this.staleData.set(null);
        this.staleSelectedIds.set(new Set());
        this.loaded = false;
        this.close.emit();
    }

    /** Load stale records from the backend API. */
    loadStaleRecords(): void {
        this.staleLoading.set(true);
        const category = this.staleCategory();
        this.recordApiService.getStaleRecords({
            category: category !== 'all' ? category : undefined,
            limit: 100,
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (res) => {
                this.staleData.set(res);
                this.staleLoading.set(false);
            },
            error: () => {
                this.staleLoading.set(false);
                this.toastService.error('Failed to load stale records');
            },
        });
    }

    /** Change the stale category filter and reload. */
    setStaleCategory(category: string): void {
        this.staleCategory.set(category);
        this.staleSelectedIds.set(new Set());
        this.loadStaleRecords();
    }

    /** Toggle selection of a stale record. */
    toggleStaleSelect(id: string): void {
        this.staleSelectedIds.update(selected => {
            const next = new Set(selected);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    /** Select or deselect all visible stale records. */
    toggleStaleSelectAll(): void {
        const data = this.staleData();
        if (!data) return;
        const allIds = data.data.map(r => r.id);
        const allSelected = allIds.every(id => this.staleSelectedIds().has(id));
        if (allSelected) {
            this.staleSelectedIds.set(new Set());
        } else {
            this.staleSelectedIds.set(new Set(allIds));
        }
    }

    /** Perform a bulk action (disable or delete) on selected stale records. */
    bulkStaleAction(action: 'disable' | 'delete'): void {
        const ids = Array.from(this.staleSelectedIds());
        if (ids.length === 0) return;

        this.recordApiService.bulkStaleAction(ids, action).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (res) => {
                // R14-U03: Use optional chaining to match defensive pattern in onBulkDeleted().
                const count = res?.data?.affected ?? ids.length;
                const verb = action === 'disable' ? 'disabled' : 'deleted';
                this.toastService.success(`${count} record${count !== 1 ? 's' : ''} ${verb}`);
                this.staleSelectedIds.set(new Set());
                this.loadStaleRecords();
                // R13-U07: Emit so the parent can refresh main table + analytics.
                this.actioned.emit();
            },
            error: () => {
                this.toastService.error(`Failed to ${action} records`);
            },
        });
    }
}
