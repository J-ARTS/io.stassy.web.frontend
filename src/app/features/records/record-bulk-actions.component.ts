/**
 * RecordBulkActionsComponent — Extracted from records.component.ts
 *
 * Handles bulk operations on selected records: scope change, delete, assign to playbooks.
 *
 * WIRING NEEDED in parent (records.component.ts):
 * 1. Import RecordBulkActionsComponent and add to `imports` array
 * 2. Remove bulk-related signals: showBulkScopeDropdown, showBulkDeleteModal,
 *    showBulkAssignModal, showBulkScopePlaybooksModal, bulkAssignPlaybookKeys,
 *    bulkScopePlaybookKeys
 * 3. Remove bulk methods (lines ~861-977): toggleBulkScopeDropdown, bulkChangeScope,
 *    openBulkPlaybookSelector, closeBulkScopePlaybooksModal, toggleBulkScopePlaybook,
 *    applyBulkScopeWithPlaybooks, openBulkAssignModal, closeBulkAssignModal,
 *    toggleBulkAssignPlaybook, bulkAssignPlaybooks, confirmBulkDelete, closeBulkDeleteModal,
 *    bulkDelete
 * 4. Replace bulk HTML (bar + 3 modals) in records.component.html with:
 *    @if (selectedIds().size > 0) {
 *      <app-record-bulk-actions
 *        [selectedIds]="selectedIds()"
 *        [selectedCount]="selectedIds().size"
 *        [playbooks]="playbookService.playbooks()"
 *        (scopeChanged)="onBulkScopeChanged($event)"
 *        (deleted)="onBulkDeleted($event)"
 *        (assigned)="onBulkAssigned($event)"
 *        (selectionCleared)="selectedIds.set(new Set())"
 *      />
 *    }
 * 5. Add event handler methods in records.component.ts:
 *    onBulkScopeChanged(e: {ids: string[], scope: RecordScope, playbookKeys: string[]}) {
 *      this.recordService.bulkUpdateScope(e.ids, e.scope, e.playbookKeys);
 *      this.selectedIds.set(new Set());
 *    }
 *    onBulkDeleted(ids: string[]) {
 *      this.recordService.bulkDelete(ids);
 *      this.selectedIds.set(new Set());
 *    }
 *    onBulkAssigned(e: {ids: string[], playbookKeys: string[]}) {
 *      this.recordService.bulkAssignPlaybooks(e.ids, e.playbookKeys);
 *      this.selectedIds.set(new Set());
 *    }
 * 6. Remove bulk-related CSS from records.component.css:
 *    .bulk-actions-bar, .selected-count, .bulk-buttons, .btn-bulk, .bulk-dropdown,
 *    .bulk-dropdown-menu, .bulk-option (lines ~203-285)
 *    Also the responsive rule: .bulk-actions-bar { flex-direction: column; ... }
 */
import { Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { RecordScope } from './record.models';

/** Minimal playbook shape needed by this component. */
export interface BulkActionPlaybook {
    playbookKey: string;
    name: string;
}

@Component({
    selector: 'app-record-bulk-actions',
    standalone: true,
    template: `
    <!-- Bulk Actions Bar -->
    <div class="bulk-actions-bar">
      <div class="selected-summary" aria-live="polite">
        <span class="selected-mark" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 6L9 17l-5-5"></path>
          </svg>
        </span>
        <span class="selected-count"><strong>{{ selectedCount() }}</strong> selected</span>
      </div>

      <span class="bulk-divider" aria-hidden="true"></span>

      <div class="bulk-buttons">
        <!-- Change Scope Dropdown -->
        <div class="bulk-dropdown" [class.open]="showBulkScopeDropdown()" [class.drop-above]="scopeDropdownAbove()">
          <button class="btn-bulk" (click)="toggleBulkScopeDropdown(); $event.stopPropagation()">
            <svg class="btn-bulk-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M8 3H5a2 2 0 0 0-2 2v3"></path>
              <path d="M16 3h3a2 2 0 0 1 2 2v3"></path>
              <path d="M8 21H5a2 2 0 0 1-2-2v-3"></path>
              <path d="M16 21h3a2 2 0 0 0 2-2v-3"></path>
            </svg>
            <span>Change Scope</span>
            <svg class="btn-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
          </button>
          @if (showBulkScopeDropdown()) {
            <div class="bulk-dropdown-menu" (click)="$event.stopPropagation()">
              <button class="bulk-option" (click)="bulkChangeScope('ALL')">All Playbooks</button>
              <button class="bulk-option" (click)="openBulkPlaybookSelector()">Selected Playbooks...</button>
            </div>
          }
        </div>

        <!-- Assign to Playbooks -->
        <button class="btn-bulk" (click)="openBulkAssignModal()">
          <svg class="btn-bulk-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="3.4"></circle>
            <path d="M5.5 20a6.5 6.5 0 0 1 13 0"></path>
          </svg>
          <span>Assign to...</span>
        </button>

        <!-- Delete -->
        <button class="btn-bulk danger" (click)="confirmBulkDelete()">
          <svg class="btn-bulk-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 6h18"></path>
            <path d="M8 6V4h8v2"></path>
            <path d="M19 6l-1 14H6L5 6"></path>
          </svg>
          <span>Delete</span>
        </button>
      </div>
    </div>

    <!-- Bulk Delete Confirmation Modal -->
    @if (showBulkDeleteModal()) {
      <div class="modal-backdrop modal-backdrop--delete" [class.modal-backdrop--above]="dialogAbove()" (click)="closeBulkDeleteModal()">
        <div class="modal modal-sm modal-sm--delete delete-confirm-modal" (click)="$event.stopPropagation()">
          <div class="modal-header modal-header--delete">
            <div class="delete-confirm-heading">
              <span class="delete-confirm-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 6h18"/>
                  <path d="M8 6V4h8v2"/>
                  <path d="M19 6l-1 14H6L5 6"/>
                  <path d="M10 11v6M14 11v6"/>
                </svg>
              </span>
              <h2>Delete {{ selectedCount() }} Records</h2>
            </div>
            <button class="modal-close" type="button" aria-label="Close delete dialog" (click)="closeBulkDeleteModal()">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div class="delete-confirm-text">
            <p>Are you sure you want to delete {{ selectedCount() }} records?</p>
            <p>This action cannot be undone.</p>
          </div>
          <div class="modal-actions">
            <button class="btn-secondary" (click)="closeBulkDeleteModal()">Cancel</button>
            <button class="btn-danger" (click)="bulkDelete()">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              Delete {{ selectedCount() }} Records
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Bulk Assign Playbooks Modal -->
    @if (showBulkAssignModal()) {
      <div class="modal-backdrop" [class.modal-backdrop--above]="dialogAbove()" (click)="closeBulkAssignModal()">
        <div class="modal modal-sm" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h2>Assign to Playbooks</h2>
            <button class="modal-close" (click)="closeBulkAssignModal()">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <p class="modal-text">
            Add {{ selectedCount() }} records to these playbooks:
          </p>
          <div class="playbook-checkboxes">
            @for (playbook of playbooks(); track playbook.playbookKey) {
              <label class="playbook-checkbox">
                <input
                  type="checkbox"
                  [checked]="bulkAssignPlaybookKeys.includes(playbook.playbookKey)"
                  (change)="toggleBulkAssignPlaybook(playbook.playbookKey)"
                />
                <span>{{ playbook.name }}</span>
              </label>
            }
          </div>
          <div class="modal-actions">
            <button class="btn-secondary" (click)="closeBulkAssignModal()">Cancel</button>
            <button class="btn-primary" (click)="bulkAssignPlaybooks()" [disabled]="bulkAssignPlaybookKeys.length === 0">
              Assign to {{ bulkAssignPlaybookKeys.length }} Playbook(s)
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Bulk Scope Change Modal (for SELECTED scope) -->
    @if (showBulkScopePlaybooksModal()) {
      <div class="modal-backdrop" [class.modal-backdrop--above]="dialogAbove()" (click)="closeBulkScopePlaybooksModal()">
        <div class="modal modal-sm" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h2>Select Playbooks</h2>
            <button class="modal-close" (click)="closeBulkScopePlaybooksModal()">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <p class="modal-text">
            Limit {{ selectedCount() }} records to these playbooks:
          </p>
          <div class="playbook-checkboxes">
            @for (playbook of playbooks(); track playbook.playbookKey) {
              <label class="playbook-checkbox">
                <input
                  type="checkbox"
                  [checked]="bulkScopePlaybookKeys.includes(playbook.playbookKey)"
                  (change)="toggleBulkScopePlaybook(playbook.playbookKey)"
                />
                <span>{{ playbook.name }}</span>
              </label>
            }
          </div>
          <div class="modal-actions">
            <button class="btn-secondary" (click)="closeBulkScopePlaybooksModal()">Cancel</button>
            <button class="btn-primary" (click)="applyBulkScopeWithPlaybooks()" [disabled]="bulkScopePlaybookKeys.length === 0">
              Apply Scope
            </button>
          </div>
        </div>
      </div>
    }
  `,
    styles: [`
    /* ── Bulk Actions Bar ── */

    :host {
      display: block;
    }

    .bulk-actions-bar {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
      width: max-content;
      max-width: min(100vw - 2rem, 54rem);
      padding: 10px 12px;
      background: rgba(255, 255, 255, 0.78);
      border: 1px solid var(--glass-surface-border);
      border-radius: 999px;
      color: #6b7078;
      font-size: var(--record-control-font);
      border-color: var(--glass-surface-border);
      backdrop-filter: blur(var(--glass-blur-md));
      -webkit-backdrop-filter: blur(var(--glass-blur-md));
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.72) inset, 0 28px 70px -42px rgba(11, 13, 16, 0.24), 0 7px 24px -18px rgba(11, 13, 16, 0.14);
    }

    .selected-summary {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      flex: 0 0 auto;
      min-width: 0;
    }

    .selected-mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #f5f0ea;
      color: #6b7078;
    }

    .selected-mark svg {
      width: 14px;
      height: 14px;
    }

    .selected-count {
      font-family: var(--font-ui);
      font-size: inherit;
      font-weight: 650;
      line-height: 1;
      color: #6b7078;
      white-space: nowrap;
    }

    .selected-count strong {
      font-weight: 750;
    }

    .bulk-divider {
      width: 1px;
      height: 1.8rem;
      flex: 0 0 auto;
      background: rgba(107, 112, 120, 0.13);
    }

    .bulk-buttons {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 0.45rem;
      flex-wrap: wrap;
    }

    .btn-bulk {
      min-height: 2.35rem;
      min-width: 7.4rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      padding: 0 0.85rem;
      font-family: var(--font-ui);
      font-size: inherit;
      font-weight: 540;
      color: #6b7078;
      background: rgba(255, 255, 255, 0.72);
      border: 1px solid rgba(107, 112, 120, 0.12);
      border-radius: 30px;
      cursor: pointer;
      white-space: nowrap;
      box-shadow:
        0 1px 0 rgba(255, 255, 255, 0.74) inset,
        0 14px 30px -26px rgba(11, 13, 16, 0.28);
      transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease, color 0.18s ease;
    }

    .btn-bulk-icon {
      width: 0.95rem;
      height: 0.95rem;
      flex: 0 0 0.95rem;
    }

    .btn-chevron {
      width: 0.75rem;
      height: 0.75rem;
      flex: 0 0 0.75rem;
    }

    .btn-bulk:hover {
      background: rgba(255, 255, 255, 0.92);
      border-color: rgba(107, 112, 120, 0.22);
      color: #6b7078;
      transform: translateY(-1px);
      box-shadow:
        0 1px 0 rgba(255, 255, 255, 0.82) inset,
        0 16px 32px -24px rgba(11, 13, 16, 0.32);
    }

    .btn-bulk.danger {
      min-width: 6.4rem;
    }

    .btn-bulk.danger:hover {
      border-color: rgba(107, 112, 120, 0.22);
      color: #6b7078;
      background: rgba(255, 255, 255, 0.92);
    }

    .bulk-dropdown {
      position: relative;
    }

    .bulk-dropdown-menu {
      position: absolute;
      top: calc(100% + 0.45rem);
      left: 0;
      min-width: 11.5rem;
      background: rgba(255, 255, 255, 0.94);
      border: 1px solid rgba(107, 112, 120, 0.12);
      border-radius: 0.8rem;
      box-shadow: 0 18px 44px -26px rgba(11, 13, 16, 0.36);
      z-index: 1200;
      padding: 0.25rem;
    }

    .bulk-dropdown.drop-above .bulk-dropdown-menu {
      top: auto;
      bottom: calc(100% + 0.45rem);
    }

    .bulk-option {
      width: 100%;
      padding: 0.55rem 0.65rem;
      background: transparent;
      border: none;
      cursor: pointer;
      font-family: var(--font-ui);
      font-size: inherit;
      font-weight: 600;
      color: #17191a;
      text-align: left;
      border-radius: 0.55rem;
      transition: background 0.15s, color 0.15s;
    }

    .bulk-option:hover {
      background: rgba(107, 112, 120, 0.07);
    }

    /* ── Modal Styles ── */

    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(26, 21, 18, 0.6);
      backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 100;
      animation: fadeIn 0.2s ease-out;
    }

    .modal-backdrop--above {
      align-items: flex-end;
      padding: 1rem 1rem calc(24px + var(--bulk-actions-bar-height, 4rem) + 0.85rem);
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .modal {
      background: white;
      border-radius: 1.25rem;
      padding: var(--space-6);
      width: 100%;
      max-width: 560px;
      max-height: 85vh;
      overflow-y: auto;
      box-shadow: 0 32px 80px rgba(26, 21, 18, 0.25);
      animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
      scrollbar-width: thin;
      scrollbar-color: rgba(184, 115, 51, 0.3) rgba(184, 115, 51, 0.08);
    }

    .modal::-webkit-scrollbar { width: 8px; }
    .modal::-webkit-scrollbar-track { background: rgba(184, 115, 51, 0.08); border-radius: 4px; }
    .modal::-webkit-scrollbar-thumb { background: rgba(184, 115, 51, 0.3); border-radius: 4px; }

    .modal.modal-sm {
      max-width: 420px;
    }

    .modal.modal-sm--delete {
      position: relative;
      max-width: 420px;
      padding: 1.8rem 2rem 2rem;
    }

    @keyframes slideUp {
      from { opacity: 0; transform: translateY(20px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: var(--space-5);
    }

    .modal-header h2 {
      font-family: var(--font-display);
      font-size: var(--text-xl);
      font-weight: 500;
      color: var(--charcoal);
      margin: 0;
    }

    .modal-header--delete {
      position: relative;
      display: block;
      min-height: 48px;
      margin: 0 0 var(--space-5);
      padding: 0 4rem var(--space-4) 0;
      border-bottom: 1px solid var(--border-subtle);
      text-align: left;
    }

    .modal-header--delete h2 {
      color: #30343a;
      font-family: var(--font-ui);
      font-size: 18px;
      font-weight: 700;
      line-height: 1.2;
      text-align: left;
    }

    .modal-header--delete .modal-close {
      position: absolute;
      top: -0.35rem;
      right: 0;
    }

    .modal-close {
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

    .modal-close svg {
      width: 22px;
      height: 22px;
    }

    .modal-close:hover {
      background: var(--white, #fff);
      border-color: rgba(26, 21, 18, 0.16);
      transform: translateY(-1px);
    }

    .modal-text {
      font-family: var(--font-body);
      font-size: var(--text-sm);
      color: var(--stone);
      margin: 0 0 var(--space-4) 0;
    }

    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-3);
      margin-top: var(--space-6);
      padding-top: var(--space-5);
      border-top: 1px solid var(--border-subtle);
    }

    .delete-confirm-text {
      font-family: var(--font-body);
      font-size: var(--text-base);
      color: var(--stone);
      margin: 0 0 var(--space-4) 0;
    }

    .modal-sm--delete .delete-confirm-text {
      margin: 0;
      padding-bottom: var(--space-5);
      border-bottom: 1px solid var(--border-subtle);
      color: #6b7078;
      font-family: var(--font-ui);
      font-size: var(--doc-control-font, var(--record-control-font));
      font-weight: 600;
      line-height: 1.45;
      text-align: left;
    }

    .modal-sm--delete .modal-actions {
      margin-top: var(--space-5);
      padding-top: 0;
      border-top: 0;
    }

    .modal-backdrop--delete {
      z-index: 1300;
      align-items: center;
      padding: clamp(1rem, 4vw, 3rem);
      background: rgba(28, 28, 27, 0.56);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
    }

    .modal-backdrop--above.modal-backdrop--delete {
      align-items: center;
      padding: clamp(1rem, 4vw, 3rem);
    }

    .modal.modal-sm--delete.delete-confirm-modal {
      width: min(57.5rem, calc(100vw - 2rem));
      max-width: none;
      max-height: calc(100vh - 2rem);
      padding: 0;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.72);
      border-radius: 32px;
      background: rgba(255, 255, 255, 0.96);
      box-shadow:
        0 1px 0 rgba(255, 255, 255, 0.74) inset,
        0 36px 94px -42px rgba(31, 26, 20, 0.68);
    }

    .delete-confirm-modal .modal-header--delete {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1.5rem;
      min-height: 8.75rem;
      margin: 0;
      padding: clamp(2rem, 4vw, 3.75rem) clamp(2rem, 4vw, 3.75rem);
      border-bottom: 1px solid rgba(26, 21, 18, 0.1);
      text-align: left;
    }

    .delete-confirm-heading {
      display: inline-flex;
      align-items: center;
      min-width: 0;
      gap: clamp(1.3rem, 2.8vw, 2.1rem);
    }

    .delete-confirm-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: clamp(4rem, 6vw, 5.1rem);
      height: clamp(4rem, 6vw, 5.1rem);
      flex: 0 0 clamp(4rem, 6vw, 5.1rem);
      border-radius: 14px;
      background: rgba(211, 78, 62, 0.11);
      color: #cf4d3d;
    }

    .delete-confirm-icon svg {
      width: clamp(1.7rem, 2.5vw, 2.25rem);
      height: clamp(1.7rem, 2.5vw, 2.25rem);
    }

    .delete-confirm-modal .modal-header--delete h2 {
      margin: 0;
      color: #30343a;
      font-family: var(--font-ui);
      font-size: clamp(1.85rem, 3vw, 2.45rem);
      font-weight: 800;
      line-height: 1.08;
      letter-spacing: 0;
    }

    .delete-confirm-modal .modal-header--delete .modal-close {
      position: static;
      width: clamp(4.25rem, 5.4vw, 5rem);
      height: clamp(4.25rem, 5.4vw, 5rem);
      flex: 0 0 clamp(4.25rem, 5.4vw, 5rem);
      border-radius: 28px;
      border-color: rgba(26, 21, 18, 0.12);
      background: rgba(255, 255, 255, 0.78);
      box-shadow: none;
    }

    .delete-confirm-modal .modal-header--delete .modal-close svg {
      width: 2rem;
      height: 2rem;
      stroke-width: 2.35;
    }

    .modal-sm--delete.delete-confirm-modal .delete-confirm-text {
      margin: 0;
      padding: clamp(3.25rem, 5vw, 4.9rem) clamp(2.75rem, 6vw, 5.35rem);
      border-bottom: 1px solid rgba(26, 21, 18, 0.1);
      color: #686d78;
      font-family: var(--font-ui);
      font-size: clamp(1.5rem, 2.5vw, 1.95rem);
      font-weight: 600;
      line-height: 1.55;
      text-align: left;
    }

    .modal-sm--delete.delete-confirm-modal .delete-confirm-text p {
      margin: 0;
    }

    .modal-sm--delete.delete-confirm-modal .delete-confirm-text p + p {
      margin-top: 0.35rem;
    }

    .delete-confirm-modal .modal-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: clamp(1rem, 2.4vw, 1.8rem);
      min-height: 8.75rem;
      margin: 0;
      padding: clamp(1.5rem, 3vw, 2.55rem) clamp(2rem, 4vw, 3.75rem);
      border-top: 0;
    }

    .delete-confirm-modal .btn-secondary,
    .delete-confirm-modal .btn-danger {
      min-height: clamp(4rem, 5.2vw, 4.75rem);
      padding: 0 clamp(2.2rem, 3.5vw, 3rem);
      border-radius: 9999px;
      font-family: var(--font-ui);
      font-size: clamp(1.15rem, 1.8vw, 1.45rem);
      font-weight: 800;
      line-height: 1;
    }

    .delete-confirm-modal .btn-danger {
      min-width: clamp(15.5rem, 26vw, 22rem);
      border: 0;
      background: linear-gradient(135deg, #d96957, #c94f41);
      color: #fff;
      box-shadow: 0 18px 42px -20px rgba(201, 79, 65, 0.78);
    }

    .delete-confirm-modal .btn-danger:hover {
      background: linear-gradient(135deg, #df715f, #c94f41);
      box-shadow: 0 22px 48px -20px rgba(201, 79, 65, 0.86);
    }

    /* ── Playbook Checkboxes ── */

    .playbook-checkboxes {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      max-height: 200px;
      overflow-y: auto;
    }

    .playbook-checkbox {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-2);
      cursor: pointer;
      border-radius: 4px;
      transition: background 0.15s;
    }

    .playbook-checkbox:hover {
      background: var(--warm-100);
    }

    .playbook-checkbox input {
      accent-color: var(--copper);
    }

    .playbook-checkbox span {
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--charcoal);
    }

    /* ── Buttons ── */

    .btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      min-height: 2.75rem;
    padding: 0 1rem;
      font-family: var(--font-ui);
      font-size: var(--doc-control-font, var(--record-control-font));
      font-weight: 800;
      color: #fff;
      background: linear-gradient(135deg, var(--copper, #B87333), var(--copper-500, #9A5F27));
      box-shadow: 0 12px 28px -18px rgba(154, 95, 39, 0.8);
      border: none;
      border-radius: 9999px;
      cursor: pointer;
      transition: all var(--duration-fast);
    }

    .btn-primary:hover:not(:disabled) {
      box-shadow: 0 16px 32px -18px rgba(154, 95, 39, 0.9);
    }

    .btn-primary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
      transform: none;
      box-shadow: none;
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
      transition: all 0.2s;
    }

    .btn-danger:hover {
      background: var(--status-error-light);
    }

    /* ── Responsive ── */

    @media (max-width: 768px) {
      .bulk-actions-bar {
        gap: 0.45rem;
        max-width: calc(100vw - 1.5rem);
        padding: 8px;
      }

      .selected-summary {
        gap: 0.55rem;
      }

      .bulk-divider {
        height: 1.65rem;
      }

      .bulk-buttons {
        gap: 0.35rem;
      }

      .btn-bulk {
        min-width: 0;
        min-height: 2.15rem;
        gap: 0.35rem;
        padding: 0 0.6rem;
        border-radius: 30px;
      }

      .btn-bulk-icon {
        width: 0.85rem;
        height: 0.85rem;
        flex-basis: 0.85rem;
      }

      .btn-chevron {
        width: 0.7rem;
        height: 0.7rem;
        flex-basis: 0.7rem;
      }
    }

    @media (max-width: 520px) {
      .bulk-actions-bar {
        flex-direction: column;
        align-items: stretch;
        border-radius: 1.25rem;
        padding: 0.65rem;
      }

      .selected-summary,
      .bulk-buttons {
        width: 100%;
      }

      .bulk-divider {
        width: 100%;
        height: 1px;
      }

      .bulk-buttons {
        justify-content: stretch;
      }

      .btn-bulk,
      .btn-bulk.danger {
        flex: 1 1 auto;
      }
    }
  `]
})
export class RecordBulkActionsComponent {
    private readonly host = inject(ElementRef<HTMLElement>);

    // ── Inputs ──

    /** Set of currently selected record IDs. */
    readonly selectedIds = input.required<Set<string>>();

    /** Count of selected items (convenience to avoid .size in template). */
    readonly selectedCount = input.required<number>();

    /** Available playbooks for scope/assign pickers. */
    readonly playbooks = input.required<BulkActionPlaybook[]>();

    // ── Outputs ──

    /** Emitted when scope is changed for selected records. */
    readonly scopeChanged = output<{ ids: string[]; scope: RecordScope; playbookKeys: string[] }>();

    /** Emitted when selected records should be deleted. */
    readonly deleted = output<string[]>();

    /** Emitted when selected records are assigned to playbooks. */
    readonly assigned = output<{ ids: string[]; playbookKeys: string[] }>();

    /** Emitted when the selection should be cleared (e.g. after a bulk action). */
    readonly selectionCleared = output<void>();

    // ── Internal State ──

    readonly showBulkScopeDropdown = signal(false);
    readonly showBulkDeleteModal = signal(false);
    readonly showBulkAssignModal = signal(false);
    readonly showBulkScopePlaybooksModal = signal(false);
    readonly scopeDropdownAbove = signal(false);
    readonly dialogAbove = signal(false);

    bulkAssignPlaybookKeys: string[] = [];
    bulkScopePlaybookKeys: string[] = [];

    // ── Scope Operations ──

    /** Toggles the bulk scope-change dropdown. */
    toggleBulkScopeDropdown(): void {
        const next = !this.showBulkScopeDropdown();
        this.showBulkScopeDropdown.set(next);
        if (next) {
            this.placeScopeDropdown();
        } else {
            this.scopeDropdownAbove.set(false);
        }
    }

    /**
     * Changes the scope of all selected decisions. For "ALL" scope, applies
     * immediately; for playbook-specific scopes, opens the playbook picker.
     */
    bulkChangeScope(scope: RecordScope): void {
        const ids = Array.from(this.selectedIds());
        if (scope === 'ALL') {
            this.scopeChanged.emit({ ids, scope, playbookKeys: [] });
            this.selectionCleared.emit();
        }
        this.showBulkScopeDropdown.set(false);
    }

    /** Opens the playbook picker modal for bulk scope assignment. */
    openBulkPlaybookSelector(): void {
        this.bulkScopePlaybookKeys = [];
        this.showBulkScopePlaybooksModal.set(true);
        this.showBulkScopeDropdown.set(false);
        this.scopeDropdownAbove.set(false);
        this.placeDialog();
    }

    /** Closes the bulk scope playbook picker modal. */
    closeBulkScopePlaybooksModal(): void {
        this.showBulkScopePlaybooksModal.set(false);
        this.bulkScopePlaybookKeys = [];
        this.dialogAbove.set(false);
    }

    /** Toggles a playbook in the bulk scope picker. */
    toggleBulkScopePlaybook(playbookKey: string): void {
        const index = this.bulkScopePlaybookKeys.indexOf(playbookKey);
        if (index === -1) {
            this.bulkScopePlaybookKeys.push(playbookKey);
        } else {
            this.bulkScopePlaybookKeys.splice(index, 1);
        }
    }

    /**
     * Applies the bulk scope change with the selected playbooks.
     * Automatically infers THIS vs SELECTED scope based on playbook count.
     */
    applyBulkScopeWithPlaybooks(): void {
        const ids = Array.from(this.selectedIds());
        const scope: RecordScope = this.bulkScopePlaybookKeys.length === 1 ? 'THIS' : 'SELECTED';
        this.scopeChanged.emit({ ids, scope, playbookKeys: this.bulkScopePlaybookKeys });
        this.selectionCleared.emit();
        this.closeBulkScopePlaybooksModal();
    }

    // ── Assign Operations ──

    /** Opens the modal for assigning selected decisions to playbooks. */
    openBulkAssignModal(): void {
        this.bulkAssignPlaybookKeys = [];
        this.showBulkAssignModal.set(true);
        this.placeDialog();
    }

    /** Closes the bulk assign modal and resets the playbook selection. */
    closeBulkAssignModal(): void {
        this.showBulkAssignModal.set(false);
        this.bulkAssignPlaybookKeys = [];
        this.dialogAbove.set(false);
    }

    /** Toggles a playbook in the bulk assign picker. */
    toggleBulkAssignPlaybook(playbookKey: string): void {
        const index = this.bulkAssignPlaybookKeys.indexOf(playbookKey);
        if (index === -1) {
            this.bulkAssignPlaybookKeys.push(playbookKey);
        } else {
            this.bulkAssignPlaybookKeys.splice(index, 1);
        }
    }

    /** Assigns selected decisions to the chosen playbooks. */
    bulkAssignPlaybooks(): void {
        const ids = Array.from(this.selectedIds());
        this.assigned.emit({ ids, playbookKeys: this.bulkAssignPlaybookKeys });
        this.selectionCleared.emit();
        this.closeBulkAssignModal();
    }

    // ── Delete Operations ──

    /** Opens the bulk-delete confirmation modal. */
    confirmBulkDelete(): void {
        this.showBulkDeleteModal.set(true);
        this.placeDialog();
    }

    /** Closes the bulk-delete confirmation modal. */
    closeBulkDeleteModal(): void {
        this.showBulkDeleteModal.set(false);
        this.dialogAbove.set(false);
    }

    /** Deletes all selected decisions. */
    bulkDelete(): void {
        const ids = Array.from(this.selectedIds());
        this.deleted.emit(ids);
        this.selectionCleared.emit();
        this.closeBulkDeleteModal();
    }

    private placeScopeDropdown(): void {
        this.scopeDropdownAbove.set(false);
        this.afterRender(() => {
            const menu = this.host.nativeElement.querySelector('.bulk-dropdown-menu') as HTMLElement | null;
            if (!menu || typeof window === 'undefined') return;
            const rect = menu.getBoundingClientRect();
            const margin = 12;
            this.scopeDropdownAbove.set(rect.bottom > window.innerHeight - margin && rect.top > margin);
        });
    }

    private placeDialog(): void {
        this.dialogAbove.set(false);
        this.afterRender(() => {
            if (typeof window === 'undefined') return;
            const modal = this.host.nativeElement.querySelector('.modal') as HTMLElement | null;
            const bar = this.host.nativeElement.querySelector('.bulk-actions-bar') as HTMLElement | null;
            if (!modal || !bar) return;

            const modalRect = modal.getBoundingClientRect();
            const barRect = bar.getBoundingClientRect();
            const margin = 16;
            this.host.nativeElement.style.setProperty('--bulk-actions-bar-height', `${Math.ceil(barRect.height)}px`);

            const fullyVisible = modalRect.top >= margin && modalRect.bottom <= window.innerHeight - margin;
            const overlapsBulkBar = modalRect.bottom > barRect.top - margin;
            this.dialogAbove.set(!fullyVisible || overlapsBulkBar);
        });
    }

    private afterRender(callback: () => void): void {
        if (typeof window === 'undefined') return;
        window.requestAnimationFrame(() => window.requestAnimationFrame(callback));
    }
}
