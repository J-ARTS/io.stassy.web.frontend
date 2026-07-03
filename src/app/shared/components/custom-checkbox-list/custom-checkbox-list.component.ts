import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface CustomCheckboxListItem {
    value: string;
    label: string;
}

@Component({
    selector: 'app-custom-checkbox-list',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="checkbox-list-custom">
            @if (selectedItems().length > 0) {
                <div class="checkbox-list-custom__chips" [attr.aria-label]="selectedLabel()">
                    @for (item of selectedItems(); track item.value) {
                        <button class="checkbox-chip"
                                type="button"
                                (click)="remove(item.value)"
                                [attr.aria-label]="'Remove ' + item.label">
                            <span class="checkbox-chip__check" aria-hidden="true">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M20 6 9 17l-5-5"/>
                                </svg>
                            </span>
                            <span class="checkbox-chip__label">{{ item.label }}</span>
                            <svg class="checkbox-chip__remove" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                                <path d="M18 6 6 18M6 6l12 12"/>
                            </svg>
                        </button>
                    }
                </div>
            }

            <div class="checkbox-list-custom__options" role="group" [attr.aria-label]="ariaLabel()">
                @for (item of items(); track item.value) {
                    <button class="checkbox-option"
                            type="button"
                            [class.active]="isSelected(item.value)"
                            [attr.aria-pressed]="isSelected(item.value)"
                            (click)="toggle(item.value)">
                        <span class="checkbox-option__box" aria-hidden="true">
                            @if (isSelected(item.value)) {
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M20 6 9 17l-5-5"/>
                                </svg>
                            }
                        </span>
                        <span class="checkbox-option__label">{{ item.label }}</span>
                    </button>
                }
            </div>
        </div>
    `,
    styles: [`
        :host {
            display: block;
        }

        .checkbox-list-custom {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
            padding: 0.75rem;
            border: 1px solid rgba(11, 13, 16, 0.06);
            border-radius: 24px;
            background: rgba(255, 255, 255, 0.72);
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
        }

        .checkbox-list-custom__chips {
            display: flex;
            flex-wrap: wrap;
            gap: 0.55rem;
            min-width: 0;
        }

        .checkbox-chip {
            display: inline-flex;
            align-items: center;
            max-width: 100%;
            min-height: 2.75rem;
            padding: 0 0.85rem 0 0.65rem;
            gap: 0.55rem;
            border: 0;
            border-radius: 999px;
            background: rgba(184, 115, 51, 0.08);
            color: #30343a;
            font: inherit;
            font-size: var(--doc-control-font, var(--record-control-font));
            font-weight: 800;
            cursor: pointer;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
            transition: background-color var(--duration-fast), color var(--duration-fast), transform var(--duration-fast);
        }

        .checkbox-chip:hover {
            background: rgba(184, 115, 51, 0.12);
            color: var(--copper-500, #9a5f27);
        }

        .checkbox-chip__check {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 1.75rem;
            height: 1.75rem;
            flex: 0 0 1.75rem;
            border-radius: 50%;
            background: linear-gradient(135deg, var(--copper, #b87333), var(--copper-500, #9a5f27));
            color: #fff;
        }

        .checkbox-chip__label {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .checkbox-chip__remove {
            width: 1rem;
            height: 1rem;
            flex: 0 0 1rem;
            color: #7a593b;
        }

        .checkbox-list-custom__options {
            display: grid;
            gap: 0.45rem;
            max-height: 14rem;
            overflow-y: auto;
            padding: 0.05rem;
        }

        .checkbox-option {
            display: flex;
            align-items: center;
            width: 100%;
            min-height: 2.75rem;
            padding: 0 0.95rem;
            gap: 0.9rem;
            border: 1px solid rgba(107, 112, 120, 0.13);
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.68);
            color: #30343a;
            font: inherit;
            font-size: var(--doc-control-font, var(--record-control-font));
            font-weight: 800;
            line-height: 1.15;
            text-align: left;
            cursor: pointer;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
            transition: background-color var(--duration-fast), border-color var(--duration-fast), color var(--duration-fast);
        }

        .checkbox-option:hover {
            border-color: rgba(184, 115, 51, 0.22);
            background: rgba(184, 115, 51, 0.05);
        }

        .checkbox-option.active {
            border-color: transparent;
            background: rgba(184, 115, 51, 0.09);
        }

        .checkbox-option__box {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 1.75rem;
            height: 1.75rem;
            flex: 0 0 1.75rem;
            border: 1.5px solid rgba(104, 109, 120, 0.44);
            border-radius: 0.7rem;
            background: rgba(255, 255, 255, 0.78);
            color: transparent;
            transition: background-color var(--duration-fast), border-color var(--duration-fast), color var(--duration-fast);
        }

        .checkbox-option.active .checkbox-option__box {
            border-color: transparent;
            background: linear-gradient(135deg, var(--copper, #b87333), var(--copper-500, #9a5f27));
            color: #fff;
        }

        .checkbox-option__label {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    `],
})
export class CustomCheckboxListComponent {
    readonly items = input<CustomCheckboxListItem[]>([]);
    readonly selected = input<string[]>([]);
    readonly ariaLabel = input('Checkbox options');
    readonly selectedLabel = input('Selected options');

    readonly selectionChange = output<string[]>();

    readonly selectedItems = computed(() => {
        const selected = new Set(this.selected());
        return this.items().filter(item => selected.has(item.value));
    });

    isSelected(value: string): boolean {
        return this.selected().includes(value);
    }

    toggle(value: string): void {
        const selected = this.selected();
        const next = selected.includes(value)
            ? selected.filter(item => item !== value)
            : [...selected, value];

        this.selectionChange.emit(next);
    }

    remove(value: string): void {
        this.selectionChange.emit(this.selected().filter(item => item !== value));
    }
}
