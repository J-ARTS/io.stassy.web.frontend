// ============================================================================
// INSIGHTS MODELS — Types and utilities for translation insights/annotations
// ============================================================================
// Data structures for the async insights system that runs after translation.
// Includes: scoring, issue detection, explanations, suggestions, text markers.

// ── Insights Types ──────────────────────────────────────────────────────────

/** Single issue detected during translation analysis. */
export interface InsightIssue {
    type: string;
    severity: 'error' | 'warning' | 'info';
    message: string;
    suggestion?: string;
    source?: 'playbook-tone' | 'playbook-rule' | 'playbook-vocab' | 'playbook-example' | 'decision' | 'mode' | 'general';
}

/** Translation explanation — why key decisions were made (in playbook identity language). */
export interface InsightsExplanation {
    readonly summary: string;
    readonly segments: readonly {
        readonly source: string;
        readonly translation: string;
        readonly backTranslation: string;
        readonly reasoning: string;
        readonly confidence: 'high' | 'medium' | 'low';
        readonly meaningShift: boolean;
        readonly sourceTag: string;
    }[];
}

/** Improvement suggestions at sentence and word level. */
export interface InsightsSuggestions {
    sentences: { original: string; suggested: string; reason: string; dimension: string }[];
    words: { original: string; suggested: string; context: string; reason: string; dimension: string }[];
}

/** Full insights result — returned when polling status is 'ready'. */
export interface InsightsResult {
    overallScore: number;
    checkScores: {
        playbookAccuracy: number;
        grammar: number;
        contentFit: number;
        culturalFit: number;
    };
    issues: InsightIssue[];
    passedChecks: string[];
    failedChecks: string[];
    explanation?: InsightsExplanation;
    suggestions?: InsightsSuggestions;
}

/** Polling response from GET /translate/:id/insights. */
export interface InsightsPollingResponse {
    status: 'pending' | 'ready' | 'error' | 'not_found' | 'skipped';
    insights?: InsightsResult;
    error?: string;
}

// ── Text Markers ────────────────────────────────────────────────────────────

/** A text marker for highlighting a span in the translated text. */
export interface TextMarker {
    /** Start index in the translatedText string. */
    start: number;
    /** End index in the translatedText string. */
    end: number;
    /** Type of annotation. */
    type: 'explanation' | 'issue' | 'suggestion';
    /** Severity (only for issues). */
    severity?: 'error' | 'warning' | 'info';
    /** Hover tooltip text (short). */
    tooltip: string;
    /** Source attribution (playbook-tone, playbook-rule, etc.). */
    sourceTag?: string;

    // ── Popup Detail Fields (populated from insights) ──────────────

    /** Original source segment this marker corresponds to. */
    sourceSegment?: string;
    /** Back-translation for meaning verification. */
    backTranslation?: string;
    /** Full reasoning for the translation decision. */
    reasoning?: string;
    /** Confidence level of this translation segment. */
    confidence?: 'high' | 'medium' | 'low';
    /** Whether a meaning shift was detected vs. the source. */
    meaningShift?: boolean;
    /** Suggested replacement text (for suggestion markers). */
    suggestedReplacement?: string;
    /** Reason for the suggestion. */
    suggestionReason?: string;
    /** Suggestion dimension (e.g. 'grammar', 'tone'). */
    suggestionDimension?: string;
    /** Issue message (for issue markers). */
    issueMessage?: string;
    /** Issue fix suggestion (for issue markers). */
    issueSuggestion?: string;
}

/**
 * Generate text markers from insights result by matching segments/issues/suggestions
 * against the translated text. Returns markers sorted by start position.
 */
export function generateTextMarkers(text: string, insights: InsightsResult | null): TextMarker[] {
    if (!insights || !text) return [];
    const markers: TextMarker[] = [];

    // M6: Track search offset to avoid overlapping markers when the same substring
    // appears multiple times — each match resumes from after the previous one.

    // Explanation segments → explanation markers (with full detail for popup)
    if (insights.explanation?.segments) {
        let searchOffset = 0;
        for (const seg of insights.explanation.segments) {
            if (!seg.translation) continue;
            const idx = text.indexOf(seg.translation, searchOffset);
            if (idx >= 0 && idx + seg.translation.length <= text.length) {
                markers.push({
                    start: idx,
                    end: idx + seg.translation.length,
                    type: 'explanation',
                    tooltip: seg.reasoning,
                    sourceTag: seg.sourceTag,
                    // Popup detail fields
                    sourceSegment: seg.source,
                    backTranslation: seg.backTranslation,
                    reasoning: seg.reasoning,
                    confidence: seg.confidence,
                    meaningShift: seg.meaningShift,
                });
                searchOffset = idx + seg.translation.length;
            }
        }
    }

    // Suggestion sentences → suggestion markers (with replacement for popup)
    if (insights.suggestions?.sentences) {
        let searchOffset = 0;
        for (const sent of insights.suggestions.sentences) {
            if (!sent.original) continue;
            const idx = text.indexOf(sent.original, searchOffset);
            if (idx >= 0 && idx + sent.original.length <= text.length) {
                markers.push({
                    start: idx,
                    end: idx + sent.original.length,
                    type: 'suggestion',
                    tooltip: `${sent.reason} → "${sent.suggested}"`,
                    suggestedReplacement: sent.suggested,
                    suggestionReason: sent.reason,
                    suggestionDimension: sent.dimension,
                });
                searchOffset = idx + sent.original.length;
            }
        }
    }

    // Suggestion words → suggestion markers (with replacement for popup)
    if (insights.suggestions?.words) {
        let searchOffset = 0;
        for (const word of insights.suggestions.words) {
            if (!word.original) continue;
            const idx = text.indexOf(word.original, searchOffset);
            if (idx >= 0 && idx + word.original.length <= text.length) {
                markers.push({
                    start: idx,
                    end: idx + word.original.length,
                    type: 'suggestion',
                    tooltip: `${word.reason} → "${word.suggested}"`,
                    suggestedReplacement: word.suggested,
                    suggestionReason: word.reason,
                    suggestionDimension: word.dimension,
                });
                searchOffset = idx + word.original.length;
            }
        }
    }

    markers.sort((a, b) => a.start - b.start);
    return markers;
}
