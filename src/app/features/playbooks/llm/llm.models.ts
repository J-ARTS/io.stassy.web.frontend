/**
 * LLM Integration — Core Interfaces
 *
 * Defines types for the OpenAI-compatible Chat Completions API.
 * Provider: Mistral AI (https://api.mistral.ai/v1)
 * Default Model: mistral-large-latest
 */

// ============================================================================
// Configuration
// ============================================================================

export interface LlmConfig {
    /** Base URL for the LLM API (e.g., https://api.mistral.ai/v1) */
    apiUrl: string;
    /** API key for authentication */
    apiKey: string;
    /** Model identifier */
    model: string;
    /** Whether LLM features are enabled */
    enabled: boolean;
}

// ============================================================================
// Request / Response — OpenAI Chat Completions compatible
// ============================================================================

/** A single message in a chat conversation (system prompt, user input, or assistant response) */
export interface LlmChatMessage {
    /** Message author — 'system' for instructions, 'user' for prompts, 'assistant' for completions */
    role: 'system' | 'user' | 'assistant';
    /** The message text content */
    content: string;
}

/** Chat Completions API request payload (OpenAI-compatible format) */
export interface LlmChatRequest {
    /** Model identifier (e.g., 'mistral-large-latest') */
    model: string;
    /** Conversation messages in chronological order */
    messages: LlmChatMessage[];
    /** Sampling temperature (0 = deterministic, 1.5 = creative) */
    temperature?: number;
    /** Maximum tokens in the completion response */
    max_completion_tokens?: number;
    /** Nucleus sampling parameter (alternative to temperature) */
    top_p?: number;
    /** Response format constraint — 'json_object' forces valid JSON output */
    response_format?: { type: 'text' | 'json_object' };
    /** Streaming is disabled — all responses are returned as complete messages */
    stream?: false;
}

/** Chat Completions API response (OpenAI-compatible format) */
export interface LlmChatResponse {
    /** Unique response identifier */
    id: string;
    /** Response object type (always 'chat.completion') */
    object: string;
    /** Unix timestamp of response creation */
    created: number;
    /** Model that generated the response */
    model: string;
    /** Completion choices (typically one for non-streaming) */
    choices: LlmChatChoice[];
    /** Token usage statistics for billing/monitoring */
    usage?: LlmUsage;
}

/** A single completion choice from the LLM response */
export interface LlmChatChoice {
    /** Choice index (0 for single completions) */
    index: number;
    /** The generated message */
    message: {
        /** Always 'assistant' for completion responses */
        role: string;
        /** The generated text content (may be JSON if response_format was 'json_object') */
        content: string;
    };
    /** Why the model stopped generating — 'stop' = natural end, 'length' = token limit hit */
    finish_reason: 'stop' | 'length' | 'content_filter' | 'tool_calls';
}

/** Token usage statistics for a single API call */
export interface LlmUsage {
    /** Number of tokens in the prompt (system + user messages) */
    prompt_tokens: number;
    /** Number of tokens in the completion (assistant response) */
    completion_tokens: number;
    /** Total tokens consumed (prompt + completion) */
    total_tokens: number;
}

// ============================================================================
// Prompt Registry Types
// ============================================================================

export interface LlmPromptDefinition {
    /** Unique identifier for this prompt */
    id: string;
    /** Semver version for tracking prompt changes */
    version: string;
    /** Default model override (falls back to global config if not set) */
    model?: string;
    /** Temperature for this prompt (0–1.5) */
    temperature: number;
    /** Max output tokens */
    maxCompletionTokens: number;
    /** System prompt text */
    system: string;
}

// ============================================================================
// Approach Recommendation
// ============================================================================

export interface ApproachRecommendation {
    /** One of: 'strict' | 'faithful' | 'balanced' | 'native' | 'transcreation' */
    recommended: string;
    /** Short human-readable reason (1 sentence, max ~80 chars) */
    reason: string;
}

// ============================================================================
// Enrichment — Auto-fill empty fields on custom traits/guidelines
// ============================================================================

/** Context passed to enrichment prompts so the LLM can generate consistent results. */
export interface EnrichmentContext {
    /** Brand name */
    name: string;
    /** Brand manifesto (key context for voice derivation) */
    manifesto: string;
    /** Brand headline/tagline */
    headline?: string;
    /** Content type (marketing, support, manual, etc.) */
    contentType: string;
    /** Target audience */
    audience?: string;
    /** Content surface (website, app, push notification, print, etc.) */
    surface?: string;
    /** Playbook output language (e.g., 'English', 'German', 'Spanish') */
    language?: string;
    /** Translation mode (native, balanced, faithful, strict, transcreation) */
    translationMode?: string;
    /** The current voice statement (if generated) */
    voiceStatement?: string;
    /** Existing traits already in the playbook — for consistency/deduplication */
    existingTraits: { name: string; description: string; intensity: string }[];
    /** Existing guidelines already in the playbook — for consistency/deduplication */
    existingGuidelines: { category: string; guideline: string }[];
    /** Existing vocabulary terms already in the playbook — for deduplication */
    existingTerms?: string[];
}

// ============================================================================
// Custom Content Type Analysis
// ============================================================================

/** Result of analyzing a custom content type — feeds into all subsequent prompts. */
export interface CustomTypeAnalysis {
    /** Human-readable label for this entity type (e.g., 'Newsletter', 'Podcast Script') */
    entityLabel: string;
    /** Label for the manifesto field in the UI (e.g., 'Brand Mission', 'Newsletter Vision') */
    manifestoLabel: string;
    /** Label for the traits section (e.g., 'Personality Traits', 'Episode Characteristics') */
    traitsLabel: string;
    /** Context string explaining what "voice" means for this content type */
    voiceContext: string;
    /** Description of the content creator's role (e.g., 'newsletter editor', 'podcast host') */
    roleDescription: string;
    /** Which standard domain is closest — used for few-shot example selection */
    recommendedFewShotDomain: string;
    /** Common mistakes/anti-patterns to avoid for this content type */
    antiPatterns: string[];
    /** Example phrases along personality dimensions — guides LLM trait generation */
    dimensionExamples: {
        /** Example of emotional warmth in this content type */
        emotionalWarmth: string;
        /** Example of authority/expertise */
        authority: string;
        /** Example of energy/dynamism */
        energy: string;
        /** Example of approachability */
        approachability: string;
        /** Example of purpose-driven language */
        purpose: string;
    };
    /** Suggested vocabulary category names for this content type */
    vocabCategoryHints: string[];
    /** Notes about the typical audience for this content type */
    audienceNotes: string;
    /** LLM-generated structural document categories for reference extraction (custom types only) */
    structuralGuidance?: { name: string; description: string }[];
}

/** LLM response shape for trait enrichment — fills in missing description, intensity, and examples. */
export interface TraitEnrichment {
    /** Generated description for the trait */
    description: string;
    /** Recommended intensity level based on brand context */
    intensity: 'subtle' | 'moderate' | 'strong';
    /** Generated example phrases demonstrating this trait */
    examplePhrases: string[];
}

/** LLM response shape for guideline enrichment — fills in missing guideline text and priority. */
export interface GuidelineEnrichment {
    /** Generated guideline text */
    guideline: string;
    /** Recommended priority level based on brand context */
    priority: 'must' | 'should' | 'nice-to-have';
}

// ============================================================================
// Step 3 Enrichment — Words, Phrases, Examples, Pronouns
// ============================================================================

/** LLM fills terms for a "Words to Use" theme. */
export interface WordThemeEnrichment {
    terms: string[];
}

/** LLM fills reason for a "Words to Avoid" term. */
export interface ForbiddenReasonEnrichment {
    reason: string;
}

/** LLM fills source→translated pairs for Key Phrases OR Translation Examples. */
export interface PhraseExampleEnrichment {
    examples: { source: string; translated: string; note?: string }[];
}

/** LLM fills pronoun policy settings for a language. */
export interface PronounPolicyEnrichment {
    formality: 'formal' | 'informal';
    genderApproach: 'neutral' | 'masculine-default' | 'inclusive';
    notes: string;
}

// ============================================================================
// Edit Review — Full review of existing items + new suggestions for edit cascade
// ============================================================================

/** Review result for a single existing item (trait, guideline, or voice characteristic). */
export interface EditReviewItem {
    action: 'keep' | 'update' | 'remove';
    reason: string;
}

/** Review result for an existing trait (pillar). */
export interface TraitReviewItem extends EditReviewItem {
    existingName: string;
    updated?: {
        name: string;
        description: string;
        intensity: string;
        examplePhrases?: string[];
    };
}

/** Review result for an existing guideline. */
export interface GuidelineReviewItem extends EditReviewItem {
    existingCategory: string;
    updated?: {
        category: string;
        guideline: string;
        priority: string;
    };
}

/** Review result for an existing voice characteristic. */
export interface VoiceCharacteristicReviewItem extends EditReviewItem {
    existingStatement: string;
    updated?: {
        statement: string;
    };
}

/** New trait suggestion with LLM reasoning. */
export interface NewTraitSuggestion {
    name: string;
    description: string;
    intensity: string;
    examplePhrases?: string[];
    reason: string;
}

/** New guideline suggestion with LLM reasoning. */
export interface NewGuidelineSuggestion {
    category: string;
    guideline: string;
    priority: string;
    reason: string;
}

/** New voice characteristic suggestion with LLM reasoning. */
export interface NewVoiceCharacteristicSuggestion {
    statement: string;
    reason: string;
}

/** Review result for the voice statement (single free-text narrative). */
export interface VoiceStatementReviewItem {
    action: 'keep' | 'update';
    reason: string;
    /** Suggested updated voice statement — only when action='update' */
    suggestedStatement?: string;
}

/**
 * Full response from the Edit Review prompt (PROMPT_EDIT_REVIEW).
 * Reviews ALL existing items and suggests new ones with reasoning.
 */
export interface EditReviewResponse {
    voiceStatementReview?: VoiceStatementReviewItem;
    voiceCharacteristicReview: VoiceCharacteristicReviewItem[];
    newVoiceCharacteristics: NewVoiceCharacteristicSuggestion[];
    traitReview: TraitReviewItem[];
    newTraits: NewTraitSuggestion[];
    guidelineReview: GuidelineReviewItem[];
    newGuidelines: NewGuidelineSuggestion[];
}

// ============================================================================
// Vocabulary Review — Full review of existing vocabulary for edit cascade
// ============================================================================

/** Review result for an existing recommended phrase group. */
export interface RecommendedPhraseReviewItem {
    existingCategory: string;
    action: 'keep' | 'update' | 'remove';
    reason: string;
    /** Updated terms list — required when action is 'update' */
    updatedTerms?: string[];
}

/** Review result for an existing forbidden term. */
export interface ForbiddenTermReviewItem {
    existingTerm: string;
    action: 'keep' | 'update' | 'remove';
    reason: string;
    /** Updated term — for 'update' action */
    updatedTerm?: string;
    /** Updated reason — for 'update' action */
    updatedReason?: string;
}

/** Review result for an existing do-not-translate term. */
export interface DoNotTranslateReviewItem {
    existingTerm: string;
    action: 'keep' | 'remove';
    reason: string;
}

/**
 * Full response from the Vocabulary Review prompt (PROMPT_VOCABULARY_REVIEW).
 * Reviews ALL existing vocabulary items and suggests new ones with reasoning.
 */
export interface VocabularyReviewResponse {
    recommendedPhraseReview: RecommendedPhraseReviewItem[];
    newRecommendedPhrases: { category: string; terms: string[]; reason: string }[];
    forbiddenTermReview: ForbiddenTermReviewItem[];
    newForbiddenTerms: { term: string; reason: string }[];
    doNotTranslateReview: DoNotTranslateReviewItem[];
    newDoNotTranslate: string[];
}

// ============================================================================
// Error Types
// ============================================================================

/** Thrown when the LLM response cannot be parsed as valid JSON or fails schema validation */
export class LlmParsingError extends Error {
    constructor(
        message: string,
        /** The raw LLM response text before any cleanup */
        public readonly rawResponse: string,
        /** The response after markdown/whitespace cleanup (what was actually parsed) */
        public readonly cleanedResponse: string,
    ) {
        super(message);
        this.name = 'LlmParsingError';
    }
}

/** Thrown when the LLM API returns an HTTP error or network failure */
export class LlmApiError extends Error {
    constructor(
        message: string,
        /** HTTP status code (e.g., 401, 429, 500) — undefined for network errors */
        public readonly status?: number,
        /** Error code from the API response body (e.g., 'rate_limit_exceeded') */
        public readonly code?: string,
    ) {
        super(message);
        this.name = 'LlmApiError';
    }
}
