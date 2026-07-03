// ============================================================================
// PLAYBOOK DATA MODEL
// ============================================================================
//
// The Playbook is a Tone Generator for Translation Prompts.
// Users define structured fields (Tone Pillars, Rules, Vocabulary, Examples),
// and the system generates the prompt section for translation.
//
// Model v2: Simplified from 9-step wizard to 7-step wizard.
// Removed: fidelity/naturalness sliders, allowedRewrites, GlossaryConfiguration
// Added: CommunicationRule (replaces Rule), VocabularyConfiguration (replaces
//        ConstraintConfiguration), TranslationExample (Before/After),
//        TerminologyEntry, PronounPolicy, reviewer role
// ============================================================================

// === PLAYBOOK TEAM ROLES ===

/** Edit roles — who can modify playbook content (user role is read-only, cannot edit) */
export type PlaybookEditRole = 'primary_owner' | 'co_owner';

/** All roles including reviewer (can review/comment but not edit) */
export type PlaybookRole = 'primary_owner' | 'co_owner' | 'user' | 'reviewer';

/** A single member of a playbook team with role and capabilities */
export interface PlaybookTeamMember {
    /** Unique user ID — matches backend JWT userId for permission checks */
    memberId: string;
    /** Display name (denormalized from workspace member for rendering) */
    memberName: string;
    /** Two-letter initials for avatar display */
    memberInitials: string;
    /** Team role — determines edit/view/review permissions */
    role: PlaybookRole;
    /** Independent reviewer capability (orthogonal to role — any role can have canReview) */
    canReview: boolean;
    /** ISO date string — when this member was added to the team */
    addedAt: string;
    /** User ID of the person who added this member */
    addedByUserId: string;
}

/** Team composition for a playbook — one primary owner + collaborators */
export interface PlaybookTeam {
    /** User ID of the single primary owner (must match one member with role 'primary_owner') */
    primaryOwnerId: string;
    /** All team members including the primary owner */
    members: PlaybookTeamMember[];
}

/** Human-readable role labels for display in team management UI */
export const PLAYBOOK_ROLE_DISPLAY: Record<PlaybookRole, string> = {
    primary_owner: 'Primary Owner',
    co_owner: 'Co-Owner',
    user: 'User',
    reviewer: 'Reviewer'
};

/** Permission descriptions for each role — shown as tooltip/help text */
export const PLAYBOOK_ROLE_DESCRIPTIONS: Record<PlaybookRole, string> = {
    primary_owner: 'Full control, can transfer ownership',
    co_owner: 'Edit content, manage team',
    user: 'Access and use playbooks',
    reviewer: 'Review and comment, cannot edit'
};

/** Persisted lifecycle status values stored on the playbook governance object. */
export type PlaybookStorageStatus = 'Active' | 'Draft' | 'Archived';

/** UI lifecycle states shown to users. Locked is derived from governance.locked. */
export type PlaybookLifecycleStatus = 'Active' | 'Draft' | 'Locked';

// ============================================================================
// PLAYBOOK — Top-Level Interface
// ============================================================================

/**
 * Playbook — Top-level entity representing a complete translation tone profile.
 *
 * Contains all structured fields that define how content should be translated:
 * identity (name, headline, manifesto), voice DNA (tone pillars, rules),
 * vocabulary (words to use/avoid), examples (before/after), and governance metadata.
 */
export interface Playbook {
    /** Unique identifier — server-assigned UUID (format: 'playbook-{uuid}') */
    playbookKey: string;
    /** Short playbook name shown in the list and header (e.g., 'Marketing Voice') */
    name: string;
    /** One-line tagline/subtitle (e.g., 'Bold and energetic marketing content') */
    headline: string;
    /** Free-text brand manifesto — the core identity statement that drives LLM generation */
    manifesto: string;
    /** Optional background tint CSS color for playbook card styling */
    bgTint?: string;

    /** The primary output language for all LLM-generated content (terms, examples, translations).
     *  Uses language name (e.g., 'English', 'German', 'Spanish'). */
    language?: string;

    /** System default playbooks are hidden from the Playbooks page but available
     *  for decision attachment and translation voice selection */
    isSystemDefault?: boolean;

    /** Content type, surface, and audience this playbook targets */
    content: PlaybookContent;
    /** Translation fidelity mode (strict → transcreation spectrum) */
    translationIntent: TranslationIntent;
    /** Voice DNA: voice statement, characteristics, tone pillars */
    tone: ToneConfiguration;
    /** Communication rules/guidelines with priority levels */
    rules: CommunicationRule[];
    /** Bilingual key phrases organized by category */
    messaging: MessagingCategory[];
    /** Before/after translation examples organized by category */
    examples: TranslationExample[];
    /** Protected terms, forbidden words, recommended phrases, pronoun policies */
    vocabulary: VocabularyConfiguration;
    /** Reference documents (source/target language files) */
    references: ReferenceConfiguration;
    /** Version metadata: version ID, lock state, creator, timestamps */
    governance: GovernanceConfiguration;

    /** Translation review policy — how many reviewer approvals needed before a translation is approved */
    reviewConfig?: ReviewConfiguration;

    /** Team members who can edit/review this playbook */
    team?: PlaybookTeam;

    /** Whether auto-suggest is enabled for this playbook */
    autoSuggestEnabled?: boolean;
    /** Domain-specific keywords extracted for suggestion relevance */
    domainKeywords?: string[];
}

// ============================================================================
// REVIEW CONFIGURATION — Multi-reviewer policy for translations
// ============================================================================

/** Configures how many reviewer approvals a translation needs when using this playbook */
export interface ReviewConfiguration {
    /** Number of unique reviewer approvals required (1 = single reviewer, 2+ = multi-step) */
    readonly requiredApprovals: number;
    /** Legacy: flat list of stages (kept for backward compatibility on read) */
    readonly stages?: readonly ReviewStage[];
    /** Workflow columns — preferred format. Each column can hold 1+ stages (parallel branches) */
    readonly columns?: readonly WorkflowColumn[];
}

/** Node type for a workflow stage */
export type ReviewStageType = 'review' | 'insights' | 'gate';

// ── Stassy Analysis Stage Configuration ─────────────────────────────────

/** Check types available for Stassy Analysis stages */
export type InsightCheckType =
    | 'terminology'       // Checks against translation decisions (do-not-translate, preferred terms)
    | 'tone-consistency'  // Playbook voice & tone adherence
    | 'formatting'        // (Legacy — kept for backward compatibility, not shown in UI)
    | 'completeness'      // Nothing missing from source
    | 'grammar'           // Target language correctness
    | 'cultural-fit';     // Localization appropriateness

/** Available check types for UI display (Stassy Analysis configuration) */
export const INSIGHT_CHECK_TYPES: readonly { type: InsightCheckType; label: string; description: string }[] = [
    { type: 'terminology',      label: 'Decisions',        description: 'Validates against your translation decisions and terminology rules' },
    { type: 'tone-consistency', label: 'Playbook',         description: 'Checks voice, tone & communication rules from your playbook' },
    { type: 'completeness',     label: 'Completeness',     description: 'No source content dropped or truncated' },
    { type: 'grammar',          label: 'Grammar',          description: 'Target language grammar and syntax correctness' },
    { type: 'cultural-fit',     label: 'Cultural Fit',     description: 'Localization appropriateness for the target culture' },
];

/** Configuration for LLM-powered Insights stages */
export interface InsightsStageConfig {
    /** Which checks to run (subset of InsightCheckType) */
    readonly checkTypes: readonly InsightCheckType[];
    /** Run automatically when translation enters this stage (vs manually triggered) */
    readonly autoRun: boolean;
    /** Minimum score (0–100) to pass. Below this → stage blocks advancement */
    readonly minScore: number;
}

/** Default config for new Insights stages */
export const DEFAULT_INSIGHTS_CONFIG: InsightsStageConfig = {
    checkTypes: ['terminology', 'formatting', 'completeness'],
    autoRun: true,
    minScore: 80,
};

// ── Review Stage ────────────────────────────────────────────────────────

/** A single stage in the review workflow pipeline (e.g. "Linguistic Review", "Insights", "Sign-off Gate") */
export interface ReviewStage {
    /** Unique identifier for this stage (format: 'stage-{uuid}') */
    readonly id: string;
    /** Human-readable stage name (editable inline in the pipeline builder) */
    readonly name: string;
    /** Node type: review (human reviewer), insights (LLM-powered analysis), gate (final sign-off) */
    readonly type: ReviewStageType;
    /** User IDs of reviewers assigned to this stage (subset of team members with canReview).
     *  For 'review' and 'gate' stages. Insights stages typically have no reviewers (LLM-automated). */
    readonly reviewerIds: readonly string[];
    /** Workspace group IDs assigned to this stage. Members of these groups can act on the stage. */
    readonly groupIds: readonly string[];
    /** Number of approvals required in this stage before translation advances to the next */
    readonly requiredApprovals: number;
    /** Insights stage configuration — only present when type === 'insights' */
    readonly insightsConfig?: InsightsStageConfig;
}

/**
 * A column in the workflow pipeline. Contains 1+ stages.
 * Multiple stages in one column execute in parallel (Y-split).
 * All parallel stages must complete before advancing to the next column.
 */
export interface WorkflowColumn {
    /** Unique identifier for this column (format: 'col-{uuid}') */
    readonly id: string;
    /** Stages in this column. 1 = sequential, 2+ = parallel execution */
    readonly stages: readonly ReviewStage[];
}

/** LLM-generated suggestion for reviewer assignment to a workflow stage */
export interface ReviewerSuggestion {
    /** Member ID of the suggested reviewer */
    readonly memberId: string;
    /** Display name */
    readonly memberName: string;
    /** Two-letter initials */
    readonly memberInitials: string;
    /** Relevance score (0-1, higher = better match) */
    readonly score: number;
    /** LLM explanation of why this reviewer is recommended */
    readonly reasoning: string;
}

// ============================================================================
// CONTENT — What type of content this playbook applies to
// ============================================================================

/** Defines what type of content this playbook applies to */
export interface PlaybookContent {
    /** Content type — standard values from PLAYBOOK_CONTENT_TYPES or a custom string */
    type: string;
    /** Content surface/channel (e.g., 'website', 'app', 'print', 'push notification') */
    surface: string;
    /** Target audience description (e.g., 'young professionals', 'B2B decision makers') */
    audience: string;
    /** Free-text notes for additional content context */
    extraNotes?: string;
}

// ============================================================================
// TRANSLATION INTENT — How free should the translation be?
// ============================================================================

/** Controls how freely the translation may deviate from the source text */
export interface TranslationIntent {
    /** Translation fidelity mode — from literal ('strict') to creative ('transcreation') */
    mode: 'native' | 'strict' | 'balanced' | 'faithful' | 'transcreation';
    /** Whether to preserve source text structure (headings, lists, paragraphs) */
    preserveStructure: boolean;
}

// ============================================================================
// TONE — Voice DNA (the star feature)
// ============================================================================

/** Voice DNA — the star feature of the playbook. Defines tone, voice, and personality. */
export interface ToneConfiguration {
    /** Free-text voice narrative — the soul of the playbook in the user's own words */
    voiceStatement?: string;
    /** "We sound like…" statements — concrete voice characteristics */
    voiceCharacteristics?: VoiceCharacteristic[];
    /** Personality traits with intensity levels and example phrases */
    pillars: TonePillar[];
    /** @deprecated Use voiceCharacteristics instead */
    voiceDosAndDonts?: VoiceDoAndDont[];
    /** @deprecated Removed — different channels should be separate playbooks */
    contextualNotes?: string;
}

/** A single "We sound like…" statement that defines the brand voice */
export interface VoiceCharacteristic {
    /** The voice characteristic statement (e.g., 'We sound confident and energetic') */
    readonly statement: string;
    /** Whether this was generated by the LLM or manually added by the user */
    readonly origin?: ContentOrigin;
}

/** @deprecated Use VoiceCharacteristic instead — legacy do/don't pairs from v1 */
export interface VoiceDoAndDont {
    /** Positive voice behavior (e.g., 'Use active voice') */
    do: string;
    /** Negative voice behavior to avoid (e.g., 'Avoid passive constructions') */
    dont: string;
}

/** A personality trait that defines the brand's tone (e.g., 'Confident', 'Friendly') */
export interface TonePillar {
    /** Trait name (e.g., 'Confident', 'Empathetic') */
    readonly name: string;
    /** One-line description explaining what this trait means for the brand */
    readonly description: string;
    /** How strongly this trait should come through in content */
    readonly intensity?: 'subtle' | 'moderate' | 'strong';
    /** Classification: 'core' traits are non-negotiable, 'style' traits are nice-to-have */
    readonly tier?: 'core' | 'style';
    /** Example phrases that demonstrate this trait in action */
    readonly examplePhrases?: readonly string[];
    /** Whether this trait was LLM-generated or user-created */
    readonly origin?: ContentOrigin;
}

// ============================================================================
// RULES — Communication Rules (replaces Rule)
// ============================================================================

/** A writing guideline with category and priority (e.g., 'Active Language: Use active voice') */
export interface CommunicationRule {
    /** Rule category (e.g., 'Active Language', 'Sentence Style', 'Tone Priority') */
    readonly category: string;
    /** The actual guideline text describing what to do */
    readonly guideline: string;
    /** Enforcement level: 'must' = mandatory, 'should' = recommended, 'nice-to-have' = optional */
    readonly priority: 'must' | 'should' | 'nice-to-have';
    /** Whether this rule was LLM-generated or user-created */
    readonly origin?: ContentOrigin;
}

// ============================================================================
// MESSAGING — Bilingual key phrases (source + translation)
// ============================================================================

/** A single bilingual phrase pair (source language + optional translation) */
export interface MessagingPhrase {
    /** Source language phrase */
    readonly source: string;
    /** Pre-approved translation (optional — may be filled by translator) */
    readonly translated?: string;
}

/** A group of key phrases organized by category (e.g., 'Hero Lines', 'CTAs') */
export interface MessagingCategory {
    /** Category name (e.g., 'Hero Lines', 'Error Messages') */
    readonly type: string;
    /** Bilingual phrase pairs for this category */
    readonly examples: readonly MessagingPhrase[];
}

// ============================================================================
// EXAMPLES — Before/After Translation Examples (NEW)
// ============================================================================

/** A group of before/after translation examples organized by category */
export interface TranslationExample {
    /** Category name (e.g., 'Product Descriptions', 'Call-to-Action') */
    readonly category: string;
    /** Individual before/after example pairs */
    readonly examples: readonly BeforeAfterExample[];
}

/** A single before/after translation example showing source, translation, and reasoning */
export interface BeforeAfterExample {
    /** Original source text */
    readonly source: string;
    /** Approved/ideal translation */
    readonly translated?: string;
    /** Explanation of why this translation works (shown to translators) */
    readonly note?: string;
}

// ============================================================================
// CONTENT ORIGIN TRACKING — distinguish AI-generated from user-added content
// ============================================================================

/** Tracks whether a vocabulary item was generated by the LLM or manually added by the user.
 *  Items without an origin (legacy data) are treated as 'user' to protect existing content. */
export type ContentOrigin = 'llm' | 'user';

/** Safe accessor — treats missing origin as 'user' (conservative: never auto-delete unknown items). */
export function getContentOrigin(item: { origin?: ContentOrigin }): ContentOrigin {
    return item.origin ?? 'user';
}

// ============================================================================
// VOCABULARY — Protected terms, forbidden words, terminology, pronoun policies
// (replaces ConstraintConfiguration)
// ============================================================================

/** Complete vocabulary configuration — words to use, avoid, preserve, and translate */
export interface VocabularyConfiguration {
    /** Terms that must never be translated (brand names, product names, technical terms) */
    readonly doNotTranslate: readonly string[];
    /** Words/phrases to never use in content, with reasons */
    readonly forbiddenTerms: readonly ForbiddenTerm[];
    /** Source → preferred translation pairs for terminology consistency */
    readonly preferredTerminology: readonly TerminologyEntry[];
    /** Language-specific pronoun and formality policies */
    readonly pronounPolicies: readonly PronounPolicy[];
    /** Themed groups of recommended words/phrases to use */
    readonly recommendedPhrases: readonly RecommendedPhraseGroup[];
    /** Patterns that must always be preserved during translation (URLs, emails, etc.) */
    readonly alwaysPreserve: readonly string[];
    /** Regex patterns for placeholders that must not be altered (e.g., {name}, {{var}}) */
    readonly placeholderPatterns: readonly string[];
}

/** A themed group of recommended words/phrases (e.g., 'Dynamic Verbs': ['achieve', 'drive']) */
export interface RecommendedPhraseGroup {
    /** Theme/category name (e.g., 'Dynamic Verbs', 'Brand Terms') */
    readonly category: string;
    /** Individual words/phrases in this theme */
    readonly terms: readonly string[];
    /** Language these terms apply to (defaults to playbook language) */
    readonly language?: string;
    /** Whether this group was LLM-generated or user-created */
    readonly origin?: ContentOrigin;
}

/** A word or phrase that must never appear in content */
export interface ForbiddenTerm {
    /** The forbidden word or phrase */
    readonly term: string;
    /** Explanation of why this term should be avoided */
    readonly reason: string;
    /** Optional grouping category */
    readonly category?: string;
    /** Whether this term was LLM-suggested or user-added */
    readonly origin?: ContentOrigin;
}

/** A source term → preferred translation mapping for terminology consistency */
export interface TerminologyEntry {
    /** Source language term */
    readonly source: string;
    /** Preferred/approved translation */
    readonly preferred: string;
    /** Usage context (when to apply this terminology rule) */
    readonly context?: string;
    /** Target language for this entry */
    readonly language?: string;
    /** Whether this entry was LLM-suggested or user-added */
    readonly origin?: ContentOrigin;
}

/** Language-specific pronoun and formality policy (e.g., German: du/Sie, gender-neutral) */
export interface PronounPolicy {
    /** Target language name (e.g., 'German', 'French') */
    readonly language: string;
    /** Address formality level */
    readonly formality: 'formal' | 'informal';
    /** Gender handling strategy */
    readonly genderApproach: 'neutral' | 'masculine-default' | 'inclusive';
    /** Additional guidance notes for translators */
    readonly notes?: string;
    /** Whether this policy was LLM-suggested or user-added */
    readonly origin?: ContentOrigin;
}

// ============================================================================
// REFERENCES — Attached documents and injection config
// ============================================================================

/** Reference documents configuration — source and target language files for context extraction */
export interface ReferenceConfiguration {
    /** Source language name (e.g., 'English') */
    sourceLanguage: string;
    /** Target language name (e.g., 'German') */
    targetLanguage: string;
    /** Uploaded reference files in the source language */
    sourceDocs: string[];
    /** Uploaded reference files in the target language */
    targetDocs: string[];
    /** @deprecated Legacy field — kept for backward compatibility */
    packs: string[];
    /** @deprecated Legacy injection config — kept for backward compatibility */
    injection: {
        /** Whether reference injection is enabled */
        enabled: boolean;
        /** Maximum number of reference snippets to inject per translation */
        maxSnippets: number;
        /** Injection strategy (e.g., 'semantic', 'keyword') */
        strategy: string;
        /** Injection weight (0–1) */
        strength: number;
    };
}

// ============================================================================
// GOVERNANCE — Version metadata
// ============================================================================

/** Version and governance metadata for a playbook */
export interface GovernanceConfiguration {
    /** Unique version identifier (format: '{playbookKey}-{semver}') */
    versionId: string;
    /** Semantic version string (e.g., '1.0.0', '1.2.0') */
    version: string;
    /** Whether this playbook is locked from editing */
    locked: boolean;
    /** User ID of the playbook creator */
    createdByUserId: string;
    /** ISO date string — when the playbook was created */
    createdAt: string;
    /** User ID of the last editor (set on update) */
    lastEditedByUserId?: string;
    /** ISO date string — when the playbook was last edited */
    lastEditedAt?: string;
    /** Human-readable description of the last change */
    changeNote: string;
    /** Lifecycle status */
    status?: PlaybookStorageStatus;
}

// ============================================================================
// VERSIONING — See audit.models.ts for PlaybookVersion interface
// ============================================================================
// NOTE: PlaybookVersion interface is in audit.models.ts for the Audit Layer
// It uses a different structure (contentJson, diffJson, label, restoredFromVersionId)

// ============================================================================
// AUTO-GENERATE — LLM-based playbook generation from documents
// ============================================================================

/**
 * Result of LLM-based playbook auto-generation from uploaded documents.
 * Contains all generated fields that can populate the playbook form.
 */
export interface AutoGenResult {
    /** Generated brand identity fields */
    identity: {
        /** Suggested playbook name */
        name?: string;
        /** Suggested headline/tagline */
        headline?: string;
        /** Generated brand manifesto */
        manifesto?: string;
        /** Detected content type (e.g., 'marketing', 'support') */
        contentType?: string;
        /** Detected target audience */
        audience?: string;
        /** Detected content surface/channel */
        surface?: string;
        /** Language detected from the uploaded document */
        detectedLanguage?: string;
        /** Recommended translation approach based on content analysis */
        recommendedApproach?: 'native' | 'faithful' | 'balanced' | 'strict' | 'transcreation';
        /** LLM reasoning for the recommended approach */
        approachReason?: string;
    };
    /** Generated voice DNA (statement, characteristics, tone pillars) */
    tone: {
        /** Generated voice statement narrative */
        voiceStatement?: string;
        /** Generated "We sound like…" statements */
        voiceCharacteristics?: VoiceCharacteristic[];
        /** Generated personality traits */
        pillars?: TonePillar[];
    };
    /** Generated writing guidelines */
    rules?: CommunicationRule[];
    /** Generated vocabulary configuration */
    vocabulary?: {
        /** Terms to keep untranslated */
        doNotTranslate?: string[];
        /** Words to avoid with reasons */
        forbiddenTerms?: { term: string; reason: string }[];
        /** Themed word groups to use */
        recommendedPhrases?: { category: string; terms: string[] }[];
        /** Language-specific pronoun policies */
        pronounPolicies?: { language: string; formality: 'formal' | 'informal'; genderApproach: 'neutral' | 'masculine-default' | 'inclusive' }[];
    };
    /** Generated bilingual key phrases */
    messaging?: { type: string; examples: { source: string; translated: string }[] }[];
    /** Generated before/after translation examples */
    examples?: { category: string; examples: { source: string; translated: string; note: string }[] }[];
    /** LLM confidence score (0–1) for the overall generation quality */
    confidence: number;
    /** Source of this result — used for UI labeling (e.g., 'Generated by AI') */
    source?: 'llm' | 'api';
}

// ============================================================================
// LLM Suggestion Types — Step-Level Generation
// ============================================================================

/** Request payload for step-level LLM suggestion generation */
export interface SuggestionRequest {
    /** Which wizard step(s) to generate suggestions for */
    scope: 'step2' | 'step3' | 'full';
    /** Current playbook state — provides context for the LLM */
    context: SuggestionContext;
    /** Optional document text for reference-based generation */
    documentText?: string;
}

/** Context snapshot sent to the LLM for generating relevant suggestions */
export interface SuggestionContext {
    /** Content type (e.g., 'marketing', 'support', or a custom type) */
    contentType: string;
    /** Description of custom content type (only when contentType is not standard) */
    customContentTypeDescription?: string;
    /** Playbook name */
    name?: string;
    /** Target audience */
    audience?: string;
    /** Brand manifesto */
    manifesto?: string;
    /** Current voice statement */
    voiceStatement?: string;
    /** Names of existing tone pillars (for deduplication) */
    existingTraits?: string[];
    /** Existing communication rules (for deduplication) */
    existingRules?: { category: string; guideline: string }[];
    /** Existing vocabulary terms (for deduplication) */
    existingWords?: string[];
}

/** Combined result from step-level suggestion generation */
export interface SuggestionResult {
    /** Voice DNA suggestions (voice statement, characteristics, traits, guidelines) */
    step2?: Step2Suggestions;
    /** Vocabulary suggestions (words to use/avoid, examples, pronouns) */
    step3?: Step3Suggestions;
    /** LLM confidence score (0–1) */
    confidence: number;
}

/** Voice DNA suggestions generated by the LLM for Step 2 (Voice & Tone) */
export interface Step2Suggestions {
    /** Suggested voice statement narrative */
    voiceStatement?: string;
    /** Suggested "We sound like…" statements */
    voiceCharacteristics?: { statement: string }[];
    /** Suggested personality traits with full detail */
    suggestedTraits?: SuggestedTrait[];
    /** Suggested writing guidelines */
    guidelines?: SuggestedGuideline[];
}

/** A single LLM-suggested personality trait with reasoning */
export interface SuggestedTrait {
    /** Trait name (e.g., 'Confident') */
    name: string;
    /** One-line description */
    description: string;
    /** Recommended intensity level */
    intensity: 'subtle' | 'moderate' | 'strong';
    /** Example phrases demonstrating this trait */
    examplePhrases: string[];
    /** LLM reasoning for why this trait fits the brand */
    reason?: string;
}

/** A single LLM-suggested writing guideline with reasoning */
export interface SuggestedGuideline {
    /** Guideline category (e.g., 'Active Language') */
    category: string;
    /** The guideline text */
    guideline: string;
    /** Recommended priority level */
    priority: 'must' | 'should' | 'nice-to-have';
    /** LLM reasoning for why this guideline is recommended */
    reason?: string;
}

/** Vocabulary suggestions generated by the LLM for Step 3 (Words & Terms) */
export interface Step3Suggestions {
    /** Themed word groups to add (e.g., 'Dynamic Verbs': ['achieve', 'drive']) */
    wordsToUse?: { category: string; terms: string[]; reason?: string }[];
    /** Words to avoid with reasons */
    wordsToAvoid?: { term: string; reason: string }[];
    /** Terms that should never be translated */
    keepInOriginal?: string[];
    /** Bilingual key phrase pairs organized by category */
    keyPhrases?: { category: string; pairs: { source: string; translated: string }[] }[];
    /** Before/after translation examples */
    translationExamples?: { category: string; examples: { source: string; translated: string; note: string }[] }[];
}

// ============================================================================
// FORM HELPERS — 7-Step Wizard
// ============================================================================

/** The 7 wizard steps in the playbook creation/edit form */
export type PlaybookFormStep =
    | 'brand-identity'
    | 'voice-dna'
    | 'vocabulary'
    | 'address-gender'
    | 'references'
    | 'team'
    | 'review';

// ============================================================================
// RE-EXPORTS — Static data constants (extracted to playbook-data.constants.ts)
//
// All existing imports from playbook.models.ts continue to work unchanged.
// ============================================================================

export {
    PLAYBOOK_CONTENT_TYPES,
    TRANSLATION_MODES,
    PLAYBOOK_LANGUAGES,
    COMMON_PRESERVE_PATTERNS,
    COMMUNICATION_RULE_CATEGORIES,
    COUNTRY_NAME_TO_LANGUAGE,
    SUGGESTED_GUIDELINES,
    VOICE_STATEMENT_PLACEHOLDER,
} from './playbook-data.constants';
