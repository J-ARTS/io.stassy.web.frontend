// ============================================================================
// PLAYBOOK LAB — TypeScript interfaces for playbook inspection & technique regeneration
// ============================================================================

/** Summary of a playbook returned by the inspect endpoint. */
export interface PlaybookSummary {
    playbookKey: string;
    name: string;
    headline: string;
    contentType: string;
    surface: string;
    translationMode: string;
    language: string;
    audience: string;
}

/** Compiled prompt blocks (deterministic compilation output). */
export interface CompiledPromptBlocks {
    instructions: string;
    brandNameInstructions: string;
    brandSteps: string;
    brandNotes: string;
    examples: string;
    brandExample: string;
    contentTypeGuidance: string;
    contentFitCriteria: string;
    metadata: {
        name: string;
        contentType: string;
        translationMode: string;
        language: string;
        traitCount: number;
        ruleCount: number;
        terminologyCount: number;
        exampleCount: number;
    };
}

/** Technique block info from the DB. */
export interface TechniqueInfo {
    techniqueGuidance: string;
    contentFitCriteria: string;
    referenceCount: number;
    referenceHash: string;
    modelUsed: string;
    generatedAt: string;
}

/** Reference info (formatted block + statistics). */
export interface ReferenceInfo {
    formattedBlock: string;
    count: number;
    hash: string;
}

/** A single pronoun policy block for a language. */
export interface PronounBlock {
    language: string;
    blockText: string;
    formality: string;
    genderApproach: string;
    notes: string;
}

/** Full inspect result combining all playbook artifacts. */
export interface PlaybookInspectResult {
    playbook: PlaybookSummary;
    compiledPrompt: CompiledPromptBlocks | null;
    technique: TechniqueInfo | null;
    references: ReferenceInfo;
    pronouns: PronounBlock[];
}

/** Request body for technique regeneration. */
export interface RegenerateTechniqueRequest {
    providerId?: string;
    temperature?: number;
}

/** Result from technique regeneration endpoint. */
export interface RegenerateTechniqueResult {
    techniqueGuidance: string;
    contentFitCriteria: string;
    referenceCount: number;
    referenceHash: string;
    modelUsed: string;
    tokenUsage?: { promptTokens: number; completionTokens: number; totalTokens: number };
    durationMs?: number;
}

/** Request body for saving a technique block as active. */
export interface SaveTechniqueRequest {
    techniqueGuidance: string;
    contentFitCriteria: string;
    referenceCount: number;
    referenceHash: string;
    modelUsed: string;
    generationContext: string;
}

/** A technique challenger slot (provider + temperature for comparison). */
export interface TechniqueChallenger {
    id: string;
    providerId: string;
    temperature: number;
    state: 'idle' | 'running' | 'done' | 'error';
    result: RegenerateTechniqueResult | null;
    errorMessage: string;
    saveState: 'idle' | 'saving' | 'saved' | 'error';
}
