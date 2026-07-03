// ============================================================================
// PROMPT STUDIO — TypeScript models for the Prompt Studio feature
// ============================================================================

// ── Prompt Template ──────────────────────────────────────────────────────────

export interface PromptTemplateView {
    id: number;
    slug: string;
    role: 'system' | 'user';
    name: string;
    description: string | null;
    templateText: string;
    version: number;
    isActive: boolean;
    metadataJson: PromptMetadata | null;
    createdAt: string;
    updatedAt: string;
    labels: PromptLabelView[];
    // Computed (set in state service):
    variables: string[];
    charCount: number;
    estimatedTokens: number;
}

export interface PromptMetadata {
    temperature?: number;
    maxCompletionTokens?: number;
    model?: string;
    [key: string]: unknown;
}

export interface PromptLabelView {
    id: number;
    slug: string;
    name: string;
    color: string | null;
}

// ── Prompt Pair ──────────────────────────────────────────────────────────────

export interface PromptPair {
    slug: string;
    name: string;
    description: string | null;
    labels: PromptLabelView[];
    system: PromptTemplateView | null;
    user: PromptTemplateView | null;
    allVariables: string[];
    lastUpdated: string;
}

// ── LLM Provider ─────────────────────────────────────────────────────────────

export interface LlmProviderView {
    id: string;
    name: string;
    slug: string;
    apiUrl: string;
    hasApiKey: boolean;
    defaultModel: string;
    models: string[];
    isDefault: boolean;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

// ── Test Request / Response ──────────────────────────────────────────────────

export interface PromptTestRequest {
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
    providerId?: string;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    responseFormat?: 'text' | 'json_object';
}

export interface PromptTestResult {
    content: string;
    model: string;
    providerId: string;
    providerName: string;
    usage: { promptTokens: number; completionTokens: number; totalTokens: number };
    durationMs: number;
    estimatedCost?: number;
    timestamp: string;
}

// ── Version ──────────────────────────────────────────────────────────────────

export interface PromptVersion {
    id: number;
    slug: string;
    role: string;
    name: string;
    description: string | null;
    templateText: string;
    version: number;
    isActive: boolean;
    metadataJson: PromptMetadata | null;
    createdAt: string;
    updatedAt: string;
}

// ── Pipeline ─────────────────────────────────────────────────────────────────

export interface PipelineDefinition {
    id: string;
    name: string;
    description: string;
    category: string;
    nodes: PipelineNode[];
    edges: PipelineEdge[];
}

export interface PipelineNode {
    slug: string;
    role: 'system' | 'user';
    label: string;
    stageNumber: number;
    isConditional: boolean;
    conditionLabel?: string;
}

export interface PipelineEdge {
    from: string;
    to: string;
    label?: string;
}

// ── Variable Preset ──────────────────────────────────────────────────────────

export interface VariablePreset {
    id: string;
    name: string;
    promptSlug: string;
    variables: Record<string, string>;
    createdAt: string;
}

// ── Diff ─────────────────────────────────────────────────────────────────────

export interface DiffLine {
    type: 'added' | 'removed' | 'unchanged';
    content: string;
    lineNumber: { old?: number; new?: number };
}

// ── API Bodies ───────────────────────────────────────────────────────────────

export interface UpdateTemplateBody {
    templateText: string;
    name?: string;
    description?: string;
    metadataJson?: Record<string, unknown>;
    labels?: string[];
}

export interface CreateProviderBody {
    name: string;
    slug: string;
    apiUrl: string;
    apiKey: string;
    defaultModel: string;
    models?: string[];
}

export interface UpdateProviderBody {
    name?: string;
    apiUrl?: string;
    apiKey?: string;
    defaultModel?: string;
    models?: string[];
    isDefault?: boolean;
}

// ── Active Tab ───────────────────────────────────────────────────────────────

export type EditorRightTab = 'variables' | 'test' | 'versions';
export type LibrarySort = 'updated' | 'name' | 'slug' | 'variables';
