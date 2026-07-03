// ============================================================================
// TRANSLATE MODELS — Core data types for the translation feature
// ============================================================================
// Domain types: Language, BrandVoice, Glossary, TranslationRequest/Response,
// and the translation pipeline response.
//
// Error handling → translate.errors.ts
// Insights types → insights.models.ts

// ── Core Domain Types ───────────────────────────────────────────────────────

/** Language — represents an available translation language. */
export interface Language {
    /** ISO 639-1 language code, e.g. 'en', 'de', 'fr' */
    code: string;
    /** English display name, e.g. 'German', 'French' */
    name: string;
    /** Name in the language itself, e.g. 'Deutsch', 'Français' */
    nativeName: string;
}

/**
 * Brand Voice — defines the tone/style of the translation.
 * Maps to a Playbook in the backend (id = playbookKey).
 */
export interface BrandVoice {
    /** Unique identifier (= playbookKey in backend) */
    id: string;
    /** Display name, e.g. 'Marketing', 'Formal', 'Casual' */
    name: string;
    /** Description of when to use this voice */
    description?: string;
    /** true = system default (cannot be deleted) */
    isDefault?: boolean;
    /** true = created by the customer */
    isCustom?: boolean;
    /** Creation timestamp */
    createdAt?: Date;
    /** Last update timestamp */
    updatedAt?: Date;
}

/** Glossary — collection of terms with fixed translations. */
export interface Glossary {
    /** Unique identifier */
    id: string;
    /** Name of the glossary, e.g. 'Technical Terms' */
    name: string;
    /** Description */
    description?: string;
    /** Number of entries in the glossary */
    termCount: number;
    /** Which language pairs does this glossary apply to? */
    languagePairs: LanguagePair[];
    /** Creation timestamp */
    createdAt?: Date;
    /** Last update timestamp */
    updatedAt?: Date;
}

/** Language Pair — defines a translation direction (e.g. en → de). */
export interface LanguagePair {
    /** Source language (from) */
    source: string;
    /** Target language (to) */
    target: string;
}

/** Glossary Term — a single entry in the glossary. */
export interface GlossaryTerm {
    id: string;
    glossaryId: string;
    sourceTerm: string;
    targetTerm: string;
    sourceLanguage: string;
    targetLanguage: string;
    notes?: string;
}

// ── API Request/Response ────────────────────────────────────────────────────

/** Translation request payload sent to POST /translate. */
export interface TranslationRequest {
    /** The text to translate */
    text: string;
    /** Source language (ISO code) */
    sourceLanguage: string;
    /** Target language (ISO code) */
    targetLanguage: string;
    /** Playbook key (maps to brand voice / translation style) */
    playbookKey: string;
    /** Glossary to apply (optional) */
    glossaryId?: string;
}

/**
 * Legacy translation response (pre-pipeline).
 * Kept for backward compatibility with mock mode.
 */
export interface TranslationResponse {
    id: string;
    originalText: string;
    translatedText: string;
    sourceLanguage: string;
    targetLanguage: string;
    voiceId?: string;
    glossaryId?: string;
    wordCount: number;
    characterCount: number;
    createdAt: Date;
}

// ── Translation Pipeline Response ───────────────────────────────────────────

/**
 * Translation Pipeline Response — returned by POST /v1/workspaces/:wsId/translate.
 * Contains the final refined translation and pipeline metadata.
 * Insights run separately (async) and are polled via GET /translate/:id/insights.
 */
export interface TranslationPipelineResponse {
    translatedText: string;
    sourceText: string;
    sourceLanguage: string;
    targetLanguage: string;
    playbookKey: string;
    wordCount: number;
    characterCount: number;
    /** Non-null if the translation came from the records table (0 LLM calls). */
    recordMatch: { id: string; targetText: string; reason: string; matchLayer: string } | null;
    /** Translation ID for insights polling — null for short text / record matches. */
    translationId: string | null;
    metadata: {
        pipelineVersion: string;
        translationModel: string;
        durationMs: number;
        stagesCompleted: string[];
        isShortText: boolean;
    };
}
