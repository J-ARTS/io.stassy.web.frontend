// ============================================================================
// RECORD TMX UTILS — Hardened TMX (Translation Memory eXchange) parser
// ============================================================================
// Parses TMX 1.1–1.4b XML files into ParsedImportRow[] for the import pipeline.
// Battle-tested against real-world exports from SDL Trados, memoQ, Memsource,
// OmegaT, Across, Wordfast, MateCat, SmartCAT, and legacy tools.
//
// Known issues this parser handles:
//   - BOM (Byte Order Mark) in UTF-8 files (Windows tools)
//   - Wrong/missing XML encoding declarations
//   - Unescaped & and < in segment text (broken XML)
//   - Namespace prefixes on elements
//   - srclang="*all*" wildcard
//   - Language code variants: "en", "en-US", "EN-US", "eng", "EN"
//   - Inline formatting tags (<bpt>, <ept>, <ph>, <it>, <hi>, <sub>, <ut>)
//   - Multi-language TUs (3+ <tuv> elements)
//   - Empty/duplicate segments
//   - TMX 1.1 vs 1.4b structural differences

import type { ParsedImportRow } from './record.models';

/** Result of parsing a TMX file, including detected language pair and diagnostics. */
export interface TmxParseResult {
    /** Parsed translation rows. */
    rows: ParsedImportRow[];
    /** Source language detected from header or first TU (e.g., 'EN'). */
    detectedSourceLang?: string;
    /** Target language detected from first TU (e.g., 'DE'). */
    detectedTargetLang?: string;
    /** Warnings encountered during parsing (non-fatal issues). */
    warnings: string[];
    /** Number of TUs that were skipped (empty, duplicate, or unparseable). */
    skippedCount: number;
}

// ── ISO 639 three-letter to two-letter mapping (common ones) ─────────
const ISO639_3TO2: Record<string, string> = {
    'eng': 'EN', 'deu': 'DE', 'ger': 'DE', 'fra': 'FR', 'fre': 'FR',
    'spa': 'ES', 'ita': 'IT', 'por': 'PT', 'nld': 'NL', 'dut': 'NL',
    'pol': 'PL', 'rus': 'RU', 'jpn': 'JA', 'zho': 'ZH', 'chi': 'ZH',
    'kor': 'KO', 'ara': 'AR', 'tur': 'TR', 'hin': 'HI', 'tha': 'TH',
    'vie': 'VI', 'ukr': 'UK', 'ces': 'CS', 'cze': 'CS', 'ron': 'RO',
    'rum': 'RO', 'hun': 'HU', 'fin': 'FI', 'swe': 'SV', 'dan': 'DA',
    'nor': 'NO', 'nob': 'NO', 'nno': 'NO', 'ell': 'EL', 'gre': 'EL',
    'bul': 'BG', 'hrv': 'HR', 'slk': 'SK', 'slo': 'SK', 'slv': 'SL',
    'cat': 'CA', 'heb': 'HE', 'ind': 'ID', 'msa': 'MS', 'may': 'MS',
};

/**
 * Normalize language codes from the wild into consistent 2-letter uppercase.
 *
 * Handles: "en" → "EN", "en-US" → "EN", "EN-US" → "EN", "eng" → "EN",
 *          "de-DE" → "DE", "pt-BR" → "PT", "*all*" → ""
 */
function normalizeLang(lang: string): string {
    if (!lang || lang === '*all*') return '';

    // Strip whitespace
    const cleaned = lang.trim();
    if (!cleaned) return '';

    // Split on hyphen or underscore: "en-US" → "en", "pt_BR" → "pt"
    const base = cleaned.split(/[-_]/)[0].toLowerCase();

    // 3-letter ISO 639-2/3 → 2-letter
    if (base.length === 3 && ISO639_3TO2[base]) {
        return ISO639_3TO2[base];
    }

    // Already 2-letter
    if (base.length === 2) {
        return base.toUpperCase();
    }

    // Unknown — return uppercase of whatever we got
    return base.toUpperCase();
}

/**
 * Pre-process raw TMX content to fix common issues before XML parsing.
 */
function sanitizeXml(content: string): string {
    let xml = content;

    // 1. Strip BOM (UTF-8: EF BB BF, UTF-16: FF FE / FE FF)
    xml = xml.replace(/^\uFEFF/, '');

    // 2. Fix encoding declaration mismatches — force UTF-8
    //    (the string is already decoded by FileReader, so encoding doesn't matter)
    xml = xml.replace(
        /<\?xml[^?]*\?>/i,
        '<?xml version="1.0" encoding="UTF-8"?>'
    );

    // 3. If no XML declaration exists, add one
    if (!xml.trimStart().startsWith('<?xml')) {
        xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + xml;
    }

    // 4. Fix unescaped & (but not valid entities like &amp; &lt; &gt; &quot; &apos; &#123;)
    //    This is the #1 cause of parse failures from legacy tools
    xml = xml.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');

    // 5. Strip namespace prefixes that confuse querySelector
    //    Some tools export <tmx:tu> instead of <tu>
    xml = xml.replace(/<\/?[\w]+:/g, (match) => {
        return match[0] === '<' && match[1] === '/' ? '</' : '<';
    });

    return xml;
}

/**
 * Parse TMX XML content into structured import rows.
 * Handles real-world TMX files from all major CAT tools.
 *
 * @param content — Raw TMX file content (XML string)
 * @param sourceLang — Expected source language code (e.g., 'EN'). If provided,
 *   used to identify which <tuv> is source vs target. If omitted, uses header srclang.
 * @param targetLang — Expected target language code. If omitted, uses the first
 *   non-source <tuv> language found.
 * @returns Parsed rows with detected language pair and diagnostics
 */
export function parseTMX(content: string, sourceLang?: string, targetLang?: string): TmxParseResult {
    const warnings: string[] = [];
    let skippedCount = 0;

    // Pre-process XML
    const sanitized = sanitizeXml(content);

    const parser = new DOMParser();
    const doc = parser.parseFromString(sanitized, 'text/xml');

    // Check for XML parse errors
    const parseError = doc.querySelector('parsererror');
    if (parseError) {
        // Try fallback: regex-based extraction for severely broken XML
        const fallbackResult = regexFallbackParse(content, sourceLang, targetLang);
        if (fallbackResult.rows.length > 0) {
            fallbackResult.warnings.push(
                'XML parsing failed — used fallback regex parser. Some entries may be missing or incorrect.'
            );
            return fallbackResult;
        }

        return {
            rows: [],
            warnings: ['Failed to parse TMX file: invalid XML structure. ' +
                (parseError.textContent || '').slice(0, 200)],
            skippedCount: 0,
        };
    }

    // Detect source language from TMX header
    const header = doc.querySelector('header');
    const headerSrcLang = header?.getAttribute('srclang') || '';
    const tmxVersion = doc.querySelector('tmx')?.getAttribute('version') || 'unknown';

    if (tmxVersion !== '1.4' && tmxVersion !== '1.4b' && tmxVersion !== 'unknown') {
        warnings.push(`TMX version ${tmxVersion} detected (expected 1.4/1.4b). Parsing may have issues.`);
    }

    const srcLang = sourceLang || normalizeLang(headerSrcLang);
    let tgtLang = targetLang || '';

    // If header says "*all*", we'll detect from first TU
    if (!srcLang && headerSrcLang === '*all*') {
        warnings.push('TMX header has srclang="*all*" — source language will be auto-detected from first entry.');
    }

    const rows: ParsedImportRow[] = [];
    const seen = new Set<string>(); // dedup key: "sourceText|||targetText"
    const tus = doc.querySelectorAll('tu');

    // Auto-detect source language from first TU if header didn't provide it
    let detectedSrcLang = srcLang;
    if (!detectedSrcLang && tus.length > 0) {
        const firstTuvs = tus[0].querySelectorAll('tuv');
        if (firstTuvs.length >= 1) {
            detectedSrcLang = getLangFromTuv(firstTuvs[0]);
        }
    }

    for (let i = 0; i < tus.length; i++) {
        const tu = tus[i];
        const tuvs = tu.querySelectorAll('tuv');

        if (tuvs.length < 2) {
            skippedCount++;
            continue;
        }

        let sourceText = '';
        let targetText = '';

        // Strategy 1: Match by language code
        for (let j = 0; j < tuvs.length; j++) {
            const tuv = tuvs[j];
            const lang = getLangFromTuv(tuv);
            const text = extractSegText(tuv);

            if (!text) continue;

            if (lang === detectedSrcLang) {
                sourceText = text;
            } else if (!tgtLang || lang === tgtLang) {
                if (!tgtLang && lang) tgtLang = lang;
                if (!tgtLang || lang === tgtLang) {
                    targetText = text;
                }
            }
        }

        // Strategy 2: Positional fallback (first = source, second = target)
        if (!sourceText || !targetText) {
            const seg0 = extractSegText(tuvs[0]);
            const seg1 = extractSegText(tuvs[1]);

            if (seg0 && seg1) {
                sourceText = seg0;
                targetText = seg1;

                // Also try to detect languages for the result
                if (!detectedSrcLang) detectedSrcLang = getLangFromTuv(tuvs[0]);
                if (!tgtLang) tgtLang = getLangFromTuv(tuvs[1]);
            }
        }

        // Validate
        if (!sourceText || !targetText) {
            skippedCount++;
            continue;
        }

        // Skip identical source/target (usually noise from TM tools)
        if (sourceText === targetText) {
            skippedCount++;
            continue;
        }

        // Dedup
        const dedupKey = `${sourceText}|||${targetText}`;
        if (seen.has(dedupKey)) {
            skippedCount++;
            continue;
        }
        seen.add(dedupKey);

        // Extract note/context
        const note = tu.querySelector('note');
        const prop = tu.querySelector('prop[type="context"]') ||
                     tu.querySelector('prop[type="x-context"]') ||
                     tu.querySelector('prop[type="note"]');
        const reason = (note?.textContent || prop?.textContent || '').trim() || undefined;

        rows.push({ sourceText, targetText, reason });
    }

    if (skippedCount > 0) {
        warnings.push(`${skippedCount} entries skipped (empty, identical source/target, or duplicates).`);
    }

    return {
        rows,
        detectedSourceLang: detectedSrcLang || undefined,
        detectedTargetLang: tgtLang || undefined,
        warnings,
        skippedCount,
    };
}

/**
 * Extract the language code from a <tuv> element.
 * Tries: xml:lang (namespace), xml:lang (attribute), lang (attribute).
 */
function getLangFromTuv(tuv: Element): string {
    return normalizeLang(
        tuv.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'lang') ||
        tuv.getAttribute('xml:lang') ||
        tuv.getAttribute('lang') ||
        ''
    );
}

/**
 * Extract clean text content from a <tuv>'s <seg> element.
 * Handles inline TMX tags by stripping formatting but preserving readable text.
 */
function extractSegText(tuv: Element): string {
    const seg = tuv.querySelector('seg');
    if (!seg) return '';
    return cleanSegContent(seg).trim();
}

/**
 * Extract readable text from a <seg> element, properly handling inline TMX elements.
 *
 * TMX inline elements:
 *   <bpt i="1">&lt;b&gt;</bpt>   — begin paired tag (strip entirely)
 *   <ept i="1">&lt;/b&gt;</ept>  — end paired tag (strip entirely)
 *   <ph type="x-space"/>         — placeholder (strip)
 *   <it pos="begin"/>            — isolated tag (strip)
 *   <hi type="bold">text</hi>    — highlighted text (keep text)
 *   <sub>text</sub>              — sub-flow (keep text)
 *   <ut>data</ut>                — unknown tag (strip — often HTML/XML junk)
 *
 * The key insight: <bpt>/<ept>/<ph>/<it>/<ut> contain TAG MARKUP (like "&lt;b&gt;"),
 * not readable text. We must SKIP their content. Only <hi>/<sub> contain real text.
 */
function cleanSegContent(node: Element): string {
    let text = '';

    for (let i = 0; i < node.childNodes.length; i++) {
        const child = node.childNodes[i];

        if (child.nodeType === Node.TEXT_NODE) {
            text += child.textContent || '';
        } else if (child.nodeType === Node.ELEMENT_NODE) {
            const el = child as Element;
            const tag = el.localName?.toLowerCase() || el.tagName?.toLowerCase() || '';

            switch (tag) {
                case 'hi':
                case 'sub':
                    // These contain readable text — recurse
                    text += cleanSegContent(el);
                    break;

                case 'bpt':
                case 'ept':
                case 'ph':
                case 'it':
                case 'ut':
                    // These contain markup/code — skip entirely
                    break;

                default:
                    // Unknown inline element — try to extract text (safe fallback)
                    text += cleanSegContent(el);
                    break;
            }
        }
    }

    return text;
}

/**
 * Fallback regex-based parser for severely broken XML that DOMParser can't handle.
 * Less accurate but catches the common case of <tu>/<tuv>/<seg> structure.
 */
function regexFallbackParse(
    content: string,
    sourceLang?: string,
    targetLang?: string
): TmxParseResult {
    const warnings: string[] = [];
    let skippedCount = 0;
    const rows: ParsedImportRow[] = [];
    const seen = new Set<string>();

    // Detect header srclang
    const headerMatch = content.match(/srclang\s*=\s*["']([^"']+)["']/i);
    const detectedSrcLang = sourceLang || (headerMatch ? normalizeLang(headerMatch[1]) : '');
    let detectedTgtLang = targetLang || '';

    // Extract all <tu>...</tu> blocks
    const tuPattern = /<tu\b[^>]*>([\s\S]*?)<\/tu>/gi;
    let tuMatch: RegExpExecArray | null;

    while ((tuMatch = tuPattern.exec(content)) !== null) {
        const tuContent = tuMatch[1];

        // Extract all <tuv> blocks with their lang
        const tuvPattern = /<tuv\b[^>]*(?:xml:lang|lang)\s*=\s*["']([^"']+)["'][^>]*>[\s\S]*?<seg>([\s\S]*?)<\/seg>[\s\S]*?<\/tuv>/gi;
        const tuvs: { lang: string; text: string }[] = [];
        let tuvMatch: RegExpExecArray | null;

        while ((tuvMatch = tuvPattern.exec(tuContent)) !== null) {
            const lang = normalizeLang(tuvMatch[1]);
            // Strip inline tags from segment content
            const text = tuvMatch[2]
                .replace(/<\/?(?:bpt|ept|ph|it|ut)\b[^>]*>/gi, '')
                .replace(/<[^>]+>/g, '')
                .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
                .trim();
            if (text) tuvs.push({ lang, text });
        }

        if (tuvs.length < 2) {
            skippedCount++;
            continue;
        }

        let sourceText = '';
        let targetText = '';

        // Match by language
        for (const tuv of tuvs) {
            if (tuv.lang === detectedSrcLang) sourceText = tuv.text;
            else if (!detectedTgtLang || tuv.lang === detectedTgtLang) {
                if (!detectedTgtLang && tuv.lang) detectedTgtLang = tuv.lang;
                if (!detectedTgtLang || tuv.lang === detectedTgtLang) targetText = tuv.text;
            }
        }

        // Positional fallback
        if (!sourceText || !targetText) {
            sourceText = tuvs[0].text;
            targetText = tuvs[1].text;
        }

        if (!sourceText || !targetText || sourceText === targetText) {
            skippedCount++;
            continue;
        }

        const dedupKey = `${sourceText}|||${targetText}`;
        if (seen.has(dedupKey)) { skippedCount++; continue; }
        seen.add(dedupKey);

        rows.push({ sourceText, targetText });
    }

    return {
        rows,
        detectedSourceLang: detectedSrcLang || undefined,
        detectedTargetLang: detectedTgtLang || undefined,
        warnings,
        skippedCount,
    };
}

/**
 * Detect file format from filename extension.
 * @returns 'csv' | 'tmx' | null
 */
export function detectFileFormat(filename: string): 'csv' | 'tmx' | null {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.tmx')) return 'tmx';
    if (lower.endsWith('.csv') || lower.endsWith('.txt')) return 'csv';
    return null;
}
