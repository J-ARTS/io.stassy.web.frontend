import { Component, ChangeDetectionStrategy, input, output, ViewChild, ElementRef } from '@angular/core';

/**
 * Editorial Ghost Card — dashed-border "add item" affordance.
 * Used for vocabulary, references, language, and example theme inputs.
 *
 * Usage:
 *   <app-ghost-card prompt="Add word category"
 *                   hint="e.g., Dynamic Verbs, Brand Terms"
 *                   placeholder="Type theme and press Enter..."
 *                   (itemAdded)="addCustomWordTheme($event)" />
 */
@Component({
    selector: 'app-ghost-card',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="ghost-card ghost-card-editorial"
             [class]="extraClass()"
             tabindex="0"
             (click)="focusInput($event)"
             (keydown.enter)="focusInput($event)">
            <div class="ghost-card-content">
                <span class="ghost-card-prompt-editorial">
                    <svg class="ghost-plus" width="14" height="14" viewBox="0 0 24 24"
                         fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="12" y1="5" x2="12" y2="19"/>
                        <line x1="5" y1="12" x2="19" y2="12"/>
                    </svg>
                    {{ prompt() }}
                </span>
                @if (hint()) {
                    <span class="ghost-card-hint">{{ hint() }}</span>
                }
                @if (!inputOutsideContent()) {
                    <input #ghostInput type="text" class="ghost-card-input"
                           [class]="inputClass()"
                           [placeholder]="placeholder()"
                           (keydown.enter)="onEnter($event)"
                           (focus)="onFocus($event)" (blur)="onBlur($event)"
                           [attr.aria-label]="ariaLabel() || prompt()">
                }
            </div>
            @if (inputOutsideContent()) {
                <input #ghostInput type="text" class="ghost-card-input"
                       [placeholder]="placeholder()"
                       (keydown.enter)="onEnter($event)"
                       (focus)="onFocus($event)" (blur)="onBlur($event)"
                       [attr.aria-label]="ariaLabel() || prompt()">
            }
        </div>
    `,
    styles: [`
        :host { display: block; }
        .ghost-card-editorial {
            border: 2px dashed rgba(184, 115, 51, 0.15);
            border-radius: 0.75rem;
            padding: var(--space-6);
            cursor: pointer;
            transition: all 0.2s;
            background: rgba(184, 115, 51, 0.01);
            opacity: 0.55;
            position: relative;
        }
        .ghost-card-editorial:hover {
            border-color: rgba(184, 115, 51, 0.35);
            background: rgba(184, 115, 51, 0.03);
            transform: translateY(-2px);
            box-shadow: 0 4px 16px rgba(184, 115, 51, 0.06);
            opacity: 0.85;
        }
        .ghost-card-editorial:focus-within {
            opacity: 1;
            border-style: solid;
            border-color: var(--copper);
            box-shadow: 0 2px 12px rgba(184, 115, 51, 0.1);
            transform: translateY(0);
        }
        .ghost-card-content {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: var(--space-2);
        }
        .ghost-card-prompt-editorial {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            font-size: var(--text-sm);
            font-weight: 500;
            color: var(--copper);
            user-select: none;
            pointer-events: none;
        }
        .ghost-plus {
            color: var(--copper);
            flex-shrink: 0;
        }
        .ghost-card-hint {
            font-size: var(--text-xs);
            font-style: italic;
            color: var(--muted);
        }
        .ghost-card-input {
            text-align: center;
            margin-top: var(--space-2);
            max-width: 280px;
            background: transparent;
            border: none;
            outline: none;
            font-family: var(--font-ui);
            font-size: var(--text-sm);
            color: var(--charcoal);
            width: 100%;
            padding: var(--space-2) 0;
        }
        .ghost-card-input::placeholder {
            color: var(--muted);
            font-style: italic;
        }
        /* Hide prompt on focus */
        .ghost-card-editorial:focus-within .ghost-card-prompt-editorial {
            opacity: 0;
            position: absolute;
            pointer-events: none;
        }
        .ghost-card-editorial:focus-within .ghost-card-hint {
            opacity: 0;
            position: absolute;
            pointer-events: none;
        }
        .ghost-card-editorial:focus-within .ghost-card-input {
            position: relative;
            opacity: 1;
            pointer-events: auto;
            cursor: text;
        }
        /* Idle: hide input */
        .ghost-card-editorial:not(:focus-within) .ghost-card-input {
            position: absolute;
            opacity: 0;
            pointer-events: none;
        }
    `],
})
export class GhostCardComponent {
    prompt = input.required<string>();
    placeholder = input('Type and press Enter...');
    hint = input<string | null>(null);
    extraClass = input('');
    inputClass = input('');
    inputOutsideContent = input(false);
    ariaLabel = input('');

    itemAdded = output<string>();

    @ViewChild('ghostInput') ghostInput?: ElementRef<HTMLInputElement>;

    focusInput(event: Event): void {
        event.stopPropagation();
        this.ghostInput?.nativeElement.focus();
    }

    onFocus(event: Event): void {
        const card = (event.target as HTMLElement).closest('.ghost-card-editorial');
        card?.classList.add('focused');
    }

    onBlur(event: Event): void {
        const card = (event.target as HTMLElement).closest('.ghost-card-editorial');
        card?.classList.remove('focused');
    }

    onEnter(event: Event): void {
        event.preventDefault();
        const input = event.target as HTMLInputElement;
        const value = input.value.trim();
        if (!value) return;
        this.itemAdded.emit(value);
        input.value = '';
    }
}
