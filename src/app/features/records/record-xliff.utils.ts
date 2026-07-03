// ============================================================================
// RECORD XLIFF UTILS — XLIFF 1.2 / 2.0 / 2.1 / SDLXLIFF parser
// ============================================================================
// Parses XLIFF files into ParsedImportRow[] for the import pipeline.
// XLIFF is the modern standard for localization interchange — used by
// Trados (SDLXLIFF), memoQ, Memsource/Phrase, Crowdin, Lokalise, etc.
//
// Structures:
//   XLIFF 1.2:  <trans-unit><source>Hello</source><target>Hallo</target></trans-unit>
//   XLIFF 2.0+: <unit><segment><source>Hello</source><target>Hallo</target></segment></unit>
//   SDLXLIFF:   XLIFF 1.2 + Trados-specific namespaces + <seg-defs>/<seg>
//
// Edge cases handled:
//   - XLIFF 1.2 vs 2.0 structural differences (auto-detected)
//   - SDLXLIFF with nested <mrk> segmentation markers
//   - Namespace prefixes on all elements
//   - Inline formatting (<g>, <x/>, <bx/>, <ex/>, <ph>, <pc>, <mrk>)
//   - translate="no" units (skipped)
//   - state="needs-translation" / state="final" (both included)
//   - Multi-file XLIFF documents
//   - BOM, encoding issues, unescaped &

import type { ParsedImportRow } from './record.models';

/** Result of parsing an XLIFF file. */
export interface XliffParseResult {
    rows: ParsedImportRow[];
    detectedSourceLang?: string;
    detectedTargetLang?: string;
    warnings: string[];
    skippedCount: number;
    xliffVersion?: string;
}

// ── Language Normalization (shared with TMX) ─────────────────────────────

const ISO639_3TO2: Record<string, string> = {
    'eng': 'EN', 'deu': 'DE', 'ger': 'DE', 'fra': 'FR', 'fre': 'FR',
    'spa': 'ES', 'ita': 'IT', 'por': 'PT', 'nld': 'NL', 'dut': 'NL',
    'pol': 'PL', 'rus': 'RU', 'jpn': 'JA', 'zho': 'ZH', 'chi': 'ZH',
    'kor': 'KO', 'ara': 'AR', 'tur': 'TR', 'hin': 'HI', 'tha': 'TH',
    'vie': 'VI', 'ukr': 'UK', 'ces': 'CS', 'cze': 'CS', 'ron': 'RO',
    'rum': 'RO', 'hun': 'HU', 'fin': 'FI', 'swe': 'SV', 'dan': 'DA',
    'nor': 'NO', 'ell': 'EL', 'gre': 'EL', 'bul': 'BG', 'hrv': 'HR',
    'slk': 'SK', 'slo': 'SK', 'slv': 'SL', 'heb': 'HE', 'ind': 'ID',
};

function normalizeLang(lang: string): string {
    if (!lang) return '';
    const base = lang.trim().split(/[-_]/)[0].toLowerCase();
    if (base.length === 3 && ISO639_3TO2[base]) return ISO639_3TO2[base];
    if (base.length === 2) return base.toUpperCase();
    return base.toUpperCase();
}

// ── XML Sanitization ─────────────────────────────────────────────────────

function sanitizeXml(content: string): string {
    let xml = content;
    xml = xml.replace(/^\uFEFF/, '');
    xml = xml.replace(
        /<\?xml[^?]*\?>/i,
        '<?xml version="1.0" encoding="UTF-8"?>'
    );
    if (!xml.trimStart().startsWith('<?xml')) {
        xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + xml;
    }
    xml = xml.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');
    // Strip namespace prefixes for easier querying
    xml = xml.replace(/<\/?[\w]+:/g, (match) => {
        return match[0] === '<' && match[1] === '/' ? '</' : '<';
    });
    return xml;
}

// ── Inline Tag Handling ──────────────────────────────────────────────────

/** Tags whose content is markup/code — skip */
const SKIP_TAGS = new Set(['x', 'bx', 'ex', 'ph', 'bpt', 'ept', 'it', 'ut']);
/** Tags whose content is readable text — keep */
const KEEP_TAGS = new Set(['g', 'pc', 'mrk', 'hi', 'sub', 'sc', 'ec']);

/**
 * Extract clean text from an XLIFF element, handling inline tags.
 */
function cleanText(el: Element): string {
    let text = '';
    for (let i = 0; i < el.childNodes.length; i++) {
        const node = el.childNodes[i];
        if (node.nodeType === Node.TEXT_NODE) {
            text += node.textContent || '';
        } else if (node.nodeType === Node.ELEMENT_NODE) {
            const child = node as Element;
            const tag = (child.localName || child.tagName || '').toLowerCase();
            if (SKIP_TAGS.has(tag)) {
                // Skip — these contain code/markup, not text
                continue;
            } else {
                // Keep text (g, pc, mrk, or unknown tags)
                text += cleanText(child);
            }
        }
    }
    return text;
}

// ── Main Parser ──────────────────────────────────────────────────────────

/**
 * Parse XLIFF content into structured import rows.
 * Auto-detects XLIFF version (1.2 vs 2.0+) and handles SDLXLIFF.
 */
export function parseXLIFF(content: string): XliffParseResult {
    const warnings: string[] = [];
    let skippedCount = 0;
    const rows: ParsedImportRow[] = [];
    const seen = new Set<string>();

    const sanitized = sanitizeXml(content);
    const parser = new DOMParser();
    const doc = parser.parseFromString(sanitized, 'text/xml');

    const parseError = doc.querySelector('parsererror');
    if (parseError) {
        // Try regex fallback
        const fallback = regexFallbackXliff(content);
        if (fallback.rows.length > 0) {
            fallback.warnings.push('XML parsing failed — used fallback parser.');
            return fallback;
        }
        return {
            rows: [],
            warnings: ['Failed to parse XLIFF file: invalid XML. ' +
                (parseError.textContent || '').slice(0, 200)],
            skippedCount: 0,
        };
    }

    // Detect version
    const xliffEl = doc.querySelector('xliff');
    const version = xliffEl?.getAttribute('version') || '';
    const isV2 = version.startsWith('2');

    // Detect languages from <file> or <xliff> element
    let srcLang = '';
    let tgtLang = '';

    if (isV2) {
        // XLIFF 2.0: languages on <xliff> element
        srcLang = normalizeLang(xliffEl?.getAttribute('srcLang') || xliffEl?.getAttribute('srclang') || '');
        tgtLang = normalizeLang(xliffEl?.getAttribute('trgLang') || xliffEl?.getAttribute('trglang') || '');
    }

    // XLIFF 1.2 + SDLXLIFF: languages on <file> element
    if (!srcLang) {
        const fileEl = doc.querySelector('file');
        srcLang = normalizeLang(
            fileEl?.getAttribute('source-language') ||
            fileEl?.getAttribute('srcLang') || ''
        );
        tgtLang = normalizeLang(
            fileEl?.getAttribute('target-language') ||
            fileEl?.getAttribute('trgLang') || ''
        );
    }

    if (isV2) {
        // ── XLIFF 2.0+ parsing ──────────────────────────────────────────
        const units = doc.querySelectorAll('unit');
        for (let i = 0; i < units.length; i++) {
            const unit = units[i];

            // Skip non-translatable units
            if (unit.getAttribute('translate') === 'no') {
                skippedCount++;
                continue;
            }

            // Each unit can have multiple <segment> elements
            const segments = unit.querySelectorAll('segment');
            for (let j = 0; j < segments.length; j++) {
                const seg = segments[j];
                const sourceEl = seg.querySelector('source');
                const targetEl = seg.querySelector('target');

                if (!sourceEl) continue;

                const sourceText = cleanText(sourceEl).trim();
                const targetText = targetEl ? cleanText(targetEl).trim() : '';

                if (!sourceText || !targetText) { skippedCount++; continue; }
                if (sourceText === targetText) { skippedCount++; continue; }

                const key = `${sourceText}|||${targetText}`;
                if (seen.has(key)) { skippedCount++; continue; }
                seen.add(key);

                // Extract note
                const noteEl = unit.querySelector('notes > note') || unit.querySelector('note');
                const reason = noteEl ? (noteEl.textContent || '').trim() : undefined;

                rows.push({ sourceText, targetText, reason: reason || undefined });
            }
        }
    } else {
        // ── XLIFF 1.2 / SDLXLIFF parsing ────────────────────────────────
        const transUnits = doc.querySelectorAll('trans-unit');
        for (let i = 0; i < transUnits.length; i++) {
            const tu = transUnits[i];

            // Skip non-translatable
            if (tu.getAttribute('translate') === 'no') {
                skippedCount++;
                continue;
            }

            const sourceEl = tu.querySelector('source');
            const targetEl = tu.querySelector('target');

            if (!sourceEl) continue;

            let sourceText = cleanText(sourceEl).trim();
            let targetText = targetEl ? cleanText(targetEl).trim() : '';

            // SDLXLIFF: check for <seg-defs> segmentation — <mrk mtype="seg"> elements
            if (!sourceText) {
                const srcMrks = sourceEl.querySelectorAll('mrk[mtype="seg"]');
                if (srcMrks.length > 0) {
                    sourceText = Array.from(srcMrks).map(m => cleanText(m).trim()).filter(Boolean).join(' ');
                }
            }
            if (!targetText && targetEl) {
                const tgtMrks = targetEl.querySelectorAll('mrk[mtype="seg"]');
                if (tgtMrks.length > 0) {
                    targetText = Array.from(tgtMrks).map(m => cleanText(m).trim()).filter(Boolean).join(' ');
                }
            }

            if (!sourceText || !targetText) { skippedCount++; continue; }
            if (sourceText === targetText) { skippedCount++; continue; }

            const key = `${sourceText}|||${targetText}`;
            if (seen.has(key)) { skippedCount++; continue; }
            seen.add(key);

            // Extract note
            const noteEl = tu.querySelector('note');
            const reason = noteEl ? (noteEl.textContent || '').trim() : undefined;

            rows.push({ sourceText, targetText, reason: reason || undefined });
        }
    }

    if (skippedCount > 0) {
        warnings.push(`${skippedCount} entries skipped (empty, untranslated, identical, or duplicates).`);
    }

    return {
        rows,
        detectedSourceLang: srcLang || undefined,
        detectedTargetLang: tgtLang || undefined,
        warnings,
        skippedCount,
        xliffVersion: version || '1.2',
    };
}

// ── Regex Fallback ───────────────────────────────────────────────────────

function regexFallbackXliff(content: string): XliffParseResult {
    const rows: ParsedImportRow[] = [];
    const seen = new Set<string>();
    let skippedCount = 0;

    // Try XLIFF 1.2 trans-unit pattern
    const tuPattern = /<trans-unit\b[^>]*>([\s\S]*?)<\/trans-unit>/gi;
    let match: RegExpExecArray | null;

    while ((match = tuPattern.exec(content)) !== null) {
        const block = match[1];
        const srcMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
        const tgtMatch = block.match(/<target[^>]*>([\s\S]*?)<\/target>/i);

        if (!srcMatch || !tgtMatch) { skippedCount++; continue; }

        const sourceText = stripTags(srcMatch[1]).trim();
        const targetText = stripTags(tgtMatch[1]).trim();

        if (!sourceText || !targetText || sourceText === targetText) { skippedCount++; continue; }

        const key = `${sourceText}|||${targetText}`;
        if (seen.has(key)) { skippedCount++; continue; }
        seen.add(key);

        rows.push({ sourceText, targetText });
    }

    // Try XLIFF 2.0 segment pattern if no results
    if (rows.length === 0) {
        const segPattern = /<segment[^>]*>([\s\S]*?)<\/segment>/gi;
        while ((match = segPattern.exec(content)) !== null) {
            const block = match[1];
            const srcMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
            const tgtMatch = block.match(/<target[^>]*>([\s\S]*?)<\/target>/i);

            if (!srcMatch || !tgtMatch) { skippedCount++; continue; }

            const sourceText = stripTags(srcMatch[1]).trim();
            const targetText = stripTags(tgtMatch[1]).trim();

            if (!sourceText || !targetText || sourceText === targetText) { skippedCount++; continue; }

            const key = `${sourceText}|||${targetText}`;
            if (seen.has(key)) { skippedCount++; continue; }
            seen.add(key);

            rows.push({ sourceText, targetText });
        }
    }

    // Detect languages
    const srcLangMatch = content.match(/(?:source-language|srcLang|srclang)\s*=\s*["']([^"']+)["']/i);
    const tgtLangMatch = content.match(/(?:target-language|trgLang|trglang)\s*=\s*["']([^"']+)["']/i);

    return {
        rows,
        detectedSourceLang: srcLangMatch ? normalizeLang(srcLangMatch[1]) : undefined,
        detectedTargetLang: tgtLangMatch ? normalizeLang(tgtLangMatch[1]) : undefined,
        warnings: [],
        skippedCount,
        xliffVersion: content.includes('version="2') ? '2.0' : '1.2',
    };
}

function stripTags(html: string): string {
    return html
        .replace(/<\/?(?:x|bx|ex|ph|bpt|ept|it|ut)\b[^>]*\/?>/gi, '')
        .replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

/**
 * Detect file format from filename extension.
 * Extended to include XLIFF variants.
 */
export function detectImportFormat(filename: string): 'csv' | 'tmx' | 'xliff' | null {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.tmx')) return 'tmx';
    if (lower.endsWith('.xlf') || lower.endsWith('.xliff') || lower.endsWith('.sdlxliff') || lower.endsWith('.mqxliff')) return 'xliff';
    if (lower.endsWith('.csv') || lower.endsWith('.txt')) return 'csv';
    return null;
}
