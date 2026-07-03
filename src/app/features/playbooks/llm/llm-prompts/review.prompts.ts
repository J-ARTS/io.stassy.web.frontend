// ============================================================================
// REVIEW PROMPTS — P12 (Edit Review), P13 (Vocabulary Review)
// ============================================================================
// Prompt templates are loaded from the prompt registry (DB).
// Builder functions assemble dynamic variables and resolve them into templates.

import { LlmPromptDefinition } from '../llm.models';
import { sanitizeLlmInput } from '../../../../shared/utils/llm-sanitize.util';
import {
    getContentTypeTerms,
    resolveOutputLanguage,
} from '../llm-prompt-context';
import { PromptService } from '../../../../core/services/prompt.service';

// ============================================================================
// Prompt 11: Edit Review — Full item-level review for edit-mode cascade
// ============================================================================

/**
 * Builds the system prompt for Prompt 11: Edit Review.
 */
export async function buildEditReviewSystem(
    promptService: PromptService,
    contentType?: string,
    outputLanguage?: string,
): Promise<string> {
    const lang = outputLanguage || 'English';
    const terms = getContentTypeTerms(contentType);
    return promptService.resolveTemplate('wizard.review.edit-review', 'system', {
        lang,
        roleDescription: terms.roleDescription,
        entityLabelLower: terms.entityLabel.toLowerCase(),
        voiceContext: terms.voiceContext,
    });
}

/** Default prompt definition for Prompt 11: Edit Review (edit-mode cascade). */
export const PROMPT_EDIT_REVIEW: LlmPromptDefinition = {
    id: 'edit-review',
    version: '1.0.0',
    temperature: 0.45,
    maxCompletionTokens: 4096,
    system: '', // Loaded from DB at runtime
};

/** Context for the edit review prompt */
export interface EditReviewPromptContext {
    name: string;
    headline?: string;
    manifesto: string;
    contentType: string;
    customContentType?: string;
    surface?: string;
    audience?: string;
    language?: string;
    translationMode?: string;
    voiceStatement?: string;
    existingCharacteristics: { statement: string; origin: 'user' | 'llm' }[];
    existingTraits: { name: string; description: string; intensity: string; examplePhrases?: readonly string[]; origin: 'user' | 'llm' }[];
    existingGuidelines: { category: string; guideline: string; priority: string; origin: 'user' | 'llm' }[];
    previousIdentity?: {
        headline?: string;
        manifesto?: string;
        contentType?: string;
        surface?: string;
        audience?: string;
        language?: string;
    };
}

/**
 * Builds the user prompt for Prompt 11: Edit Review.
 */
export async function buildEditReviewUserMessage(
    promptService: PromptService,
    context: EditReviewPromptContext,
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

    // Identity changes
    const changeLines: string[] = [];
    if (context.previousIdentity) {
        const prev = context.previousIdentity;
        if (prev.headline !== undefined && prev.headline !== (context.headline || '')) {
            changeLines.push(`Headline: "${sanitizeLlmInput(prev.headline, 200)}" → "${sanitizeLlmInput(context.headline || '', 200)}"`);
        }
        if (prev.manifesto !== undefined && prev.manifesto !== context.manifesto) {
            changeLines.push(`Manifesto: "${sanitizeLlmInput(prev.manifesto, 200)}" → "${sanitizeLlmInput(context.manifesto.slice(0, 200), 200)}"`);
        }
        if (prev.contentType !== undefined && prev.contentType !== context.contentType) {
            changeLines.push(`Content Type: "${sanitizeLlmInput(prev.contentType, 100)}" → "${sanitizeLlmInput(context.contentType, 100)}"`);
        }
        if (prev.surface !== undefined && prev.surface !== (context.surface || '')) {
            changeLines.push(`Surface: "${sanitizeLlmInput(prev.surface, 200)}" → "${sanitizeLlmInput(context.surface || '', 200)}"`);
        }
        if (prev.audience !== undefined && prev.audience !== (context.audience || '')) {
            changeLines.push(`Audience: "${sanitizeLlmInput(prev.audience, 200)}" → "${sanitizeLlmInput(context.audience || '', 200)}"`);
        }
        if (prev.language !== undefined && prev.language !== (context.language || '')) {
            changeLines.push(`Language: "${sanitizeLlmInput(prev.language, 100)}" → "${sanitizeLlmInput(context.language || '', 100)}"`);
        }
    }
    const identityChangesSection = changeLines.length > 0
        ? `\n--- IDENTITY CHANGES (what the user modified) ---\n${changeLines.join('\n')}\n`
        : '';

    // Voice statement
    const voiceStatementSection = context.voiceStatement
        ? `\n--- EXISTING VOICE STATEMENT (review for alignment) ---\n"${sanitizeLlmInput(context.voiceStatement, 1000)}"\n`
        : '';

    // Existing characteristics
    const charLines: string[] = [];
    if (context.existingCharacteristics.length > 0) {
        charLines.push('--- EXISTING VOICE CHARACTERISTICS (review each) ---');
        for (const c of context.existingCharacteristics) {
            const tag = c.origin === 'user' ? '[USER_CREATED]' : '[AI_GENERATED]';
            charLines.push(`${tag} "${sanitizeLlmInput(c.statement, 300)}"`);
        }
    }
    const characteristicsSection = charLines.length > 0 ? '\n' + charLines.join('\n') + '\n' : '';

    // Existing traits
    const traitLines: string[] = [];
    if (context.existingTraits.length > 0) {
        traitLines.push('--- EXISTING VOICE TRAITS (review each) ---');
        for (const t of context.existingTraits) {
            const tag = t.origin === 'user' ? '[USER_CREATED]' : '[AI_GENERATED]';
            const phrases = t.examplePhrases?.length ? ` | Examples: ${t.examplePhrases.slice(0, 3).map(p => sanitizeLlmInput(p, 100)).join(', ')}` : '';
            traitLines.push(`${tag} "${sanitizeLlmInput(t.name, 100)}" (${sanitizeLlmInput(t.intensity, 20)}): ${sanitizeLlmInput(t.description, 300)}${phrases}`);
        }
    }
    const traitsSection = traitLines.length > 0 ? '\n' + traitLines.join('\n') + '\n' : '';

    // Existing guidelines
    const guideLines: string[] = [];
    if (context.existingGuidelines.length > 0) {
        guideLines.push('--- EXISTING GUIDELINES (review each) ---');
        for (const g of context.existingGuidelines) {
            const tag = g.origin === 'user' ? '[USER_CREATED]' : '[AI_GENERATED]';
            guideLines.push(`${tag} [${sanitizeLlmInput(g.category, 100)}] (${sanitizeLlmInput(g.priority, 20)}): ${sanitizeLlmInput(g.guideline, 500)}`);
        }
    }
    const guidelinesSection = guideLines.length > 0 ? '\n' + guideLines.join('\n') + '\n' : '';

    return promptService.resolveTemplate('wizard.review.edit-review', 'user', {
        entityLabelLower: terms.entityLabel.toLowerCase(),
        identityBlock: identityLines.join('\n'),
        identityChangesSection,
        voiceStatementSection,
        characteristicsSection,
        traitsSection,
        guidelinesSection,
    });
}

// ============================================================================
// Prompt 12: Vocabulary Review — Full item-level review for edit-mode cascade
// ============================================================================

/**
 * Builds the system prompt for Prompt 12: Vocabulary Review.
 */
export async function buildVocabularyReviewSystem(
    promptService: PromptService,
    contentType?: string,
    outputLanguage?: string,
): Promise<string> {
    const lang = outputLanguage || 'English';
    const terms = getContentTypeTerms(contentType);
    return promptService.resolveTemplate('wizard.review.vocabulary-review', 'system', {
        lang,
        entityLabelLower: terms.entityLabel.toLowerCase(),
        voiceContext: terms.voiceContext,
    });
}

/** Default prompt definition for Prompt 12: Vocabulary Review (edit-mode cascade). */
export const PROMPT_VOCABULARY_REVIEW: LlmPromptDefinition = {
    id: 'vocabulary-review',
    version: '1.0.0',
    temperature: 0.4,
    maxCompletionTokens: 3072,
    system: '', // Loaded from DB at runtime
};

/** Context for the vocabulary review prompt */
export interface VocabularyReviewPromptContext {
    name: string;
    headline?: string;
    manifesto?: string;
    contentType: string;
    customContentType?: string;
    surface?: string;
    audience?: string;
    language?: string;
    previousIdentity?: {
        headline?: string;
        manifesto?: string;
        contentType?: string;
        surface?: string;
        audience?: string;
        language?: string;
    };
    voiceStatement?: string;
    characteristics: { statement: string; origin: 'user' | 'llm' | 'unknown' }[];
    traits: { name: string; intensity: string; description?: string; origin: 'user' | 'llm' | 'unknown' }[];
    guidelines: { category: string; guideline: string; origin: 'user' | 'llm' | 'unknown' }[];
    existingRecommendedPhrases: { category: string; terms: readonly string[]; origin: 'user' | 'llm' | 'unknown' }[];
    existingForbiddenTerms: { term: string; reason: string; origin: 'user' | 'llm' | 'unknown' }[];
    existingDoNotTranslate: readonly string[];
}

/**
 * Builds the user prompt for Prompt 12: Vocabulary Review.
 */
export async function buildVocabularyReviewUserMessage(
    promptService: PromptService,
    context: VocabularyReviewPromptContext,
): Promise<string> {
    const outputLang = resolveOutputLanguage(context.language);
    const terms = getContentTypeTerms(context.contentType);

    // Identity block
    const identityLines = [
        `${terms.entityLabel}: ${sanitizeLlmInput(context.name, 200)}`,
        `Content Type: ${sanitizeLlmInput(context.contentType, 200)}${context.customContentType ? ` (${sanitizeLlmInput(context.customContentType, 200)})` : ''}`,
        `Output Language: ${outputLang}`,
    ];
    if (context.headline) identityLines.push(`Headline: ${sanitizeLlmInput(context.headline, 500)}`);
    if (context.surface) identityLines.push(`Surface: ${sanitizeLlmInput(context.surface, 300)}`);
    if (context.audience) identityLines.push(`Audience: ${sanitizeLlmInput(context.audience, 300)}`);
    if (context.manifesto) identityLines.push(`Manifesto: ${sanitizeLlmInput(context.manifesto, 1500)}`);

    // Identity changes
    const changeLines: string[] = [];
    if (context.previousIdentity) {
        const prev = context.previousIdentity;
        if (prev.headline !== undefined && prev.headline !== (context.headline || '')) {
            changeLines.push(`Headline: "${sanitizeLlmInput(prev.headline, 200)}" → "${sanitizeLlmInput(context.headline || '', 200)}"`);
        }
        if (prev.manifesto !== undefined && prev.manifesto !== (context.manifesto || '')) {
            changeLines.push(`Manifesto: "${sanitizeLlmInput(prev.manifesto, 200)}" → "${sanitizeLlmInput((context.manifesto || '').slice(0, 200), 200)}"`);
        }
        if (prev.contentType !== undefined && prev.contentType !== context.contentType) {
            changeLines.push(`Content Type: "${sanitizeLlmInput(prev.contentType, 100)}" → "${sanitizeLlmInput(context.contentType, 100)}"`);
        }
        if (prev.surface !== undefined && prev.surface !== (context.surface || '')) {
            changeLines.push(`Surface: "${sanitizeLlmInput(prev.surface, 200)}" → "${sanitizeLlmInput(context.surface || '', 200)}"`);
        }
        if (prev.audience !== undefined && prev.audience !== (context.audience || '')) {
            changeLines.push(`Audience: "${sanitizeLlmInput(prev.audience, 200)}" → "${sanitizeLlmInput(context.audience || '', 200)}"`);
        }
        if (prev.language !== undefined && prev.language !== (context.language || '')) {
            changeLines.push(`Language: "${sanitizeLlmInput(prev.language, 100)}" → "${sanitizeLlmInput(context.language || '', 100)}"`);
        }
    }
    const identityChangesSection = changeLines.length > 0
        ? `\n--- IDENTITY CHANGES (what the user modified) ---\n${changeLines.join('\n')}\n`
        : '';

    // Current voice profile
    const profileLines = ['--- CURRENT VOICE PROFILE ---'];
    if (context.voiceStatement) {
        profileLines.push(`Voice Statement: ${sanitizeLlmInput(context.voiceStatement, 1000)}`);
    }
    if (context.characteristics.length > 0) {
        profileLines.push('Voice Characteristics:');
        for (const c of context.characteristics) {
            profileLines.push(`- ${sanitizeLlmInput(c.statement, 300)}`);
        }
    }
    if (context.traits.length > 0) {
        profileLines.push('Traits:');
        for (const t of context.traits) {
            profileLines.push(`- ${sanitizeLlmInput(t.name, 200)} (${sanitizeLlmInput(t.intensity, 50)})${t.description ? ': ' + sanitizeLlmInput(t.description, 300) : ''}`);
        }
    }
    if (context.guidelines.length > 0) {
        profileLines.push('Guidelines:');
        for (const g of context.guidelines) {
            profileLines.push(`- [${sanitizeLlmInput(g.category, 200)}]: ${sanitizeLlmInput(g.guideline, 500)}`);
        }
    }

    // Existing vocabulary
    const vocabLines: string[] = [];
    const hasVocab = context.existingRecommendedPhrases.length > 0
        || context.existingForbiddenTerms.length > 0
        || context.existingDoNotTranslate.length > 0;
    if (hasVocab) {
        vocabLines.push('--- EXISTING VOCABULARY (review each) ---');
        if (context.existingRecommendedPhrases.length > 0) {
            vocabLines.push('Recommended Phrases:');
            for (const p of context.existingRecommendedPhrases) {
                const tag = p.origin === 'user' ? '[USER_CREATED]' : p.origin === 'llm' ? '[AI_GENERATED]' : '[UNKNOWN_ORIGIN]';
                vocabLines.push(`${tag} ${sanitizeLlmInput(p.category, 100)}: ${p.terms.map(t => sanitizeLlmInput(t, 40)).join(', ')}`);
            }
        }
        if (context.existingForbiddenTerms.length > 0) {
            vocabLines.push('Forbidden Terms:');
            for (const f of context.existingForbiddenTerms) {
                const tag = f.origin === 'user' ? '[USER_CREATED]' : f.origin === 'llm' ? '[AI_GENERATED]' : '[UNKNOWN_ORIGIN]';
                vocabLines.push(`${tag} ${sanitizeLlmInput(f.term, 100)} — ${sanitizeLlmInput(f.reason, 200)}`);
            }
        }
        if (context.existingDoNotTranslate.length > 0) {
            vocabLines.push('Do Not Translate:');
            vocabLines.push(`[UNKNOWN_ORIGIN] ${context.existingDoNotTranslate.map(t => sanitizeLlmInput(t, 60)).join(', ')}`);
        }
    }
    const vocabularySection = vocabLines.length > 0 ? '\n' + vocabLines.join('\n') + '\n' : '';

    return promptService.resolveTemplate('wizard.review.vocabulary-review', 'user', {
        entityLabelLower: terms.entityLabel.toLowerCase(),
        identityBlock: identityLines.join('\n'),
        identityChangesSection,
        voiceProfileSection: profileLines.join('\n'),
        vocabularySection,
    });
}
