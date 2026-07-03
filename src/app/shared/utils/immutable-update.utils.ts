// ============================================================================
// N7: Shared immutable-update helpers
// ============================================================================
// Replaces repetitive spread-based update patterns with concise, type-safe
// helper functions. Use in new code paths; migrate existing code gradually.

/**
 * Update a nested property of an object immutably.
 *
 * Replaces repeated `{ ...obj, [key]: { ...obj[key], ...updates } }` patterns.
 *
 * @example
 * const form = { tone: { voiceStatement: '', pillars: [] } };
 * const updated = updateNested(form, 'tone', { voiceStatement: 'Bold' });
 */
export function updateNested<
    T extends Record<string, unknown>,
    K extends keyof T
>(obj: T, key: K, updates: Partial<T[K] & object>): T {
    const existing = obj[key];
    const base = (existing && typeof existing === 'object') ? existing : {};
    return { ...obj, [key]: { ...(base as object), ...(updates as object) } } as T;
}

/**
 * Update an item in an array by index, immutably.
 *
 * Replaces repeated `arr.map((item, i) => i === idx ? { ...item, ...updates } : item)`.
 *
 * @example
 * const rules = [{ category: 'tone', guideline: 'Be brief' }];
 * const updated = updateAtIndex(rules, 0, { guideline: 'Be concise' });
 */
export function updateAtIndex<T extends Record<string, unknown>>(
    arr: readonly T[],
    index: number,
    updates: Partial<T>
): T[] {
    return arr.map((item, i) => i === index ? { ...item, ...updates } : item);
}

/**
 * Update the first item in an array matching a predicate, immutably.
 *
 * @example
 * const members = [{ memberId: 'a', role: 'reviewer' }, { memberId: 'b', role: 'user' }];
 * const updated = updateWhere(members, m => m.memberId === 'a', { role: 'co_owner' });
 */
export function updateWhere<T extends Record<string, unknown>>(
    arr: readonly T[],
    predicate: (item: T) => boolean,
    updates: Partial<T>
): T[] {
    return arr.map(item => predicate(item) ? { ...item, ...updates } : item);
}

/**
 * Remove an item from an array by index, immutably.
 *
 * @example
 * const items = ['a', 'b', 'c'];
 * const updated = removeAtIndex(items, 1); // ['a', 'c']
 */
export function removeAtIndex<T>(arr: readonly T[], index: number): T[] {
    return arr.filter((_, i) => i !== index);
}

/**
 * Toggle a value's presence in an array, immutably.
 * Adds the value if absent, removes it if present.
 *
 * @example
 * const tags = ['urgent', 'review'];
 * toggleInArray(tags, 'urgent');  // ['review']
 * toggleInArray(tags, 'draft');   // ['urgent', 'review', 'draft']
 */
export function toggleInArray<T>(arr: readonly T[], value: T): T[] {
    return arr.includes(value)
        ? arr.filter(v => v !== value)
        : [...arr, value];
}
