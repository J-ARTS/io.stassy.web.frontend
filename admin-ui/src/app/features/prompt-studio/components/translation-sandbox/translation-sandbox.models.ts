// ============================================================================
// TRANSLATION SANDBOX — TypeScript interfaces for sandbox feature
// ============================================================================

/** Playbook summary for the sandbox dropdown. */
export interface SandboxPlaybook {
    playbookKey: string;
    name: string;
    headline: string;
    language: string;
    contentType: string;
    surface: string;
    translationMode: string;
    hasCompiledPrompt: boolean;
    hasTechnique: boolean;
}

/** Language option from /v1/languages. */
export interface LanguageOption {
    code: string;
    name: string;
    nativeName: string;
    defaultCountryCode: string;
}

/** A single pipeline stage result from debug execution. */
export interface SandboxStageResult {
    name: string;
    status: 'completed' | 'skipped' | 'error';
    durationMs: number;
    output: string | null;
    skippedReason?: string;
    error?: string;
    resolvedPrompt?: { system: string; user: string };
    tokenUsage?: { promptTokens: number; completionTokens: number; totalTokens: number };
    model?: string;
    temperature?: number;
}

/** Insights issue from LLM analysis. */
export interface InsightIssue {
    type: string;
    severity: 'error' | 'warning' | 'info';
    message: string;
    suggestion?: string;
    source?: string;
}

/** Insights suggestion (sentence-level). */
export interface InsightSentenceSuggestion {
    original: string;
    suggested: string;
    reason: string;
}

/** Insights suggestion (word-level). */
export interface InsightWordSuggestion {
    original: string;
    suggested: string;
    context: string;
    reason: string;
}

/** Insights result from sandbox run. */
export interface SandboxInsightsResult {
    issues: InsightIssue[];
    overallScore: number;
    checkScores: Record<string, number>;
    passedChecks: string[];
    failedChecks: string[];
    explanation?: {
        summary: string;
        segments: {
            source: string;
            translation: string;
            reasoning: string;
            source_tag: string;
        }[];
    };
    suggestions?: {
        sentences: InsightSentenceSuggestion[];
        words: InsightWordSuggestion[];
    };
    durationMs: number;
}

// ── Record Match Types (from memory retrieval) ─────────────────────────────

/** A translation record from the database. */
export interface TranslationRecordView {
    id: string;
    workspaceId: string;
    sourceLang: string;
    targetLang: string;
    sourceText: string;
    targetText: string;
    reason: string;
    scope: 'ALL' | 'SELECTED' | 'THIS';
    origin: 'CURATED' | 'LEARNED' | 'AUTO';
    matchType: 'EXACT' | 'SEMANTIC' | 'ADAPTIVE';
    granularity: 'TERM' | 'PHRASE' | 'SENTENCE';
    isNegative: boolean;
    priority: number;
    usageCount: number;
    contextConditionsJson?: string;
    synonymsJson?: string;
    createdAt?: string;
    updatedAt?: string;
}

/** Retrieval result from 6-layer memory matching. */
export interface RetrievalResult {
    exactMatch: TranslationRecordView | null;
    adaptiveMatch: { record: TranslationRecordView; contextScore: number } | null;
    templateMatch: { record: TranslationRecordView; variables: Record<string, string> } | null;
    synonymMatch: { record: TranslationRecordView; synonym: string; synonymContext: string } | null;
    synonymTerms: { record: TranslationRecordView; synonym: string; synonymContext: string }[];
    glossaryTerms: TranslationRecordView[];
    negativeConstraints: TranslationRecordView[];
    semanticMatches: { record: TranslationRecordView; confidence: number }[];
    hasFullMatch: boolean;
}

/** Full sandbox pipeline result. */
export interface SandboxResult {
    translatedText: string;
    stages: SandboxStageResult[];
    totalDurationMs: number;
    totalTokens: number;
    isShortText: boolean;
    recordMatch: RetrievalResult | null;
    terminologyBlock: string;
    insights?: SandboxInsightsResult;
    estimatedCost?: number;
}

/** Request body for sandbox/run. */
export interface SandboxRunRequest {
    text: string;
    sourceLanguage: string;
    targetLanguage: string;
    playbookKey: string;
    providerId?: string;
    temperature?: number;
    runInsights?: boolean;
    workspaceId?: string;
    enableRecords?: boolean;
}

// ── Admin Record Explorer Types ────────────────────────────────────────────

/** Workspace summary for record explorer dropdown. */
export interface WorkspaceRecordSummary {
    workspaceId: string;
    recordCount: number;
    pairCount: number;
    languagePairs: { sourceLang: string; targetLang: string; count: number }[];
}

/** Match test result from admin endpoint. */
export interface MatchTestResult extends RetrievalResult {
    terminologyBlock: string;
    durationMs: number;
}

// ── Optimization Suggestions ────────────────────────────────────────────────

/** A single optimization suggestion for a translation. */
export interface OptimizationSuggestion {
    type: 'sentence' | 'word' | 'structure';
    original: string;
    suggested: string;
    reason: string;
    impact: 'high' | 'medium' | 'low';
}

/** Optimization analysis for a single quality dimension. */
export interface OptimizationDimension {
    dimension: 'playbookAccuracy' | 'grammar' | 'contentFit' | 'culturalFit';
    currentScore: number;
    potentialScore: number;
    status: 'excellent' | 'needs_improvement';
    summary: string;
    suggestions: OptimizationSuggestion[];
}

/** Full optimization result. */
export interface OptimizationResult {
    dimensions: OptimizationDimension[];
    overallSummary: string;
    estimatedNewOverall: number;
    durationMs: number;
    tokenUsage?: { promptTokens: number; completionTokens: number; totalTokens: number };
    model?: string;
}

/** A challenger slot: provider + temperature combination for comparison runs. */
export interface ChallengerSlot {
    id: string;           // unique slot id (e.g. "slot-1", "slot-2")
    providerId: string;   // '' = default
    temperature: number;  // 0.0 – 2.0
}

/** A single challenger's pipeline result for multi-provider comparison. */
export interface ProviderRunResult {
    slotId: string;
    providerId: string;
    providerName: string;
    providerModel: string;
    temperature: number;
    state: 'running' | 'done' | 'error';
    result: SandboxResult | null;
    errorMessage: string;
    optimizeState: 'idle' | 'running' | 'done';
    optimizationResult: OptimizationResult | null;
}

/** Request body for sandbox/optimize. */
export interface SandboxOptimizeRequest {
    sourceText: string;
    translatedText: string;
    sourceLanguage: string;
    targetLanguage: string;
    playbookKey: string;
    providerId?: string;
    scores: {
        playbookAccuracy: number;
        grammar: number;
        contentFit: number;
        culturalFit: number;
        overall: number;
    };
}
