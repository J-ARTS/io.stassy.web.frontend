// ============================================================================
// RECORD CONFLICTS PANEL — Cross-playbook and semantic conflict management
// ============================================================================
// Standalone slide-over panel that loads, displays, and resolves both
// cross-playbook conflicts (duplicate source text across playbooks) and
// semantic conflicts (vector-similarity near-duplicates from Qdrant).

import { Component, input, output, inject, signal, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RecordApiService } from './record-api.service';
import { ToastService } from '../../shared/toast/toast.service';
import { CrossPlaybookConflict, SemanticConflict } from './record.models';

@Component({
    selector: 'app-record-conflicts-panel',
    standalone: true,
    imports: [CommonModule],
    template: `
    @if (visible()) {
      <div class="conflicts-backdrop" (click)="close.emit()"></div>
      <div class="conflicts-panel">
        <div class="conflicts-header">
          <div class="conflicts-heading">
            <span class="conflicts-heading-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="8" y="7" width="10" height="13" rx="2"/>
                <path d="M6 15H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v1"/>
                <path d="M11 11h4M11 15h3"/>
              </svg>
            </span>
            <div>
              <h3 class="conflicts-title">Conflicts</h3>
              <p class="conflicts-subtitle">Review cross-playbook and semantic conflicts.</p>
            </div>
          </div>
          <button class="btn-icon" (click)="close.emit()" title="Close" aria-label="Close conflicts panel">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <!-- Conflict Type Tabs -->
        <div class="conflicts-tabs">
          <button class="conflicts-tab" [class.active]="conflictsTab() === 'cross-playbook'" (click)="setConflictsTab('cross-playbook')">
            Cross-Playbook
            @if (conflicts().length > 0) { <span class="conflicts-tab-count">{{ conflicts().length }}</span> }
          </button>
          <button class="conflicts-tab" [class.active]="conflictsTab() === 'semantic'" (click)="setConflictsTab('semantic')">
            Semantic
            @if (semanticConflicts().length > 0) { <span class="conflicts-tab-count">{{ semanticConflicts().length }}</span> }
          </button>
        </div>
        <div class="conflicts-body">
          <!-- Cross-Playbook Tab -->
          @if (conflictsTab() === 'cross-playbook') {
            @if (conflictsLoading()) {
              <div class="conflicts-loading">
                <span class="conflicts-spinner"></span>
                Loading conflicts...
              </div>
            } @else if (conflicts().length === 0) {
              <div class="conflicts-empty">
                <div class="conflicts-empty-visual" aria-hidden="true">
                  <svg class="conflicts-sparkle conflicts-sparkle--one" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2Z"/>
                  </svg>
                  <svg class="conflicts-sparkle conflicts-sparkle--two" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 3l1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4L12 3Z"/>
                  </svg>
                  <svg class="conflicts-sparkle conflicts-sparkle--three" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 3l1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2L12 3Z"/>
                  </svg>
                  <svg class="conflicts-empty-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M6.5 12.5l3.4 3.4L17.8 8"/>
                  </svg>
                </div>
                <p class="conflicts-empty-title">No cross-playbook conflicts detected.</p>
                <p class="conflicts-empty-copy">All documents are consistent across playbooks.</p>
              </div>
            } @else {
              @for (conflict of conflicts(); track conflict.sourceText) {
                <div class="conflict-group">
                  <div class="conflict-source">
                    <span class="conflict-source-text">{{ conflict.sourceText }}</span>
                    <span class="conflict-lang-badge">{{ conflict.sourceLang }} &rarr; {{ conflict.targetLang }}</span>
                  </div>
                  <div class="conflict-records">
                    @for (rec of conflict.records; track rec.id) {
                      <div class="conflict-record-row">
                        <span class="conflict-target-text">{{ rec.targetText }}</span>
                        <span class="conflict-playbook-badge">{{ rec.playbookKeys.join(', ') || 'ALL' }}</span>
                        <span class="conflict-origin-badge">{{ rec.origin }}</span>
                      </div>
                    }
                  </div>
                  <div class="conflict-suggestion">
                    <span class="conflict-suggestion-label">Recommended: {{ conflictSuggestionLabel(conflict.suggestion) }}</span>
                  </div>
                  <!-- R15-C04: Only render merge/archive buttons when we have 2+ records.
                       conflict.records is always 2+ per backend query (COUNT > 1), but
                       a single-record array would cause self-merge data corruption.
                       scope is always safe (server no-op), so it renders unconditionally. -->
                  <div class="conflict-actions">
                    @if (conflict.records.length >= 2) {
                      <button class="conflict-action-btn conflict-action-merge" (click)="resolveConflict('merge', conflict.records[0].id, conflict.records[1].id)">
                        Merge
                      </button>
                      <button class="conflict-action-btn conflict-action-archive" (click)="resolveConflict('archive', conflict.records[0].id, conflict.records[1].id)">
                        Archive Duplicate
                      </button>
                    }
                    <button class="conflict-action-btn conflict-action-scope" (click)="resolveConflict('scope', conflict.records[0].id, conflict.records[1]?.id ?? conflict.records[0].id)">
                      Keep Both (Scope)
                    </button>
                  </div>
                </div>
              }
            }
          }

          <!-- Semantic Conflicts Tab -->
          @if (conflictsTab() === 'semantic') {
            @if (semanticConflictsLoading()) {
              <div class="conflicts-loading">
                <span class="conflicts-spinner"></span>
                Scanning vectors for semantic conflicts...
              </div>
            } @else if (semanticConflicts().length === 0) {
              <div class="conflicts-empty">
                <div class="conflicts-empty-visual" aria-hidden="true">
                  <svg class="conflicts-sparkle conflicts-sparkle--one" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2Z"/>
                  </svg>
                  <svg class="conflicts-sparkle conflicts-sparkle--two" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 3l1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4L12 3Z"/>
                  </svg>
                  <svg class="conflicts-sparkle conflicts-sparkle--three" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 3l1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2L12 3Z"/>
                  </svg>
                  <svg class="conflicts-empty-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M6.5 12.5l3.4 3.4L17.8 8"/>
                  </svg>
                </div>
                <p class="conflicts-empty-title">No semantic conflicts detected.</p>
                <p class="conflicts-empty-copy">All translations are semantically aligned across records.</p>
              </div>
            } @else {
              @for (sc of semanticConflicts(); track sc.recordA.id + sc.recordB.id) {
                <div class="conflict-group semantic-conflict">
                  <div class="semantic-similarity">
                    <span class="similarity-label">Source similarity: {{ sc.sourceSimilarity }}%</span>
                    <span class="similarity-label">Target similarity: {{ sc.targetSimilarity }}%</span>
                  </div>
                  <div class="semantic-pair">
                    <div class="semantic-record">
                      <span class="semantic-source">{{ sc.recordA.sourceText }}</span>
                      <span class="suggestion-arrow">\u2192</span>
                      <span class="semantic-target">{{ sc.recordA.targetText }}</span>
                    </div>
                    <div class="semantic-vs">vs</div>
                    <div class="semantic-record">
                      <span class="semantic-source">{{ sc.recordB.sourceText }}</span>
                      <span class="suggestion-arrow">\u2192</span>
                      <span class="semantic-target">{{ sc.recordB.targetText }}</span>
                    </div>
                  </div>
                  <div class="conflict-actions">
                    <button class="conflict-action-btn conflict-action-merge" (click)="resolveConflict('merge', sc.recordA.id, sc.recordB.id)">Merge</button>
                    <button class="conflict-action-btn conflict-action-scope" (click)="resolveConflict('scope', sc.recordA.id, sc.recordB.id)">Keep Both</button>
                  </div>
                </div>
              }
            }
          }
        </div>
        @if (!conflictsLoading() && !semanticConflictsLoading() && ((conflictsTab() === 'cross-playbook' && conflicts().length === 0) || (conflictsTab() === 'semantic' && semanticConflicts().length === 0))) {
          <div class="conflicts-footer-note">
            <span class="conflicts-footer-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="8"/>
                <path d="M12 16v-4"/>
                <path d="M12 8h.01"/>
              </svg>
            </span>
            <div>
              <p class="conflicts-footer-title">Good job!</p>
              <p class="conflicts-footer-copy">Keep your playbooks aligned to maintain consistency.</p>
            </div>
          </div>
        }
      </div>
    }
    `,
    styles: [`
    .conflicts-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(30, 28, 24, 0.18);
      -webkit-backdrop-filter: blur(14px);
      backdrop-filter: blur(14px);
      z-index: 1098;
    }
    .conflicts-panel {
      position: fixed;
      top: 10px;
      right: 20px;
      bottom: 10px;
      width: min(690px, calc(100vw - 40px));
      max-width: none;
      background: rgba(255, 255, 255, 0.93);
      -webkit-backdrop-filter: blur(22px);
      backdrop-filter: blur(22px);
      border: 1px solid rgba(255, 255, 255, 0.76);
      border-radius: 28px;
      box-shadow: 0 24px 70px rgba(31, 26, 20, 0.14), 0 4px 18px rgba(31, 26, 20, 0.08);
      z-index: 1099;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .conflicts-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      padding: 26px 26px 24px;
      border-bottom: 1px solid rgba(26, 21, 18, 0.08);
      flex: 0 0 auto;
    }
    .conflicts-heading {
      display: flex;
      align-items: center;
      min-width: 0;
      gap: 16px;
    }
    .conflicts-heading-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      flex: 0 0 44px;
      border-radius: 22px;
      background: rgba(184, 115, 51, 0.1);
      color: var(--copper, #B87333);
    }
    .conflicts-heading-icon svg {
      width: 21px;
      height: 21px;
    }
    .conflicts-title {
      font-family: var(--font-display, 'DM Sans', sans-serif);
      font-size: 18px;
      line-height: 1.18;
      font-weight: 700;
      color: var(--charcoal, #1A1512);
      margin: 0;
      letter-spacing: 0;
    }
    .conflicts-subtitle {
      margin: 7px 0 0;
      color: #6b7078;
      font-size: var(--doc-control-font, var(--record-control-font));
      font-weight: 600;
      line-height: 1.35;
    }
    .btn-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      flex: 0 0 48px;
      border: 1px solid rgba(26, 21, 18, 0.09);
      background: rgba(255, 255, 255, 0.72);
      border-radius: 16px;
      cursor: pointer;
      color: #1f232b;
      box-shadow: 0 8px 22px rgba(31, 26, 20, 0.06);
      transition: background-color var(--duration-fast, 150ms) ease, border-color var(--duration-fast, 150ms) ease, transform var(--duration-fast, 150ms) ease;
    }
    .btn-icon svg {
      width: 22px;
      height: 22px;
    }
    .btn-icon:hover {
      background: var(--white, #fff);
      border-color: rgba(26, 21, 18, 0.16);
      transform: translateY(-1px);
    }
    .conflicts-tabs {
      display: flex;
      gap: 0;
      min-height: 64px;
      padding: 0 26px;
      border-bottom: 1px solid rgba(26, 21, 18, 0.08);
      flex: 0 0 auto;
    }
    .conflicts-tab {
      flex: 1;
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 0 16px;
      background: none;
      border: none;
      border-bottom: 2px solid transparent;
      box-shadow: none;
      font-size: 16px;
      font-weight: 800;
      color: #686d78;
      cursor: pointer;
      transition: color var(--duration-fast) ease, border-color var(--duration-fast) ease, background-color var(--duration-fast) ease;
      font-family: var(--font-ui, 'Inter', sans-serif);
    }
    .conflicts-tab.active {
      color: var(--copper, #B87333);
      border-bottom-color: var(--copper, #B87333);
    }
    .conflicts-tab:hover { background: rgba(184, 115, 51, 0.04); }
    .conflicts-tab-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 9px;
      background: var(--copper, #B87333);
      color: var(--white);
      font-size: 0.65rem;
      font-weight: 600;
    }
    .conflicts-body {
      flex: 1;
      overflow-y: auto;
      padding: 0 26px 24px;
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    .conflicts-loading {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--stone, #78716c);
      font-size: 0.9rem;
      min-height: clamp(340px, 58vh, 680px);
      justify-content: center;
    }
    .conflicts-spinner {
      width: 16px;
      height: 16px;
      border: 2px solid var(--warm-200, #EBE8E4);
      border-top-color: var(--copper, #B87333);
      border-radius: 50%;
      animation: conflicts-spin 0.6s linear infinite;
    }
    @keyframes conflicts-spin {
      to { transform: rotate(360deg); }
    }
    .conflicts-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: clamp(430px, 62vh, 780px);
      padding: 36px 0;
      color: #1f232b;
      text-align: center;
    }
    .conflicts-empty-visual {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 104px;
      height: 104px;
      margin-bottom: 35px;
      border-radius: 52px;
      background: linear-gradient(145deg, rgba(184, 115, 51, 0.08), rgba(184, 115, 51, 0.16));
      color: var(--copper, #B87333);
    }
    .conflicts-empty-check {
      width: 48px;
      height: 48px;
    }
    .conflicts-sparkle {
      position: absolute;
      color: rgba(184, 115, 51, 0.28);
    }
    .conflicts-sparkle--one {
      width: 22px;
      height: 22px;
      left: -28px;
      top: 31px;
    }
    .conflicts-sparkle--two {
      width: 18px;
      height: 18px;
      right: -26px;
      top: 8px;
    }
    .conflicts-sparkle--three {
      width: 15px;
      height: 15px;
      right: -42px;
      top: 39px;
    }
    .conflicts-empty-title {
      margin: 0;
      color: #1f232b;
      font-size: 18px;
      line-height: 1.25;
      font-weight: 700;
      letter-spacing: 0;
    }
    .conflicts-empty-copy {
      margin: 18px 0 0;
      color: #6b7078;
      font-size: var(--doc-control-font, var(--record-control-font));
      font-weight: 600;
      line-height: 1.45;
    }
    .conflicts-footer-note {
      display: flex;
      align-items: center;
      gap: 18px;
      margin: 0 26px 28px;
      padding: 15px 20px;
      border: 1px solid rgba(184, 115, 51, 0.14);
      border-radius: 16px;
      background: linear-gradient(180deg, rgba(184, 115, 51, 0.05), rgba(184, 115, 51, 0.025));
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72);
      flex: 0 0 auto;
    }
    .conflicts-footer-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      flex: 0 0 44px;
      border-radius: 22px;
      background: rgba(184, 115, 51, 0.09);
      color: var(--copper, #B87333);
    }
    .conflicts-footer-icon svg {
      width: 21px;
      height: 21px;
    }
    .conflicts-footer-title {
      margin: 0;
      color: #6b7078;
      font-size: var(--doc-control-font, var(--record-control-font));
      font-weight: 800;
      line-height: 1.25;
    }
    .conflicts-footer-copy {
      margin: 7px 0 0;
      color: #6b7078;
      font-size: var(--doc-control-font, var(--record-control-font));
      font-weight: 600;
      line-height: 1.35;
    }

    /* Conflict Group */
    .conflict-group {
      border: 1px solid var(--warm-200);
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 12px;
      background: var(--warm-50);
    }
    .conflict-source {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 10px;
    }
    .conflict-source-text {
      font-weight: 600;
      font-size: 0.9rem;
      color: var(--charcoal, #1A1512);
      flex: 1;
      word-break: break-word;
    }
    .conflict-lang-badge {
      font-size: 0.7rem;
      font-weight: 600;
      color: var(--copper);
      background: rgba(184, 115, 51, 0.1);
      padding: 2px 8px;
      border-radius: 4px;
      white-space: nowrap;
    }
    .conflict-records {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 10px;
    }
    .conflict-record-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      background: var(--white);
      border: 1px solid var(--warm-200, #EBE8E4);
      border-radius: 6px;
      font-size: 0.85rem;
    }
    .conflict-target-text {
      flex: 1;
      color: var(--charcoal, #1A1512);
      word-break: break-word;
    }
    .conflict-playbook-badge {
      font-size: 0.7rem;
      font-weight: 600;
      color: #6366f1;
      background: rgba(99, 102, 241, 0.08);
      padding: 2px 6px;
      border-radius: 4px;
      white-space: nowrap;
    }
    .conflict-origin-badge {
      font-size: 0.65rem;
      font-weight: 500;
      color: var(--stone, #78716c);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .conflict-suggestion {
      margin-bottom: 8px;
    }
    .conflict-suggestion-label {
      font-size: 0.75rem;
      color: var(--stone, #78716c);
      font-style: italic;
    }
    .conflict-actions {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .conflict-action-btn {
      padding: 5px 12px;
      font-size: 0.78rem;
      font-weight: 600;
      border: 1px solid var(--warm-200, #EBE8E4);
      border-radius: 6px;
      background: var(--white);
      cursor: pointer;
      transition: color var(--duration-fast) ease, background-color var(--duration-fast) ease, border-color var(--duration-fast) ease;
      font-family: var(--font-ui, 'Inter', sans-serif);
    }
    .conflict-action-btn:hover {
      border-color: var(--copper);
      color: var(--copper);
    }
    .conflict-action-merge {
      background: rgba(184, 115, 51, 0.06);
      border-color: rgba(184, 115, 51, 0.2);
      color: #92571e;
    }
    .conflict-action-merge:hover {
      background: rgba(184, 115, 51, 0.12);
      border-color: var(--copper);
      color: var(--copper);
    }
    .conflict-action-archive {
      color: var(--stone);
    }
    .conflict-action-scope {
      color: #6366f1;
      border-color: rgba(99, 102, 241, 0.2);
    }
    .conflict-action-scope:hover {
      border-color: #6366f1;
      color: #6366f1;
    }

    /* Semantic conflicts */
    .semantic-conflict { border-left: 3px solid #e3f2fd; }
    .semantic-similarity {
      display: flex;
      gap: 12px;
      margin-bottom: 8px;
    }
    .similarity-label {
      font-size: 0.7rem;
      color: var(--text-tertiary);
      background: var(--warm-100, #F8F5F0);
      padding: 2px 8px;
      border-radius: 4px;
    }
    .semantic-pair { margin-bottom: 8px; }
    .semantic-record {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 0;
    }
    .semantic-source { font-weight: 500; }
    .semantic-target { color: var(--copper); }
    .semantic-vs {
      text-align: center;
      font-size: 0.75rem;
      color: var(--text-tertiary);
      padding: 2px 0;
    }
    .suggestion-arrow {
      color: var(--stone, #78716c);
      font-size: 0.85rem;
    }
    @media (max-width: 760px) {
      .conflicts-panel {
        top: 8px;
        right: 8px;
        bottom: 8px;
        width: calc(100vw - 16px);
        border-radius: 24px;
      }
      .conflicts-header {
        padding: 22px 20px 20px;
      }
      .conflicts-heading {
        gap: 12px;
      }
      .conflicts-heading-icon {
        width: 40px;
        height: 40px;
        flex-basis: 40px;
      }
      .conflicts-title {
        font-size: 18px;
      }
      .conflicts-subtitle {
        font-size: var(--doc-control-font, var(--record-control-font));
      }
      .btn-icon {
        width: 48px;
        height: 48px;
        flex-basis: 48px;
      }
      .conflicts-tabs,
      .conflicts-body {
        padding-left: 20px;
        padding-right: 20px;
      }
      .conflicts-tab {
        font-size: 16px;
        font-weight: 800;
      }
      .conflicts-empty {
        min-height: clamp(330px, 54vh, 560px);
      }
      .conflicts-empty-title {
        font-size: 18px;
        font-weight: 700;
      }
      .conflicts-empty-copy {
        font-size: var(--doc-control-font, var(--record-control-font));
        font-weight: 600;
      }
      .conflicts-footer-note {
        margin: 0 20px 22px;
        padding: 18px 18px;
      }
      .conflicts-footer-copy {
        font-size: var(--doc-control-font, var(--record-control-font));
        font-weight: 600;
      }
    }
    `],
})
export class RecordConflictsPanelComponent {
    private destroyRef = inject(DestroyRef);
    private recordApiService = inject(RecordApiService);
    private toastService = inject(ToastService);

    // ── Inputs ──
    /** Whether the panel is visible. */
    readonly visible = input.required<boolean>();
    /** Active language pair for conflict queries. */
    readonly langPair = input.required<{ sourceLang: string; targetLang: string } | null>();

    // ── Outputs ──
    /** Emitted when the panel should close. */
    readonly close = output<void>();
    /** Emitted after a conflict is resolved so the parent can refresh data. */
    readonly resolved = output<void>();
    /** Emitted whenever cross-playbook conflicts are loaded (so parent can update badge count). */
    readonly conflictsLoaded = output<CrossPlaybookConflict[]>();

    // ── Internal State ──
    /** Loaded cross-playbook conflicts. */
    readonly conflicts = signal<CrossPlaybookConflict[]>([]);
    /** Whether conflicts are being loaded. */
    readonly conflictsLoading = signal(false);
    /**
     * R15-C03: Whether the conflicts panel has ever completed a load attempt.
     * Distinguishes "never loaded yet" (false) from "loaded, found 0 conflicts" (true).
     */
    readonly conflictsLoadAttempted = signal(false);

    /** Active tab in conflicts panel: 'cross-playbook' or 'semantic'. */
    readonly conflictsTab = signal<'cross-playbook' | 'semantic'>('cross-playbook');
    /** Loaded semantic conflicts (Qdrant vector-based). */
    readonly semanticConflicts = signal<SemanticConflict[]>([]);
    /** Whether semantic conflicts are loading. */
    readonly semanticConflictsLoading = signal(false);
    /**
     * R16-C02: Parallel to `conflictsLoadAttempted` — whether semantic conflicts have
     * completed at least one load attempt.
     */
    readonly semanticConflictsLoadAttempted = signal(false);

    // ── Public API (called by parent) ──

    /** Open the panel fresh: reset state and load cross-playbook conflicts. */
    open(): void {
        this.conflictsTab.set('cross-playbook');
        this.conflictsLoadAttempted.set(false);
        this.semanticConflictsLoadAttempted.set(false);
        this.loadConflicts();
    }

    /** Trigger a deferred conflict load (used when lang pairs become available after panel open). */
    retryLoadIfNeeded(): void {
        if (!this.conflictsLoadAttempted() && !this.conflictsLoading()) {
            this.loadConflicts();
        }
    }

    // ── Internal Methods ──

    /** Load cross-playbook conflicts from the backend. */
    loadConflicts(): void {
        const pair = this.langPair();
        const sourceLang = pair?.sourceLang || '';
        const targetLang = pair?.targetLang || '';
        this.conflictsLoading.set(true);
        this.recordApiService.getCrossPlaybookConflicts(sourceLang, targetLang)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (data) => {
                    this.conflicts.set(data);
                    this.conflictsLoading.set(false);
                    this.conflictsLoadAttempted.set(true);
                    this.conflictsLoaded.emit(data);
                },
                error: () => {
                    this.conflictsLoading.set(false);
                    this.conflictsLoadAttempted.set(true);
                },
            });
    }

    /** Switch conflicts tab and load semantic conflicts if needed. */
    setConflictsTab(tab: 'cross-playbook' | 'semantic'): void {
        this.conflictsTab.set(tab);
        if (tab === 'semantic' && !this.semanticConflictsLoadAttempted()) {
            this.loadSemanticConflicts();
        }
    }

    /** Load semantic conflicts from Qdrant vectors. */
    loadSemanticConflicts(): void {
        this.semanticConflictsLoading.set(true);
        const pair = this.langPair();
        const sourceLang = pair?.sourceLang || '';
        const targetLang = pair?.targetLang || '';
        this.recordApiService.getSemanticConflicts(sourceLang, targetLang)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (data: SemanticConflict[]) => {
                    this.semanticConflicts.set(data);
                    this.semanticConflictsLoading.set(false);
                    this.semanticConflictsLoadAttempted.set(true);
                },
                error: () => {
                    this.semanticConflictsLoading.set(false);
                    this.semanticConflictsLoadAttempted.set(true);
                },
            });
    }

    /** Resolve a cross-playbook conflict. */
    resolveConflict(action: 'scope' | 'merge' | 'archive', primaryRecordId: string, secondaryRecordId: string): void {
        this.recordApiService.resolveCrossPlaybookConflict({
            action,
            primaryRecordId,
            secondaryRecordId,
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: () => {
                this.toastService.success('Conflict resolved');
                this.loadConflicts();
                this.resolved.emit();
            },
            error: () => {
                this.toastService.error('Failed to resolve conflict');
            },
        });
    }

    /** Template helper: conflict suggestion label. */
    conflictSuggestionLabel(suggestion: string): string {
        switch (suggestion) {
            case 'scope': return 'Keep Both (Scope)';
            case 'merge': return 'Merge';
            default: return 'Archive Duplicate';
        }
    }
}
