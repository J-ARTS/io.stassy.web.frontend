// ============================================================================
// DOM UTILITIES — Type-safe event target value extractors
// ============================================================================

/**
 * Extract the current value from an HTMLInputElement event target.
 *
 * @param event — Input or change event from an `<input>` element
 * @returns The input's current string value
 */
export function getInputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
}

/**
 * Extract trimmed value from either a string or an input Event.
 * When an Event is received, the input is cleared and default is prevented.
 * Used by ghost-card "add" handlers that accept both programmatic strings
 * (from suggestion clicks) and keyboard Enter events from <input> elements.
 */
export function extractInputValue(eventOrValue: Event | string): string {
    if (typeof eventOrValue === 'string') return eventOrValue;
    const input = eventOrValue.target as HTMLInputElement;
    const value = input.value.trim();
    input.value = '';
    eventOrValue.preventDefault();
    return value;
}

/**
 * Extract the checked state from an HTMLInputElement checkbox event target.
 *
 * @param event — Change event from a checkbox `<input>` element
 * @returns Whether the checkbox is currently checked
 */
export function getCheckboxChecked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
}

/**
 * Extract the selected value from an HTMLSelectElement event target.
 *
 * @param event — Change event from a `<select>` element
 * @returns The currently selected option's value string
 */
export function getSelectValue(event: Event): string {
    return (event.target as HTMLSelectElement).value;
}
