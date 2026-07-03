// ============================================================================
// RECORD GRANULARITY UTILS — Frontend port of segment-classifier detection
// ============================================================================
// Deterministic Unicode-based granularity detection for TM imports.
// Mirrors backend/src/services/segment-classifier.ts logic.
//
// NOTE: TEMPLATE granularity is no longer auto-detected. Records with
// {variable} patterns are classified as SENTENCE. Template pattern matching
// was removed because it required manual template creation and couldn't
// handle target-language grammar. Semantic search (Layer 4) handles
// structurally similar sentences better via LLM inference.

export type RecordGranularity = 'TERM' | 'PHRASE' | 'SENTENCE';

/** Sentence-ending punctuation pattern */
const HAS_SENTENCE_END = /[.!?。！？]\s*$/;

/**
 * Auto-detect granularity from source text.
 * Drop-in replacement for the hardcoded 'PHRASE' default.
 */
export function detectGranularity(sourceText: string): RecordGranularity {
    const cleaned = normalize(sourceText);
    if (cleaned.length === 0) return 'PHRASE';

    // Non-linguistic check (numbers, URLs, codes, etc.)
    if (isNonLinguistic(cleaned)) return 'PHRASE';

    const forAnalysis = stripPlaceholders(cleaned);
    const tokens = tokenize(forAnalysis);
    const tokenCount = tokens.length;

    if (tokenCount === 0) return 'PHRASE';

    const hasSentenceEnd = HAS_SENTENCE_END.test(cleaned);

    // 1 token, no sentence punctuation → TERM
    if (tokenCount === 1 && !hasSentenceEnd) return 'TERM';

    // 2-3 tokens, no sentence punctuation → PHRASE
    if (tokenCount >= 2 && tokenCount <= 3 && !hasSentenceEnd) return 'PHRASE';

    // Has sentence-end punctuation → SENTENCE
    if (hasSentenceEnd) return 'SENTENCE';

    // 4-5 tokens without punctuation → PHRASE (fragment)
    if (tokenCount >= 4 && tokenCount <= 5) return 'PHRASE';

    // 6+ tokens → SENTENCE
    if (tokenCount >= 6) return 'SENTENCE';

    return 'PHRASE';
}

// ── Internal Helpers ────────────────────────────────────────────────────

function normalize(text: string): string {
    return text
        .normalize('NFKC')
        .replace(/[\u200B-\u200F\u2028-\u202F\uFEFF]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function tokenize(text: string): string[] {
    const matches = text.match(/[\p{L}\p{N}][\p{L}\p{N}\-']*/gu);
    return matches || [];
}

function stripPlaceholders(text: string): string {
    return text
        .replace(/\{\{[^}]*\}\}/g, '')
        .replace(/\{[^}]+\}/g, '')
        .replace(/%[A-Z_]+%/g, '')
        .replace(/%[sd]/g, '')
        .replace(/\$\{[^}]+\}/g, '')
        .trim();
}

function isNonLinguistic(text: string): boolean {
    if (/^[\d.,\-+%$€£¥\s/]+$/.test(text)) return true;
    if (/^https?:\/\//i.test(text)) return true;
    if (/^[\/\\]/.test(text) && /[\/\\]/.test(text.slice(1))) return true;
    if (/^\/api\//i.test(text)) return true;
    if (/^[A-Z][A-Z0-9_]+$/.test(text)) return true;
    if (/^[A-Z]{2,}[-_]\d+/.test(text) && !/\s/.test(text)) return true;
    if (/^<[^>]+>$/.test(text)) return true;
    if (/^\{\{[^}]*\}\}$/.test(text) || /^%[A-Z_]+%$/.test(text)) return true;
    if (/^[\w.+-]+@[\w.-]+\.\w+$/.test(text)) return true;
    const letters = (text.match(/\p{L}/gu) || []).length;
    const total = text.length;
    if (total > 2 && letters / total < 0.3) return true;
    return false;
}
