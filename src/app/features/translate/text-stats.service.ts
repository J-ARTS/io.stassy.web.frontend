// ============================================================================
// TEXT STATS SERVICE — Translation Metrics Calculator
// ============================================================================
// Computes word counts, character counts, reading time, expansion ratios,
// and cost estimates for the translation workspace. CJK-aware: uses
// character-based counting for Chinese/Japanese/Korean and semantic-unit
// estimation for mixed content.

import { Injectable } from '@angular/core';

/** Comprehensive text metrics computed for the translation workspace. */
export interface TextStats {
    // ── Raw Counts ──────────────────────────────────────────────────────────

    /** Total word count (CJK-aware — uses semantic units for CJK languages). */
    words: number;
    /** Total character count including whitespace. */
    characters: number;
    /** Total character count excluding whitespace. */
    charactersNoSpaces: number;
    /** Number of sentences (handles both western and CJK sentence endings). */
    sentences: number;
    /** Number of paragraphs (split on blank lines). */
    paragraphs: number;

    // ── Time Estimates ──────────────────────────────────────────────────────

    /** Estimated reading time in minutes (~200 wpm western, ~500 cpm CJK). */
    readingTimeMinutes: number;

    // ── Formatted Strings ───────────────────────────────────────────────────

    /** Word count formatted with k/M suffix (e.g. '1.2k'). */
    formattedWordCount: string;
    /** Character count formatted with k/M suffix. */
    formattedCharCount: string;
    /** Human-readable reading time (e.g. '~3 min read'). */
    formattedReadingTime: string;

    // ── Translation Estimates ───────────────────────────────────────────────

    /** Projected word count in the target language (after expansion ratio). */
    estimatedTargetWords: number;
    /** Target word count formatted with k/M suffix. */
    formattedTargetWords: string;
    /** Language-specific expansion ratio (e.g. 1.30 for German = +30%). */
    expansionRatio: number;
    /** Expansion ratio as a display string (e.g. '+30%' or '−45%'). */
    expansionString: string;
    /** Estimated translation cost in USD. */
    estimatedCost: number;
    /** Formatted cost string (e.g. '$4.80'). */
    formattedCost: string;

    // ── Language Detection ──────────────────────────────────────────────────

    /** Whether the source language is CJK (Chinese, Japanese, Korean). */
    isSourceCJK: boolean;
    /** Whether the target language is CJK. */
    isTargetCJK: boolean;

    // ── Primary Display ─────────────────────────────────────────────────────

    /** Primary count for display — characters for CJK sources, words otherwise. */
    primaryCount: number;
    /** Label for the primary count ('chars' for CJK, 'words' otherwise). */
    primaryLabel: string;
    /** Formatted primary count with k/M suffix. */
    formattedPrimary: string;
}

/**
 * TextStatsService — Stateless calculator for translation text metrics.
 *
 * - CJK-aware word counting (semantic units vs. whitespace splitting)
 * - Language-specific expansion ratios for 12 target languages
 * - Reading-time estimation adjusted for character-based languages
 * - Cost estimation using a configurable per-word rate
 */
@Injectable({ providedIn: 'root' })
export class TextStatsService {
    /** Cost per word (USD) for translation cost estimates. */
    private readonly costPerWord = 0.08;

    /** Expansion ratios for different target languages */
    private readonly expansionRatios: Record<string, number> = {
        'en': 1.0,
        'de': 1.30,  // German +30%
        'fr': 1.20,  // French +20%
        'es': 1.25,  // Spanish +25%
        'it': 1.15,  // Italian +15%
        'pt': 1.15,  // Portuguese +15%
        'nl': 1.10,  // Dutch +10%
        'pl': 1.10,  // Polish +10%
        'ru': 1.10,  // Russian +10%
        'ja': 0.55,  // Japanese -45%
        'zh': 0.60,  // Chinese -40%
        'ko': 0.65,  // Korean -35%
    };

    /** CJK language codes (character-based counting) */
    private readonly cjkLanguages = ['ja', 'zh', 'ko'];

    /**
     * Calculates comprehensive text statistics for the given source text.
     *
     * Uses intelligent word counting that handles:
     * - Standard western languages (space-separated words)
     * - CJK languages (character-based, no spaces between words)
     * - Mixed content (e.g., Japanese with embedded English)
     * - Thai/Lao (no spaces, but not CJK)
     *
     * @param text — The source text to analyse
     * @param sourceLanguageCode — ISO code of the source language (e.g. 'en', 'ja')
     * @param targetLanguageCode — ISO code of the target language
     * @returns A complete {@link TextStats} object with raw counts, estimates, and formatted strings
     */
    calculate(
        text: string,
        sourceLanguageCode: string,
        targetLanguageCode: string
    ): TextStats {
        const trimmedText = text.trim();

        // Basic counts
        const characters = text.length;
        const charactersNoSpaces = text.replace(/\s/g, '').length;

        // Language detection
        const sourceLower = sourceLanguageCode.toLowerCase();
        const targetLower = targetLanguageCode.toLowerCase();
        const isSourceCJK = this.cjkLanguages.includes(sourceLower);
        const isTargetCJK = this.cjkLanguages.includes(targetLower);

        // INTELLIGENT WORD COUNT based on source language
        const words = this.countWords(trimmedText, sourceLower);

        // Sentence detection (handles CJK sentence endings too)
        const sentences = this.countSentences(trimmedText, sourceLower);

        const paragraphs = trimmedText
            ? trimmedText.split(/\n\s*\n/).filter(p => p.trim()).length || (trimmedText.length > 0 ? 1 : 0)
            : 0;

        // Reading time - adjusted for CJK (faster reading speed for characters)
        const readingTimeMinutes = isSourceCJK
            ? Math.ceil(charactersNoSpaces / 500) // CJK: ~500 chars/min
            : Math.ceil(words / 200);              // Western: ~200 words/min

        // Expansion ratio for target language
        const expansionRatio = this.expansionRatios[targetLower] || 1.0;
        const estimatedTargetWords = Math.round(words * expansionRatio);

        // Cost estimate - use character-based for CJK source
        const billingUnit = isSourceCJK ? charactersNoSpaces / 5 : words; // 5 chars ≈ 1 word for CJK
        const estimatedCost = billingUnit * this.costPerWord;

        // Expansion percentage string
        const expansionPercent = Math.round((expansionRatio - 1) * 100);
        const expansionString = expansionPercent >= 0
            ? `+${expansionPercent}%`
            : `${expansionPercent}%`;

        return {
            // Raw counts
            words,
            characters,
            charactersNoSpaces,
            sentences,
            paragraphs,

            // Time estimates
            readingTimeMinutes,

            // Formatted strings
            formattedWordCount: this.formatNumber(words),
            formattedCharCount: this.formatNumber(characters),
            formattedReadingTime: words > 0 || charactersNoSpaces > 0
                ? `~${readingTimeMinutes} min read`
                : '',

            // Translation estimates
            estimatedTargetWords,
            formattedTargetWords: this.formatNumber(estimatedTargetWords),
            expansionRatio,
            expansionString,
            estimatedCost,
            formattedCost: `$${estimatedCost.toFixed(2)}`,

            // Language detection
            isSourceCJK,
            isTargetCJK,

            // Primary display (CJK shows characters, others show words)
            primaryCount: isSourceCJK ? charactersNoSpaces : words,
            primaryLabel: isSourceCJK ? 'chars' : 'words',
            formattedPrimary: this.formatNumber(isSourceCJK ? charactersNoSpaces : words),
        };
    }

    /**
     * Language-aware word counter.
     *
     * - Western languages → split by whitespace
     * - CJK → count characters as semantic units via {@link countCJKWords}
     * - Thai/Khmer/Lao → estimate from character count (~2 chars/word)
     *
     * @param text — Trimmed source text
     * @param languageCode — Lowercase ISO language code
     * @returns Estimated word count
     */
    private countWords(text: string, languageCode: string): number {
        if (!text.trim()) return 0;

        // For CJK languages, count "semantic units"
        if (this.cjkLanguages.includes(languageCode)) {
            return this.countCJKWords(text);
        }

        // Thai/Khmer/Lao - no spaces, estimate ~2 chars per word
        if (['th', 'km', 'lo'].includes(languageCode)) {
            const nonSpaceChars = text.replace(/\s/g, '').length;
            return Math.ceil(nonSpaceChars / 2);
        }

        // Standard western language word count
        // Also handles mixed content (e.g., German text with English)
        return text.trim().split(/\s+/).filter(w => w.length > 0).length;
    }

    /**
     * Count CJK "Words" (Semantic Units)
     *
     * For CJK languages, we count:
     * - Each CJK character as ~0.5 words (since CJK is denser)
     * - Full western words embedded in text as 1 word each
     * - Punctuation is ignored
     *
     * Example: "今日はgoodです" → ~3 words (今日は=1.5, good=1, です=0.5)
     */
    private countCJKWords(text: string): number {
        // Regex patterns
        const cjkPattern = /[\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/g;
        const westernWordPattern = /[a-zA-Z]+/g;

        // Count CJK characters (each ~0.5 words semantically)
        const cjkChars = (text.match(cjkPattern) || []).length;
        const cjkWords = Math.ceil(cjkChars / 2);

        // Count embedded western words
        const westernWords = (text.match(westernWordPattern) || []).length;

        return cjkWords + westernWords;
    }

    /**
     * Counts sentences using both western (. ! ?) and CJK (。！？) punctuation.
     *
     * Returns at least 1 if the text is non-empty.
     *
     * @param text — Trimmed source text
     * @param languageCode — Lowercase ISO language code (currently unused but reserved)
     * @returns Number of detected sentences
     */
    private countSentences(text: string, languageCode: string): number {
        if (!text.trim()) return 0;

        // Combined sentence-ending punctuation (western + CJK)
        const sentenceEnders = /[.!?。！？]+/g;
        const matches = text.match(sentenceEnders) || [];

        // At least 1 sentence if there's text
        return matches.length || (text.trim().length > 0 ? 1 : 0);
    }

    /** Format large numbers with k/M suffix */
    private formatNumber(n: number): string {
        if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
        if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
        return n.toString();
    }
}
