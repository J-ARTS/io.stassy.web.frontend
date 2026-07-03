import { Directive, ElementRef, DestroyRef, afterNextRender, inject, output } from '@angular/core';

/**
 * Click-Outside Directive
 *
 * Emits an event when a click occurs outside the host element.
 * Useful for closing dropdowns, modals, and popovers.
 *
 * ## For Backend Developers:
 * This is a reusable directive that eliminates code duplication
 * across dropdown components. Instead of each component having
 * its own document click listener, they use this directive.
 *
 * ## Usage:
 * ```html
 * <div class="dropdown" (appClickOutside)="closeDropdown()">
 *   <!-- dropdown content -->
 * </div>
 * ```
 *
 * ## How it works:
 * 1. Registers a document click listener after first render (browser only)
 * 2. Checks if the click target is inside the host element
 * 3. If outside, emits the appClickOutside event
 * 4. Automatically cleans up listener on destroy
 */
@Directive({
  selector: '[appClickOutside]',
  standalone: true
})
export class ClickOutsideDirective {
  private readonly elementRef = inject(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  /** Emitted when a click occurs outside the host element */
  readonly appClickOutside = output<void>();

  constructor() {
    // afterNextRender only runs in the browser, never on SSR
    afterNextRender(() => {
      const onClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement;
        if (!target) return;

        const clickedInside = this.elementRef.nativeElement.contains(target);
        if (!clickedInside) {
          this.appClickOutside.emit();
        }
      };

      document.addEventListener('click', onClick);
      this.destroyRef.onDestroy(() => document.removeEventListener('click', onClick));
    });
  }
}
