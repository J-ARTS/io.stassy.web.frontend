// ============================================================================
// LLM PROMPT CONTEXT — Shared types, constants, and helpers for prompt builders
// ============================================================================
// Extracted from llm-prompt.registry.ts. Used by all prompt domain files.

import { LlmPromptDefinition, CustomTypeAnalysis, EditReviewResponse } from './llm.models';
import { sanitizeLlmInput, sanitizeLlmArray } from '../../../shared/utils/llm-sanitize.util';

/**
 * Base context type shared across all LLM prompt builders.
 * Every enrichment/generation prompt receives at least these fields
 * to ground the LLM in the playbook's identity.
 */
export interface BaseLlmContext {
    /** Playbook / brand / entity name. */
    name: string;
    /** The manifesto or purpose statement text. */
    manifesto: string;
    /** Optional one-line headline / positioning statement. */
    headline?: string;
    /** Content type identifier (e.g. 'marketing', 'legal', 'manual', or a custom string). */
    contentType: string;
    /** Target audience description. */
    audience?: string;
    /** Output language for the LLM response (e.g. 'English', 'German'). */
    language?: string;
    /** Translation mode (e.g. 'native', 'balanced', 'strict'). */
    translationMode?: string;
    /** The user's voice statement narrative. */
    voiceStatement?: string;
}

// ============================================================================
// Content-Type Terminology
// ============================================================================

/**
 * Content-type-aware terminology labels used in prompt templates.
 * Each content type uses domain-appropriate language in its LLM prompts.
 */
export interface ContentTypeTerms {
    /** Entity label (e.g. "Brand", "Organization", "Product", "System"). */
    entityLabel: string;
    /** Manifesto/purpose field label (e.g. "Brand Manifesto", "Documentation Purpose"). */
    manifestoLabel: string;
    /** Traits section label (e.g. "Brand traits", "Documentation traits"). */
    traitsLabel: string;
    /** Voice context phrase (e.g. "brand voice", "documentation voice"). */
    voiceContext: string;
    /** Specialist role description (e.g. "brand voice strategist", "technical writing consultant"). */
    roleDescription: string;
}

/** Built-in content-type terminology mappings for known content domains. */
export const CONTENT_TYPE_TERMS: Record<string, ContentTypeTerms> = {
    marketing: {
        entityLabel: 'Brand',
        manifestoLabel: 'Brand Manifesto',
        traitsLabel: 'Brand traits',
        voiceContext: 'brand voice',
        roleDescription: 'brand voice strategist',
    },
    support: {
        entityLabel: 'Service',
        manifestoLabel: 'Service Mission',
        traitsLabel: 'Service traits',
        voiceContext: 'service voice',
        roleDescription: 'customer service voice consultant',
    },
    manual: {
        entityLabel: 'Organization',
        manifestoLabel: 'Documentation Purpose',
        traitsLabel: 'Documentation traits',
        voiceContext: 'documentation voice',
        roleDescription: 'technical writing consultant',
    },
    legal: {
        entityLabel: 'Organization',
        manifestoLabel: 'Legal Framework',
        traitsLabel: 'Compliance traits',
        voiceContext: 'legal voice',
        roleDescription: 'legal translation specialist',
    },
    'app-ui': {
        entityLabel: 'Product',
        manifestoLabel: 'Product Voice Statement',
        traitsLabel: 'UI traits',
        voiceContext: 'product voice',
        roleDescription: 'UI/UX writing consultant',
    },
    'display-hmi': {
        entityLabel: 'System',
        manifestoLabel: 'Display Purpose',
        traitsLabel: 'Display traits',
        voiceContext: 'system voice',
        roleDescription: 'HMI localization specialist',
    },
};

/** Fallback terminology labels used when no content type matches. */
export const DEFAULT_TERMS: ContentTypeTerms = {
    entityLabel: 'Organization',
    manifestoLabel: 'Purpose Statement',
    traitsLabel: 'Key traits',
    voiceContext: 'content voice',
    roleDescription: 'translation voice consultant',
};

/**
 * Resolve content-type-aware terminology labels for prompt templates.
 *
 * @param contentType — Content type key (e.g. 'marketing', 'legal'). Falls back to defaults.
 * @returns ContentTypeTerms with domain-appropriate labels
 */
export function getContentTypeTerms(contentType?: string): ContentTypeTerms {
    if (!contentType) return DEFAULT_TERMS;
    return CONTENT_TYPE_TERMS[contentType.toLowerCase()] || DEFAULT_TERMS;
}

// ============================================================================
// Audience-Aware Trait Weighting (injected into P1 system prompt)
// ============================================================================

/**
 * Pattern-matched audience segments and their trait weighting adjustments.
 * Each entry maps a regex pattern (e.g. B2B, youth, developer) to a rule string
 * that instructs the LLM how to weight voice dimensions for that audience.
 */
export const AUDIENCE_TRAIT_RULES: { pattern: RegExp; rule: string }[] = [
    { pattern: /\b(b2b|enterprise|corporate|executive)\b/i,
      rule: 'Increase Authority and Formality dimensions. Reduce Approachability unless the manifesto explicitly calls for it.' },
    { pattern: /\b(youth|gen[\s-]?z|teen|young adult)\b/i,
      rule: 'Increase Approachability and Energy dimensions. Use conversational, informal trait names.' },
    { pattern: /\b(developer|engineer|technical)\b/i,
      rule: 'Increase Authority/Expertise dimension. Traits should reflect precision and domain competence.' },
    { pattern: /\b(senior|elderly|retired|50\+|60\+)\b/i,
      rule: 'Increase Emotional Warmth. Use moderate Energy (not frenetic). Formality should be respectful but not stiff.' },
    { pattern: /\b(consumer|b2c|shopper|buyer)\b/i,
      rule: 'Increase Approachability. Traits should feel accessible and relatable.' },
    { pattern: /\b(patient|healthcare|medical)\b/i,
      rule: 'Increase Emotional Warmth and Purpose dimensions. Authority must feel reassuring, not intimidating.' },
    { pattern: /\b(internal|employee|staff)\b/i,
      rule: 'Increase Approachability. Conversational tone is appropriate. Reduce formality unless HR/legal content.' },
];

/**
 * Build audience-specific trait weighting rules for injection into the P1 system prompt.
 *
 * @param audience — Target audience description to match against known patterns
 * @returns Formatted rules string for system prompt injection, or empty string if no match
 */
export function getAudienceTraitRules(audience?: string): string {
    if (!audience) return '';
    const matches = AUDIENCE_TRAIT_RULES
        .filter(r => r.pattern.test(audience))
        .map(r => `  - ${r.rule}`);
    if (matches.length === 0) return '';
    return `\nAUDIENCE WEIGHTING (adjust trait dimensions based on audience):\n${matches.join('\n')}\n`;
}

// ============================================================================
// Content-Type Anti-Patterns (injected into P1 and P2 system prompts)
// ============================================================================

/**
 * Content-type-specific anti-patterns for voice/tone prompts (P1).
 * Each entry lists bad patterns the LLM should avoid when generating traits and guidelines.
 */
export const CONTENT_TYPE_ANTI_PATTERNS: Record<string, string[]> = {
    marketing: [
        'Cliche trait names like "Innovative", "Premium", "Bold", "Authentic", "Cutting-Edge" — these apply to every brand.',
        'Generic example phrases like "Experience the difference" or "Your journey starts here".',
    ],
    legal: [
        'Ambiguous modifiers like "reasonable", "appropriate", "adequate" — legal text requires precise, defined terms.',
        'Informal or colloquial trait names — legal voice traits must convey authority and precision.',
        'Example phrases that lack binding language or defined-term references.',
    ],
    manual: [
        'Inconsistent action verbs — do not mix "click", "press", "tap", "select" without defining which to use.',
        'Trait names that prioritize personality over clarity (e.g., "Witty" or "Bold" for a technical manual).',
        'Example phrases that are ambiguous about the action or reference.',
    ],
    support: [
        'Blame-shifting language patterns (e.g., traits that sound authoritative but dismissive).',
        'Trait names that lack empathy (e.g., "Efficient" without warmth — support needs both).',
        'Example phrases that assume the user caused the problem.',
    ],
    'app-ui': [
        'Verbose labels over 3 words — UI traits must prioritize brevity.',
        'Trait names that encourage long copy (e.g., "Storytelling", "Narrative") — UI space is limited.',
        'Example phrases longer than 40 characters.',
    ],
    'display-hmi': [
        'Any trait that encourages verbosity — display text must be ultra-compact.',
        'Example phrases exceeding 15 characters per line.',
        'Words over 12 characters unless an abbreviation strategy is specified.',
    ],
};

/** Anti-patterns common to all content types (P1 voice/tone prompts). */
export const BASE_ANTI_PATTERNS: string[] = [
    'Two traits in the same dimension (see dimension list above).',
    'Vague guidelines like "Write well", "Be engaging", "Use appropriate tone". Every guideline must be actionable: a translator reading it must know exactly what to DO differently.',
];

/** Fallback anti-patterns used when no content-type-specific patterns exist. */
export const DEFAULT_ANTI_PATTERNS: string[] = [
    'Cliche trait names like "Innovative", "Premium", "Bold", "Authentic", "Cutting-Edge" — these apply to every organization.',
    'Generic example phrases like "Experience the difference" or "Your journey starts here".',
    ...BASE_ANTI_PATTERNS,
];

/**
 * Get anti-patterns list for a content type (P1 voice/tone prompts).
 *
 * @param contentType — Content type key (e.g. 'marketing', 'legal'). Falls back to defaults.
 * @returns Array of anti-pattern strings for the given content type
 */
export function getAntiPatterns(contentType?: string): string[] {
    const specific = contentType ? CONTENT_TYPE_ANTI_PATTERNS[contentType.toLowerCase()] : undefined;
    return specific ? [...specific, ...BASE_ANTI_PATTERNS] : DEFAULT_ANTI_PATTERNS;
}

/**
 * Content-type-specific anti-patterns for vocabulary prompts (P2).
 * Each entry lists bad patterns the LLM should avoid when generating vocabulary items.
 */
export const CONTENT_TYPE_ANTI_PATTERNS_VOCAB: Record<string, string[]> = {
    marketing: [
        'Generic "Words to Use" like "innovative", "premium", "quality", "excellent" — these fit every brand.',
        '"Words to Avoid" without a trait-connected reason.',
        'Translation examples where the "note" field just restates what changed instead of explaining WHY.',
    ],
    legal: [
        'Informal vocabulary suggestions — legal translations need precise, defined-term vocabulary.',
        '"Words to Avoid" that are actually required legal terms (e.g., "shall", "notwithstanding").',
        'Translation examples that sacrifice legal precision for readability.',
    ],
    manual: [
        'Inconsistent verb choices in "Words to Use" — pick one action verb per concept and stick with it.',
        'Emotional or marketing-style vocabulary in a documentation context.',
        'Translation examples that add personality at the expense of instructional clarity.',
    ],
    support: [
        'Authoritative vocabulary that sounds dismissive — support words must be warm AND competent.',
        '"Words to Avoid" that block empathetic language.',
        'Translation examples that sound robotic or template-like.',
    ],
    'app-ui': [
        'Long words or phrases in "Words to Use" — every term should work within UI width constraints.',
        'Category names that are too abstract (e.g., "Positive Vibes") — use action-oriented categories.',
        'Translation examples longer than typical UI string lengths (40 chars).',
    ],
    'display-hmi': [
        'Any word in "Words to Use" exceeding 12 characters without an abbreviation.',
        'Category names that encourage full sentences — display text uses labels and fragments.',
        'Translation examples that include articles, punctuation, or filler words.',
    ],
};

/** Anti-patterns common to all content types (P2 vocabulary prompts). */
export const BASE_ANTI_PATTERNS_VOCAB: string[] = [
    '"Keep in Original" entries that are common English words, not entity-specific terms.',
];

/** Fallback anti-patterns for vocabulary prompts when no content-type-specific patterns exist. */
export const DEFAULT_ANTI_PATTERNS_VOCAB: string[] = [
    'Generic "Words to Use" like "innovative", "premium", "quality", "excellent" — these fit every organization.',
    '"Words to Avoid" without a trait-connected reason.',
    'Translation examples where the "note" field just restates what changed instead of explaining WHY.',
    ...BASE_ANTI_PATTERNS_VOCAB,
];

/**
 * Get anti-patterns list for a content type (P2 vocabulary prompts).
 *
 * @param contentType — Content type key (e.g. 'marketing', 'legal'). Falls back to defaults.
 * @returns Array of vocabulary anti-pattern strings for the given content type
 */
export function getAntiPatternsVocab(contentType?: string): string[] {
    const specific = contentType ? CONTENT_TYPE_ANTI_PATTERNS_VOCAB[contentType.toLowerCase()] : undefined;
    return specific ? [...specific, ...BASE_ANTI_PATTERNS_VOCAB] : DEFAULT_ANTI_PATTERNS_VOCAB;
}

// ============================================================================
// Dimension Examples Per Content Type (injected into P1 system prompt)
// ============================================================================

/** Example trait names for each voice dimension, used as hints in P1 system prompts. */
export interface DimensionExamples {
    emotionalWarmth: string;
    authority: string;
    energy: string;
    approachability: string;
    purpose: string;
}

/** Per-content-type dimension example trait names injected into the P1 system prompt. */
export const CONTENT_TYPE_DIMENSION_EXAMPLES: Record<string, DimensionExamples> = {
    marketing: {
        emotionalWarmth: 'Sympathetic, Nurturing, Welcoming, Aspirational',
        authority: 'Confident, Trustworthy, Category-Leading',
        energy: 'Energetic, Dynamic, Momentum-Driven',
        approachability: 'Conversational, Casual, Relatable',
        purpose: 'Solution-Oriented, Empowering, Lifestyle-Enabling',
    },
    legal: {
        emotionalWarmth: 'Respectful, Considerate, Fair-Minded',
        authority: 'Binding, Definitive, Precedent-Based, Jurisdictionally-Grounded',
        energy: 'Measured, Deliberate, Methodical',
        approachability: 'Plain-Language, Accessible, Reader-Friendly',
        purpose: 'Compliance-Driven, Rights-Protecting, Obligation-Defining',
    },
    manual: {
        emotionalWarmth: 'Patient, Supportive, Non-Intimidating',
        authority: 'Precise, Standards-Referenced, Verified',
        energy: 'Step-Oriented, Methodical, Sequential',
        approachability: 'Clear, Jargon-Aware, Beginner-Accessible',
        purpose: 'Educational, Safety-First, Task-Completing',
    },
    support: {
        emotionalWarmth: 'Empathetic, Reassuring, Acknowledging',
        authority: 'Knowledgeable, Reliable, Solution-Confident',
        energy: 'Responsive, Attentive, Prompt',
        approachability: 'Friendly, Conversational, Non-Judgmental',
        purpose: 'Resolution-Focused, Customer-Advocating, Trust-Building',
    },
    'app-ui': {
        emotionalWarmth: 'Encouraging, Forgiving (on errors), Celebratory (on success)',
        authority: 'Clear, Unambiguous, Predictable',
        energy: 'Snappy, Immediate, Action-Ready',
        approachability: 'Conversational, Informal, Helper-Like',
        purpose: 'Task-Enabling, Friction-Reducing, Guiding',
    },
    'display-hmi': {
        emotionalWarmth: 'Neutral (display text is informational, not emotional)',
        authority: 'Definitive, System-Authoritative, Unambiguous',
        energy: 'Compact, Instant-Read, Scannable',
        approachability: 'Impersonal, Status-Oriented, Label-Like',
        purpose: 'Safety-Critical, State-Communicating, Actionable',
    },
};

/** Fallback dimension examples used when no content-type-specific examples exist. */
export const DEFAULT_DIMENSION_EXAMPLES: DimensionExamples = {
    emotionalWarmth: 'Sympathetic, Nurturing, Welcoming',
    authority: 'Confident, Trustworthy, Precise',
    energy: 'Energetic, Calm, Steady',
    approachability: 'Conversational, Professional, Casual',
    purpose: 'Solution-Oriented, Empowering, Educational',
};

/**
 * Get dimension-specific example trait names for a content type (P1 system prompt injection).
 *
 * @param contentType — Content type key (e.g. 'marketing', 'legal'). Falls back to defaults.
 * @returns DimensionExamples with example trait names per voice dimension
 */
export function getDimensionExamples(contentType?: string): DimensionExamples {
    if (!contentType) return DEFAULT_DIMENSION_EXAMPLES;
    return CONTENT_TYPE_DIMENSION_EXAMPLES[contentType.toLowerCase()] || DEFAULT_DIMENSION_EXAMPLES;
}

// ============================================================================
// Vocabulary Category Hints Per Content Type (injected into P2 system prompt)
// ============================================================================

/** Suggested vocabulary category names per content type, injected into the P2 system prompt. */
export const CONTENT_TYPE_VOCAB_CATEGORY_HINTS: Record<string, string[]> = {
    marketing: ['Dynamic Verbs', 'User-Centered Phrases', 'Emotional Anchors', 'Domain Language'],
    legal: ['Obligation Terms', 'Permission Terms', 'Defined-Term Vocabulary', 'Procedural Language'],
    manual: ['Action Verbs', 'Structure Markers', 'Safety Vocabulary', 'Component Terminology'],
    support: ['Empathy Phrases', 'Resolution Verbs', 'Acknowledgment Language', 'Next-Step Prompts'],
    'app-ui': ['Action Labels', 'Status Feedback', 'Navigation Terms', 'Error Language'],
    'display-hmi': ['Status Labels', 'Action Labels', 'Alert Vocabulary', 'Abbreviated Forms'],
};

/**
 * Get suggested vocabulary category names for a content type (P2 system prompt injection).
 *
 * @param contentType — Content type key (e.g. 'marketing', 'legal')
 * @returns Formatted suggestion string for system prompt injection, or empty string
 */
export function getVocabCategoryHints(contentType?: string): string {
    const hints = contentType ? CONTENT_TYPE_VOCAB_CATEGORY_HINTS[contentType.toLowerCase()] : undefined;
    if (!hints?.length) return '';
    return ` Suggested category themes for this content type: ${hints.map(h => `"${h}"`).join(', ')}.`;
}

// ============================================================================
// Surface-Aware Rules (injected into P1, P2, P8 system prompts)
// ============================================================================

/** A surface-specific rule set matched by regex against a delivery surface description. */
export interface SurfaceRule {
    pattern: RegExp;
    p1Rules: string;
    p2Rules: string;
    p8Rules: string;
}

/**
 * Pattern-matched delivery surface rules for P1 (voice), P2 (vocabulary), and P8 (examples).
 * Each entry maps a regex (e.g. push notification, email, mobile app) to surface-specific
 * instructions injected into the corresponding system prompts.
 */
export const SURFACE_RULES: SurfaceRule[] = [
    {
        pattern: /\bpush\s*notif/i,
        p1Rules: 'SURFACE (Push Notification): Extreme brevity is required. Guidelines MUST include max character limits (50-70 chars). Traits should favor conciseness and immediacy. Voice tone must cut through notification noise.',
        p2Rules: 'SURFACE (Push Notification): All vocabulary must work within 50-70 character limits. "Words to Use" should be short, high-impact words. Translation examples must demonstrate compression techniques.',
        p8Rules: 'SURFACE (Push Notification): All example translations must fit within 50-70 characters. Demonstrate compression.',
    },
    {
        pattern: /\bprint\b/i,
        p1Rules: 'SURFACE (Print): Formal register is appropriate. Guidelines should address typographic conventions. Voice can be more measured — print readers expect complete sentences.',
        p2Rules: 'SURFACE (Print): Vocabulary can be richer and more nuanced than digital. Translation examples should show print-appropriate phrasing (no CTAs like "Click here").',
        p8Rules: 'SURFACE (Print): Examples should use print-appropriate language — no digital CTAs, proper punctuation, complete sentences.',
    },
    {
        pattern: /\bemail\b/i,
        p1Rules: 'SURFACE (Email): Guidelines MUST address subject line writing (max 50 chars, front-loaded keywords). Voice should balance professional with engaging — emails compete for attention.',
        p2Rules: 'SURFACE (Email): Include subject-line-appropriate vocabulary. Translation examples should include at least one subject line example. Flag spam-trigger words in "Words to Avoid".',
        p8Rules: 'SURFACE (Email): Include at least one subject line translation example (max 50 chars).',
    },
    {
        pattern: /\b(mobile\s*app|app)\b/i,
        p1Rules: 'SURFACE (Mobile App): Guidelines should address character limits for buttons (15-20 chars), navigation labels (2-3 words), and toast messages (1 line). Traits should favor conciseness.',
        p2Rules: 'SURFACE (Mobile App): All vocabulary must work within mobile UI constraints. "Words to Use" should be short action verbs.',
        p8Rules: 'SURFACE (Mobile App): Translation examples must fit mobile UI constraints — button text under 20 chars, toast messages under 1 line.',
    },
    {
        pattern: /\b(website|web|landing\s*page)\b/i,
        p1Rules: 'SURFACE (Website): Consider SEO-friendly language in guidelines. Voice should work across hero sections, body copy, and CTAs.',
        p2Rules: 'SURFACE (Website): Include SEO-relevant terms in "Words to Use". Translation examples should cover hero text, CTAs, and body copy variations.',
        p8Rules: 'SURFACE (Website): Include examples across different page sections — hero headline, CTA button, body paragraph.',
    },
    {
        pattern: /\b(hmi|display|dashboard|instrument\s*cluster)\b/i,
        p1Rules: 'SURFACE (HMI/Display): Reinforce: Latin 15 chars/line, CJK 10 chars/line, no punctuation, aggressive abbreviation.',
        p2Rules: 'SURFACE (HMI/Display): All terms must fit within 15-character line limits. Include abbreviation mappings.',
        p8Rules: 'SURFACE (HMI/Display): All examples must fit 15-char line limits. Show abbreviation strategies.',
    },
    {
        pattern: /\b(social\s*media|instagram|facebook|twitter|tiktok|linkedin)\b/i,
        p1Rules: 'SURFACE (Social Media): Voice should be platform-aware — informal, engaging, hashtag-friendly. Guidelines should address character limits per platform.',
        p2Rules: 'SURFACE (Social Media): Include platform-specific vocabulary. Translation examples should show social-media-native phrasing with hashtag handling.',
        p8Rules: 'SURFACE (Social Media): Examples should feel native to social feeds — conversational, engaging, with appropriate hashtag preservation.',
    },
];

/**
 * Get surface-specific rules for a given prompt type.
 * Matches the surface string against known patterns and returns relevant rules.
 *
 * @param surface — The delivery surface description (e.g. "push notification", "email")
 * @param prompt — Which prompt the rules are for ('p1' voice, 'p2' vocabulary, 'p8' examples)
 * @returns Formatted rules string for system prompt injection, or empty string
 */
export function getSurfaceRules(surface: string | undefined, prompt: 'p1' | 'p2' | 'p8'): string {
    if (!surface) return '';
    const key = `${prompt}Rules` as const;
    const matches = SURFACE_RULES
        .filter(r => r.pattern.test(surface))
        .map(r => r[key]);
    if (matches.length === 0) return '';
    return '\n' + matches.join('\n') + '\n';
}

// ============================================================================
// Content-Type Few-Shot Examples (P1 and P2)
// ============================================================================

/** A single few-shot example pairing an input scenario with the expected output format. */
export interface FewShotExample { input: string; output: string; }

/** Per-content-type few-shot examples for P1 (Identity -> Voice & Tone) system prompts. */
export const P1_FEW_SHOT_EXAMPLES: Record<string, FewShotExample> = {
    marketing: {
        input: 'Brand "TrailBlaze", Manifesto: "We build gear for people who live outside. Not the Instagram version — the muddy, sweaty, grinning-at-the-summit version. Our products are tested on real trails by real people.", Content Type: marketing, Audience: outdoor enthusiasts',
        output: `- voiceStatement: "We speak like a trail companion — direct, energetic, and unpretentious. We celebrate effort over perfection and make every adventurer feel like they belong."
- Trait "Trail-Tested" (strong) — dimension: Authority. "We reference real conditions, real terrain, real weather." Example: "Getestet auf dem Trail, nicht im Labor"
- Trait "Warm & Inclusive" (moderate) — dimension: Emotional warmth. "We welcome everyone to the outdoors." Example: "Dein erster Gipfel zaehlt genauso"
- Trait "Energetic" (strong) — dimension: Energy/pace. "Short sentences. Active verbs." Example: "Raus. Rauf. Weiter."
- Trait "Honest" (moderate) — dimension: Purpose. "We do not oversell." Example: "TrailBlaze Jacke — 200 km getestet, null Kompromisse"
Notice: Each trait covers a DIFFERENT dimension. Each example references the brand or its specific world. Traits are derived from manifesto language, not generic marketing labels.`,
    },
    legal: {
        input: 'Organization "DataShield GmbH", Legal Framework: "We protect data subjects\' rights through transparent, enforceable privacy policies. Every clause must withstand regulatory scrutiny across EU jurisdictions.", Content Type: legal, Audience: B2B compliance officers',
        output: `- voiceStatement: "We write binding language that protects — precise, transparent, and jurisdictionally grounded."
- Trait "Jurisdictionally Grounded" (strong) — dimension: Authority. "Every obligation references specific legal bases." Example: "gemaess Art. 6 Abs. 1 lit. a DSGVO"
- Trait "Transparent" (moderate) — dimension: Purpose. "We explain obligations in plain language alongside legal terms." Example: "Ihre Rechte im Ueberblick"
- Trait "Measured" (subtle) — dimension: Energy. "Deliberate pacing — no urgency language, no marketing cadence."
Notice: No informal language. Traits serve legal precision, not personality.`,
    },
    manual: {
        input: 'Organization "MakerBot", Documentation Purpose: "We help makers build with confidence. Every instruction is tested, numbered, and illustrated.", Content Type: manual, Audience: hobbyist makers',
        output: `- voiceStatement: "We guide step by step — clear, patient, and safety-first."
- Trait "Step-Verified" (strong) — dimension: Authority. "Every instruction has been tested end-to-end." Example: "Schritt 3: Duese auf 200 Grad vorheizen"
- Trait "Safety-Conscious" (moderate) — dimension: Purpose. "Warnings precede the action, never follow it." Example: "Vorsicht: Heisse Oberflaeche — Schutzhandschuhe tragen"
- Trait "Patient" (moderate) — dimension: Emotional warmth. "We never assume prior knowledge."
Notice: Traits serve instructional clarity. No marketing energy.`,
    },
    support: {
        input: 'Service "CloudSync Support", Service Mission: "We turn frustrated users into confident ones. Every reply acknowledges the problem, explains the fix, and confirms resolution.", Content Type: support, Audience: SaaS users',
        output: `- voiceStatement: "We sound like a knowledgeable colleague — calm, empathetic, and solution-focused."
- Trait "Resolution-Driven" (strong) — dimension: Purpose. "Every message moves toward a fix." Example: "Das Problem ist geloest — Ihr Sync laeuft wieder"
- Trait "Acknowledging" (moderate) — dimension: Emotional warmth. "We name the frustration before the fix." Example: "Wir verstehen, dass das aergerlich ist"
- Trait "Clear" (moderate) — dimension: Authority. "Steps are numbered, jargon is explained."
Notice: Traits prioritize empathy + resolution. No upselling language.`,
    },
    'app-ui': {
        input: 'Product "TaskFlow", Product Voice Statement: "We help teams ship faster with less friction. Every screen should feel like it knows what you need next.", Content Type: app-ui, Audience: product teams',
        output: `- voiceStatement: "We sound helpful and immediate — every label guides the next action."
- Trait "Action-First" (strong) — dimension: Energy. "Labels start with verbs." Example: "Aufgabe erstellen"
- Trait "Friction-Aware" (moderate) — dimension: Purpose. "Error messages suggest fixes, not blame." Example: "Nochmal versuchen — Verbindung pruefen"
- Trait "Concise" (strong) — dimension: Approachability. "No label exceeds 3 words if possible." Example: "Aenderungen gespeichert"
Notice: Traits serve UI constraints. Every example fits typical button/label widths.`,
    },
    'display-hmi': {
        input: 'System "EcoDrive", Display Purpose: "Dashboard messages for electric vehicle drivers — battery, motor, and charging status. Every character counts on a 128x64 pixel display.", Content Type: display-hmi, Audience: vehicle operators',
        output: `- voiceStatement: "We communicate system state in minimal characters — precise, scannable, no filler."
- Trait "Ultra-Compact" (strong) — dimension: Approachability. "15 chars max per line." Example: "Batt niedrig"
- Trait "System-Authoritative" (strong) — dimension: Authority. "Status is definitive, not suggestive." Example: "Motor Temp hoch"
- Trait "Safety-Prioritized" (moderate) — dimension: Purpose. "Critical alerts use fewest words." Example: "STOPP Ueberhitz"
Notice: No personality traits. Every example fits 15-char display lines.`,
    },
};

/** Per-content-type few-shot examples for P2 (Voice -> Vocabulary) system prompts. */
export const P2_FEW_SHOT_EXAMPLES: Record<string, FewShotExample> = {
    marketing: {
        input: 'Brand: "TrailBlaze", Traits: Trail-Tested (strong), Warm & Inclusive (moderate), Energetic (strong), Honest (moderate). Target: German.',
        output: `Good "Words to Use":
- "Trail Language" (DE): ["Gipfel", "Tour", "Strecke", "Terrain", "Wetter"] — Reason: "Grounds copy in the real outdoor experience — aligns with Trail-Tested trait"
- "Active Verbs" (DE): ["erleben", "entdecken", "meistern", "trotzen", "starten"] — Reason: "Energetic trait demands forward-moving verbs"
Good "Words to Avoid":
- "revolutionaer" — "Conflicts with Honest trait; we show real proof, not hyperbole"
- "exklusiv" — "Conflicts with Warm & Inclusive trait; we welcome everyone"
Good Translation Example:
- Source: "Check out our new waterproof jacket — built for any weather."
- Translated: "Entdecke unsere neue wetterfeste Jacke — getestet bei Regen, Wind und Schnee."
- Note: "'Check out' → 'Entdecke' (Energetic: active verb). 'built for any weather' → concrete conditions (Trail-Tested + Honest)."`,
    },
    legal: {
        input: 'Organization: "DataShield GmbH", Traits: Jurisdictionally Grounded (strong), Transparent (moderate), Measured (subtle). Target: German.',
        output: `Good "Words to Use":
- "Obligation Terms" (DE): ["gemaess", "verpflichtet", "massgeblich", "verbindlich"] — Reason: "Jurisdictionally Grounded: enforceable language"
- "Permission Terms" (DE): ["berechtigt", "darf", "steht zu", "hat Anspruch auf"] — Reason: "Clear rights language"
Good "Words to Avoid":
- "zeitnah" — "Ambiguous timeline; legal text requires specific deadlines (Measured trait)"
- "grundsaetzlich" — "Introduces exceptions; conflicts with Transparent trait"
Good Translation Example:
- Source: "The user agrees to the processing of personal data."
- Translated: "Die nutzende Person erklaert sich mit der Verarbeitung personenbezogener Daten einverstanden."
- Note: "Gender-neutral 'nutzende Person'. 'agrees' → 'erklaert sich einverstanden' (binding legal phrasing, Jurisdictionally Grounded)."`,
    },
    manual: {
        input: 'Organization: "MakerBot", Traits: Step-Verified (strong), Safety-Conscious (moderate), Patient (moderate). Target: German.',
        output: `Good "Words to Use":
- "Action Verbs" (DE): ["einsetzen", "entfernen", "anschliessen", "pruefen", "sicherstellen"] — Reason: "Step-Verified: consistent imperative verbs"
- "Structure Markers" (DE): ["Schritt", "Hinweis", "Vorsicht", "siehe auch"] — Reason: "Patient trait: clear navigation aids"
Good "Words to Avoid":
- "einfach" — "Dismisses difficulty; conflicts with Patient trait — what's easy depends on skill level"
Good Translation Example:
- Source: "Insert the nozzle and tighten clockwise."
- Translated: "Duese einsetzen und im Uhrzeigersinn festziehen."
- Note: "Imperative form, no pronoun needed. 'Insert' → 'einsetzen' (consistent verb choice, Step-Verified)."`,
    },
    support: {
        input: 'Service: "CloudSync Support", Traits: Resolution-Driven (strong), Acknowledging (moderate), Clear (moderate). Target: German.',
        output: `Good "Words to Use":
- "Empathy Phrases" (DE): ["Wir verstehen", "Das tut uns leid", "Wir kuemmern uns"] — Reason: "Acknowledging trait: name the frustration"
- "Resolution Verbs" (DE): ["beheben", "loesen", "wiederherstellen", "pruefen"] — Reason: "Resolution-Driven: action-oriented fixes"
Good "Words to Avoid":
- "leider" — "Overused and passive; conflicts with Resolution-Driven — move to solutions, don't dwell"
Good Translation Example:
- Source: "Sorry for the trouble. Our team is looking into it."
- Translated: "Wir entschuldigen uns — unser Team arbeitet bereits an der Loesung."
- Note: "'looking into it' → 'arbeitet bereits an der Loesung' (Resolution-Driven: active fix, not passive investigation)."`,
    },
    'app-ui': {
        input: 'Product: "TaskFlow", Traits: Action-First (strong), Friction-Aware (moderate), Concise (strong). Target: German.',
        output: `Good "Words to Use":
- "Action Labels" (DE): ["erstellen", "speichern", "oeffnen", "bestaetigen", "weiter"] — Reason: "Action-First: verb-led labels"
- "Status Feedback" (DE): ["gespeichert", "fertig", "aktualisiert", "bereit"] — Reason: "Concise: single-word confirmations"
Good "Words to Avoid":
- "Vorgang" — "Too abstract for UI; conflicts with Action-First — be specific about what action"
Good Translation Example:
- Source: "Are you sure you want to delete this item?"
- Translated: "Dieses Element wirklich loeschen?"
- Note: "Dropped 'Are you sure' — dialog context implies confirmation. Concise trait: 50% shorter."`,
    },
    'display-hmi': {
        input: 'System: "EcoDrive", Traits: Ultra-Compact (strong), System-Authoritative (strong), Safety-Prioritized (moderate). Target: German.',
        output: `Good "Words to Use":
- "Status Labels": ["OK", "Err", "Warn", "Aktiv", "Aus", "Bereit"] — Reason: "Ultra-Compact: max 6 chars each"
- "Action Labels": ["Start", "Stop", "Reset", "Test", "Auto"] — Reason: "Ultra-Compact: universal abbreviations"
Good "Words to Avoid":
- "Konfiguration" — "14 chars, exceeds display limit. Use 'Konfig' or 'Setup'"
Good Translation Example:
- Source: "Engine temperature too high"
- Translated: "Motor Temp hoch"
- Note: "Dropped article, abbreviated Temperature→Temp, no period. Fits 15-char line (Ultra-Compact)."`,
    },
};

/**
 * Format a few-shot example block for injection into a system prompt.
 *
 * @param examples — The content-type-keyed example map (e.g. P1_FEW_SHOT_EXAMPLES)
 * @param contentType — Content type key to look up; falls back to 'marketing'
 * @param label — Optional label for the example section header (default: 'quality benchmark')
 * @returns Formatted few-shot example string ready for system prompt injection
 */
export function getFewShotExample(examples: Record<string, FewShotExample>, contentType?: string, label?: string): string {
    const key = contentType?.toLowerCase() || 'marketing';
    const example = examples[key] || examples['marketing'];
    return `FEW-SHOT EXAMPLE (${label || 'quality benchmark'}):

Input: ${example.input}

Good output (condensed):
${example.output}`;
}

// ============================================================================
// Shared Utilities
// ============================================================================

/**
 * Resolve the effective output language: explicit language > English.
 *
 * @param language — Explicit language override (e.g. 'German', 'French')
 * @returns The resolved language string, defaulting to 'English'
 */
export function resolveOutputLanguage(language?: string): string {
    if (language) return language;
    return 'English';
}

/**
 * Build common brand context lines shared across all enrichment prompt builders.
 * Avoids duplicating Brand/Headline/Manifesto/ContentType/Audience/Mode/Voice lines.
 *
 * @param context — The base LLM context containing identity fields
 * @param opts — Optional overrides for manifesto truncation limit and target language inclusion
 * @returns Array of formatted context lines ready for prompt assembly
 */
export function buildBrandContextLines(context: BaseLlmContext, opts?: {
    manifestoLimit?: number;
    includeTargetLanguage?: boolean;
}): string[] {
    const terms = getContentTypeTerms(context.contentType);
    const lines: string[] = [];
    lines.push(`${terms.entityLabel}: ${sanitizeLlmInput(context.name, 200)}`);
    if (context.headline) lines.push(`Headline: ${sanitizeLlmInput(context.headline, 500)}`);
    lines.push(`${terms.manifestoLabel}: ${sanitizeLlmInput(context.manifesto, opts?.manifestoLimit ?? 1500)}`);
    lines.push(`Content Type: ${sanitizeLlmInput(context.contentType, 200)}`);
    if (context.audience) lines.push(`Audience: ${sanitizeLlmInput(context.audience, 300)}`);
    if (opts?.includeTargetLanguage) {
        lines.push(`Target Language: ${resolveOutputLanguage(context.language)}`);
    }
    if (context.translationMode) lines.push(`Translation Mode: ${sanitizeLlmInput(context.translationMode, 100)}`);
    if (context.voiceStatement) lines.push(`Voice Statement: ${sanitizeLlmInput(context.voiceStatement, 500)}`);
    return lines;
}

/**
 * Append formatted trait lines to an existing lines array for prompt assembly.
 *
 * @param lines — Mutable array of prompt lines to append to
 * @param traits — Voice traits with name, intensity, and optional description
 * @param limit — Maximum number of traits to include (default: 5)
 * @param contentType — Content type for resolving the traits section label
 */
export function appendTraitLines(lines: string[], traits: { name: string; intensity: string; description?: string }[], limit = 5, contentType?: string): void {
    if (traits.length > 0) {
        const terms = getContentTypeTerms(contentType);
        lines.push(``);
        lines.push(`${terms.traitsLabel}:`);
        for (const t of traits.slice(0, limit)) {
            lines.push(`- ${sanitizeLlmInput(t.name, 200)} (${sanitizeLlmInput(t.intensity, 50)})${t.description ? ': ' + sanitizeLlmInput(t.description, 100) : ''}`);
        }
    }
}

