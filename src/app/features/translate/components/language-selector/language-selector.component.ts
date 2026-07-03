// ============================================================================
// LANGUAGE SELECTOR COMPONENT — Source/target language dropdown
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
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Language } from '../../translate.models';
import { filterByQuery, highlightMatches } from '../../../../shared/utils/formatting.utils';
import { ClickOutsideDirective } from '../../../../shared/directives/click-outside.directive';

@Component({
  selector: 'app-language-selector',
  standalone: true,
  imports: [CommonModule, ClickOutsideDirective],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './language-selector.component.html',
  styleUrl: './language-selector.component.scss'
})

/**
 * LanguageSelectorComponent — Searchable dropdown for selecting a source or target language.
 *
 * - Filters available languages by name, code, or native name
 * - Disables a specified code to prevent selecting the same language for both source and target
 * - Supports Enter-to-select and Escape-to-close keyboard navigation
 */
export class LanguageSelectorComponent implements OnDestroy {
  /** Sanitizer for rendering highlighted search matches as safe HTML. */
  private sanitizer = inject(DomSanitizer);

  /** Host element ref for focusing the search input on open. */
  private elementRef = inject(ElementRef);

  /** Tracked timeout for search-input auto-focus cleanup. */
  private focusTimeoutId: ReturnType<typeof setTimeout> | null = null;

  // ---- Inputs ----

  /** Currently selected language (shown on the trigger button). */
  @Input() selectedLanguage: Language | null = null;

  /** Full list of available languages to choose from. */
  @Input() languages: Language[] = [];

  /** Language code to disable in the list (prevents duplicate source/target). */
  @Input() disabledCode: string | null = null;

  /** Visual variant -- determines styling and label direction. */
  @Input() variant: 'source' | 'target' = 'source';

  /** Default language code shown when no language is selected. */
  @Input() defaultCode = 'EN';

  /** Default language name shown when no language is selected. */
  @Input() defaultName = 'English';

  // ---- Outputs ----

  /** Emits the Language object when the user makes a selection. */
  @Output() languageSelected = new EventEmitter<Language>();

  /** Emits when the dropdown is closed (for parent coordination). */
  @Output() closed = new EventEmitter<void>();

  // ---- Internal State ----

  /** Whether the dropdown panel is currently visible. */
  isOpen = signal(false);

  /** Current text in the search filter input. */
  searchQuery = signal('');

  /** Languages matching the current search query. */
  filteredLanguages = computed(() =>
    filterByQuery(
      this.languages,
      this.searchQuery(),
      lang => `${lang.name} ${lang.code} ${lang.nativeName}`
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

  /** Closes the dropdown, resets the search, and emits the `closed` output. */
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

  /** Selects the first non-disabled match on Enter, or closes on Escape. */
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      const filtered = this.filteredLanguages();
      // Skip disabled language
      const available = filtered.find(lang => lang.code !== this.disabledCode);
      if (available) {
        this.selectLanguage(available);
      }
    } else if (event.key === 'Escape') {
      this.close();
    }
  }

  /**
   * Emits the selected language (unless disabled) and closes the dropdown.
   *
   * @param lang — The language the user clicked
   */
  selectLanguage(lang: Language): void {
    if (lang.code === this.disabledCode) return;
    this.languageSelected.emit(lang);
    this.close();
  }

  /** Highlights search query matches - delegates to shared utility */
  highlightMatch(text: string, query: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(highlightMatches(text, query));
  }
}
