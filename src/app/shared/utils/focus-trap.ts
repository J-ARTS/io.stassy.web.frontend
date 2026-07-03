/**
 * Lightweight focus trap utility for modals and dialogs.
 * No Angular dependencies — pure DOM functions.
 */

/** Selector for all focusable elements within a container. */
export const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
].join(', ');

/**
 * Returns all focusable elements within the given container.
 */
function getFocusableElements(container: HTMLElement): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        .filter(el => el.offsetParent !== null); // exclude hidden elements
}

/**
 * Traps keyboard focus within a container element.
 * Tab and Shift+Tab will cycle through focusable elements inside the container.
 *
 * @returns A cleanup function that removes the event listener.
 */
export function trapFocus(container: HTMLElement): () => void {
    const onKeydown = (event: KeyboardEvent) => {
        if (event.key !== 'Tab') return;

        const focusable = getFocusableElements(container);
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey) {
            if (document.activeElement === first) {
                event.preventDefault();
                last.focus();
            }
        } else {
            if (document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }
    };

    container.addEventListener('keydown', onKeydown);
    return () => container.removeEventListener('keydown', onKeydown);
}

/**
 * Moves focus to the first focusable element inside a container.
 * Uses setTimeout(0) to ensure Angular has finished rendering.
 */
export function focusFirstElement(container: HTMLElement): void {
    setTimeout(() => {
        const focusable = getFocusableElements(container);
        if (focusable.length > 0) {
            focusable[0].focus();
        }
    }, 0);
}
