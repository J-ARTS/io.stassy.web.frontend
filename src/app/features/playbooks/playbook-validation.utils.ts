/**
 * Shared validation utilities for the Playbook wizard.
 * Used by PlaybookFormValidationService (step-level validation)
 * and individual step components (Enter-to-Add guards).
 */

/** Values that are clearly placeholder/garbage and should not be accepted as labels or categories. */
export const GARBAGE_VALUES = new Set([
    'various', 'all', 'stuff', 'test', 'n/a', 'none', 'other', 'misc',
    'general', 'everything', 'anything', 'xyz', 'abc', 'tbd', 'todo',
    'placeholder', 'sample', 'example', 'default', 'undefined', 'null',
]);

/** Returns true if the value is a known garbage/placeholder string. */
export function isGarbageValue(value: string): boolean {
    return GARBAGE_VALUES.has(value.trim().toLowerCase());
}

/**
 * Validate a short text field (label, category, name).
 * Returns error message or null if valid.
 * NOT for long-form text (manifesto, descriptions, notes) or brand names (doNotTranslate).
 */
export function validateShortField(value: string, fieldName: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) return `${fieldName} is required`;
    if (trimmed.length < 3) return `${fieldName} is too short. Please be more specific.`;
    if (GARBAGE_VALUES.has(trimmed.toLowerCase())) {
        return `"${trimmed}" is too unspecific for ${fieldName}. Please describe the actual ${fieldName.toLowerCase()}.`;
    }
    return null;
}
