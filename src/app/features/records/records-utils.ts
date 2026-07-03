// ============================================================================
// Records Utilities — Shared helper functions for the Records feature
// ============================================================================

/**
 * R13-U05 / R14-C01: Split a lang pair key into [sourceLang, targetLang].
 * Keys are constructed with `|` as the separator (see loadAnalytics), which is
 * unambiguous even for 3-part BCP-47 codes like ZH-HANS-CN.
 * Legacy keys with `-` separator (e.g. from cached state) are handled by
 * falling back to indexOf('-') — these will be wrong for ZH-HANS-CN but
 * at least won't crash. In practice, the signal is recomputed on every analytics load.
 */
export function splitLangPair(pair: string): [string, string] {
    const pipeSep = pair.indexOf('|');
    if (pipeSep > 0) return [pair.slice(0, pipeSep), pair.slice(pipeSep + 1)];
    // Legacy fallback: old `-`-separated keys (should not occur after R14-C01 fix)
    const dashSep = pair.indexOf('-');
    return dashSep > 0 ? [pair.slice(0, dashSep), pair.slice(dashSep + 1)] : [pair, ''];
}
