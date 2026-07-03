/**
 * LLM Playbook Service — Orchestration layer
 *
 * Coordinates prompt building, LLM API calls, response parsing, and fallback.
 * This is the main entry point for LLM-powered playbook generation.
 *
 * Flow: Build prompt → Call LlmProxyService → Parse response → Validate → Return
 * Fallback: On any error → PlaybookSuggestionService (static data)
 */

import { Injectable, inject } from '@angular/core';
import { PromptService } from '../../../core/services/prompt.service';
import { LlmProxyService } from './llm-proxy.service';
import {
    LlmParsingError, LlmChatRequest, LlmPromptDefinition, ApproachRecommendation,
    EnrichmentContext, TraitEnrichment, GuidelineEnrichment,
    WordThemeEnrichment, ForbiddenReasonEnrichment,
    PhraseExampleEnrichment, PronounPolicyEnrichment,
    CustomTypeAnalysis, EditReviewResponse, VocabularyReviewResponse,
} from './llm.models';
import {
    PROMPT_IDENTITY_TO_VOICE,
    PROMPT_VOICE_TO_VOCABULARY,
    PROMPT_DOCUMENT_TO_PLAYBOOK,
    PROMPT_CONTENT_TYPE_TO_APPROACH,
    PROMPT_ENRICH_TRAIT,
    PROMPT_ENRICH_GUIDELINE,
    PROMPT_ENRICH_WORD_THEME,
    PROMPT_ENRICH_PHRASE_THEME,
    PROMPT_ENRICH_PRONOUN_POLICY,
    PROMPT_ANALYZE_CUSTOM_TYPE,
    PROMPT_VOICE_DELTA_TO_VOCABULARY,
    PROMPT_EDIT_REVIEW,
    buildIdentityToVoiceUserMessage,
    buildVoiceToVocabularyUserMessage,
    buildVoiceDeltaToVocabularyUserMessage,
    buildVoiceDeltaToVocabularySystem,
    buildDocumentToPlaybookUserMessage,
    buildContentTypeToApproachUserMessage,
    buildIdentityToVoiceSystem,
    buildVoiceToVocabularySystem,
    buildDocumentToPlaybookSystem,
    buildEnrichTraitSystem,
    buildEnrichGuidelineSystem,
    buildEnrichWordThemeSystem,
    buildEnrichPhraseThemeSystem,
    buildEnrichPronounPolicySystem,
    buildEnrichTraitUserMessage,
    buildEnrichGuidelineUserMessage,
    buildEnrichWordThemeUserMessage,
    buildEnrichPhraseThemeUserMessage,
    buildEnrichPronounPolicyUserMessage,
    buildAnalyzeCustomTypeUserMessage,
    buildEditReviewSystem,
    buildEditReviewUserMessage,
    EditReviewPromptContext,
    PROMPT_VOCABULARY_REVIEW,
    buildVocabularyReviewSystem,
    buildVocabularyReviewUserMessage,
    VocabularyReviewPromptContext,
} from './llm-prompt.registry';
import {
    extractJsonFromLlmResponse,
    validateStep2Response,
    validateStep3Response,
    validateApproachRecommendation,
    validateTraitEnrichment,
    validateGuidelineEnrichment,
    validateWordThemeEnrichment,
    validateForbiddenReasonEnrichment,
    validatePhraseExampleEnrichment,
    validatePronounPolicyEnrichment,
    validateCustomTypeAnalysis,
    validateEditReviewResponse,
    validateVocabularyReviewResponse,
} from './llm-response.parser';
import { PlaybookSuggestionService } from '../playbook-suggestion.service';
import { SuggestionResult, Step2Suggestions, Step3Suggestions } from '../playbook.models';
import { logger } from '../../../shared/utils/logger.util';

// ============================================================================
// Context interfaces for the public API
// ============================================================================

/** Input context for Prompt 1: Identity -> Voice & Tone. */
export interface IdentityContext {
    name: string;
    headline?: string;
    manifesto: string;
    contentType: string;
    customContentType?: string;
    surface?: string;
    audience?: string;
    language?: string;
    translationMode?: string;
    /** Edit-mode cascade: existing user-defined traits to preserve and complement (not duplicate). */
    existingUserTraits?: { name: string; description: string }[];
    /** Edit-mode cascade: existing user-defined guidelines to preserve and complement (not duplicate). */
    existingUserGuidelines?: { category: string; guideline: string }[];
}

/** Input context for Prompt 2: Voice & Tone -> Words & Terms. */
export interface VoiceContext {
    name: string;
    contentType: string;
    customContentType?: string;
    surface?: string;
    audience?: string;
    language?: string;
    voiceStatement?: string;
    manifesto?: string;
    headline?: string;
    traits: { name: string; intensity: string; description?: string }[];
    guidelines: { category: string; guideline: string }[];
    translationMode?: string;
}

/** Input context for Prompt 2b: Delta vocabulary generation from newly added traits/guidelines. */
export interface DeltaVocabularyContext {
    name: string;
    contentType: string;
    language?: string;
    manifesto?: string;
    headline?: string;
    /** Current voice statement — provides full voice identity context to the LLM */
    voiceStatement?: string;
    /** ALL current traits (not just added) — so LLM can ensure coherence with existing voice */
    existingTraits: { name: string; intensity?: string; description?: string }[];
    /** ALL current guidelines (not just added) — for coherence checking */
    existingGuidelines: { category: string; guideline: string }[];
    /** The NEWLY ADDED traits (the delta) */
    addedTraits: { name: string; intensity?: string; description?: string }[];
    /** The NEWLY ADDED guidelines (the delta) */
    addedGuidelines: { category: string; guideline: string }[];
    /** Existing vocabulary — so LLM doesn't duplicate */
    existingWordsToUse: { category: string; terms: readonly string[] }[];
    existingWordsToAvoid: { term: string }[];
    existingDoNotTranslate: readonly string[];
}

/** Input context for Prompt 11: Edit Review -- full item-level review for edit-mode cascade. */
export interface EditReviewContext {
    name: string;
    headline?: string;
    manifesto: string;
    contentType: string;
    customContentType?: string;
    surface?: string;
    audience?: string;
    language?: string;
    translationMode?: string;
    /** The user's voice statement (free-text narrative) — if any */
    voiceStatement?: string;
    /** All existing voice characteristics with origin */
    existingCharacteristics: { statement: string; origin: 'user' | 'llm' }[];
    /** All existing traits with origin */
    existingTraits: { name: string; description: string; intensity: string; examplePhrases?: readonly string[]; origin: 'user' | 'llm' }[];
    /** All existing guidelines with origin */
    existingGuidelines: { category: string; guideline: string; priority: string; origin: 'user' | 'llm' }[];
    /** Previous identity values (before the edit) — for delta comparison */
    previousIdentity?: {
        headline?: string;
        manifesto?: string;
        contentType?: string;
        surface?: string;
        audience?: string;
        language?: string;
    };
}

/** Input context for Prompt 12: Vocabulary Review -- full item-level vocabulary review for edit-mode cascade. */
export interface VocabularyReviewContext {
    name: string;
    headline?: string;
    manifesto?: string;
    contentType: string;
    customContentType?: string;
    surface?: string;
    audience?: string;
    language?: string;
    /** Identity delta — previous values before edit */
    previousIdentity?: {
        headline?: string;
        manifesto?: string;
        contentType?: string;
        surface?: string;
        audience?: string;
        language?: string;
    };
    /** Current voice profile (after edit cascade) */
    voiceStatement?: string;
    characteristics: { statement: string; origin: 'user' | 'llm' | 'unknown' }[];
    traits: { name: string; intensity: string; description?: string; origin: 'user' | 'llm' | 'unknown' }[];
    guidelines: { category: string; guideline: string; origin: 'user' | 'llm' | 'unknown' }[];
    /** Existing vocabulary to review */
    existingRecommendedPhrases: { category: string; terms: readonly string[]; origin: 'user' | 'llm' | 'unknown' }[];
    existingForbiddenTerms: { term: string; reason: string; origin: 'user' | 'llm' | 'unknown' }[];
    existingDoNotTranslate: readonly string[];
}

/** Input context for Prompt 3: Document -> Full Playbook (auto-generate from uploaded document). */
export interface DocumentContext {
    documentText: string;
    contentType?: string;
    language?: string;
}

/** Combined result from Prompt 3: identity fields + voice/tone + vocabulary + confidence score. */
export interface FullPlaybookResult {
    identity: {
        name: string;
        headline?: string;
        manifesto: string;
        contentType: string;
        audience?: string;
        surface?: string;
    };
    step2: Step2Suggestions;
    step3: Step3Suggestions;
    confidence: number;
}

// ============================================================================
// Static approach fallback for known content types (no LLM needed)
// ============================================================================

/**
 * Pre-computed approach recommendations for built-in content types.
 * Used by recommendApproach() to return an instant result without an LLM call.
 * Keys are lowercase content type identifiers.
 */
const STATIC_APPROACH_MAP: Record<string, ApproachRecommendation> = {
    'marketing':    { recommended: 'native',    reason: 'Marketing content needs natural, engaging expression' },
    'support':      { recommended: 'balanced',  reason: 'Support balances clarity with approachable tone' },
    'manual':       { recommended: 'faithful',  reason: 'Technical docs require close, precise translation' },
    'legal':        { recommended: 'strict',    reason: 'Legal accuracy is paramount' },
    'app-ui':       { recommended: 'balanced',  reason: 'UI text balances brevity with natural phrasing' },
    'display-hmi':  { recommended: 'faithful',  reason: 'Display constraints demand precise, compact text' },
};

/** Fallback recommendation when no static mapping exists and LLM is unavailable. */
const BALANCED_DEFAULT: ApproachRecommendation = {
    recommended: 'balanced',
    reason: 'Good general-purpose approach for most content',
};

// ============================================================================
// Constants
// ============================================================================

/** M27: Named constant for the default LLM confidence level */
const LLM_DEFAULT_CONFIDENCE = 0.85;

// ============================================================================
// Service
// ============================================================================

// S1: DONE — All LLM calls route through backend proxy (POST /v1/llm/complete).
// API keys are held server-side. No client-side key storage.
@Injectable({ providedIn: 'root' })
export class LlmPlaybookService {
    private proxy = inject(LlmProxyService);
    private fallbackService = inject(PlaybookSuggestionService);
    private promptService = inject(PromptService);

    /** Cached Step 2 (Voice & Tone) result to avoid re-generating on back/forth navigation. */
    private cachedStep2: Step2Suggestions | null = null;

    /** Cached Step 3 (Words & Terms) result to avoid re-generating on back/forth navigation. */
    private cachedStep3: Step3Suggestions | null = null;

    /** Hash-based cache key for the last Step 2 generation context. */
    private step2CacheKey = '';

    /** Hash-based cache key for the last Step 3 generation context. */
    private step3CacheKey = '';

    /** B15: Monotonic generation counter for Step 2 — used to discard stale results from race conditions. */
    private step2GenId = 0;

    /** B15: Monotonic generation counter for Step 3 — used to discard stale results from race conditions. */
    private step3GenId = 0;

    /** Cache for approach recommendations: normalized contentType key -> recommendation. */
    private approachCache = new Map<string, ApproachRecommendation>();

    /** Cache for custom content type LLM analysis results to avoid redundant API calls. */
    private customTypeCache = new Map<string, CustomTypeAnalysis>();

    // ========================================================================
    // Step-Level Generation Methods
    // ========================================================================

    /**
     * Generate Voice & Tone draft from brand identity (Prompt 1).
     * Called when user clicks "Next" in Step 1.
     *
     * @returns Step2Suggestions (voice statement, characteristics, traits, guidelines)
     */
    async generateFromIdentity(context: IdentityContext): Promise<SuggestionResult> {
        // Check cache
        const key = this.buildCacheKey(context);
        if (this.cachedStep2 && this.step2CacheKey === key) {
            return { step2: this.cachedStep2, confidence: LLM_DEFAULT_CONFIDENCE };
        }

        if (!this.proxy.isAvailable()) {
            return this.fallbackStep2(context);
        }

        // B15: Track generation ID to discard stale results
        const genId = ++this.step2GenId;

        try {
            const prompt = PROMPT_IDENTITY_TO_VOICE;
            const outputLang = context.language || 'English';
            const system = await buildIdentityToVoiceSystem(this.promptService, context.contentType, context.audience, context.surface, undefined, outputLang);
            const userMessage = await buildIdentityToVoiceUserMessage(this.promptService, context);

            const request: LlmChatRequest = {
                model: prompt.model || this.proxy.getConfig().model,
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: userMessage },
                ],
                temperature: prompt.temperature,
                max_completion_tokens: prompt.maxCompletionTokens,
            };

            const rawContent = await this.proxy.complete(request);

            // B15: Discard if a newer generation has started
            if (genId !== this.step2GenId) return this.fallbackStep2(context);

            const json = extractJsonFromLlmResponse(rawContent);
            const step2 = validateStep2Response(json);

            // Cache the result
            this.cachedStep2 = step2;
            this.step2CacheKey = key;

            return { step2, confidence: LLM_DEFAULT_CONFIDENCE };
        } catch (error) {
            this.logError('generateFromIdentity', error);
            return this.fallbackStep2(context);
        }
    }

    /**
     * Generate Words & Examples draft from voice profile (Prompt 2).
     * Called when user clicks "Next" in Step 2.
     *
     * @returns Step3Suggestions (words to use/avoid, examples, phrases, pronouns)
     */
    async generateFromVoice(context: VoiceContext): Promise<SuggestionResult> {
        // Check cache
        const key = this.buildCacheKey(context);
        if (this.cachedStep3 && this.step3CacheKey === key) {
            return { step3: this.cachedStep3, confidence: LLM_DEFAULT_CONFIDENCE };
        }

        if (!this.proxy.isAvailable()) {
            return this.fallbackStep3(context);
        }

        // B15: Track generation ID to discard stale results
        const genId = ++this.step3GenId;

        try {
            const prompt = PROMPT_VOICE_TO_VOCABULARY;
            const outputLang = context.language || 'English';
            const system = await buildVoiceToVocabularySystem(this.promptService, context.contentType, context.surface, undefined, outputLang);
            const userMessage = await buildVoiceToVocabularyUserMessage(this.promptService, context);

            // Use Mistral config for model when available, fall back to default
            const mistralConfig = this.proxy.getMistralConfig();
            const modelFallback = this.proxy.isMistralAvailable()
                ? mistralConfig.model
                : this.proxy.getConfig().model;

            const request: LlmChatRequest = {
                model: prompt.model || modelFallback,
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: userMessage },
                ],
                temperature: prompt.temperature,
                max_completion_tokens: prompt.maxCompletionTokens,
            };

            const rawContent = await this.completeMistral(request);

            // B15: Discard if a newer generation has started
            if (genId !== this.step3GenId) return this.fallbackStep3(context);

            const json = extractJsonFromLlmResponse(rawContent);
            const step3 = validateStep3Response(json);

            // Cache the result
            this.cachedStep3 = step3;
            this.step3CacheKey = key;

            return { step3, confidence: LLM_DEFAULT_CONFIDENCE };
        } catch (error) {
            this.logError('generateFromVoice', error);
            return this.fallbackStep3(context);
        }
    }

    /**
     * Generate DELTA vocabulary additions from newly added voice traits/guidelines (Prompt 2b).
     * Called instead of full regeneration when the user modifies Step 2 and only has additions.
     *
     * @returns Step3Suggestions containing ONLY new items for the added traits/guidelines.
     *          Returns null if delta generation fails or LLM unavailable.
     */
    async generateDeltaVocabulary(context: DeltaVocabularyContext): Promise<Step3Suggestions | null> {
        if (!this.proxy.isAvailable()) return null;

        try {
            const prompt = PROMPT_VOICE_DELTA_TO_VOCABULARY;
            const outputLang = context.language || 'English';
            const system = await buildVoiceDeltaToVocabularySystem(this.promptService, outputLang);
            const userMessage = await buildVoiceDeltaToVocabularyUserMessage(this.promptService, context);

            const mistralConfig = this.proxy.getMistralConfig();
            const modelFallback = this.proxy.isMistralAvailable()
                ? mistralConfig.model
                : this.proxy.getConfig().model;

            const request: LlmChatRequest = {
                model: prompt.model || modelFallback,
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: userMessage },
                ],
                temperature: prompt.temperature,
                max_completion_tokens: prompt.maxCompletionTokens,
            };

            const rawContent = await this.completeMistral(request);
            const json = extractJsonFromLlmResponse(rawContent);
            const step3 = validateStep3Response(json);
            return step3;
        } catch (error) {
            this.logError('generateDeltaVocabulary', error);
            return null;
        }
    }

    /**
     * Review existing playbook items after identity change (Prompt 11 — Edit Review).
     * Instead of generating fresh traits, this prompt reviews ALL existing items
     * and suggests keep/update/remove actions with reasoning.
     *
     * Used ONLY in edit-mode cascade. Returns null if LLM unavailable or fails.
     * The orchestration layer falls back to generateFromIdentity() on null.
     */
    async reviewForEdit(context: EditReviewContext): Promise<EditReviewResponse | null> {
        if (!this.proxy.isAvailable()) return null;

        // Skip if there are no existing items to review (new-ish playbook → use standard generation)
        const hasExistingItems = !!context.voiceStatement
            || context.existingCharacteristics.length > 0
            || context.existingTraits.length > 0
            || context.existingGuidelines.length > 0;
        if (!hasExistingItems) return null;

        try {
            const prompt = PROMPT_EDIT_REVIEW;
            const outputLang = context.language || 'English';
            const system = await buildEditReviewSystem(this.promptService, context.contentType, outputLang);
            const userMessage = await buildEditReviewUserMessage(this.promptService, context);

            const request: LlmChatRequest = {
                model: prompt.model || this.proxy.getConfig().model,
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: userMessage },
                ],
                temperature: prompt.temperature,
                max_completion_tokens: prompt.maxCompletionTokens,
            };

            const rawContent = await this.proxy.complete(request);
            const json = extractJsonFromLlmResponse(rawContent);
            return validateEditReviewResponse(json);
        } catch (error) {
            this.logError('reviewForEdit', error);
            return null;
        }
    }

    /**
     * Review existing vocabulary items after identity/voice change (Prompt 12 — Vocabulary Review).
     * Reviews ALL existing vocabulary and suggests keep/update/remove with reasoning.
     *
     * Used ONLY in edit-mode cascade. Returns null if LLM unavailable or fails.
     */
    async reviewVocabulary(context: VocabularyReviewContext): Promise<VocabularyReviewResponse | null> {
        if (!this.proxy.isAvailable()) return null;

        // Skip if there are no existing vocabulary items to review
        const hasExistingVocab = context.existingRecommendedPhrases.length > 0
            || context.existingForbiddenTerms.length > 0
            || context.existingDoNotTranslate.length > 0;
        if (!hasExistingVocab) return null;

        try {
            const prompt = PROMPT_VOCABULARY_REVIEW;
            const outputLang = context.language || 'English';
            const system = await buildVocabularyReviewSystem(this.promptService, context.contentType, outputLang);
            const userMessage = await buildVocabularyReviewUserMessage(this.promptService, context);

            const mistralConfig = this.proxy.getMistralConfig();
            const modelFallback = this.proxy.isMistralAvailable()
                ? mistralConfig.model
                : this.proxy.getConfig().model;

            const request: LlmChatRequest = {
                model: prompt.model || modelFallback,
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: userMessage },
                ],
                temperature: prompt.temperature,
                max_completion_tokens: prompt.maxCompletionTokens,
            };

            const rawContent = await this.completeMistral(request);
            const json = extractJsonFromLlmResponse(rawContent);
            return validateVocabularyReviewResponse(json);
        } catch (error) {
            this.logError('reviewVocabulary', error);
            return null;
        }
    }

    /**
     * Generate full playbook from document (Prompt 3).
     * Called when user uploads a document in Step 1.
     *
     * @returns Full playbook structure (identity + voice + vocabulary)
     */
    async generateFromDocument(context: DocumentContext): Promise<FullPlaybookResult | null> {
        if (!this.proxy.isAvailable()) {
            return null; // Document analysis requires LLM — no static fallback
        }

        try {
            const prompt = PROMPT_DOCUMENT_TO_PLAYBOOK;
            const outputLang = context.language || 'English';
            const system = await buildDocumentToPlaybookSystem(this.promptService, context.contentType, outputLang);
            const userMessage = await buildDocumentToPlaybookUserMessage(
                this.promptService,
                context.documentText,
                { contentType: context.contentType },
            );

            const request: LlmChatRequest = {
                model: prompt.model || this.proxy.getConfig().model,
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: userMessage },
                ],
                temperature: prompt.temperature,
                max_completion_tokens: prompt.maxCompletionTokens,
            };

            const rawContent = await this.proxy.complete(request);
            const json = extractJsonFromLlmResponse(rawContent);
            return this.validateFullPlaybookResponse(json);
        } catch (error) {
            this.logError('generateFromDocument', error);
            return null;
        }
    }

    /** Clear the cached drafts (e.g., when user changes Step 1 data). */
    clearCache(): void {
        this.cachedStep2 = null;
        this.cachedStep3 = null;
        this.step2CacheKey = '';
        this.step3CacheKey = '';
        this.approachCache.clear();
    }

    /**
     * Recommend a translation approach for a given content type.
     * For known standard types: instant (static map, no LLM call).
     * For custom types: LLM call with fallback to 'balanced'.
     */
    async recommendApproach(contentType: string): Promise<ApproachRecommendation> {
        const normalized = contentType.trim().toLowerCase();
        if (!normalized) return BALANCED_DEFAULT;

        // 1. Check cache
        const cached = this.approachCache.get(normalized);
        if (cached) return cached;

        // 2. Check static map for known standard types (instant, no LLM)
        const staticResult = STATIC_APPROACH_MAP[normalized];
        if (staticResult) {
            this.approachCache.set(normalized, staticResult);
            return staticResult;
        }

        // 3. LLM call for custom/unknown types
        if (!this.proxy.isAvailable()) {
            return BALANCED_DEFAULT;
        }

        try {
            const prompt = PROMPT_CONTENT_TYPE_TO_APPROACH;
            const systemPrompt = await this.promptService.getTemplate('wizard.document.content-type-to-approach', 'system');
            const userMessage = await buildContentTypeToApproachUserMessage(this.promptService, contentType.trim());

            const request: LlmChatRequest = {
                model: prompt.model || this.proxy.getConfig().model,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userMessage },
                ],
                temperature: prompt.temperature,
                max_completion_tokens: prompt.maxCompletionTokens,
            };

            const rawContent = await this.proxy.complete(request);
            const json = extractJsonFromLlmResponse(rawContent);
            const recommendation = validateApproachRecommendation(json);

            // Cache the result
            this.approachCache.set(normalized, recommendation);
            return recommendation;
        } catch (error) {
            this.logError('recommendApproach', error);
            return BALANCED_DEFAULT;
        }
    }

    // ========================================================================
    // Enrichment methods — all delegate to enrichEntity() (M3)
    // ========================================================================

    /** Enrich a custom trait with LLM-generated description, intensity, and phrases. */
    async enrichCustomTrait(traitName: string, context: EnrichmentContext): Promise<TraitEnrichment | null> {
        return this.enrichEntity(
            PROMPT_ENRICH_TRAIT,
            () => buildEnrichTraitUserMessage(this.promptService, traitName, {
                name: context.name, manifesto: context.manifesto, headline: context.headline,
                contentType: context.contentType, audience: context.audience,
                translationMode: context.translationMode, voiceStatement: context.voiceStatement,
                existingTraits: context.existingTraits,
            }),
            validateTraitEnrichment, 'enrichCustomTrait',
            false, await buildEnrichTraitSystem(this.promptService, context.contentType, context.language),
        );
    }

    /** Enrich a custom guideline with LLM-generated guideline text and priority. */
    async enrichCustomGuideline(category: string, context: EnrichmentContext): Promise<GuidelineEnrichment | null> {
        return this.enrichEntity(
            PROMPT_ENRICH_GUIDELINE,
            () => buildEnrichGuidelineUserMessage(this.promptService, category, {
                name: context.name, manifesto: context.manifesto, headline: context.headline,
                contentType: context.contentType, audience: context.audience,
                translationMode: context.translationMode, voiceStatement: context.voiceStatement,
                existingGuidelines: context.existingGuidelines,
            }),
            validateGuidelineEnrichment, 'enrichCustomGuideline',
            false, await buildEnrichGuidelineSystem(this.promptService, context.contentType, context.language),
        );
    }

    /** Enrich a "Words to Use" theme with brand-specific terms. */
    async enrichWordTheme(category: string, context: EnrichmentContext): Promise<WordThemeEnrichment | null> {
        return this.enrichEntity(
            PROMPT_ENRICH_WORD_THEME,
            () => buildEnrichWordThemeUserMessage(this.promptService, category, 'use', {
                name: context.name, manifesto: context.manifesto, headline: context.headline,
                contentType: context.contentType, audience: context.audience,
                language: context.language, translationMode: context.translationMode, voiceStatement: context.voiceStatement,
                traits: this.mapTraitsSummary(context.existingTraits),
                guidelines: context.existingGuidelines,
                existingTerms: context.existingTerms,
            }),
            validateWordThemeEnrichment, 'enrichWordTheme', true,
            await buildEnrichWordThemeSystem(this.promptService, context.contentType, context.language),
        );
    }

    /** Enrich a "Words to Avoid" term with a brand-specific reason. */
    async enrichForbiddenReason(term: string, context: EnrichmentContext): Promise<ForbiddenReasonEnrichment | null> {
        return this.enrichEntity(
            PROMPT_ENRICH_WORD_THEME,
            () => buildEnrichWordThemeUserMessage(this.promptService, term, 'avoid', {
                name: context.name, manifesto: context.manifesto, headline: context.headline,
                contentType: context.contentType, audience: context.audience,
                language: context.language, translationMode: context.translationMode, voiceStatement: context.voiceStatement,
                traits: this.mapTraitsSummary(context.existingTraits),
                guidelines: context.existingGuidelines,
            }),
            validateForbiddenReasonEnrichment, 'enrichForbiddenReason', true,
            await buildEnrichWordThemeSystem(this.promptService, context.contentType, context.language),
        );
    }

    /** Enrich a Translation Examples theme with example pairs. */
    async enrichPhraseTheme(theme: string, mode: 'examples', context: EnrichmentContext): Promise<PhraseExampleEnrichment | null> {
        return this.enrichEntity(
            PROMPT_ENRICH_PHRASE_THEME,
            () => buildEnrichPhraseThemeUserMessage(this.promptService, theme, mode, {
                name: context.name, manifesto: context.manifesto, headline: context.headline,
                contentType: context.contentType, audience: context.audience,
                language: context.language, translationMode: context.translationMode, voiceStatement: context.voiceStatement,
                traits: this.mapTraitsSummary(context.existingTraits),
                guidelines: context.existingGuidelines,
            }),
            validatePhraseExampleEnrichment, 'enrichPhraseTheme', true,
            await buildEnrichPhraseThemeSystem(this.promptService, context.contentType, context.surface, context.language),
        );
    }

    /** Enrich a pronoun policy for a language with formality/gender settings. */
    async enrichPronounPolicy(language: string, context: EnrichmentContext): Promise<PronounPolicyEnrichment | null> {
        return this.enrichEntity(
            PROMPT_ENRICH_PRONOUN_POLICY,
            () => buildEnrichPronounPolicyUserMessage(this.promptService, language, {
                name: context.name, manifesto: context.manifesto, headline: context.headline,
                contentType: context.contentType, audience: context.audience,
                language: context.language, translationMode: context.translationMode, voiceStatement: context.voiceStatement,
                traits: this.mapTraitsSummary(context.existingTraits),
            }),
            validatePronounPolicyEnrichment, 'enrichPronounPolicy', true,
            await buildEnrichPronounPolicySystem(this.promptService, context.contentType, context.language),
        );
    }

    /**
     * Analyze a custom content type and return structured metadata.
     * Results are cached by the custom type description + key context fields.
     */
    async analyzeCustomContentType(context: {
        customContentType: string;
        name?: string;
        headline?: string;
        manifesto?: string;
        audience?: string;
        surface?: string;
    }): Promise<CustomTypeAnalysis | null> {
        if (!context.customContentType?.trim()) return null;

        const cacheKey = this.buildCacheKey({
            customContentType: context.customContentType,
            name: context.name,
            manifesto: context.manifesto?.substring(0, 200),
        });

        const cached = this.customTypeCache.get(cacheKey);
        if (cached) return cached;

        if (!this.proxy.isAvailable()) return null;

        try {
            const prompt = PROMPT_ANALYZE_CUSTOM_TYPE;
            const systemPrompt = await this.promptService.getTemplate('wizard.document.analyze-custom-type', 'system');
            const userMessage = await buildAnalyzeCustomTypeUserMessage(this.promptService, context);

            const request: LlmChatRequest = {
                model: prompt.model || this.proxy.getConfig().model,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userMessage },
                ],
                temperature: prompt.temperature,
                max_completion_tokens: prompt.maxCompletionTokens,
            };

            const rawContent = await this.proxy.complete(request);
            const json = extractJsonFromLlmResponse(rawContent);
            const analysis = validateCustomTypeAnalysis(json);

            this.customTypeCache.set(cacheKey, analysis);
            return analysis;
        } catch (error) {
            this.logError('analyzeCustomContentType', error);
            return null;
        }
    }

    /** Check if LLM is available for generation. */
    isAvailable(): boolean {
        return this.proxy.isAvailable();
    }

    /**
     * Execute a prompt via Mistral (Step 3 translation calls).
     * Falls back to default provider if Mistral is not configured.
     */
    private async completeMistral(request: LlmChatRequest): Promise<string> {
        if (this.proxy.isMistralAvailable()) {
            const config = this.proxy.getMistralConfig();
            return this.proxy.completeWithConfig(request, config);
        }
        // Fallback: Use default provider if Mistral not configured
        return this.proxy.complete(request);
    }

    // ========================================================================
    // Generic enrichment helper (M3)
    // ========================================================================

    /**
     * Generic enrichment method — builds request, calls proxy, parses, validates.
     * All enrichment methods delegate here to eliminate duplication.
     *
     * @param prompt - The prompt definition (system message, temperature, etc.)
     * @param buildUserMessage - Builder function for the user message
     * @param validator - Validation function to apply to the parsed JSON
     * @param methodName - For logging purposes
     * @param _useMistral - Reserved (Mistral routing handled at method level)
     * @param systemOverride - Optional system prompt override for content-type-specific prompts
     */
    private async enrichEntity<T>(
        prompt: LlmPromptDefinition,
        buildUserMessage: () => string | Promise<string>,
        validator: (raw: unknown) => T,
        methodName: string,
        _useMistral = false,
        systemOverride?: string,
    ): Promise<T | null> {
        if (!this.proxy.isAvailable()) return null;

        try {
            const userMessage = await buildUserMessage();

            const request: LlmChatRequest = {
                model: prompt.model || this.proxy.getConfig().model,
                messages: [
                    { role: 'system', content: systemOverride || prompt.system },
                    { role: 'user', content: userMessage },
                ],
                temperature: prompt.temperature,
                max_completion_tokens: prompt.maxCompletionTokens,
            };

            const rawContent = await this.proxy.complete(request);
            const json = extractJsonFromLlmResponse(rawContent);
            return validator(json);
        } catch (error) {
            this.logError(methodName, error);
            return null;
        }
    }

    // ========================================================================
    // Private helpers
    // ========================================================================

    /** M28: Extract repeated trait mapping pattern into a helper */
    private mapTraitsSummary(traits: { name: string; intensity: string; description?: string }[]): { name: string; intensity: string; description?: string }[] {
        return traits.map(t => ({ name: t.name, intensity: t.intensity, description: t.description }));
    }

    /** Generate Step 2 suggestions from static fallback data when LLM is unavailable or fails. */
    private async fallbackStep2(context: IdentityContext): Promise<SuggestionResult> {
        return this.fallbackService.generateSuggestions({
            scope: 'step2',
            context: {
                contentType: context.contentType,
                name: context.name,
                audience: context.audience,
                manifesto: context.manifesto,
                existingTraits: [],
            },
        });
    }

    /** Generate Step 3 suggestions from static fallback data when LLM is unavailable or fails. */
    private async fallbackStep3(context: VoiceContext): Promise<SuggestionResult> {
        return this.fallbackService.generateSuggestions({
            scope: 'step3',
            context: {
                contentType: context.contentType,
                name: context.name,
                audience: context.audience,
                existingTraits: context.traits.map(t => t.name),
            },
        });
    }

    /**
     * Validate and shape the raw LLM response from Prompt 3 (Document -> Full Playbook)
     * into a structured FullPlaybookResult.
     *
     * @param raw — Parsed JSON from the LLM response
     * @returns A validated FullPlaybookResult
     * @throws LlmParsingError if the response is not an object
     */
    private validateFullPlaybookResponse(raw: unknown): FullPlaybookResult {
        if (!raw || typeof raw !== 'object') {
            throw new LlmParsingError('Invalid full playbook response', JSON.stringify(raw), '');
        }
        const obj = raw as Record<string, unknown>;
        const identityRaw = (obj['identity'] || {}) as Record<string, unknown>;
        const voiceRaw = (obj['voice'] || {}) as Record<string, unknown>;
        const vocabularyRaw = (obj['vocabulary'] || {}) as Record<string, unknown>;

        const step2 = validateStep2Response({
            voiceStatement: voiceRaw['voiceStatement'],
            voiceCharacteristics: voiceRaw['voiceCharacteristics'],
            suggestedTraits: voiceRaw['traits'],
            guidelines: voiceRaw['guidelines'],
        });

        const step3 = validateStep3Response(vocabularyRaw);

        const confidence = typeof obj['confidence'] === 'number'
            ? Math.min(1, Math.max(0, obj['confidence']))
            : 0.5;

        return {
            identity: {
                name: String(identityRaw['name'] || ''),
                headline: identityRaw['headline'] ? String(identityRaw['headline']) : undefined,
                manifesto: String(identityRaw['manifesto'] || ''),
                contentType: String(identityRaw['contentType'] || 'marketing'),
                audience: identityRaw['audience'] ? String(identityRaw['audience']) : undefined,
                surface: identityRaw['surface'] ? String(identityRaw['surface']) : undefined,
            },
            step2,
            step3,
            confidence,
        };
    }

    /** Build a deterministic cache key from context using a simple hash (M14). */
    private buildCacheKey(context: object): string {
        const str = JSON.stringify(context);
        // djb2 hash — fast, deterministic, good distribution for cache keys
        let hash = 5381;
        for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0;
        }
        return `cache_${hash >>> 0}`;
    }

    /**
     * Log an LLM error with appropriate detail level (parsing errors include raw response excerpt).
     *
     * @param method — The calling method name for log context
     * @param error — The caught error
     */
    private logError(method: string, error: unknown): void {
        if (error instanceof LlmParsingError) {
            logger.warn(`[LLM] ${method}: Parsing failed —`, error.message);
            logger.debug(`[LLM] Raw response:`, error.rawResponse.substring(0, 500));
        } else if (error instanceof Error) {
            logger.warn(`[LLM] ${method}: ${error.name} —`, error.message);
        } else {
            logger.warn(`[LLM] ${method}: Unknown error`, error);
        }
    }
}
