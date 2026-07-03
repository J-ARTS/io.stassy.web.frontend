// ============================================================================
// VOICE DNA PROMPTS — P1 (Identity→Voice), P2 (Voice→Vocabulary), P3 (Vocab Delta)
// ============================================================================
// Prompt templates are loaded from the prompt registry (DB).
// Builder functions assemble dynamic variables and resolve them into templates.

import { LlmPromptDefinition, CustomTypeAnalysis } from '../llm.models';
import { sanitizeLlmInput } from '../../../../shared/utils/llm-sanitize.util';
import {
    getContentTypeTerms,
    getDimensionExamples,
    getAntiPatterns,
    getAntiPatternsVocab,
    getVocabCategoryHints,
    getSurfaceRules,
    getFewShotExample,
    P1_FEW_SHOT_EXAMPLES,
    P2_FEW_SHOT_EXAMPLES,
    BASE_ANTI_PATTERNS,
    BASE_ANTI_PATTERNS_VOCAB,
    getAudienceTraitRules,
    resolveOutputLanguage,
} from '../llm-prompt-context';
import { PromptService } from '../../../../core/services/prompt.service';

// ============================================================================
// Prompt 1: Identity → Voice & Tone Draft
// ============================================================================

/**
 * Build the system prompt for Prompt 1: Identity -> Voice & Tone.
 * Assembles content-type-aware terminology, dimension examples, audience weighting,
 * surface rules, anti-patterns, few-shot examples, and cascade awareness instructions.
 */
export async function buildIdentityToVoiceSystem(
    promptService: PromptService,
    contentType?: string,
    audience?: string,
    surface?: string,
    customAnalysis?: CustomTypeAnalysis,
    outputLanguage?: string,
): Promise<string> {
    const lang = outputLanguage || 'English';
    const terms = customAnalysis
        ? { entityLabel: customAnalysis.entityLabel, manifestoLabel: customAnalysis.manifestoLabel, traitsLabel: customAnalysis.traitsLabel, voiceContext: customAnalysis.voiceContext, roleDescription: customAnalysis.roleDescription }
        : getContentTypeTerms(contentType);
    const effectiveFewShotType = customAnalysis?.recommendedFewShotDomain || contentType;
    const dims = customAnalysis?.dimensionExamples || getDimensionExamples(contentType);
    const antiPats = customAnalysis?.antiPatterns?.length ? [...customAnalysis.antiPatterns, ...BASE_ANTI_PATTERNS] : getAntiPatterns(contentType);

    return promptService.resolveTemplate('wizard.voice-dna.identity-to-voice', 'system', {
        lang,
        roleDescription: terms.roleDescription,
        brandPrefix: contentType === 'marketing' ? "a brand's" : 'the',
        voiceContext: terms.voiceContext,
        entityLabelLower: terms.entityLabel.toLowerCase(),
        manifestoLabelLower: terms.manifestoLabel.toLowerCase(),
        dimEmotionalWarmth: dims.emotionalWarmth,
        dimAuthority: dims.authority,
        dimEnergy: dims.energy,
        dimApproachability: dims.approachability,
        dimPurpose: dims.purpose,
        audienceTraitRules: getAudienceTraitRules(audience),
        surfaceRules: getSurfaceRules(surface, 'p1'),
        antiPatterns: antiPats.map(p => `- ${p}`).join('\n'),
        fewShotExample: getFewShotExample(P1_FEW_SHOT_EXAMPLES, effectiveFewShotType, 'this is the quality level to aim for'),
    });
}

/** Default prompt definition for Prompt 1: Identity -> Voice & Tone. */
export const PROMPT_IDENTITY_TO_VOICE: LlmPromptDefinition = {
    id: 'identity-to-voice',
    version: '2.1.0',
    temperature: 0.55,
    maxCompletionTokens: 4096,
    system: '', // Loaded from DB at runtime via buildIdentityToVoiceSystem()
};

/**
 * Builds the user prompt for Prompt 1: Identity -> Voice & Tone.
 */
export async function buildIdentityToVoiceUserMessage(
    promptService: PromptService,
    context: {
        name: string;
        headline?: string;
        manifesto: string;
        contentType: string;
        customContentType?: string;
        surface?: string;
        audience?: string;
        language?: string;
        translationMode?: string;
        existingUserTraits?: { name: string; description: string }[];
        existingUserGuidelines?: { category: string; guideline: string }[];
    },
): Promise<string> {
    const outputLang = resolveOutputLanguage(context.language);
    const terms = getContentTypeTerms(context.contentType);

    // Identity block
    const identityLines = [
        `${terms.entityLabel}: ${sanitizeLlmInput(context.name, 200)}`,
    ];
    if (context.headline) identityLines.push(`Headline: ${sanitizeLlmInput(context.headline, 500)}`);
    identityLines.push(`${terms.manifestoLabel}: ${sanitizeLlmInput(context.manifesto, 2000)}`);
    identityLines.push(`Content Type: ${sanitizeLlmInput(context.contentType, 200)}${context.customContentType ? ` (${sanitizeLlmInput(context.customContentType, 200)})` : ''}`);
    if (context.surface) identityLines.push(`Surface: ${sanitizeLlmInput(context.surface, 300)}`);
    if (context.audience) identityLines.push(`Audience: ${sanitizeLlmInput(context.audience, 300)}`);
    identityLines.push(`Output Language: ${outputLang}`);
    identityLines.push(`Translation Mode: ${context.translationMode || 'native'}`);

    // Cascade awareness sections
    const cascadeLines: string[] = [];
    if (context.existingUserTraits?.length) {
        cascadeLines.push('');
        cascadeLines.push('[EXISTING_USER_TRAITS]');
        cascadeLines.push('The user has manually defined these voice traits (PRESERVE — do not duplicate or contradict):');
        for (const t of context.existingUserTraits) {
            const desc = t.description ? `: ${sanitizeLlmInput(t.description, 500)}` : '';
            cascadeLines.push(`- ${sanitizeLlmInput(t.name, 100)}${desc}`);
        }
        cascadeLines.push('[/EXISTING_USER_TRAITS]');
    }
    if (context.existingUserGuidelines?.length) {
        cascadeLines.push('');
        cascadeLines.push('[EXISTING_USER_GUIDELINES]');
        cascadeLines.push('The user has manually defined these guidelines (PRESERVE — do not duplicate or contradict):');
        for (const g of context.existingUserGuidelines) {
            cascadeLines.push(`- ${sanitizeLlmInput(g.category, 100)}: ${sanitizeLlmInput(g.guideline, 500)}`);
        }
        cascadeLines.push('[/EXISTING_USER_GUIDELINES]');
    }

    return promptService.resolveTemplate('wizard.voice-dna.identity-to-voice', 'user', {
        entityLabelLower: terms.entityLabel.toLowerCase(),
        identityBlock: identityLines.join('\n'),
        cascadeSection: cascadeLines.join('\n'),
    });
}

// ============================================================================
// Prompt 2: Voice & Tone → Words & Examples Draft
// ============================================================================

/**
 * Builds the system prompt for Prompt 2: Voice & Tone -> Words & Terms.
 */
export async function buildVoiceToVocabularySystem(
    promptService: PromptService,
    contentType?: string,
    surface?: string,
    customAnalysis?: CustomTypeAnalysis,
    outputLanguage?: string,
): Promise<string> {
    const lang = outputLanguage || 'English';
    const terms = customAnalysis
        ? { entityLabel: customAnalysis.entityLabel, manifestoLabel: customAnalysis.manifestoLabel, traitsLabel: customAnalysis.traitsLabel, voiceContext: customAnalysis.voiceContext, roleDescription: customAnalysis.roleDescription }
        : getContentTypeTerms(contentType);
    const effectiveFewShotType = customAnalysis?.recommendedFewShotDomain || contentType;
    const vocabHints = customAnalysis?.vocabCategoryHints?.length
        ? ` Suggested category themes for this content type: ${customAnalysis.vocabCategoryHints.map(h => `"${h}"`).join(', ')}.`
        : getVocabCategoryHints(contentType);
    const antiPatsVocab = customAnalysis?.antiPatterns?.length ? [...customAnalysis.antiPatterns, ...BASE_ANTI_PATTERNS_VOCAB] : getAntiPatternsVocab(contentType);

    return promptService.resolveTemplate('wizard.voice-dna.voice-to-vocabulary', 'system', {
        lang,
        brandPrefix: contentType === 'marketing' ? "a brand's" : 'the',
        voiceContext: terms.voiceContext,
        entityLabelLower: terms.entityLabel.toLowerCase(),
        manifestoLabelLower: terms.manifestoLabel.toLowerCase(),
        vocabHints,
        surfaceRules: getSurfaceRules(surface, 'p2'),
        antiPatterns: antiPatsVocab.map(p => `- ${p}`).join('\n'),
        fewShotExample: getFewShotExample(P2_FEW_SHOT_EXAMPLES, effectiveFewShotType),
    });
}

/** Default prompt definition for Prompt 2: Voice & Tone -> Words & Terms. */
export const PROMPT_VOICE_TO_VOCABULARY: LlmPromptDefinition = {
    id: 'voice-to-vocabulary',
    version: '2.1.0',
    temperature: 0.5,
    maxCompletionTokens: 4096,
    system: '', // Loaded from DB at runtime via buildVoiceToVocabularySystem()
};

/**
 * Builds the user prompt for Prompt 2: Voice & Tone -> Words & Terms.
 */
export async function buildVoiceToVocabularyUserMessage(
    promptService: PromptService,
    context: {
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
    },
): Promise<string> {
    const outputLang = resolveOutputLanguage(context.language);
    const terms = getContentTypeTerms(context.contentType);

    // Identity + voice block
    const lines = [
        `${terms.entityLabel}: ${sanitizeLlmInput(context.name, 200)}`,
        `Content Type: ${sanitizeLlmInput(context.contentType, 200)}${context.customContentType ? ` (${sanitizeLlmInput(context.customContentType, 200)})` : ''}`,
    ];
    if (context.surface) lines.push(`Surface: ${sanitizeLlmInput(context.surface, 300)}`);
    if (context.headline) lines.push(`Headline: ${sanitizeLlmInput(context.headline, 500)}`);
    if (context.audience) lines.push(`Audience: ${sanitizeLlmInput(context.audience, 300)}`);
    lines.push(`Output Language: ${outputLang}`);
    if (context.translationMode) lines.push(`Translation Mode: ${context.translationMode}`);
    lines.push('');
    if (context.manifesto) lines.push(`${terms.manifestoLabel}: ${sanitizeLlmInput(context.manifesto, 1500)}`);
    lines.push(`Voice Statement: ${sanitizeLlmInput(context.voiceStatement || 'Not defined', 500)}`);
    lines.push('');
    lines.push('Traits:');
    for (const t of context.traits) {
        lines.push(`- ${sanitizeLlmInput(t.name, 200)} (${sanitizeLlmInput(t.intensity, 50)}): ${sanitizeLlmInput(t.description || '', 500)}`);
    }
    lines.push('');
    lines.push('Writing Guidelines:');
    for (const g of context.guidelines) {
        lines.push(`- [${sanitizeLlmInput(g.category, 200)}]: ${sanitizeLlmInput(g.guideline, 500)}`);
    }

    return promptService.resolveTemplate('wizard.voice-dna.voice-to-vocabulary', 'user', {
        entityLabelLower: terms.entityLabel.toLowerCase(),
        contentBlock: lines.join('\n'),
    });
}

// ============================================================================
// Prompt 2b: Voice Delta → Vocabulary Additions (Incremental Generation)
// ============================================================================

/**
 * Builds the system prompt for Prompt 2b: Voice Delta -> Vocabulary Additions.
 */
export async function buildVoiceDeltaToVocabularySystem(
    promptService: PromptService,
    outputLanguage?: string,
): Promise<string> {
    const lang = outputLanguage || 'English';
    return promptService.resolveTemplate('wizard.voice-dna.voice-delta-vocabulary', 'system', {
        lang,
    });
}

/** Default prompt definition for Prompt 2b: Voice Delta -> Vocabulary Additions. */
export const PROMPT_VOICE_DELTA_TO_VOCABULARY: LlmPromptDefinition = {
    id: 'voice-delta-to-vocabulary',
    version: '1.0.0',
    temperature: 0.4,
    maxCompletionTokens: 2048,
    system: '', // Loaded from DB at runtime
};

/**
 * Builds the user prompt for Prompt 2b: Delta vocabulary generation.
 */
export async function buildVoiceDeltaToVocabularyUserMessage(
    promptService: PromptService,
    context: {
        name: string;
        contentType: string;
        language?: string;
        manifesto?: string;
        headline?: string;
        voiceStatement?: string;
        existingTraits?: { name: string; intensity?: string; description?: string }[];
        existingGuidelines?: { category: string; guideline: string }[];
        addedTraits: { name: string; intensity?: string; description?: string }[];
        addedGuidelines: { category: string; guideline: string }[];
        existingWordsToUse: { category: string; terms: readonly string[] }[];
        existingWordsToAvoid: { term: string }[];
        existingDoNotTranslate: readonly string[];
    },
): Promise<string> {
    const outputLang = resolveOutputLanguage(context.language);

    // Identity block
    const identityLines = [
        `Brand: ${sanitizeLlmInput(context.name, 200)}`,
        `Content Type: ${sanitizeLlmInput(context.contentType, 200)}`,
        `Output Language: ${outputLang}`,
    ];
    if (context.headline) identityLines.push(`Headline: ${sanitizeLlmInput(context.headline, 500)}`);
    if (context.manifesto) identityLines.push(`Manifesto: ${sanitizeLlmInput(context.manifesto, 1500)}`);

    // Existing voice context
    const contextLines: string[] = ['--- EXISTING VOICE CONTEXT (for coherence) ---'];
    if (context.voiceStatement) {
        contextLines.push(`Voice Statement: ${sanitizeLlmInput(context.voiceStatement, 1000)}`);
    }
    if (context.existingTraits?.length) {
        contextLines.push('Existing Traits:');
        for (const t of context.existingTraits) {
            contextLines.push(`- ${sanitizeLlmInput(t.name, 200)} (${sanitizeLlmInput(t.intensity || 'moderate', 50)}): ${sanitizeLlmInput(t.description || '', 500)}`);
        }
    }
    if (context.existingGuidelines?.length) {
        contextLines.push('Existing Guidelines:');
        for (const g of context.existingGuidelines) {
            contextLines.push(`- [${sanitizeLlmInput(g.category, 200)}]: ${sanitizeLlmInput(g.guideline, 500)}`);
        }
    }

    // Delta section
    const deltaLines: string[] = ['--- DELTA (newly added — generate vocabulary ONLY for these) ---'];
    if (context.addedTraits.length > 0) {
        deltaLines.push('New Traits:');
        for (const t of context.addedTraits) {
            deltaLines.push(`- ${sanitizeLlmInput(t.name, 200)} (${sanitizeLlmInput(t.intensity || 'moderate', 50)}): ${sanitizeLlmInput(t.description || '', 500)}`);
        }
    }
    if (context.addedGuidelines.length > 0) {
        deltaLines.push('New Guidelines:');
        for (const g of context.addedGuidelines) {
            deltaLines.push(`- [${sanitizeLlmInput(g.category, 200)}]: ${sanitizeLlmInput(g.guideline, 500)}`);
        }
    }

    // Existing vocabulary
    const vocabLines: string[] = ['--- EXISTING VOCABULARY (do NOT duplicate these) ---'];
    if (context.existingWordsToUse.length > 0) {
        vocabLines.push('Existing word themes:');
        for (const g of context.existingWordsToUse) {
            vocabLines.push(`- ${sanitizeLlmInput(g.category, 200)}: ${g.terms.map(t => sanitizeLlmInput(t, 200)).join(', ')}`);
        }
    }
    if (context.existingWordsToAvoid.length > 0) {
        vocabLines.push(`Existing forbidden words: ${context.existingWordsToAvoid.map(t => sanitizeLlmInput(t.term, 200)).join(', ')}`);
    }
    if (context.existingDoNotTranslate.length > 0) {
        vocabLines.push(`Existing keep-in-original: ${context.existingDoNotTranslate.map(t => sanitizeLlmInput(t, 200)).join(', ')}`);
    }

    return promptService.resolveTemplate('wizard.voice-dna.voice-delta-vocabulary', 'user', {
        identityBlock: identityLines.join('\n'),
        voiceContextSection: contextLines.join('\n'),
        deltaSection: deltaLines.join('\n'),
        vocabularySection: vocabLines.join('\n'),
    });
}
