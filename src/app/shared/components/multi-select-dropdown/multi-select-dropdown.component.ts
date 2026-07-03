import { Component, ChangeDetectionStrategy, input, output, signal, computed, inject, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';

/**
 * Multi-Select Dropdown Component
 *
 * Reusable dropdown with checkboxes, search, and chip display.
 * Extracted from invite-modal.component.ts pattern.
 *
 * ## Usage:
 * ```html
 * <app-multi-select-dropdown
 *   [items]="languages"
 *   [selected]="selectedLanguages()"
 *   [placeholder]="'Select languages...'"
 *   [label]="'Languages'"
 *   (selectionChange)="onLanguagesChange($event)"
 * />
 * ```
 */

export interface MultiSelectItem {
    value: string;
    label: string;
}

@Component({
    selector: 'app-multi-select-dropdown',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, ClickOutsideDirective],
    template: `
        <div class="multi-select" (appClickOutside)="closeDropdown()">
            <!-- Trigger Button -->
            <button
                type="button"
                class="multi-select-trigger"
                [class.open]="isOpen()"
                [class.has-selection]="selected().length > 0"
                (click)="toggleDropdown()"
                [attr.aria-expanded]="isOpen()"
                [attr.aria-label]="label()"
            >
                @if (selected().length > 0) {
                    <span class="selection-count">{{ selected().length }} selected</span>
                } @else {
                    <span class="placeholder-text">{{ placeholder() }}</span>
                }
                <svg class="chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path d="M6 9l6 6 6-6"/>
                </svg>
            </button>

            <!-- Dropdown Panel -->
            @if (isOpen()) {
                <div class="dropdown-panel" role="listbox" [attr.aria-label]="label()">
                    <!-- Search -->
                    @if (searchable()) {
                        <div class="dropdown-search">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                <circle cx="11" cy="11" r="8"/>
                                <path d="M21 21l-4.35-4.35"/>
                            </svg>
                            <input
                                type="text"
                                class="search-input"
                                placeholder="Search..."
                                [value]="searchQuery()"
                                (input)="onSearchInput($event)"
                                (click)="$event.stopPropagation()"
                                aria-label="Search items"
                            />
                        </div>
                    }

                    <!-- Items -->
                    <div class="dropdown-items">
                        @for (item of filteredItems(); track item.value) {
                            <button
                                type="button"
                                class="dropdown-item"
                                [class.selected]="isSelected(item.value)"
                                (click)="toggleItem(item.value, $event)"
                                role="option"
                                [attr.aria-selected]="isSelected(item.value)"
                            >
                                <span class="check-box">
                                    @if (isSelected(item.value)) {
                                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
                                            <polyline points="20 6 9 17 4 12"/>
                                        </svg>
                                    }
                                </span>
                                <span class="item-label">{{ item.label }}</span>
                            </button>
                        } @empty {
                            <div class="empty-state">No items found</div>
                        }
                    </div>
                </div>
            }

            <!-- Selected Chips -->
            @if (selected().length > 0) {
                <div class="selected-chips">
                    @for (value of selected(); track value) {
                        <span class="chip">
                            {{ getLabel(value) }}
                            <button type="button" class="chip-remove" (click)="removeItem(value)" [attr.aria-label]="'Remove ' + getLabel(value)">
                                <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
                                    <path d="M18 6L6 18M6 6l12 12"/>
                                </svg>
                            </button>
                        </span>
                    }
                </div>
            }
        </div>
    `,
    styles: [`
        .multi-select {
            position: relative;
        }

        .multi-select-trigger {
            display: flex;
            align-items: center;
            justify-content: space-between;
            width: 100%;
            padding: var(--space-3) var(--space-4);
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 0.5rem;
            font-size: var(--text-sm);
            color: var(--charcoal);
            cursor: pointer;
            transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }

        .multi-select-trigger:hover {
            border-color: var(--copper-light);
        }

        .multi-select-trigger.open {
            border-color: var(--copper);
            box-shadow: 0 0 0 3px rgba(184, 115, 51, 0.08);
        }

        .multi-select-trigger.has-selection {
            border-color: var(--copper-light);
        }

        .placeholder-text {
            color: var(--muted);
        }

        .selection-count {
            color: var(--copper);
            font-weight: 500;
        }

        .chevron {
            transition: transform 0.2s ease;
            color: var(--muted);
        }

        .multi-select-trigger.open .chevron {
            transform: rotate(180deg);
        }

        /* Dropdown Panel */
        .dropdown-panel {
            position: absolute;
            top: calc(100% + 4px);
            left: 0;
            right: 0;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 0.5rem;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
            z-index: 50;
            max-height: 280px;
            display: flex;
            flex-direction: column;
            animation: dropdownIn 0.15s var(--ease-out);
        }

        @keyframes dropdownIn {
            from { opacity: 0; transform: translateY(-4px); }
            to { opacity: 1; transform: translateY(0); }
        }

        /* Search */
        .dropdown-search {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            padding: var(--space-2) var(--space-3);
            border-bottom: 1px solid var(--border-subtle);
        }

        .dropdown-search svg {
            color: var(--muted);
            flex-shrink: 0;
        }

        .search-input {
            border: none;
            outline: none;
            font-size: var(--text-sm);
            width: 100%;
            background: transparent;
            color: var(--charcoal);
        }

        .search-input::placeholder {
            color: var(--stone);
        }

        /* Items */
        .dropdown-items {
            overflow-y: auto;
            max-height: 220px;
            padding: var(--space-1) 0;
        }

        .dropdown-item {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            width: 100%;
            padding: var(--space-2) var(--space-3);
            border: none;
            background: transparent;
            font-size: var(--text-sm);
            color: var(--charcoal);
            cursor: pointer;
            transition: background 0.1s ease;
            text-align: left;
        }

        .dropdown-item:hover {
            background: var(--warm-50);
        }

        .dropdown-item.selected {
            background: rgba(184, 115, 51, 0.04);
        }

        .check-box {
            width: 16px;
            height: 16px;
            border: 1.5px solid var(--border-subtle);
            border-radius: 3px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            transition: all 0.15s ease;
        }

        .dropdown-item.selected .check-box {
            background: var(--copper);
            border-color: var(--copper);
            color: var(--white);
        }

        .empty-state {
            padding: var(--space-4);
            text-align: center;
            color: var(--muted);
            font-size: var(--text-sm);
        }

        /* Chips */
        .selected-chips {
            display: flex;
            flex-wrap: wrap;
            gap: var(--space-1);
            margin-top: var(--space-2);
        }

        .chip {
            display: inline-flex;
            align-items: center;
            gap: var(--space-1);
            padding: 2px 8px 2px 10px;
            background: var(--warm-50);
            border: 1px solid var(--warm-200);
            border-radius: 1rem;
            font-size: var(--text-xs);
            color: var(--charcoal);
            animation: chipIn 0.15s ease;
        }

        @keyframes chipIn {
            from { opacity: 0; transform: scale(0.9); }
            to { opacity: 1; transform: scale(1); }
        }

        .chip-remove {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 16px;
            height: 16px;
            border: none;
            background: transparent;
            color: var(--muted);
            cursor: pointer;
            border-radius: 50%;
            transition: all 0.1s ease;
            padding: 0;
        }

        .chip-remove:hover {
            background: var(--status-error);
            color: var(--white);
        }
    `]
})
export class MultiSelectDropdownComponent {
    /** Available items to select from */
    readonly items = input.required<MultiSelectItem[]>();

    /** Currently selected values */
    readonly selected = input.required<string[]>();

    /** Placeholder text when nothing is selected */
    readonly placeholder = input('Select...');

    /** Accessible label */
    readonly label = input('');

    /** Whether to show the search box */
    readonly searchable = input(true);

    /** Emitted when selection changes */
    readonly selectionChange = output<string[]>();

    // Internal state
    readonly isOpen = signal(false);
    readonly searchQuery = signal('');

    /** Filtered items based on search query */
    readonly filteredItems = computed(() => {
        const query = this.searchQuery().toLowerCase().trim();
        const allItems = this.items();

        if (!query) return allItems;

        return allItems.filter(item =>
            item.label.toLowerCase().includes(query) ||
            item.value.toLowerCase().includes(query)
        );
    });

    toggleDropdown(): void {
        const willOpen = !this.isOpen();
        this.isOpen.set(willOpen);
        if (willOpen) {
            this.searchQuery.set('');
        }
    }

    closeDropdown(): void {
        this.isOpen.set(false);
    }

    onSearchInput(event: Event): void {
        const input = event.target as HTMLInputElement;
        this.searchQuery.set(input.value);
    }

    isSelected(value: string): boolean {
        return this.selected().includes(value);
    }

    toggleItem(value: string, event: MouseEvent): void {
        event.stopPropagation();
        const current = this.selected();

        if (current.includes(value)) {
            this.selectionChange.emit(current.filter(v => v !== value));
        } else {
            this.selectionChange.emit([...current, value]);
        }
    }

    removeItem(value: string): void {
        this.selectionChange.emit(this.selected().filter(v => v !== value));
    }

    getLabel(value: string): string {
        const item = this.items().find(i => i.value === value);
        return item?.label ?? value;
    }
}
