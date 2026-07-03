// ============================================================================
// MARKER POPUP COMPONENT — Detail popup for translation insights markers
// ============================================================================
// Shows explanation, back-translation, suggestions, and issues when the user
// clicks on a highlighted text marker in the translation output.

import {
  Component,
  input,
  output,
  signal,
  computed,
  ElementRef,
  inject,
  afterNextRender,
  OnDestroy,
  ChangeDetectionStrategy,
} from '@angular/core';
import { PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TextMarker } from '../../insights.models';

@Component({
  selector: 'app-marker-popup',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="marker-popup"
      [style.top.px]="position().top"
      [style.left.px]="position().left"
      [class.popup-above]="position().above"
      (click)="$event.stopPropagation()">

      <!-- Arrow -->
      <div class="popup-arrow" [class.arrow-above]="position().above"></div>

      <!-- Header: Marker type badge -->
      <div class="popup-header">
        @if (marker().type === 'explanation') {
          <span class="popup-badge badge-explanation">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/>
            </svg>
            Explanation
          </span>
          @if (marker().confidence) {
            <span class="confidence-badge" [class]="'confidence-' + marker().confidence">
              {{ marker().confidence }}
            </span>
          }
          @if (marker().meaningShift) {
            <span class="meaning-shift-badge">meaning shift</span>
          }
        } @else if (marker().type === 'suggestion') {
          <span class="popup-badge badge-suggestion">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M13 10V3L4 14h7v7l9-11h-7z"/>
            </svg>
            Suggestion
          </span>
          @if (marker().suggestionDimension) {
            <span class="dimension-badge">{{ marker().suggestionDimension }}</span>
          }
        } @else if (marker().type === 'issue') {
          <span class="popup-badge" [class]="'badge-' + (marker().severity || 'info')">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/>
            </svg>
            {{ marker().severity || 'info' }}
          </span>
        }
        <button class="popup-close" (click)="closed.emit()" title="Close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>

      <!-- Body -->
      <div class="popup-body">

        <!-- EXPLANATION type -->
        @if (marker().type === 'explanation') {
          <!-- Source → Translation mapping -->
          @if (marker().sourceSegment) {
            <div class="segment-pair">
              <div class="segment-source">
                <span class="segment-label">Source</span>
                <span class="segment-text">{{ marker().sourceSegment }}</span>
              </div>
              <svg class="segment-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <path d="M5 12h14m-7-7l7 7-7 7"/>
              </svg>
              <div class="segment-target">
                <span class="segment-label">Translation</span>
                <span class="segment-text">{{ markerText() }}</span>
              </div>
            </div>
          }

          <!-- Back-Translation -->
          @if (marker().backTranslation) {
            <div class="back-translation">
              <span class="bt-label">Back-Translation</span>
              <span class="bt-text">{{ marker().backTranslation }}</span>
            </div>
          }

          <!-- Reasoning -->
          @if (marker().reasoning) {
            <div class="reasoning">
              <span class="reasoning-label">Why</span>
              <span class="reasoning-text">{{ marker().reasoning }}</span>
            </div>
          }

          <!-- Source Tag -->
          @if (marker().sourceTag && marker().sourceTag !== 'general') {
            <div class="source-tag">
              Based on: <span class="tag-value">{{ formatSourceTag(marker().sourceTag!) }}</span>
            </div>
          }
        }

        <!-- SUGGESTION type -->
        @if (marker().type === 'suggestion') {
          <div class="suggestion-content">
            <div class="suggestion-current">
              <span class="segment-label">Current</span>
              <span class="segment-text strikethrough">{{ markerText() }}</span>
            </div>
            <div class="suggestion-proposed">
              <span class="segment-label">Suggested</span>
              <span class="segment-text suggestion-highlight">{{ marker().suggestedReplacement }}</span>
            </div>
            @if (marker().suggestionReason) {
              <div class="suggestion-reason">
                {{ marker().suggestionReason }}
              </div>
            }
          </div>
        }

        <!-- ISSUE type -->
        @if (marker().type === 'issue') {
          <div class="issue-content">
            @if (marker().issueMessage) {
              <p class="issue-text">{{ marker().issueMessage }}</p>
            }
            @if (marker().issueSuggestion) {
              <div class="issue-fix">
                <span class="fix-label">Suggested fix</span>
                <span class="fix-text">{{ marker().issueSuggestion }}</span>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host {
      position: absolute;
      z-index: 200;
      pointer-events: auto;
    }

    .marker-popup {
      position: relative;
      min-width: 280px;
      max-width: 400px;
      background: rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(32px);
      border: 1px solid rgba(255, 255, 255, 0.5);
      border-radius: 0.75rem;
      box-shadow:
        0 8px 30px rgba(26, 21, 18, 0.1),
        0 4px 10px rgba(26, 21, 18, 0.05);
      animation: popupReveal 0.2s cubic-bezier(0.32, 0.72, 0, 1) forwards;
      overflow: hidden;
    }

    @keyframes popupReveal {
      from { opacity: 0; transform: translateY(4px) scale(0.98); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    .popup-above .marker-popup {
      animation-name: popupRevealAbove;
    }

    @keyframes popupRevealAbove {
      from { opacity: 0; transform: translateY(-4px) scale(0.98); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    /* Arrow */
    .popup-arrow {
      position: absolute;
      top: -6px;
      left: 24px;
      width: 12px;
      height: 12px;
      background: rgba(255, 255, 255, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.5);
      border-right: none;
      border-bottom: none;
      transform: rotate(45deg);
    }

    .popup-arrow.arrow-above {
      top: auto;
      bottom: -6px;
      transform: rotate(225deg);
    }

    /* Header */
    .popup-header {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      border-bottom: 1px solid rgba(26, 21, 18, 0.06);
    }

    .popup-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.6875rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      border-radius: 4px;
    }

    .badge-explanation {
      background: rgba(184, 115, 51, 0.1);
      color: #8B5A2B;
    }

    .badge-suggestion {
      background: rgba(59, 130, 246, 0.1);
      color: #2563eb;
    }

    .badge-error {
      background: rgba(239, 68, 68, 0.1);
      color: #ef4444;
    }

    .badge-warning {
      background: rgba(234, 179, 8, 0.1);
      color: #ca8a04;
    }

    .badge-info {
      background: rgba(59, 130, 246, 0.1);
      color: #3b82f6;
    }

    .confidence-badge {
      padding: 1px 6px;
      font-size: 0.625rem;
      font-weight: 500;
      border-radius: 4px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .confidence-high { background: rgba(22, 163, 74, 0.1); color: #16a34a; }
    .confidence-medium { background: rgba(234, 179, 8, 0.1); color: #ca8a04; }
    .confidence-low { background: rgba(239, 68, 68, 0.1); color: #ef4444; }

    .meaning-shift-badge {
      padding: 1px 6px;
      font-size: 0.625rem;
      font-weight: 500;
      background: rgba(239, 68, 68, 0.1);
      color: #ef4444;
      border-radius: 4px;
      text-transform: uppercase;
    }

    .dimension-badge {
      padding: 1px 6px;
      font-size: 0.625rem;
      font-weight: 500;
      background: rgba(26, 21, 18, 0.06);
      color: var(--stone, #504840);
      border-radius: 4px;
    }

    .popup-close {
      margin-left: auto;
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
      transition: all 0.15s;
    }

    .popup-close:hover {
      background: rgba(26, 21, 18, 0.06);
      color: var(--charcoal, #1A1512);
    }

    /* Body */
    .popup-body {
      padding: 12px;
    }

    /* Segment Pair (Source → Translation) */
    .segment-pair {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin-bottom: 10px;
    }

    .segment-source, .segment-target {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .segment-label {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.625rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted, #736B63);
    }

    .segment-text {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.8125rem;
      line-height: 1.5;
      color: var(--charcoal, #1A1512);
    }

    .segment-arrow {
      flex-shrink: 0;
      color: var(--muted, #736B63);
      margin-top: 16px;
    }

    /* Back-Translation */
    .back-translation {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 8px 10px;
      background: rgba(184, 115, 51, 0.04);
      border-radius: 6px;
      margin-bottom: 10px;
    }

    .bt-label {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.625rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--copper, #B87333);
    }

    .bt-text {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.8125rem;
      line-height: 1.5;
      color: var(--stone, #504840);
      font-style: italic;
    }

    /* Reasoning */
    .reasoning {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin-bottom: 8px;
    }

    .reasoning-label {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.625rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted, #736B63);
    }

    .reasoning-text {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.8125rem;
      line-height: 1.5;
      color: var(--charcoal, #1A1512);
    }

    /* Source Tag */
    .source-tag {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.6875rem;
      color: var(--muted, #736B63);
    }

    .tag-value {
      font-weight: 500;
      color: var(--copper, #B87333);
    }

    /* Suggestion Content */
    .suggestion-content {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .suggestion-current, .suggestion-proposed {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .strikethrough {
      text-decoration: line-through;
      color: var(--muted, #736B63);
    }

    .suggestion-highlight {
      color: var(--copper, #B87333);
      font-weight: 500;
    }

    .suggestion-reason {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.75rem;
      color: var(--muted, #736B63);
      font-style: italic;
      line-height: 1.4;
    }

    /* Issue Content */
    .issue-content {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .issue-text {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.8125rem;
      line-height: 1.5;
      color: var(--charcoal, #1A1512);
      margin: 0;
    }

    .issue-fix {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 8px 10px;
      background: rgba(22, 163, 74, 0.04);
      border-radius: 6px;
    }

    .fix-label {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.625rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #16a34a;
    }

    .fix-text {
      font-family: var(--font-ui, 'Inter', sans-serif);
      font-size: 0.8125rem;
      line-height: 1.5;
      color: var(--charcoal, #1A1512);
    }
  `]
})
export class MarkerPopupComponent implements OnDestroy {
  /** The marker data to display. */
  marker = input.required<TextMarker>();

  /** The actual text this marker covers (from translatedText). */
  markerText = input.required<string>();

  /** Position relative to the output container. */
  position = input.required<{ top: number; left: number; above: boolean }>();

  /** Emitted when the popup should close. */
  closed = output<void>();

  private platformId = inject(PLATFORM_ID);
  private escapeHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor() {
    afterNextRender(() => {
      this.escapeHandler = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.closed.emit();
        }
      };
      document.addEventListener('keydown', this.escapeHandler);
    });
  }

  ngOnDestroy(): void {
    if (this.escapeHandler && isPlatformBrowser(this.platformId)) {
      document.removeEventListener('keydown', this.escapeHandler);
    }
  }

  /** Format source tag for display. */
  formatSourceTag(tag: string): string {
    return tag
      .replace('playbook-', '')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }
}
