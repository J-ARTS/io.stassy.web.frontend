// ============================================================================
// DOCUMENT & APPROACH PROMPTS — P4 (Doc→Playbook), P5 (Approach), P11 (Custom Type)
// ============================================================================
// Prompt templates are loaded from the prompt registry (DB).
// Builder functions assemble dynamic variables and resolve them into templates.

import { LlmPromptDefinition } from '../llm.models';
import { sanitizeLlmInput } from '../../../../shared/utils/llm-sanitize.util';
import { getContentTypeTerms } from '../llm-prompt-context';
import { PromptService } from '../../../../core/services/prompt.service';

// ============================================================================
// Prompt 3: Document → Full Playbook (Auto-Generate)
// ============================================================================

/**
 * Builds the system prompt for Prompt 3: Document -> Full Playbook.
 * Instructs the LLM to analyze a document and extract a complete translation playbook.
 */
export async function buildDocumentToPlaybookSystem(
    promptService: PromptService,
    contentType?: string,
    outputLanguage?: string,
): Promise<string> {
    const terms = getContentTypeTerms(contentType);
    const lang = outputLanguage || 'English';
    return promptService.resolveTemplate('wizard.document.document-to-playbook', 'system', {
        lang,
        entityLabelLower: terms.entityLabel.toLowerCase(),
        voiceContext: terms.voiceContext,
    });
}

/** Default prompt definition for Prompt 3: Document -> Full Playbook (auto-generate). */
export const PROMPT_DOCUMENT_TO_PLAYBOOK: LlmPromptDefinition = {
    id: 'document-to-playbook',
    version: '1.0.0',
    temperature: 0.5,
    maxCompletionTokens: 4000,
    system: '', // Loaded from DB at runtime via buildDocumentToPlaybookSystem()
};

/**
 * Build the user message for Prompt 3: Document -> Full Playbook.
 */
export async function buildDocumentToPlaybookUserMessage(
    promptService: PromptService,
    documentText: string,
    existingContext?: { contentType?: string },
): Promise<string> {
    const contentTypeHint = existingContext?.contentType
        ? `Hint — Content Type: ${sanitizeLlmInput(existingContext.contentType, 200)}\n`
        : '';
    return promptService.resolveTemplate('wizard.document.document-to-playbook', 'user', {
        contentTypeHint,
        documentText: sanitizeLlmInput(documentText, 8000),
    });
}

// ============================================================================
// Prompt 4: Content Type → Translation Approach Recommendation
// ============================================================================

/** Prompt definition for Prompt 4: Content Type -> Translation Approach Recommendation. */
export const PROMPT_CONTENT_TYPE_TO_APPROACH: LlmPromptDefinition = {
    id: 'content-type-to-approach',
    version: '1.0.0',
    temperature: 0.2,
    maxCompletionTokens: 150,
    system: '', // Loaded from DB at runtime
};

/**
 * Builds the user prompt for Prompt 4: Content Type -> Translation Approach Recommendation.
 */
export async function buildContentTypeToApproachUserMessage(
    promptService: PromptService,
    contentType: string,
): Promise<string> {
    return promptService.resolveTemplate('wizard.document.content-type-to-approach', 'user', {
        contentType: sanitizeLlmInput(contentType.trim(), 200),
    });
}


// ============================================================================
// Prompt 10: Analyze Custom Content Type
// ============================================================================

/** Prompt definition for Prompt 10: Analyze Custom Content Type. */
export const PROMPT_ANALYZE_CUSTOM_TYPE: LlmPromptDefinition = {
    id: 'analyze-custom-type',
    version: '1.0.0',
    temperature: 0.3,
    maxCompletionTokens: 1200,
    system: '', // Loaded from DB at runtime
};

/**
 * Builds the user prompt for Prompt 10: Analyze Custom Content Type.
 */
export async function buildAnalyzeCustomTypeUserMessage(
    promptService: PromptService,
    context: {
        customContentType: string;
        name?: string;
        headline?: string;
        manifesto?: string;
        audience?: string;
        surface?: string;
    },
): Promise<string> {
    const optionalLines: string[] = [];
    if (context.name) optionalLines.push(`Entity Name: ${sanitizeLlmInput(context.name, 200)}`);
    if (context.headline) optionalLines.push(`Headline: ${sanitizeLlmInput(context.headline, 500)}`);
    if (context.manifesto) optionalLines.push(`Purpose/Manifesto: ${sanitizeLlmInput(context.manifesto, 1000)}`);
    if (context.audience) optionalLines.push(`Audience: ${sanitizeLlmInput(context.audience, 300)}`);
    if (context.surface) optionalLines.push(`Surface: ${sanitizeLlmInput(context.surface, 300)}`);
    const optionalFields = optionalLines.length ? optionalLines.join('\n') + '\n' : '';

    return promptService.resolveTemplate('wizard.document.analyze-custom-type', 'user', {
        customContentType: sanitizeLlmInput(context.customContentType, 300),
        optionalFields,
    });
}
