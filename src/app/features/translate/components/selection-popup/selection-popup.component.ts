// ============================================================================
// SELECTION POPUP COMPONENT — Floating toolbar + alternatives panel
// ============================================================================
// Step 1: User selects text → floating toolbar appears with "Rephrase" button
// Step 2: User clicks "Rephrase" → panel with context input + alternatives list
// Step 3: User picks an alternative → text is replaced in the translation output

import {
  Component,
  inject,
  output,
  input,
  signal,
  ChangeDetectionStrategy,
  OnDestroy,
  afterNextRender,
  PLATFORM_ID,
  ElementRef,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SelectionPopupService, AlternativeSuggestion } from '../../selection-popup.service';

@Component({
  selector: 'app-selection-popup',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Step 1: Floating Toolbar (above selection) -->
    @if (popup.toolbarVisible() && !popup.panelOpen()) {
      <div
        class="selection-toolbar"
        [style.top.px]="toolbarTop()"
        [style.left.px]="toolbarLeft()"
        (click)="$event.stopPropagation()">
        <button class="toolbar-btn" (click)="onRephrase()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M13 10V3L4 14h7v7l9-11h-7z"/>
          </svg>
          Rephrase
        </button>
      </div>
    }

    <!-- Step 2: Alternatives Panel -->
    @if (popup.panelOpen()) {
      <div
        class="alternatives-panel"
        [style.top.px]="panelTop()"
        [style.left.px]="panelLeft()"
        (click)="$event.stopPropagation()">

        <!-- Header -->
        <div class="panel-header">
          <span class="panel-title">Rephrase Selection</span>
          <button class="panel-close" (click)="popup.close()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>

        <!-- Selected text preview -->
        <div class="selected-preview">
          <span class="preview-label">Selected</span>
          <span class="preview-text">"{{ popup.selectedText() }}"</span>
        </div>

        <!-- Context input -->
        <div class="context-input-wrapper">
          <input
            type="text"
            class="context-input"
            placeholder="Why do you want to change this? (optional)"
            [ngModel]="popup.userContext()"
            (ngModelChange)="popup.userContext.set($event)"
            (keydown.enter)="onSubmitContext()"
          />
          <button
            class="context-submit-btn"
            [disabled]="popup.isLoading()"
            (click)="onSubmitContext()">
            @if (popup.isLoading()) {
              <div class="loading-dot"></div>
            } @else {
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M5 12h14m-7-7l7 7-7 7"/>
              </svg>
            }
          </button>
        </div>

        <!-- Alternatives list -->
        @if (popup.alternatives().length > 0) {
          <div class="alternatives-list">
            @for (alt of popup.alternatives(); track alt.text) {
              <button class="alternative-item" (click)="onSelectAlternative(alt)">
                <div class="alt-text">{{ alt.text }}</div>
                <div class="alt-meta">
                  <span class="alt-reason">{{ alt.reason }}</span>
                  <span class="alt-confidence" [class]="'conf-' + getConfidenceLevel(alt.confidence)">
                    {{ (alt.confidence * 100).toFixed(0) }}%
                  </span>
                </div>
              </button>
            }
          </div>
        }

        <!-- Error -->
        @if (popup.error()) {
          <div class="alternatives-error">
            {{ popup.error() }}
          </div>
        }
      </div>
    }
  `,
  styles: [`
    :host {
      position: fixed;
      z-index: 300;
      pointer-events: none;
    }

    .selection-toolbar, .alternatives-panel {
      pointer-events: auto;
    }

    /* Step 1: Floating Toolbar */
    .selection-toolbar {
      position: fixed;
      display: flex;
      gap: 4px;
      padding: 4px;
      background: rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(32px);
      border: 1px solid rgba(255, 255, 255, 0.5);
      border-radius: 8px;
      box-shadow: 0 4px 20px rgba(26, 21, 18, 0.12);
      animation: toolbarReveal 0.15s cubic-bezier(0.32, 0.72, 0, 1) forwards;
    }

    @keyframes toolbarReveal {
      from { opacity: 0; transform: translateY(4px) scale(0.95); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    .toolbar-btn {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 6px 12px;
      background: linear-gradient(135deg, var(--copper, #B87333), var(--copper-dark, #9A5F28));
      color: white;
      border: none;
      border-radius: 6px;
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.75rem;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s;
    }

    .toolbar-btn:hover {
      box-shadow: 0 2px 8px rgba(184, 115, 51, 0.3);
    }

    /* Step 2: Alternatives Panel */
    .alternatives-panel {
      position: fixed;
      width: 360px;
      max-height: 400px;
      overflow-y: auto;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(32px);
      border: 1px solid rgba(255, 255, 255, 0.5);
      border-radius: 0.75rem;
      box-shadow: 0 8px 30px rgba(26, 21, 18, 0.12);
      animation: toolbarReveal 0.2s cubic-bezier(0.32, 0.72, 0, 1) forwards;
    }

    .panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      border-bottom: 1px solid rgba(26, 21, 18, 0.06);
    }

    .panel-title {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--charcoal, #1A1512);
    }

    .panel-close {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      padding: 0;
      background: none;
      border: none;
      border-radius: 4px;
      color: var(--muted, #736B63);
      cursor: pointer;
    }

    .panel-close:hover {
      background: rgba(26, 21, 18, 0.06);
    }

    /* Selected preview */
    .selected-preview {
      padding: 8px 14px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .preview-label {
      font-size: 0.625rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted, #736B63);
    }

    .preview-text {
      font-size: 0.8125rem;
      color: var(--charcoal, #1A1512);
      font-style: italic;
    }

    /* Context input */
    .context-input-wrapper {
      display: flex;
      gap: 6px;
      padding: 8px 14px;
    }

    .context-input {
      flex: 1;
      padding: 8px 12px;
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.8125rem;
      color: var(--charcoal, #1A1512);
      background: rgba(255, 255, 255, 0.6);
      border: 1px solid rgba(26, 21, 18, 0.1);
      border-radius: 8px;
      outline: none;
      transition: border-color 0.15s;
    }

    .context-input:focus {
      border-color: rgba(184, 115, 51, 0.3);
      box-shadow: 0 0 0 2px rgba(184, 115, 51, 0.06);
    }

    .context-input::placeholder {
      color: var(--muted, #736B63);
    }

    .context-submit-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      padding: 0;
      background: linear-gradient(135deg, var(--copper, #B87333), var(--copper-dark, #9A5F28));
      color: white;
      border: none;
      border-radius: 8px;
      cursor: pointer;
      flex-shrink: 0;
      transition: all 0.15s;
    }

    .context-submit-btn:hover:not(:disabled) {
      box-shadow: 0 2px 8px rgba(184, 115, 51, 0.3);
    }

    .context-submit-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .loading-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: white;
      animation: pulse 1s ease-in-out infinite;
    }

    @keyframes pulse {
      0%, 100% { opacity: 0.3; transform: scale(0.8); }
      50% { opacity: 1; transform: scale(1); }
    }

    /* Alternatives list */
    .alternatives-list {
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .alternative-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 10px 12px;
      background: rgba(255, 255, 255, 0.5);
      border: 1px solid rgba(26, 21, 18, 0.06);
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.15s;
      text-align: left;
      width: 100%;
    }

    .alternative-item:hover {
      background: rgba(184, 115, 51, 0.04);
      border-color: rgba(184, 115, 51, 0.2);
    }

    .alt-text {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.8125rem;
      font-weight: 500;
      color: var(--charcoal, #1A1512);
      line-height: 1.4;
    }

    .alt-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .alt-reason {
      font-size: 0.6875rem;
      color: var(--muted, #736B63);
      font-style: italic;
      line-height: 1.3;
    }

    .alt-confidence {
      font-size: 0.625rem;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 4px;
      flex-shrink: 0;
    }

    .conf-high { background: rgba(22, 163, 74, 0.1); color: #16a34a; }
    .conf-medium { background: rgba(234, 179, 8, 0.1); color: #ca8a04; }
    .conf-low { background: rgba(239, 68, 68, 0.1); color: #ef4444; }

    /* Error */
    .alternatives-error {
      padding: 10px 14px;
      font-size: 0.75rem;
      color: #ef4444;
    }
  `]
})
export class SelectionPopupComponent implements OnDestroy {
  readonly popup = inject(SelectionPopupService);

  /** Container element to calculate relative positions. */
  containerRect = input.required<DOMRect | null>();

  /** Emitted when user selects an alternative to apply. */
  alternativeSelected = output<AlternativeSuggestion>();

  /** Params needed for the API call. */
  sourceText = input.required<string>();
  targetText = input.required<string>();
  playbookKey = input.required<string>();
  sourceLang = input.required<string>();
  targetLang = input.required<string>();

  private platformId = inject(PLATFORM_ID);
  private escapeHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor() {
    afterNextRender(() => {
      this.escapeHandler = (e: KeyboardEvent) => {
        if (e.key === 'Escape') this.popup.close();
      };
      document.addEventListener('keydown', this.escapeHandler);
    });
  }

  ngOnDestroy(): void {
    if (this.escapeHandler && isPlatformBrowser(this.platformId)) {
      document.removeEventListener('keydown', this.escapeHandler);
    }
  }

  /** Toolbar position: above the selection. */
  toolbarTop(): number {
    const rect = this.popup.selectionRect();
    return rect ? rect.top - 44 : 0;
  }

  toolbarLeft(): number {
    const rect = this.popup.selectionRect();
    return rect ? rect.left + rect.width / 2 - 50 : 0;
  }

  /** Panel position: below the selection. */
  panelTop(): number {
    const rect = this.popup.selectionRect();
    return rect ? rect.bottom + 8 : 0;
  }

  panelLeft(): number {
    const rect = this.popup.selectionRect();
    if (!rect) return 0;
    // Center panel, but clamp to viewport
    return Math.max(8, Math.min(rect.left - 100, window.innerWidth - 376));
  }

  /** User clicked "Rephrase" — open the panel. */
  onRephrase(): void {
    this.popup.openPanel();
  }

  /** User submitted context — fetch alternatives. */
  onSubmitContext(): void {
    this.popup.fetchAlternatives({
      sourceText: this.sourceText(),
      targetText: this.targetText(),
      selectedText: this.popup.selectedText(),
      context: this.popup.userContext() || undefined,
      playbookKey: this.playbookKey(),
      sourceLang: this.sourceLang(),
      targetLang: this.targetLang(),
    });
  }

  /** User picked an alternative. */
  onSelectAlternative(alt: AlternativeSuggestion): void {
    this.alternativeSelected.emit(alt);
    this.popup.close();
  }

  /** Map confidence to CSS class. */
  getConfidenceLevel(confidence: number): string {
    if (confidence >= 0.8) return 'high';
    if (confidence >= 0.5) return 'medium';
    return 'low';
  }
}
