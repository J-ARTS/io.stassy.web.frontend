// ============================================================================
// DECISIONS DROPDOWN COMPONENT — Translation memory decision selector
// ============================================================================

import {
  Component,
  Input,
  Output,
  EventEmitter,
  signal,
  computed,
  inject,
  ElementRef,
  ViewEncapsulation,
  OnDestroy,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslationRecord } from '../../../records/record.models';
import { RecordService } from '../../../records/record.service';
import { PlaybookService } from '../../../playbooks/playbook.service';
import { ClickOutsideDirective } from '../../../../shared/directives/click-outside.directive';
import { filterByQuery } from '../../../../shared/utils/formatting.utils';

@Component({
  selector: 'app-decisions-dropdown',
  standalone: true,
  imports: [CommonModule, ClickOutsideDirective],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './decisions-dropdown.component.html',
  styleUrl: './decisions-dropdown.component.scss'
})

/**
 * TranslationRecordsDropdownComponent — Searchable dropdown for translation memory decisions.
 *
 * - Displays source/target decision pairs filtered to the active language pair
 * - Highlights decisions that matched the current source text
 * - Supports keyboard search and click-outside dismissal
 */
export class DecisionsDropdownComponent implements OnDestroy {
  /** Host element ref for focusing the search input after open. */
  private elementRef = inject(ElementRef);

  /** Resolves scope display labels for each record. */
  private recordService = inject(RecordService);

  /** Provides playbook metadata for scope label resolution. */
  private playbookService = inject(PlaybookService);

  /** Tracked timeout for search-input auto-focus cleanup. */
  private focusTimeoutId: ReturnType<typeof setTimeout> | null = null;

  // ---- Inputs ----

  /** TranslationRecord array to render in the dropdown list. */
  @Input() decisions: TranslationRecord[] = [];

  /** IDs of decisions that matched the current source text (shown highlighted). */
  @Input() matchedDecisionIds: string[] = [];

  // ---- Outputs ----

  /** Emits the TranslationRecord object when the user clicks a row. */
  @Output() decisionSelected = new EventEmitter<TranslationRecord>();

  /** Emits when the dropdown panel opens. */
  @Output() opened = new EventEmitter<void>();

  /** Emits when the dropdown panel closes. */
  @Output() closed = new EventEmitter<void>();

  // ---- Internal State ----

  /** Whether the dropdown panel is currently visible. */
  isOpen = signal(false);

  /** Current search text entered in the filter input. */
  searchQuery = signal('');

  /** TranslationRecords filtered by the current search query. */
  filteredDecisions = computed(() =>
    filterByQuery(
      this.decisions,
      this.searchQuery(),
      d => `${d.sourceText} ${d.targetText} ${d.reason || ''}`
    )
  );

  /** Toggles the dropdown open/closed. */
  toggle(): void {
    if (this.isOpen()) {
      this.close();
    } else {
      this.open();
    }
  }

  /** Opens the dropdown, clears the search, and auto-focuses the search input. */
  open(): void {
    this.isOpen.set(true);
    this.searchQuery.set('');
    this.opened.emit();

    // Focus search input after render (tracked for cleanup)
    this.focusTimeoutId = setTimeout(() => {
      const input = this.elementRef.nativeElement.querySelector('.search-input') as HTMLInputElement;
      if (input) input.focus();
    }, 50);
  }

  /** Clears the tracked focus timeout on component teardown. */
  ngOnDestroy(): void {
    if (this.focusTimeoutId) {
      clearTimeout(this.focusTimeoutId);
    }
  }

  /** Closes the dropdown and resets the search query. */
  close(): void {
    if (this.isOpen()) {
      this.isOpen.set(false);
      this.searchQuery.set('');
      this.closed.emit();
    }
  }

  /** Updates the search query signal from the filter input. */
  onSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchQuery.set(value);
  }

  /** Closes the dropdown when the Escape key is pressed. */
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.close();
    }
  }

  /** Check if a decision was matched/applied to current translation */
  isMatched(decision: TranslationRecord): boolean {
    return this.matchedDecisionIds.includes(decision.id);
  }

  /** Get human-readable scope label (Global, Language, Playbook name) */
  getScopeLabel(decision: TranslationRecord): string {
    const playbooks = this.playbookService.playbooks().map(p => ({
      playbookKey: p.playbookKey,
      name: p.name
    }));
    return this.recordService.getScopeDisplayLabel(decision, playbooks);
  }

  /**
   * Emits the selected decision via the `decisionSelected` output.
   *
   * @param decision — The decision row the user clicked
   */
  selectTranslationRecord(decision: TranslationRecord): void {
    this.decisionSelected.emit(decision);
  }
}
