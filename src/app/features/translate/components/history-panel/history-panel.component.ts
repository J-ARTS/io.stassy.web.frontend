// ============================================================================
// HISTORY PANEL COMPONENT — Translation history slide-out panel
// ============================================================================

import {
  Component,
  Input,
  Output,
  EventEmitter,
  ViewEncapsulation,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslationHistoryService, TranslationHistoryEntry } from '../../translation-history.service';
import { truncateText } from '../../../../shared/utils/formatting.utils';

@Component({
  selector: 'app-history-panel',
  standalone: true,
  imports: [CommonModule],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './history-panel.component.html',
  styleUrl: './history-panel.component.scss'
})

/**
 * HistoryPanelComponent — Slide-out panel displaying recent translation history.
 *
 * - Groups entries by time period (Today, Yesterday, This Week, etc.)
 * - Supports pinning, deletion, and restoration of past translations
 * - Receives the history service as an input for flexible parent coordination
 */
export class HistoryPanelComponent {

  // ---- Inputs ----

  /** Whether the slide-out panel is visible. */
  @Input() show = false;

  /** Reference to the translation history service (injected by the parent). */
  @Input() historyService!: TranslationHistoryService;

  // ---- Outputs ----

  /** Emits when the panel is closed (via X button or overlay click). */
  @Output() closed = new EventEmitter<void>();

  /** Emits the history entry the user chose to restore. */
  @Output() entryRestored = new EventEmitter<TranslationHistoryEntry>();

  /** Closes the panel by emitting the `closed` output. */
  close(): void {
    this.closed.emit();
  }

  /**
   * Emits the selected entry for restoration and closes the panel.
   *
   * @param entry — The history entry to restore into the workspace
   */
  restoreEntry(entry: TranslationHistoryEntry): void {
    this.entryRestored.emit(entry);
    this.close();
  }

  /**
   * Toggles the pinned state of a history entry (stops event propagation).
   *
   * @param id — The entry ID to pin/unpin
   * @param event — Native click event (propagation stopped)
   */
  togglePin(id: string, event: Event): void {
    event.stopPropagation();
    this.historyService.togglePin(id);
  }

  /**
   * Deletes a history entry (stops event propagation).
   *
   * @param entry — The entry to delete
   * @param event — Native click event (propagation stopped)
   */
  deleteEntry(entry: TranslationHistoryEntry, event: Event): void {
    event.stopPropagation();
    this.historyService.deleteEntry(entry.id);
  }

  /** Removes all entries from the translation history. */
  clearAll(): void {
    this.historyService.clearAll();
  }

  /**
   * Truncates text for display in the panel list items.
   *
   * @param text — The full text to truncate
   * @param maxLength — Maximum character length before truncation
   * @returns Truncated string with ellipsis if needed
   */
  truncate(text: string, maxLength: number): string {
    return truncateText(text, maxLength);
  }
}
