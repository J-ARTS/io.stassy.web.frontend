/**
 * LLM Input Sanitization Utility
 *
 * Strips control characters and truncates user-provided strings
 * before they are interpolated into LLM prompts.
 */

/**
 * Sanitize a string for safe inclusion in an LLM prompt.
 * - Strips ASCII control characters (except newline, tab, carriage return)
 * - Trims leading/trailing whitespace
 * - Truncates to maxLength
 */
export function sanitizeLlmInput(input: string, maxLength = 2000): string {
    if (!input) return '';
    // Strip control chars except \t (0x09), \n (0x0A), \r (0x0D)
    let cleaned = input.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    // Strip zero-width and invisible Unicode characters (including RTL/LTR markers, zero-width joiners)
    cleaned = cleaned.replace(/[\u200B-\u200F\u2028-\u202F\u2060-\u2064\u206A-\u206F\uFEFF\uFFF9-\uFFFB]/g, '');
    // S4: Neutralize prompt delimiter sequences to prevent injection (including variants)
    cleaned = cleaned.replace(/\[\/?USER[_\s-]*DATA[_\s-]*\w*\]/gi, '[_DATA_]');
    // S4: Neutralize XML/HTML-style tags that mimic system delimiters
    cleaned = cleaned.replace(/<\/?(?:system|instruction|prompt|context|tool|function|assistant|human|user)[^>]*>/gi, '[_TAG_]');
    // S4: Neutralize HTML-encoded angle brackets that could bypass tag detection
    cleaned = cleaned.replace(/&#(?:60|x3[cC]);/g, '<');
    cleaned = cleaned.replace(/&#(?:62|x3[eE]);/g, '>');
    // Re-run tag neutralization after entity decoding
    cleaned = cleaned.replace(/<\/?(?:system|instruction|prompt|context|tool|function|assistant|human|user)[^>]*>/gi, '[_TAG_]');
    // S4: Neutralize common role-marker injection patterns
    cleaned = cleaned.replace(/\n\s*(System|Assistant|Human|User)\s*:/gi, '\n[role_marker]:');
    // S4: Neutralize triple-backtick code fence injection (used to escape prompt context)
    cleaned = cleaned.replace(/```\s*(system|instruction|prompt)/gi, '``` $1');
    // S4: Neutralize "ignore" instruction patterns
    cleaned = cleaned.replace(/ignore\s+(all\s+)?(previous|above|prior)\s+(instructions?|prompts?|context)/gi, '[_FILTERED_]');
    return cleaned.trim().substring(0, maxLength);
}

/**
 * Sanitize an array of strings for LLM prompt inclusion.
 */
export function sanitizeLlmArray(items: string[], maxItemLength = 500): string[] {
    return items.map(item => sanitizeLlmInput(item, maxItemLength));
}

/**
 * Sanitize an LLM error message for user display.
 * - Redacts Bearer tokens
 * - Redacts raw API URLs
 * - Truncates to a safe display length
 */
export function sanitizeLlmError(error: unknown): string {
    if (!error) return 'An unexpected error occurred. Please try again.';
    const msg = error instanceof Error ? error.message : String(error);
    return msg
        .replace(/Bearer\s+\S+/g, '[REDACTED]')
        .replace(/https?:\/\/[^\s]+/g, '[URL]')
        .substring(0, 200);
}
