// ============================================================================
// UI STATE SERVICE — Translation Page UI Orchestration
// ============================================================================
// Centralises all ephemeral UI state for the translation workspace into a
// single, component-scoped service. Dropdowns, panels, modals, feature
// toggles and search queries are all managed here so the main component
// stays focused on business logic.
//
// Provided at component level (not root) — each TranslateComponent instance
// gets its own UIStateService.

import { Injectable, signal } from '@angular/core';

/**
 * UIStateService — Manages all transient UI state for the translation page.
 *
 * - Dropdown visibility (source/target language, voice, glossary, decisions)
 * - Panel visibility (stats, history)
 * - Modal visibility (file upload) and drag state
 * - Feature toggles (insights, quality level)
 * - In-dropdown search queries
 */
@Injectable()
export class UIStateService {

  // ── Dropdown States ──────────────────────────────────────────────────────

  /** Whether the source-language selector dropdown is open. */
  readonly showSourceLangDropdown = signal(false);
  /** Whether the target-language selector dropdown is open. */
  readonly showTargetLangDropdown = signal(false);
  /** Whether the voice/playbook selector dropdown is open. */
  readonly showVoiceDropdown = signal(false);
  /** Whether the glossary selector dropdown is open. */
  readonly showGlossaryDropdown = signal(false);
  /** Whether the decisions (translation memory) dropdown is open. */
  readonly showDecisionsDropdown = signal(false);

  // ── Panel States ─────────────────────────────────────────────────────────

  /** Whether the text-stats detail panel is expanded. */
  readonly showStatsExpanded = signal(false);
  /** Whether the translation history side-panel is visible. */
  readonly showHistoryPanel = signal(false);

  // ── Modal States ─────────────────────────────────────────────────────────

  /** Whether the file-upload modal dialog is open. */
  readonly showUploadModal = signal(false);
  /** Whether the user is currently dragging a file over the drop zone. */
  readonly isDraggingFile = signal(false);

  // ── Feature Toggles ──────────────────────────────────────────────────────

  /** Whether the translation-insights panel is enabled. */
  readonly insightsEnabled = signal(false);

  // ── Search Queries ───────────────────────────────────────────────────────

  /** Filter text for the source-language dropdown list. */
  readonly sourceSearchQuery = signal('');
  /** Filter text for the target-language dropdown list. */
  readonly targetSearchQuery = signal('');
  /** Filter text for the decisions dropdown list. */
  readonly decisionsSearchQuery = signal('');

  // ── Dropdown Methods ─────────────────────────────────────────────────────

  /** Closes all open dropdown menus and the stats panel. */
  closeAllDropdowns(): void {
    this.showSourceLangDropdown.set(false);
    this.showTargetLangDropdown.set(false);
    this.showVoiceDropdown.set(false);
    this.showGlossaryDropdown.set(false);
    this.showStatsExpanded.set(false);
    this.showDecisionsDropdown.set(false);
  }

  /** Returns `true` if either language selector dropdown is currently open. */
  isAnyLanguageDropdownOpen(): boolean {
    return this.showSourceLangDropdown() || this.showTargetLangDropdown();
  }

  // ── Panel Methods ────────────────────────────────────────────────────────

  /** Opens the translation history side-panel. */
  openHistoryPanel(): void {
    this.showHistoryPanel.set(true);
  }

  /** Closes the translation history side-panel. */
  closeHistoryPanel(): void {
    this.showHistoryPanel.set(false);
  }

  // ── Modal Methods ────────────────────────────────────────────────────────

  /** Opens the file-upload modal dialog. */
  openUploadModal(): void {
    this.showUploadModal.set(true);
  }

  /** Closes the file-upload modal dialog. */
  closeUploadModal(): void {
    this.showUploadModal.set(false);
  }

  // ── Feature Methods ──────────────────────────────────────────────────────

  /** Toggles the translation-insights panel on or off. */
  toggleInsights(): void {
    this.insightsEnabled.update(v => !v);
  }

  // ── Search Methods ───────────────────────────────────────────────────────

  /** Clears all in-dropdown search/filter queries. */
  resetSearchQueries(): void {
    this.sourceSearchQuery.set('');
    this.targetSearchQuery.set('');
    this.decisionsSearchQuery.set('');
  }
}
