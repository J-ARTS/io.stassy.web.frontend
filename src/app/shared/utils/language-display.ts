/**
 * Language Display Utilities
 *
 * Converts ISO 639-1 language codes to human-readable names.
 * Used throughout the app to display "English → German" instead of "EN → DE".
 */

export const LANGUAGE_NAMES: Record<string, string> = {
    // Major European languages
    EN: 'English',
    DE: 'German',
    FR: 'French',
    ES: 'Spanish',
    IT: 'Italian',
    PT: 'Portuguese',
    NL: 'Dutch',
    PL: 'Polish',
    SV: 'Swedish',
    DA: 'Danish',
    NO: 'Norwegian',
    FI: 'Finnish',
    EL: 'Greek',
    RO: 'Romanian',
    HU: 'Hungarian',
    CS: 'Czech',
    SK: 'Slovak',
    BG: 'Bulgarian',
    HR: 'Croatian',
    SL: 'Slovenian',
    LT: 'Lithuanian',
    LV: 'Latvian',
    ET: 'Estonian',
    UK: 'Ukrainian',
    RU: 'Russian',

    // Asian languages
    JA: 'Japanese',
    ZH: 'Chinese',
    KO: 'Korean',
    TH: 'Thai',
    VI: 'Vietnamese',
    ID: 'Indonesian',
    MS: 'Malay',
    HI: 'Hindi',
    BN: 'Bengali',
    TA: 'Tamil',
    TE: 'Telugu',

    // Middle Eastern languages
    AR: 'Arabic',
    HE: 'Hebrew',
    FA: 'Persian',
    TR: 'Turkish',

    // Other languages
    AF: 'Afrikaans',
    SW: 'Swahili',
    TL: 'Tagalog',
};

/**
 * Convert a language code to its full name.
 * Returns the code itself if not found in the mapping.
 *
 * @example formatLanguageName('EN') → 'English'
 * @example formatLanguageName('de') → 'German'
 * @example formatLanguageName('XX') → 'XX'
 */
export function formatLanguageName(code: string): string {
    if (!code) return '';
    return LANGUAGE_NAMES[code.toUpperCase()] || code;
}

/**
 * Format a language pair as a readable string.
 *
 * @example formatLanguagePair('EN', 'DE') → 'English → German'
 * @example formatLanguagePair('fr', 'es') → 'French → Spanish'
 */
export function formatLanguagePair(source: string, target: string): string {
    return `${formatLanguageName(source)} → ${formatLanguageName(target)}`;
}

/**
 * Parse a language pair string back to codes.
 * Handles format like "EN-DE" or "en-de".
 *
 * @example parseLanguagePair('EN-DE') → { source: 'EN', target: 'DE' }
 */
export function parseLanguagePair(pair: string): { source: string; target: string } | null {
    if (!pair) return null;

    const parts = pair.split('-');

    // Standard format: "EN-DE" (2 simple codes)
    if (parts.length === 2) {
        return {
            source: parts[0].toUpperCase(),
            target: parts[1].toUpperCase()
        };
    }

    // Extended format: "zh-CN-de-DE" (2 regional codes)
    if (parts.length === 4) {
        return {
            source: `${parts[0]}-${parts[1]}`.toUpperCase(),
            target: `${parts[2]}-${parts[3]}`.toUpperCase()
        };
    }

    // Mixed format: "zh-CN-DE" (regional + simple, 3 parts)
    if (parts.length === 3) {
        // Last part is the target (simple code), rest is source (regional code)
        return {
            source: `${parts[0]}-${parts[1]}`.toUpperCase(),
            target: parts[2].toUpperCase()
        };
    }

    return null;
}
