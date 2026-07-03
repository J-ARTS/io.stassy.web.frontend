/**
 * LLM Response Parser — JSON extraction, cleaning, and schema validation
 *
 * Implements a 4-stage defense pipeline that turns unreliable LLM output
 * into strongly-typed, sanitized data structures:
 *
 *   Stage 1 — JSON-Mode at API level (response_format: json_object)
 *   Stage 2 — Intelligent output cleaning (markdown fences, trailing text,
 *             truncated JSON repair via `repairTruncatedJson`)
 *   Stage 3 — Schema validation with defaults (maxItems, sanitizeString,
 *             validateEnum) for every response type (3a–3k)
 *   Stage 4 — Fallback escalation (LlmParsingError → caller falls back
 *             to static data defined in llm-playbook.service)
 *
 * Every exported `validate*()` function corresponds to one LLM prompt type:
 *   - validateStep2Response        → P2 (Voice DNA suggestions)
 *   - validateStep3Response        → P3 (Vocabulary suggestions)
 *   - validateApproachRecommendation → P1 (Approach recommendation)
 *   - validateTraitEnrichment      → P4 (Trait enrichment)
 *   - validateGuidelineEnrichment  → P5 (Guideline enrichment)
 *   - validateWordThemeEnrichment  → P6 (Word theme enrichment)
 *   - validateForbiddenReasonEnrichment → P7 (Forbidden reason)
 *   - validatePhraseExampleEnrichment   → P8 (Phrase/example pairs)
 *   - validatePronounPolicyEnrichment   → P9 (Pronoun policy)
 *   - validateCustomTypeAnalysis        → P10 (Custom type analysis)
 *   - validateEditReviewResponse        → P11 (Edit review cascade)
 *   - validateVocabularyReviewResponse  → P12 (Vocabulary review cascade)
 *
 * Security: All string values pass through `sanitizeString()` which strips
 * HTML tags, control characters, and invisible Unicode — see ref S5.
 */

import {
    LlmParsingError,
    ApproachRecommendation,
    TraitEnrichment,
    GuidelineEnrichment,
    WordThemeEnrichment,
    ForbiddenReasonEnrichment,
    PhraseExampleEnrichment,
    PronounPolicyEnrichment,
    CustomTypeAnalysis,
    EditReviewResponse,
    TraitReviewItem,
    GuidelineReviewItem,
    VoiceCharacteristicReviewItem,
    NewTraitSuggestion,
    NewGuidelineSuggestion,
    NewVoiceCharacteristicSuggestion,
    VocabularyReviewResponse,
    RecommendedPhraseReviewItem,
    ForbiddenTermReviewItem,
    DoNotTranslateReviewItem,
} from './llm.models';
import { Step2Suggestions, Step3Suggestions } from '../playbook.models';
// ============================================================================
// Stage 2: Extract JSON from LLM response (cleaning)
// ============================================================================

/**
 * Extracts JSON from an LLM response, regardless of how dirty it is.
 *
 * Cleaning pipeline:
 *   1. Trim + BOM removal
 *   2. Strip Markdown code fences (```json ... ```)
 *   3. Isolate outermost JSON object ({ ... })
 *   4. Fix trailing commas and control characters
 *   5. Parse — on failure, fix unescaped newlines in string values
 *   6. Last resort: repair truncated JSON (token limit hit)
 *
 * @param raw — The raw LLM response text (may include prose, fences, etc.)
 * @returns The parsed JSON value (typically an object)
 * @throws LlmParsingError if JSON cannot be extracted after all repair attempts
 */
export function extractJsonFromLlmResponse(raw: string): unknown {
    // 1. Trim + BOM removal
    let cleaned = raw.trim().replace(/^\uFEFF/, '');

    if (!cleaned) {
        throw new LlmParsingError('Empty LLM response', raw, cleaned);
    }

    // 2. Remove Markdown code fences: ```json ... ``` or ``` ... ```
    const fenceMatch = cleaned.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/);
    if (fenceMatch) {
        cleaned = fenceMatch[1].trim();
    }

    // 3. Strip leading/trailing non-JSON text
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
        cleaned = cleaned.substring(firstBrace, lastBrace + 1);
    } else {
        throw new LlmParsingError('No JSON object found in response', raw, cleaned);
    }

    // 4. Fix common LLM JSON errors
    //    a) Trailing commas in arrays/objects
    cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');
    //    b) Control characters (keep newlines and tabs for valid JSON whitespace)
    cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

    // 5. Try parsing
    try {
        return JSON.parse(cleaned);
    } catch {
        // 5b. Fix unescaped newlines/tabs inside JSON string values
        //     e.g. {"key": "line1\nline2"} where \n is a raw byte, not escaped
        cleaned = cleaned.replace(
            /"(?:[^"\\]|\\.)*"/g,
            match => match
                .replace(/\n/g, '\\n')
                .replace(/\r/g, '\\r')
                .replace(/\t/g, '\\t')
        );
        // Fix trailing commas again (previous step may have shifted positions)
        cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');
        try {
            return JSON.parse(cleaned);
        } catch {
            // 6. Last resort: repair truncated JSON (token limit hit)
            const repaired = repairTruncatedJson(cleaned);
            try {
                return JSON.parse(repaired);
            } catch {
                throw new LlmParsingError(
                    'Failed to parse LLM response as JSON after cleaning',
                    raw,
                    cleaned
                );
            }
        }
    }
}

/**
 * Attempts to repair truncated JSON by closing open brackets, braces, and strings.
 *
 * When the LLM hits its max_completion_tokens limit, the JSON is cut off mid-stream.
 * This function counts unmatched quotes, brackets, and braces and appends the
 * missing closing characters so `JSON.parse()` can succeed.
 *
 * @param json — The truncated JSON string
 * @returns A repaired JSON string with balanced delimiters
 */
function repairTruncatedJson(json: string): string {
    let repaired = json;

    // Close open strings
    const quoteCount = (repaired.match(/(?<!\\)"/g) || []).length;
    if (quoteCount % 2 !== 0) {
        repaired += '"';
    }

    // Remove trailing comma after the fix
    repaired = repaired.replace(/,\s*$/, '');

    // Close open brackets and braces
    const openBrackets = (repaired.match(/\[/g) || []).length;
    const closeBrackets = (repaired.match(/]/g) || []).length;
    const openBraces = (repaired.match(/{/g) || []).length;
    const closeBraces = (repaired.match(/}/g) || []).length;

    for (let i = 0; i < openBrackets - closeBrackets; i++) repaired += ']';
    for (let i = 0; i < openBraces - closeBraces; i++) repaired += '}';

    return repaired;
}

// ============================================================================
// Stage 3: Schema validation with defaults
// ============================================================================

/**
 * Validates and normalizes a Step2Suggestions response from the LLM (P2).
 *
 * Fills missing fields with defaults, caps array lengths, and sanitizes all
 * string values. Returns an empty object (not null) when `raw` is invalid,
 * so callers can safely merge with existing form data.
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated Step2Suggestions with voiceStatement, voiceCharacteristics,
 *          suggestedTraits, and guidelines
 */
export function validateStep2Response(raw: unknown): Step2Suggestions {
    if (!raw || typeof raw !== 'object') return {};
    const obj = raw as Record<string, unknown>;

    return {
        voiceStatement: sanitizeString(obj['voiceStatement'], 500) || undefined,

        voiceCharacteristics: validateArray(
            obj['voiceCharacteristics'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    statement: sanitizeString(i?.['statement'], 200) || 'We sound professional',
                };
            },
            5
        ),

        suggestedTraits: validateArray(
            obj['suggestedTraits'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    name: sanitizeString(i?.['name'], 50) || 'Unknown',
                    description: sanitizeString(i?.['description'], 300) || '',
                    intensity: validateEnum(i?.['intensity'], ['subtle', 'moderate', 'strong'] as const, 'moderate'),
                    examplePhrases: validateStringArray(i?.['examplePhrases'], 5, 100),
                    reason: sanitizeString(i?.['reason'], 200) || undefined,
                };
            },
            5
        ),

        guidelines: validateArray(
            obj['guidelines'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    category: sanitizeString(i?.['category'], 50) || 'General',
                    guideline: sanitizeString(i?.['guideline'], 500) || '',
                    priority: validateEnum(i?.['priority'], ['must', 'should', 'nice-to-have'] as const, 'should'),
                    reason: sanitizeString(i?.['reason'], 200) || undefined,
                };
            },
            10
        ),
    };
}

/**
 * Validates and normalizes a Step3Suggestions response from the LLM (P3).
 *
 * Handles all vocabulary sub-sections: wordsToUse, wordsToAvoid,
 * keepInOriginal, keyPhrases, and translationExamples.
 * Empty terms/sources are filtered out after validation.
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated Step3Suggestions with capped arrays and sanitized strings
 */
export function validateStep3Response(raw: unknown): Step3Suggestions {
    if (!raw || typeof raw !== 'object') return {};
    const obj = raw as Record<string, unknown>;

    return {
        wordsToUse: validateArray(
            obj['wordsToUse'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    category: sanitizeString(i?.['category'], 50) || 'General',
                    terms: validateStringArray(i?.['terms'], 8, 40),
                    reason: sanitizeString(i?.['reason'], 200) || undefined,
                };
            },
            4
        ),

        wordsToAvoid: validateArray(
            obj['wordsToAvoid'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    term: sanitizeString(i?.['term'], 40) || '',
                    reason: sanitizeString(i?.['reason'], 200) || 'Not recommended',
                };
            },
            15
        ).filter(w => w.term.length > 0),

        keepInOriginal: validateStringArray(obj['keepInOriginal'], 8, 60),

        keyPhrases: validateArray(
            obj['keyPhrases'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    category: sanitizeString(i?.['category'], 50) || 'General',
                    pairs: validateArray(
                        i?.['pairs'],
                        (p: unknown) => {
                            const pair = p as Record<string, unknown>;
                            return {
                                source: sanitizeString(pair?.['source'], 200) || '',
                                translated: sanitizeString(pair?.['translated'], 200) || '',
                            };
                        },
                        5
                    ).filter(p => p.source.length > 0),
                };
            },
            3
        ),

        translationExamples: validateArray(
            obj['translationExamples'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    category: sanitizeString(i?.['category'], 50) || 'General',
                    examples: validateArray(
                        i?.['examples'],
                        (e: unknown) => {
                            const ex = e as Record<string, unknown>;
                            return {
                                source: sanitizeString(ex?.['source'], 300) || '',
                                translated: sanitizeString(ex?.['translated'], 300) || '',
                                note: sanitizeString(ex?.['note'], 300) || '',
                            };
                        },
                        3
                    ).filter(e => e.source.length > 0),
                };
            },
            2
        ),

    };
}

// ============================================================================
// Stage 3c: Approach Recommendation validation
// ============================================================================

/** Allowed translation approach identifiers, ordered from most literal to most creative. */
const VALID_APPROACHES = ['strict', 'faithful', 'balanced', 'native', 'transcreation'] as const;

/** Fallback reason text for each approach when the LLM does not provide one. */
const DEFAULT_APPROACH_REASONS: Record<string, string> = {
    strict: 'Accuracy is critical for this content type',
    faithful: 'Close translation preserves technical precision',
    balanced: 'Good balance of accuracy and natural expression',
    native: 'Natural expression maximizes audience engagement',
    transcreation: 'Creative adaptation delivers maximum impact',
};

/**
 * Validates an approach recommendation response from the LLM (P1).
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated ApproachRecommendation with `recommended` and `reason`
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validateApproachRecommendation(raw: unknown): ApproachRecommendation {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid approach recommendation response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;

    const recommended = validateEnum(obj['recommended'], VALID_APPROACHES, 'balanced');
    const reason = sanitizeString(obj['reason'], 120) || DEFAULT_APPROACH_REASONS[recommended] || DEFAULT_APPROACH_REASONS['balanced'];

    return { recommended, reason };
}

// ============================================================================
// Stage 3d: Trait Enrichment validation
// ============================================================================

/**
 * Validates a trait enrichment response from the LLM (P4).
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated TraitEnrichment with description, intensity, and examplePhrases
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validateTraitEnrichment(raw: unknown): TraitEnrichment {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid trait enrichment response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;

    return {
        description: sanitizeString(obj['description'], 300) || '',
        intensity: validateEnum(
            obj['intensity'],
            ['subtle', 'moderate', 'strong'] as const,
            'moderate'
        ),
        examplePhrases: validateStringArray(obj['examplePhrases'], 3, 100),
    };
}

// ============================================================================
// Stage 3e: Guideline Enrichment validation
// ============================================================================

/**
 * Validates a guideline enrichment response from the LLM (P5).
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated GuidelineEnrichment with guideline text and priority
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validateGuidelineEnrichment(raw: unknown): GuidelineEnrichment {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid guideline enrichment response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;

    return {
        guideline: sanitizeString(obj['guideline'], 500) || '',
        priority: validateEnum(
            obj['priority'],
            ['must', 'should', 'nice-to-have'] as const,
            'should'
        ),
    };
}

// ============================================================================
// Stage 3f: Word Theme Enrichment validation
// ============================================================================

/**
 * Validates a word theme enrichment response — "Words to Use" (P6).
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated WordThemeEnrichment containing an array of terms
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validateWordThemeEnrichment(raw: unknown): WordThemeEnrichment {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid word theme enrichment response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;

    return {
        terms: validateStringArray(obj['terms'], 8, 40),
    };
}

// ============================================================================
// Stage 3g: Forbidden Reason Enrichment validation
// ============================================================================

/**
 * Validates a forbidden reason enrichment response — "Words to Avoid" (P7).
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated ForbiddenReasonEnrichment with a reason string
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validateForbiddenReasonEnrichment(raw: unknown): ForbiddenReasonEnrichment {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid forbidden reason enrichment response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;

    return {
        reason: sanitizeString(obj['reason'], 200) || '',
    };
}

// ============================================================================
// Stage 3h: Phrase/Example Enrichment validation
// ============================================================================

/**
 * Validates a phrase/example enrichment response — Key Phrases or
 * Translation Examples (P8).
 *
 * Filters out entries with empty `source` fields after sanitization.
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated PhraseExampleEnrichment with source/translated/note triples
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validatePhraseExampleEnrichment(raw: unknown): PhraseExampleEnrichment {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid phrase example enrichment response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;

    return {
        examples: validateArray(
            obj['examples'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    source: sanitizeString(i?.['source'], 300) || '',
                    translated: sanitizeString(i?.['translated'], 300) || '',
                    note: sanitizeString(i?.['note'], 300) || undefined,
                };
            },
            3
        ).filter(e => e.source.length > 0),
    };
}

// ============================================================================
// Stage 3i: Pronoun Policy Enrichment validation
// ============================================================================

/**
 * Validates a pronoun policy enrichment response (P9).
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated PronounPolicyEnrichment with formality, genderApproach, and notes
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validatePronounPolicyEnrichment(raw: unknown): PronounPolicyEnrichment {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid pronoun policy enrichment response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;

    return {
        formality: validateEnum(
            obj['formality'],
            ['formal', 'informal'] as const,
            'informal'
        ),
        genderApproach: validateEnum(
            obj['genderApproach'],
            ['neutral', 'masculine-default', 'inclusive'] as const,
            'neutral'
        ),
        notes: sanitizeString(obj['notes'], 200) || '',
    };
}

// ============================================================================
// Utility functions (exported for testing)
// ============================================================================

/**
 * Sanitizes a string value from LLM output (ref S5).
 *
 * Pipeline: trim -> decode HTML entities -> strip HTML tags -> remove control
 * characters -> remove zero-width/invisible Unicode -> cap to maxLength.
 *
 * @param value — The raw value (non-strings return empty string)
 * @param maxLength — Maximum allowed character count
 * @returns A cleaned, truncated string safe for DOM rendering
 */
export function sanitizeString(value: unknown, maxLength: number): string {
    if (typeof value !== 'string') return '';
    let s = value.trim();
    // S5: Decode HTML entities that could bypass tag removal
    s = s.replace(/&#(?:60|x3[cC]);/g, '<');
    s = s.replace(/&#(?:62|x3[eE]);/g, '>');
    s = s.replace(/&lt;/gi, '<');
    s = s.replace(/&gt;/gi, '>');
    // Remove all HTML tags (after entity decoding)
    s = s.replace(/<[^>]*>/g, '');
    // Remove control chars
    s = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    // S5: Remove zero-width and invisible Unicode characters
    s = s.replace(/[\u200B-\u200F\u2028-\u202F\u2060-\u2064\uFEFF]/g, '');
    return s.substring(0, maxLength);
}

/**
 * Validates that a value is one of the allowed enum strings.
 *
 * @param value — The raw value to check
 * @param allowed — Readonly tuple of allowed string literals
 * @param fallback — Default to return when `value` is not in `allowed`
 * @returns The validated enum value, or `fallback`
 */
export function validateEnum<T extends string>(
    value: unknown,
    allowed: readonly T[],
    fallback: T
): T {
    if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
        return value as T;
    }
    return fallback;
}

/**
 * Validates an array with a max-items cap and per-item transformation.
 *
 * Non-array inputs return an empty array (no error thrown).
 *
 * @param value — The raw value (expected to be an array)
 * @param transform — Mapping function applied to each raw item
 * @param maxItems — Maximum number of items to keep (excess is truncated)
 * @returns An array of transformed items, capped at `maxItems`
 */
export function validateArray<T>(
    value: unknown,
    transform: (item: unknown) => T,
    maxItems: number
): T[] {
    if (!Array.isArray(value)) return [];
    return value.slice(0, maxItems).map(transform);
}

/**
 * Validates a string array: filters non-strings, trims, caps count and length.
 *
 * Each surviving item is run through `sanitizeString()` for HTML/control-char removal.
 *
 * @param value — The raw value (expected to be an array of strings)
 * @param maxItems — Maximum number of items to keep
 * @param maxLength — Maximum character length per item
 * @returns A sanitized array of non-empty strings
 */
export function validateStringArray(
    value: unknown,
    maxItems: number,
    maxLength: number
): string[] {
    if (!Array.isArray(value)) return [];
    return value
        .filter(v => typeof v === 'string' && v.trim().length > 0)
        .slice(0, maxItems)
        .map(v => sanitizeString(v, maxLength));
}

// ============================================================================
// Stage 3j: Custom Content Type Analysis validation
// ============================================================================

/** Built-in content type domains used as few-shot exemplar sources for custom types. */
const VALID_DOMAINS = ['marketing', 'support', 'manual', 'legal', 'app-ui', 'display-hmi'] as const;

/**
 * Validates a custom content type analysis response from the LLM (P10).
 *
 * Produces the full `CustomTypeAnalysis` shape used by the prompt registry
 * to adapt terminology, dimension examples, and anti-patterns for non-standard
 * content types (e.g. "Medical Device Labeling").
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated CustomTypeAnalysis with all fields sanitized and defaulted
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validateCustomTypeAnalysis(raw: unknown): CustomTypeAnalysis {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid custom type analysis response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;
    const dims = (obj['dimensionExamples'] && typeof obj['dimensionExamples'] === 'object'
        ? obj['dimensionExamples'] : {}) as Record<string, unknown>;

    return {
        entityLabel: sanitizeString(obj['entityLabel'], 50) || 'Organization',
        manifestoLabel: sanitizeString(obj['manifestoLabel'], 50) || 'Purpose Statement',
        traitsLabel: sanitizeString(obj['traitsLabel'], 50) || 'Key traits',
        voiceContext: sanitizeString(obj['voiceContext'], 50) || 'content voice',
        roleDescription: sanitizeString(obj['roleDescription'], 80) || 'translation voice consultant',
        recommendedFewShotDomain: validateEnum(obj['recommendedFewShotDomain'], VALID_DOMAINS, 'marketing'),
        antiPatterns: validateStringArray(obj['antiPatterns'], 5, 200),
        dimensionExamples: {
            emotionalWarmth: sanitizeString(dims['emotionalWarmth'], 150) || 'Sympathetic, Nurturing, Welcoming',
            authority: sanitizeString(dims['authority'], 150) || 'Confident, Trustworthy, Precise',
            energy: sanitizeString(dims['energy'], 150) || 'Energetic, Calm, Steady',
            approachability: sanitizeString(dims['approachability'], 150) || 'Conversational, Professional, Casual',
            purpose: sanitizeString(dims['purpose'], 150) || 'Solution-Oriented, Empowering, Educational',
        },
        vocabCategoryHints: validateStringArray(obj['vocabCategoryHints'], 4, 50),
        audienceNotes: sanitizeString(obj['audienceNotes'], 300) || '',
        structuralGuidance: validateStructuralGuidance(obj['structuralGuidance']),
    };
}

/**
 * Validates and sanitizes the `structuralGuidance` array from CustomTypeAnalysis.
 *
 * Each item is a name/description pair representing a structural rule specific
 * to the custom content type (e.g. "Section Headers — Use title case").
 * Caps at 10 items; filters out entries with empty names.
 *
 * @param value — The raw `structuralGuidance` field from the LLM response
 * @returns An array of validated guidance items, or undefined if empty/invalid
 */
function validateStructuralGuidance(value: unknown): { name: string; description: string }[] | undefined {
    if (!Array.isArray(value) || value.length === 0) return undefined;
    const validated = value
        .filter((item: unknown) => item && typeof item === 'object')
        .slice(0, 10)
        .map((item: unknown) => {
            const obj = item as Record<string, unknown>;
            return {
                name: sanitizeString(obj['name'], 100) || '',
                description: sanitizeString(obj['description'], 300) || '',
            };
        })
        .filter(item => item.name.length > 0);
    return validated.length > 0 ? validated : undefined;
}

// ============================================================================
// Stage 3k: Edit Review Response validation
// ============================================================================

/** Allowed review actions for edit-cascade items (traits, guidelines, voice characteristics). */
const VALID_REVIEW_ACTIONS = ['keep', 'update', 'remove'] as const;

/**
 * Validates and normalizes an EditReviewResponse from the LLM (P11).
 *
 * This is the most complex validator — it handles the full edit-cascade
 * response covering voice statement, voice characteristics, traits, and
 * guidelines. Each existing item has a keep/update/remove action; new
 * suggestions are validated separately.
 *
 * Items with empty identifying fields (existingStatement, existingName,
 * existingCategory) are filtered out after validation.
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated EditReviewResponse with all review arrays and new suggestions
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validateEditReviewResponse(raw: unknown): EditReviewResponse {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid edit review response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;

    // Voice statement review (optional — single object, not array)
    let voiceStatementReview: EditReviewResponse['voiceStatementReview'] = undefined;
    if (obj['voiceStatementReview'] && typeof obj['voiceStatementReview'] === 'object') {
        const vs = obj['voiceStatementReview'] as Record<string, unknown>;
        const action = validateEnum(vs['action'], ['keep', 'update'] as const, 'keep');
        voiceStatementReview = {
            action,
            reason: sanitizeString(vs['reason'], 300) || '',
        };
        if (action === 'update' && vs['suggestedStatement']) {
            voiceStatementReview.suggestedStatement = sanitizeString(vs['suggestedStatement'], 2000) || undefined;
        }
    }

    return {
        voiceStatementReview,
        voiceCharacteristicReview: validateArray(
            obj['voiceCharacteristicReview'],
            (item: unknown): VoiceCharacteristicReviewItem => {
                const i = item as Record<string, unknown>;
                const action = validateEnum(i?.['action'], VALID_REVIEW_ACTIONS, 'keep');
                const result: VoiceCharacteristicReviewItem = {
                    action,
                    existingStatement: sanitizeString(i?.['existingStatement'], 300) || '',
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
                if (action === 'update' && i?.['updated'] && typeof i['updated'] === 'object') {
                    const u = i['updated'] as Record<string, unknown>;
                    result.updated = {
                        statement: sanitizeString(u['statement'], 300) || '',
                    };
                }
                return result;
            },
            10
        ).filter(r => r.existingStatement.length > 0),

        newVoiceCharacteristics: validateArray(
            obj['newVoiceCharacteristics'],
            (item: unknown): NewVoiceCharacteristicSuggestion => {
                const i = item as Record<string, unknown>;
                return {
                    statement: sanitizeString(i?.['statement'], 300) || '',
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
            },
            5
        ).filter(r => r.statement.length > 0),

        traitReview: validateArray(
            obj['traitReview'],
            (item: unknown): TraitReviewItem => {
                const i = item as Record<string, unknown>;
                const action = validateEnum(i?.['action'], VALID_REVIEW_ACTIONS, 'keep');
                const result: TraitReviewItem = {
                    action,
                    existingName: sanitizeString(i?.['existingName'], 100) || '',
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
                if (action === 'update' && i?.['updated'] && typeof i['updated'] === 'object') {
                    const u = i['updated'] as Record<string, unknown>;
                    result.updated = {
                        name: sanitizeString(u['name'], 100) || '',
                        description: sanitizeString(u['description'], 300) || '',
                        intensity: validateEnum(u['intensity'], ['subtle', 'moderate', 'strong'] as const, 'moderate'),
                        examplePhrases: validateStringArray(u['examplePhrases'], 3, 100),
                    };
                }
                return result;
            },
            10
        ).filter(r => r.existingName.length > 0),

        newTraits: validateArray(
            obj['newTraits'],
            (item: unknown): NewTraitSuggestion => {
                const i = item as Record<string, unknown>;
                return {
                    name: sanitizeString(i?.['name'], 100) || 'Unknown',
                    description: sanitizeString(i?.['description'], 300) || '',
                    intensity: validateEnum(i?.['intensity'], ['subtle', 'moderate', 'strong'] as const, 'moderate'),
                    examplePhrases: validateStringArray(i?.['examplePhrases'], 3, 100),
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
            },
            5
        ),

        guidelineReview: validateArray(
            obj['guidelineReview'],
            (item: unknown): GuidelineReviewItem => {
                const i = item as Record<string, unknown>;
                const action = validateEnum(i?.['action'], VALID_REVIEW_ACTIONS, 'keep');
                const result: GuidelineReviewItem = {
                    action,
                    existingCategory: sanitizeString(i?.['existingCategory'], 100) || '',
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
                if (action === 'update' && i?.['updated'] && typeof i['updated'] === 'object') {
                    const u = i['updated'] as Record<string, unknown>;
                    result.updated = {
                        category: sanitizeString(u['category'], 100) || '',
                        guideline: sanitizeString(u['guideline'], 500) || '',
                        priority: validateEnum(u['priority'], ['must', 'should', 'nice-to-have'] as const, 'should'),
                    };
                }
                return result;
            },
            15
        ).filter(r => r.existingCategory.length > 0),

        newGuidelines: validateArray(
            obj['newGuidelines'],
            (item: unknown): NewGuidelineSuggestion => {
                const i = item as Record<string, unknown>;
                return {
                    category: sanitizeString(i?.['category'], 100) || 'General',
                    guideline: sanitizeString(i?.['guideline'], 500) || '',
                    priority: validateEnum(i?.['priority'], ['must', 'should', 'nice-to-have'] as const, 'should'),
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
            },
            10
        ),
    };
}

// ============================================================================
// Stage 3e: Vocabulary Review validation (Edit Cascade — Vocabulary)
// ============================================================================

/** Allowed review actions for Do-Not-Translate items (keep or remove only — no update). */
const VALID_DNT_REVIEW_ACTIONS = ['keep', 'remove'] as const;

/**
 * Validates and normalizes a VocabularyReviewResponse from the LLM (P12).
 *
 * Handles the vocabulary edit-cascade: reviews of existing recommended phrases,
 * forbidden terms, and do-not-translate terms, plus new suggestions for each.
 * Items with empty identifying fields are filtered out.
 *
 * @param raw — The parsed JSON from `extractJsonFromLlmResponse`
 * @returns A validated VocabularyReviewResponse with all review/suggestion arrays
 * @throws LlmParsingError if `raw` is not a valid object
 */
export function validateVocabularyReviewResponse(raw: unknown): VocabularyReviewResponse {
    if (!raw || typeof raw !== 'object') {
        throw new LlmParsingError('Invalid vocabulary review response', JSON.stringify(raw), '');
    }
    const obj = raw as Record<string, unknown>;

    return {
        recommendedPhraseReview: validateArray(
            obj['recommendedPhraseReview'],
            (item: unknown): RecommendedPhraseReviewItem => {
                const i = item as Record<string, unknown>;
                const action = validateEnum(i?.['action'], VALID_REVIEW_ACTIONS, 'keep');
                const result: RecommendedPhraseReviewItem = {
                    existingCategory: sanitizeString(i?.['existingCategory'], 100) || '',
                    action,
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
                if (action === 'update') {
                    result.updatedTerms = validateStringArray(i?.['updatedTerms'], 8, 40);
                }
                return result;
            },
            10
        ).filter(r => r.existingCategory.length > 0),

        newRecommendedPhrases: validateArray(
            obj['newRecommendedPhrases'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    category: sanitizeString(i?.['category'], 50) || 'General',
                    terms: validateStringArray(i?.['terms'], 8, 40),
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
            },
            4
        ).filter(r => r.terms.length > 0),

        forbiddenTermReview: validateArray(
            obj['forbiddenTermReview'],
            (item: unknown): ForbiddenTermReviewItem => {
                const i = item as Record<string, unknown>;
                const action = validateEnum(i?.['action'], VALID_REVIEW_ACTIONS, 'keep');
                const result: ForbiddenTermReviewItem = {
                    existingTerm: sanitizeString(i?.['existingTerm'], 100) || '',
                    action,
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
                if (action === 'update') {
                    result.updatedTerm = sanitizeString(i?.['updatedTerm'], 100) || undefined;
                    result.updatedReason = sanitizeString(i?.['updatedReason'], 300) || undefined;
                }
                return result;
            },
            15
        ).filter(r => r.existingTerm.length > 0),

        newForbiddenTerms: validateArray(
            obj['newForbiddenTerms'],
            (item: unknown) => {
                const i = item as Record<string, unknown>;
                return {
                    term: sanitizeString(i?.['term'], 100) || '',
                    reason: sanitizeString(i?.['reason'], 300) || 'Not recommended',
                };
            },
            5
        ).filter(r => r.term.length > 0),

        doNotTranslateReview: validateArray(
            obj['doNotTranslateReview'],
            (item: unknown): DoNotTranslateReviewItem => {
                const i = item as Record<string, unknown>;
                return {
                    existingTerm: sanitizeString(i?.['existingTerm'], 100) || '',
                    action: validateEnum(i?.['action'], VALID_DNT_REVIEW_ACTIONS, 'keep'),
                    reason: sanitizeString(i?.['reason'], 300) || '',
                };
            },
            8
        ).filter(r => r.existingTerm.length > 0),

        newDoNotTranslate: validateStringArray(obj['newDoNotTranslate'], 5, 60),
    };
}
