/**
 * LLM Prompt Registry — Barrel re-export file
 *
 * All prompts are split into domain-specific modules for maintainability:
 *   - llm-prompt-context.ts     → Shared types, constants, helpers
 *   - llm-prompts/voice-dna     → P1 (Identity→Voice), P2 (Vocabulary), P3 (Delta)
 *   - llm-prompts/enrichment    → P6-P10 (Trait, Guideline, WordTheme, PhraseTheme, Pronoun)
 *   - llm-prompts/document-approach → P4 (Doc→Playbook), P5 (Approach), P11 (CustomType)
 *   - llm-prompts/review        → P12 (Edit Review), P13 (Vocabulary Review)
 *
 * Consumers should continue to import from this file for backward compatibility.
 */

// ── Shared Context ──────────────────────────────────────────────────────
export { getContentTypeTerms, type ContentTypeTerms } from './llm-prompt-context';

// ── Voice DNA (P1, P2, P3) ─────────────────────────────────────────────
export {
    buildIdentityToVoiceSystem,
    PROMPT_IDENTITY_TO_VOICE,
    buildIdentityToVoiceUserMessage,
    buildVoiceToVocabularySystem,
    PROMPT_VOICE_TO_VOCABULARY,
    buildVoiceToVocabularyUserMessage,
    buildVoiceDeltaToVocabularySystem,
    PROMPT_VOICE_DELTA_TO_VOCABULARY,
    buildVoiceDeltaToVocabularyUserMessage,
} from './llm-prompts/voice-dna.prompts';

// ── Document & Approach (P4, P5, P11) ───────────────────────────────────
export {
    buildDocumentToPlaybookSystem,
    PROMPT_DOCUMENT_TO_PLAYBOOK,
    buildDocumentToPlaybookUserMessage,
    PROMPT_CONTENT_TYPE_TO_APPROACH,
    buildContentTypeToApproachUserMessage,
    PROMPT_ANALYZE_CUSTOM_TYPE,
    buildAnalyzeCustomTypeUserMessage,
} from './llm-prompts/document-approach.prompts';

// ── Enrichment (P6–P10) ────────────────────────────────────────────────
export {
    buildEnrichTraitSystem,
    PROMPT_ENRICH_TRAIT,
    buildEnrichTraitUserMessage,
    buildEnrichGuidelineSystem,
    PROMPT_ENRICH_GUIDELINE,
    buildEnrichGuidelineUserMessage,
    buildEnrichWordThemeSystem,
    PROMPT_ENRICH_WORD_THEME,
    buildEnrichWordThemeUserMessage,
    buildEnrichPhraseThemeSystem,
    PROMPT_ENRICH_PHRASE_THEME,
    buildEnrichPhraseThemeUserMessage,
    buildEnrichPronounPolicySystem,
    PROMPT_ENRICH_PRONOUN_POLICY,
    buildEnrichPronounPolicyUserMessage,
} from './llm-prompts/enrichment.prompts';

// ── Review (P12, P13) ──────────────────────────────────────────────────
export {
    buildEditReviewSystem,
    PROMPT_EDIT_REVIEW,
    buildEditReviewUserMessage,
    type EditReviewPromptContext,
    buildVocabularyReviewSystem,
    PROMPT_VOCABULARY_REVIEW,
    buildVocabularyReviewUserMessage,
    type VocabularyReviewPromptContext,
} from './llm-prompts/review.prompts';
