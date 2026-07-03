// ============================================================================
// ENRICHMENT PROMPTS — P6 (Trait), P7 (Guideline), P8 (Word Theme),
//                      P9 (Phrase Theme), P10 (Pronoun Policy)
// ============================================================================
// Prompt templates are loaded from the prompt registry (DB).
// Builder functions assemble dynamic variables and resolve them into templates.

import { LlmPromptDefinition } from '../llm.models';
import { sanitizeLlmInput } from '../../../../shared/utils/llm-sanitize.util';
import {
    type BaseLlmContext,
    getContentTypeTerms,
    getSurfaceRules,
    resolveOutputLanguage,
    buildBrandContextLines,
    appendTraitLines,
} from '../llm-prompt-context';
import { PromptService } from '../../../../core/services/prompt.service';

// ============================================================================
// Prompt 5: Enrich Custom Trait — Auto-fill description, intensity, phrases
// ============================================================================

/**
 * Builds the system prompt for Prompt 5: Enrich Custom Trait.
 */
export async function buildEnrichTraitSystem(
    promptService: PromptService,
    contentType?: string,
    outputLanguage?: string,
): Promise<string> {
    const terms = getContentTypeTerms(contentType);
    const lang = outputLanguage || 'English';
    return promptService.resolveTemplate('wizard.enrichment.trait', 'system', {
        lang,
        roleDescription: terms.roleDescription,
        entityLabelLower: terms.entityLabel.toLowerCase(),
        voiceContext: terms.voiceContext,
        manifestoLabelLower: terms.manifestoLabel.toLowerCase(),
    });
}

/** Default prompt definition for Prompt 5: Enrich Custom Trait. */
export const PROMPT_ENRICH_TRAIT: LlmPromptDefinition = {
    id: 'enrich-custom-trait',
    version: '1.0.0',
    temperature: 0.5,
    maxCompletionTokens: 500,
    system: '', // Loaded from DB at runtime
};

/**
 * Builds the user prompt for Prompt 5: Enrich Custom Trait.
 */
export async function buildEnrichTraitUserMessage(
    promptService: PromptService,
    traitName: string,
    context: BaseLlmContext & {
        existingTraits: { name: string; description: string; intensity: string }[];
    },
): Promise<string> {
    const terms = getContentTypeTerms(context.contentType);
    const brandLines = buildBrandContextLines(context);
    const existingTraitLines: string[] = [];
    if (context.existingTraits.length > 0) {
        existingTraitLines.push('');
        existingTraitLines.push('Existing traits (avoid overlap):');
        for (const t of context.existingTraits) {
            existingTraitLines.push(`- ${sanitizeLlmInput(t.name, 200)} (${sanitizeLlmInput(t.intensity, 50)}): ${sanitizeLlmInput(t.description, 500)}`);
        }
    }
    return promptService.resolveTemplate('wizard.enrichment.trait', 'user', {
        entityLabelLower: terms.entityLabel.toLowerCase(),
        traitName: sanitizeLlmInput(traitName, 200),
        brandContext: brandLines.join('\n'),
        existingTraitsSection: existingTraitLines.join('\n'),
    });
}

// ============================================================================
// Prompt 6: Enrich Custom Guideline — Auto-fill guideline text and priority
// ============================================================================

/**
 * Builds the system prompt for Prompt 6: Enrich Custom Guideline.
 */
export async function buildEnrichGuidelineSystem(
    promptService: PromptService,
    contentType?: string,
    outputLanguage?: string,
): Promise<string> {
    const terms = getContentTypeTerms(contentType);
    const lang = outputLanguage || 'English';
    return promptService.resolveTemplate('wizard.enrichment.guideline', 'system', {
        lang,
        voiceContext: terms.voiceContext,
    });
}

/** Default prompt definition for Prompt 6: Enrich Custom Guideline. */
export const PROMPT_ENRICH_GUIDELINE: LlmPromptDefinition = {
    id: 'enrich-custom-guideline',
    version: '1.0.0',
    temperature: 0.4,
    maxCompletionTokens: 300,
    system: '', // Loaded from DB at runtime
};

/**
 * Builds the user prompt for Prompt 6: Enrich Custom Guideline.
 */
export async function buildEnrichGuidelineUserMessage(
    promptService: PromptService,
    category: string,
    context: BaseLlmContext & {
        existingGuidelines: { category: string; guideline: string }[];
    },
): Promise<string> {
    const terms = getContentTypeTerms(context.contentType);
    const brandLines = buildBrandContextLines(context, { manifestoLimit: 1000 });
    const existingGuidelineLines: string[] = [];
    if (context.existingGuidelines.length > 0) {
        existingGuidelineLines.push('');
        existingGuidelineLines.push('Existing guidelines (avoid duplication):');
        for (const g of context.existingGuidelines) {
            existingGuidelineLines.push(`- [${sanitizeLlmInput(g.category, 200)}]: ${sanitizeLlmInput(g.guideline, 500)}`);
        }
    }
    return promptService.resolveTemplate('wizard.enrichment.guideline', 'user', {
        entityLabelLower: terms.entityLabel.toLowerCase(),
        category: sanitizeLlmInput(category, 200),
        brandContext: brandLines.join('\n'),
        existingGuidelinesSection: existingGuidelineLines.join('\n'),
    });
}

// ============================================================================
// Prompt 7: Enrich Word Theme (Words to Use / Words to Avoid)
// ============================================================================

/**
 * Builds the system prompt for Prompt 7: Enrich Word Theme.
 */
export async function buildEnrichWordThemeSystem(
    promptService: PromptService,
    contentType?: string,
    outputLanguage?: string,
): Promise<string> {
    const terms = getContentTypeTerms(contentType);
    const lang = outputLanguage || 'English';
    return promptService.resolveTemplate('wizard.enrichment.word-theme', 'system', {
        lang,
        entityLabelLower: terms.entityLabel.toLowerCase(),
        voiceContext: terms.voiceContext,
        manifestoLabelLower: terms.manifestoLabel.toLowerCase(),
    });
}

/** Default prompt definition for Prompt 7: Enrich Word Theme. */
export const PROMPT_ENRICH_WORD_THEME: LlmPromptDefinition = {
    id: 'enrich-word-theme',
    version: '1.0.0',
    temperature: 0.5,
    maxCompletionTokens: 400,
    system: '', // Loaded from DB at runtime
};

/**
 * Builds the user prompt for Prompt 7: Enrich Word Theme.
 */
export async function buildEnrichWordThemeUserMessage(
    promptService: PromptService,
    input: string,
    mode: 'use' | 'avoid',
    context: BaseLlmContext & {
        traits?: { name: string; intensity: string; description?: string }[];
        guidelines?: { category: string; guideline: string }[];
        existingTerms?: string[];
    },
): Promise<string> {
    const modeLabel = mode === 'use' ? 'Generate vocabulary for this theme category' : 'Explain why this word should be avoided';
    const inputLabel = mode === 'use' ? 'Theme' : 'Word';
    const brandLines = buildBrandContextLines(context, { manifestoLimit: 1200, includeTargetLanguage: true });
    const traitLines: string[] = [];
    if (context.traits?.length) {
        appendTraitLines(traitLines, context.traits, 5, context.contentType);
    }
    const guidelineLines: string[] = [];
    if (context.guidelines?.length) {
        guidelineLines.push('');
        guidelineLines.push('Writing guidelines:');
        for (const g of context.guidelines.slice(0, 8)) {
            guidelineLines.push(`- [${sanitizeLlmInput(g.category, 200)}]: ${sanitizeLlmInput(g.guideline, 500)}`);
        }
    }
    const existingSection = context.existingTerms?.length
        ? `\nExisting terms (avoid duplicates): ${context.existingTerms.map(t => sanitizeLlmInput(t, 100)).join(', ')}`
        : '';
    return promptService.resolveTemplate('wizard.enrichment.word-theme', 'user', {
        mode,
        modeLabel,
        inputLabel,
        input: sanitizeLlmInput(input, 200),
        brandContext: brandLines.join('\n'),
        traitSection: traitLines.join('\n'),
        guidelineSection: guidelineLines.join('\n'),
        existingSection,
    });
}

// ============================================================================
// Prompt 8: Enrich Phrase / Example Theme
// ============================================================================

/**
 * Builds the system prompt for Prompt 8: Enrich Phrase/Example Theme.
 */
export async function buildEnrichPhraseThemeSystem(
    promptService: PromptService,
    contentType?: string,
    surface?: string,
    outputLanguage?: string,
): Promise<string> {
    const terms = getContentTypeTerms(contentType);
    const lang = outputLanguage || 'English';
    const surfaceRules = getSurfaceRules(surface, 'p8');
    return promptService.resolveTemplate('wizard.enrichment.phrase-theme', 'system', {
        lang,
        voiceContext: terms.voiceContext,
        entityLabelLower: terms.entityLabel.toLowerCase(),
        traitsLabelLower: terms.traitsLabel.toLowerCase().replace(' traits', ''),
        surfaceRules,
    });
}

/** Default prompt definition for Prompt 8: Enrich Phrase/Example Theme. */
export const PROMPT_ENRICH_PHRASE_THEME: LlmPromptDefinition = {
    id: 'enrich-phrase-theme',
    version: '1.0.0',
    temperature: 0.5,
    maxCompletionTokens: 600,
    system: '', // Loaded from DB at runtime
};

/**
 * Builds the user prompt for Prompt 8: Enrich Phrase/Example Theme.
 */
export async function buildEnrichPhraseThemeUserMessage(
    promptService: PromptService,
    themeName: string,
    mode: 'examples',
    context: BaseLlmContext & {
        traits?: { name: string; intensity: string; description?: string }[];
        guidelines?: { category: string; guideline: string }[];
    },
): Promise<string> {
    const brandLines = buildBrandContextLines(context, { manifestoLimit: 1200, includeTargetLanguage: true });
    const traitLines: string[] = [];
    if (context.traits?.length) {
        appendTraitLines(traitLines, context.traits, 5, context.contentType);
    }
    const guidelineLines: string[] = [];
    if (context.guidelines?.length) {
        guidelineLines.push('');
        guidelineLines.push('Writing guidelines:');
        for (const g of context.guidelines.slice(0, 8)) {
            guidelineLines.push(`- [${sanitizeLlmInput(g.category, 200)}]: ${sanitizeLlmInput(g.guideline, 500)}`);
        }
    }
    return promptService.resolveTemplate('wizard.enrichment.phrase-theme', 'user', {
        mode,
        themeName: sanitizeLlmInput(themeName, 200),
        brandContext: brandLines.join('\n'),
        traitSection: traitLines.join('\n'),
        guidelineSection: guidelineLines.join('\n'),
    });
}

// ============================================================================
// Prompt 9: Enrich Pronoun Policy
// ============================================================================

/**
 * Builds the system prompt for Prompt 9: Enrich Pronoun Policy.
 */
export async function buildEnrichPronounPolicySystem(
    promptService: PromptService,
    contentType?: string,
    outputLanguage?: string,
): Promise<string> {
    const terms = getContentTypeTerms(contentType);
    const lang = outputLanguage || 'English';
    return promptService.resolveTemplate('wizard.enrichment.pronoun-policy', 'system', {
        lang,
        voiceContext: terms.voiceContext,
        entityLabelLower: terms.entityLabel.toLowerCase(),
        manifestoLabelLower: terms.manifestoLabel.toLowerCase(),
    });
}

/** Default prompt definition for Prompt 9: Enrich Pronoun Policy. */
export const PROMPT_ENRICH_PRONOUN_POLICY: LlmPromptDefinition = {
    id: 'enrich-pronoun-policy',
    version: '1.0.0',
    temperature: 0.3,
    maxCompletionTokens: 300,
    system: '', // Loaded from DB at runtime
};

/**
 * Builds the user prompt for Prompt 9: Enrich Pronoun Policy.
 */
export async function buildEnrichPronounPolicyUserMessage(
    promptService: PromptService,
    language: string,
    context: BaseLlmContext & {
        traits?: { name: string; intensity: string; description?: string }[];
    },
): Promise<string> {
    const brandLines = buildBrandContextLines(context, { manifestoLimit: 1000 });
    const traitLines: string[] = [];
    if (context.traits?.length) {
        appendTraitLines(traitLines, context.traits, 5, context.contentType);
    }
    return promptService.resolveTemplate('wizard.enrichment.pronoun-policy', 'user', {
        language: sanitizeLlmInput(language, 100),
        brandContext: brandLines.join('\n'),
        traitSection: traitLines.join('\n'),
    });
}
