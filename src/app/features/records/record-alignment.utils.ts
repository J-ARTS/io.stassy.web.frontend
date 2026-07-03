// ============================================================================
// MONOLINGUAL FILE ALIGNMENT UTILITIES
// ============================================================================
// Aligns separate monolingual files (one language per file) into bilingual
// source→target pairs for import.
//
// Three strategies:
//   Position — row N in source → row N in target (same order)
//   ID       — match by TMX tuid / XLIFF unit ID
//   Anchor   — find shared numbers/names as anchor points, interpolate between
//
// All strategies are client-side, $0 cost.

import type { AlignmentResult, MonolingualFile, ParsedImportRow } from './record.models';

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Align two monolingual files into bilingual pairs using the selected method.
 */
export function alignMonolingualFiles(
    sourceFile: MonolingualFile,
    targetFile: MonolingualFile,
    method: 'position' | 'id' | 'anchor',
): AlignmentResult {
    switch (method) {
        case 'position':
            return alignByPosition(sourceFile.entries, targetFile.entries);
        case 'id':
            return alignByIds(sourceFile, targetFile);
        case 'anchor':
            return alignByAnchors(sourceFile.entries, targetFile.entries);
    }
}

/**
 * Align multiple target files against a single source file.
 * Returns one AlignmentResult per target file.
 */
export function alignMultipleTargets(
    sourceFile: MonolingualFile,
    targetFiles: MonolingualFile[],
    method: 'position' | 'id' | 'anchor',
): AlignmentResult[] {
    return targetFiles.map(target => alignMonolingualFiles(sourceFile, target, method));
}

// ── Strategy 1: Position Alignment ──────────────────────────────────────────

/**
 * Align by position: row N in source → row N in target.
 * Best when files come from the same export and share the same order.
 */
function alignByPosition(source: string[], target: string[]): AlignmentResult {
    const minLen = Math.min(source.length, target.length);
    const pairs: ParsedImportRow[] = [];

    for (let i = 0; i < minLen; i++) {
        if (source[i].trim() && target[i].trim()) {
            pairs.push({ sourceText: source[i].trim(), targetText: target[i].trim() });
        }
    }

    const unmatched = [
        ...source.slice(minLen).filter(t => t.trim()).map(t => ({ lang: 'source', text: t.trim() })),
        ...target.slice(minLen).filter(t => t.trim()).map(t => ({ lang: 'target', text: t.trim() })),
    ];

    const maxLen = Math.max(source.length, target.length);
    const confidence = maxLen === 0 ? 0 :
        source.length === target.length ? 95 :
        Math.round(100 * minLen / maxLen);

    return { pairs, unmatched, method: 'position', confidence };
}

// ── Strategy 2: ID Alignment ────────────────────────────────────────────────

/**
 * Align by TMX tuid or XLIFF unit ID.
 * Order-independent — matches entries with the same ID across files.
 */
function alignByIds(sourceFile: MonolingualFile, targetFile: MonolingualFile): AlignmentResult {
    const sourceIds = sourceFile.unitIds;
    const targetIds = targetFile.unitIds;

    // Fallback to position if no IDs available
    if (!sourceIds?.length || !targetIds?.length) {
        return alignByPosition(sourceFile.entries, targetFile.entries);
    }

    // Build target lookup: ID → entry text
    const targetMap = new Map<string, string>();
    for (let i = 0; i < targetIds.length; i++) {
        if (targetIds[i] && targetFile.entries[i]?.trim()) {
            targetMap.set(targetIds[i].toLowerCase().trim(), targetFile.entries[i].trim());
        }
    }

    const pairs: ParsedImportRow[] = [];
    const unmatchedSource: { lang: string; text: string }[] = [];

    for (let i = 0; i < sourceIds.length; i++) {
        const id = sourceIds[i]?.toLowerCase().trim();
        const sourceText = sourceFile.entries[i]?.trim();
        if (!id || !sourceText) continue;

        const targetText = targetMap.get(id);
        if (targetText) {
            pairs.push({ sourceText, targetText });
            targetMap.delete(id); // Mark as matched
        } else {
            unmatchedSource.push({ lang: 'source', text: sourceText });
        }
    }

    // Remaining unmatched targets
    const unmatchedTarget = Array.from(targetMap.values()).map(text => ({ lang: 'target', text }));
    const unmatched = [...unmatchedSource, ...unmatchedTarget];

    const totalEntries = sourceIds.length + targetIds.length;
    const matchedCount = pairs.length * 2;
    const confidence = totalEntries === 0 ? 0 : Math.round(100 * matchedCount / totalEntries);

    return { pairs, unmatched, method: 'id', confidence };
}

// ── Strategy 3: Anchor-Point Alignment ──────────────────────────────────────

/** Regex to extract "anchors" — numbers, codes, brand-like tokens that are likely identical across languages. */
const ANCHOR_PATTERN = /(?:\d+(?:[.,]\d+)*)|(?:[A-Z][A-Za-z]*(?:[A-Z][a-z]+)+)|(?:[A-Z]{2,}(?:-\d+)?)|(?:https?:\/\/\S+)|(?:\S+@\S+\.\S+)/g;

/**
 * Extract anchor tokens from text — numbers, CamelCase, ACRONYMS, URLs, emails.
 * These tokens tend to be identical or near-identical across languages.
 */
function extractAnchors(text: string): string[] {
    const matches = text.match(ANCHOR_PATTERN);
    return matches ? matches.map(m => m.toLowerCase()) : [];
}

/**
 * Compute a simple fingerprint for an entry based on its anchor tokens.
 */
function anchorFingerprint(text: string): string {
    return extractAnchors(text).sort().join('|');
}

/**
 * Align by anchor points: find entries with shared numbers/codes/names,
 * use them as anchors, then interpolate position between anchors.
 */
function alignByAnchors(source: string[], target: string[]): AlignmentResult {
    // Step 1: Find anchor pairs — entries with matching fingerprints
    const targetFingerprintMap = new Map<string, number[]>(); // fingerprint → target indices
    for (let i = 0; i < target.length; i++) {
        const fp = anchorFingerprint(target[i]);
        if (fp) {
            const existing = targetFingerprintMap.get(fp);
            if (existing) {
                existing.push(i);
            } else {
                targetFingerprintMap.set(fp, [i]);
            }
        }
    }

    // Find source entries that match target fingerprints
    interface AnchorPair { sourceIdx: number; targetIdx: number }
    const anchorPairs: AnchorPair[] = [];
    const usedTargets = new Set<number>();

    for (let i = 0; i < source.length; i++) {
        const fp = anchorFingerprint(source[i]);
        if (!fp) continue;

        const candidates = targetFingerprintMap.get(fp);
        if (!candidates) continue;

        // Pick closest unused target candidate
        let bestTarget = -1;
        let bestDistance = Infinity;
        for (const tIdx of candidates) {
            if (usedTargets.has(tIdx)) continue;
            // Prefer targets at similar relative position
            const relativeSourcePos = source.length > 1 ? i / (source.length - 1) : 0;
            const relativeTargetPos = target.length > 1 ? tIdx / (target.length - 1) : 0;
            const distance = Math.abs(relativeSourcePos - relativeTargetPos);
            if (distance < bestDistance) {
                bestDistance = distance;
                bestTarget = tIdx;
            }
        }

        if (bestTarget >= 0) {
            anchorPairs.push({ sourceIdx: i, targetIdx: bestTarget });
            usedTargets.add(bestTarget);
        }
    }

    // Sort anchor pairs by source index
    anchorPairs.sort((a, b) => a.sourceIdx - b.sourceIdx);

    // Step 2: Interpolate between anchor points
    const pairs: ParsedImportRow[] = [];
    const matchedSource = new Set<number>();
    const matchedTarget = new Set<number>();

    // Add anchor pairs first
    for (const anchor of anchorPairs) {
        const sText = source[anchor.sourceIdx]?.trim();
        const tText = target[anchor.targetIdx]?.trim();
        if (sText && tText) {
            pairs.push({ sourceText: sText, targetText: tText });
            matchedSource.add(anchor.sourceIdx);
            matchedTarget.add(anchor.targetIdx);
        }
    }

    // Interpolate between anchors: for segments between two anchor pairs,
    // align remaining entries by relative position within the segment
    const segments: { srcStart: number; srcEnd: number; tgtStart: number; tgtEnd: number }[] = [];

    // Build segments from anchor boundaries
    let prevSrcEnd = 0;
    let prevTgtEnd = 0;
    for (const anchor of anchorPairs) {
        if (anchor.sourceIdx > prevSrcEnd || anchor.targetIdx > prevTgtEnd) {
            segments.push({
                srcStart: prevSrcEnd,
                srcEnd: anchor.sourceIdx,
                tgtStart: prevTgtEnd,
                tgtEnd: anchor.targetIdx,
            });
        }
        prevSrcEnd = anchor.sourceIdx + 1;
        prevTgtEnd = anchor.targetIdx + 1;
    }
    // Final segment after last anchor
    if (prevSrcEnd < source.length || prevTgtEnd < target.length) {
        segments.push({
            srcStart: prevSrcEnd,
            srcEnd: source.length,
            tgtStart: prevTgtEnd,
            tgtEnd: target.length,
        });
    }

    // Within each segment, align by relative position
    for (const seg of segments) {
        const srcEntries: number[] = [];
        const tgtEntries: number[] = [];
        for (let i = seg.srcStart; i < seg.srcEnd; i++) {
            if (!matchedSource.has(i) && source[i]?.trim()) srcEntries.push(i);
        }
        for (let i = seg.tgtStart; i < seg.tgtEnd; i++) {
            if (!matchedTarget.has(i) && target[i]?.trim()) tgtEntries.push(i);
        }

        const minLen = Math.min(srcEntries.length, tgtEntries.length);
        for (let i = 0; i < minLen; i++) {
            pairs.push({
                sourceText: source[srcEntries[i]].trim(),
                targetText: target[tgtEntries[i]].trim(),
            });
            matchedSource.add(srcEntries[i]);
            matchedTarget.add(tgtEntries[i]);
        }
    }

    // Collect unmatched
    const unmatched = [
        ...source.filter((_, i) => !matchedSource.has(i) && source[i]?.trim())
            .map(t => ({ lang: 'source', text: t.trim() })),
        ...target.filter((_, i) => !matchedTarget.has(i) && target[i]?.trim())
            .map(t => ({ lang: 'target', text: t.trim() })),
    ];

    const totalEntries = source.filter(s => s.trim()).length + target.filter(t => t.trim()).length;
    const matchedCount = pairs.length * 2;
    const confidence = totalEntries === 0 ? 0 : Math.round(100 * matchedCount / totalEntries);

    return { pairs, unmatched, method: 'anchor', confidence };
}

// ── Language Detection ──────────────────────────────────────────────────────

/** Common language code patterns found in filenames. */
const LANG_PATTERNS: Array<{ pattern: RegExp; code: string }> = [
    { pattern: /[_\-.](?:en|eng|english)/i, code: 'EN' },
    { pattern: /[_\-.](?:de|deu|ger|german|deutsch)/i, code: 'DE' },
    { pattern: /[_\-.](?:fr|fra|fre|french|fran[cç]ais)/i, code: 'FR' },
    { pattern: /[_\-.](?:es|spa|spanish|espa[nñ]ol)/i, code: 'ES' },
    { pattern: /[_\-.](?:it|ita|italian|italiano)/i, code: 'IT' },
    { pattern: /[_\-.](?:pt|por|portuguese|portugu[eê]s)/i, code: 'PT' },
    { pattern: /[_\-.](?:nl|nld|dut|dutch|nederlands)/i, code: 'NL' },
    { pattern: /[_\-.](?:pl|pol|polish|polski)/i, code: 'PL' },
    { pattern: /[_\-.](?:ru|rus|russian)/i, code: 'RU' },
    { pattern: /[_\-.](?:ja|jpn|japanese)/i, code: 'JA' },
    { pattern: /[_\-.](?:zh|chi|chinese)/i, code: 'ZH' },
];

/**
 * Attempt to detect language code from a filename.
 * Returns the code (e.g., 'EN') or null if undetected.
 *
 * Examples: glossar_EN.tmx → 'EN', terms-german.xliff → 'DE'
 */
export function detectLanguageFromFilename(filename: string): string | null {
    // Strip extension for matching
    const base = filename.replace(/\.[^.]+$/, '');

    for (const { pattern, code } of LANG_PATTERNS) {
        if (pattern.test(base)) return code;
    }

    // Also check for standalone 2-letter codes at end: "glossar_EN" → EN
    const twoLetterMatch = base.match(/[_\-.]([a-zA-Z]{2})$/);
    if (twoLetterMatch) {
        const candidate = twoLetterMatch[1].toUpperCase();
        const validCodes = ['EN', 'DE', 'FR', 'ES', 'IT', 'PT', 'NL', 'PL', 'RU', 'JA', 'ZH'];
        if (validCodes.includes(candidate)) return candidate;
    }

    return null;
}
