// ============================================================================
// KEYBOARD SHORTCUTS SERVICE — Translation Page Key Bindings
// ============================================================================
// Manages global keyboard event listeners for the translation workspace.
//
// Shortcuts:
//   Cmd/Ctrl + Enter — Trigger translation
//   Enter (after paste) — Quick-translate (within 10 s grace window)
//   Escape — Cancel quick-translate mode
//   Any letter (no focus, no dropdown) — Open language dropdown with that char
//
// Quick-translate mode activates after a paste event so the user can press
// Enter to translate immediately. It auto-expires after 10 seconds or when
// the mouse moves (after a 3 s grace period) to avoid accidental triggers.

import { Injectable, signal, OnDestroy, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/**
 * Callback interface that the host component provides to wire shortcut
 * actions back to component methods.
 */
export interface KeyboardShortcutCallbacks {
  /** Triggers the translation action. */
  onTranslate: () => void;
  /** Opens the source-language dropdown, pre-filtering by the typed key. */
  onOpenLanguageDropdown: (key: string) => void;
  /** Returns `true` if a translation can be started right now. */
  canTranslate: () => boolean;
  /** Returns `true` if any dropdown overlay is currently visible. */
  isDropdownOpen: () => boolean;
}

/**
 * KeyboardShortcutsService — Global key-binding manager for the translate page.
 *
 * - Provided at component level (not root) — one instance per TranslateComponent.
 * - Registers document-level `keydown` and `mousemove` listeners on `register()`.
 * - Cleans up all listeners automatically via `ngOnDestroy`.
 */
@Injectable()
export class KeyboardShortcutsService implements OnDestroy {
  private platformId = inject(PLATFORM_ID);

  /** Component-supplied callback functions — set by `register()`. */
  private callbacks: KeyboardShortcutCallbacks | null = null;

  // ── Quick-Translate State ────────────────────────────────────────────────

  /** Whether quick-translate mode is currently active (post-paste). */
  readonly quickTranslateEnabled = signal(false);
  /** Whether the mouse has moved since the last paste (after grace period). */
  readonly mouseMovedAfterPaste = signal(false);
  /** Whether the "press Enter to translate" hint should be visible. */
  readonly showQuickTranslateHint = signal(false);

  /** Timestamp (ms) of the most recent paste event. */
  private pasteTimestamp = 0;
  /** Grace period (ms) before mouse movement cancels quick-translate. */
  private readonly MOUSE_GRACE_PERIOD = 3000;
  /** Handle for the 10 s auto-expire timer. */
  private quickTranslateTimeoutId: ReturnType<typeof setTimeout> | null = null;

  // ── Event Listener References ────────────────────────────────────────────

  /** Bound `keydown` handler (kept for removal in cleanup). */
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  /** Bound `mousemove` handler (kept for removal in cleanup). */
  private mousemoveHandler: (() => void) | null = null;

  /**
   * Registers the callback functions and attaches global event listeners.
   *
   * Must be called once from the host component's `ngOnInit` (or constructor).
   *
   * @param callbacks — Object wiring shortcut actions to component methods
   */
  register(callbacks: KeyboardShortcutCallbacks): void {
    this.callbacks = callbacks;
    this.setupEventListeners();
  }

  /** Removes all global event listeners and clears pending timers. */
  ngOnDestroy(): void {
    this.removeEventListeners();
    if (this.quickTranslateTimeoutId) {
      clearTimeout(this.quickTranslateTimeoutId);
    }
  }

  /** Attaches `keydown` and `mousemove` listeners to the document (browser only). */
  private setupEventListeners(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.keydownHandler = (event: KeyboardEvent) => this.handleKeydown(event);
    this.mousemoveHandler = () => this.handleMouseMove();

    document.addEventListener('keydown', this.keydownHandler);
    document.addEventListener('mousemove', this.mousemoveHandler);
  }

  /** Detaches previously attached document-level event listeners. */
  private removeEventListeners(): void {
    if (this.keydownHandler) {
      document.removeEventListener('keydown', this.keydownHandler);
    }
    if (this.mousemoveHandler) {
      document.removeEventListener('mousemove', this.mousemoveHandler);
    }
  }

  /**
   * Central keydown dispatcher.
   *
   * Routes keyboard events to the appropriate handler:
   * 1. Cmd/Ctrl+Enter → translate
   * 2. Single letters (no focus, no dropdown) → open language dropdown
   * 3. Input/textarea focus → ignored (let the browser handle it)
   */
  private handleKeydown(event: KeyboardEvent): void {
    if (!this.callbacks) return;

    // Handle Cmd/Ctrl+Enter for translate shortcut
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (this.callbacks.canTranslate()) {
        this.callbacks.onTranslate();
      }
      return;
    }

    // Ignore if user is typing in an input/textarea
    const target = event.target as HTMLElement;
    const isInputFocused = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
    if (isInputFocused) return;

    // Ignore modifier keys and special keys
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    // If no dropdown is open, open source language dropdown with typed character
    if (!this.callbacks.isDropdownOpen()) {
      event.preventDefault();
      this.callbacks.onOpenLanguageDropdown(event.key);
    }
  }

  /**
   * Tracks mouse movement to determine if the user has moved the cursor
   * since pasting text. After the grace period, mouse movement cancels
   * quick-translate mode to avoid unintended Enter-to-translate triggers.
   */
  private handleMouseMove(): void {
    if (this.quickTranslateEnabled() && !this.mouseMovedAfterPaste()) {
      const timeSincePaste = Date.now() - this.pasteTimestamp;
      if (timeSincePaste > this.MOUSE_GRACE_PERIOD) {
        this.mouseMovedAfterPaste.set(true);
        this.showQuickTranslateHint.set(false);
      }
    }
  }

  // ── Quick-Translate Mode ─────────────────────────────────────────────────

  /**
   * Activates quick-translate mode after a paste event.
   *
   * For 10 seconds the user can press Enter to translate without
   * Cmd/Ctrl. The mode auto-expires or is cancelled by mouse movement
   * (after a 3 s grace period) or Escape.
   */
  onPaste(): void {
    this.quickTranslateEnabled.set(true);
    this.mouseMovedAfterPaste.set(false);
    this.showQuickTranslateHint.set(true);
    this.pasteTimestamp = Date.now();

    // Auto-disable after 10 seconds
    if (this.quickTranslateTimeoutId) {
      clearTimeout(this.quickTranslateTimeoutId);
    }
    this.quickTranslateTimeoutId = setTimeout(() => {
      this.disableQuickTranslate();
    }, 10000);
  }

  /**
   * Handles keydown events inside the source textarea during quick-translate mode.
   *
   * @param event — The keyboard event from the textarea
   * @param translateFn — Function to call to trigger translation
   * @returns `true` if the event was handled (caller should stop propagation)
   */
  onTextareaKeydown(event: KeyboardEvent, translateFn: () => void): boolean {
    if (event.key === 'Enter' && this.quickTranslateEnabled() && !this.mouseMovedAfterPaste()) {
      event.preventDefault();
      translateFn();
      this.disableQuickTranslate();
      return true;
    }

    if (event.key === 'Escape') {
      this.disableQuickTranslate();
      return true;
    }

    return false;
  }

  /** Disables quick-translate mode when the user clicks in the textarea. */
  onTextareaClick(): void {
    this.disableQuickTranslate();
  }

  /** Resets all quick-translate state and hides the hint. */
  disableQuickTranslate(): void {
    this.quickTranslateEnabled.set(false);
    this.showQuickTranslateHint.set(false);
  }
}
