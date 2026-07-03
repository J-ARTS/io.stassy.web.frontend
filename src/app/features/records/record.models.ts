// ============================================================================
// TRANSLATION RECORD DATA MODEL
// ============================================================================
// Records (formerly "Decisions") are user-defined or auto-learned
// translation rules. When a record matches source text during translation,
// STASSY applies or suggests the stored target text automatically.
//
// Match types:
//   EXACT    — exact string match (Layer 1)
//   SEMANTIC — vector similarity match (Layer 5)
//   ADAPTIVE — context-dependent match (future)
//
// Granularity:
//   TERM     — single word/compound (≤2 words)
//   PHRASE   — multi-word phrase (≤8 words)
//   SENTENCE — full sentence (>8 words)
//
// Scope system:
//   ALL      — applies to every playbook in the workspace
//   SELECTED — applies to a specific set of playbooks
//   THIS     — applies to exactly one playbook
//
// Origin tracking:
//   CURATED  — manually created by the user
//   LEARNED  — auto-learned when a reviewer corrects a translation
//   AUTO     — auto-generated from doNotTranslate term lists

/**
 * Record match type — determines the matching strategy used.
 *
 * - `EXACT`    — exact string match (case-insensitive)
 * - `SEMANTIC` — vector similarity match via embeddings
 * - `ADAPTIVE` — context-dependent match based on content type, audience, etc.
 */
export type RecordMatchType = 'EXACT' | 'SEMANTIC' | 'ADAPTIVE';

/**
 * Record granularity — auto-detected based on source text analysis.
 *
 * - `TERM`     — single word or compound (≤2 words)
 * - `PHRASE`   — multi-word phrase (≤8 words)
 * - `SENTENCE` — full sentence (>8 words)
 */
export type RecordGranularity = 'TERM' | 'PHRASE' | 'SENTENCE';

/**
 * Record scope — determines which playbooks a record applies to.
 *
 * - `ALL`      — applies to all playbooks in the workspace
 * - `SELECTED` — applies to specific selected playbooks
 * - `THIS`     — applies to a single specific playbook
 */
export type RecordScope = 'ALL' | 'SELECTED' | 'THIS';

/**
 * Record origin — how the record was created.
 *
 * - `CURATED` — manually created by a user
 * - `LEARNED` — auto-learned from a translation correction in the review flow
 * - `AUTO`    — auto-generated from doNotTranslate terms (keep-in-original)
 */
export type RecordOrigin = 'CURATED' | 'LEARNED' | 'AUTO';

/** @deprecated Legacy scope type — used only during migration from v1 format. */
export type LegacyRecordScope = 'PLAYBOOK' | 'GLOBAL';

/**
 * Semantic sensitivity — user-facing selector that maps to `semanticThreshold`.
 *   - `broad`    → threshold 65 (more matches, more noise)
 *   - `balanced` → threshold 80 (default)
 *   - `strict`   → threshold 95 (only high-confidence matches)
 */
export type SemanticSensitivity = 'broad' | 'balanced' | 'strict';

/** UI metadata for each sensitivity level — labels, descriptions, and examples. */
export const SENSITIVITY_OPTIONS: readonly {
    value: SemanticSensitivity;
    label: string;
    description: string;
    example: { record: string; wouldMatch: string; wouldNotMatch: string };
}[] = [
    {
        value: 'broad',
        label: 'Broad',
        description: 'Finds loosely related phrases. More results, may include weaker matches.',
        example: {
            record: 'komplett überarbeitet',
            wouldMatch: '...die Steuerung wurde grundlegend erneuert und an neue Standards angepasst.',
            wouldNotMatch: '...der Preis wurde für das neue Modelljahr angepasst.',
        },
    },
    {
        value: 'balanced',
        label: 'Balanced',
        description: 'Finds clearly related phrases with good precision. Recommended default.',
        example: {
            record: 'komplett überarbeitet',
            wouldMatch: '...die Steuerung wurde vollständig überarbeitet und optimiert.',
            wouldNotMatch: '...die Steuerung wurde grundlegend erneuert und an neue Standards angepasst.',
        },
    },
    {
        value: 'strict',
        label: 'Strict',
        description: 'Only near-identical wording. Fewest results, highest precision.',
        example: {
            record: 'komplett überarbeitet',
            wouldMatch: '...das Bremssystem wurde komplett neu überarbeitet.',
            wouldNotMatch: '...die Steuerung wurde vollständig überarbeitet und optimiert.',
        },
    },
] as const;

/** Map sensitivity label to numeric threshold value. */
export function sensitivityToThreshold(sensitivity: SemanticSensitivity): number {
    switch (sensitivity) {
        case 'broad': return 65;
        case 'strict': return 95;
        default: return 80;
    }
}

/** Map numeric threshold back to the closest sensitivity label. */
export function thresholdToSensitivity(threshold: number): SemanticSensitivity {
    if (threshold <= 72) return 'broad';
    if (threshold >= 88) return 'strict';
    return 'balanced';
}

/** A synonym entry with its own context, stored directly on a Record. */
export interface RecordSynonym {
    /** The synonym text (e.g., "charge level"). */
    text: string;
    /** Context for this specific synonym (e.g., "remaining battery power"). */
    context: string;
}

/** A single translation record (source → target rule) with scope and metadata. */
export interface TranslationRecord {
    /** Unique identifier — server-assigned (format: 'rec-{uuid}'). */
    id: string;
    /** Source language ISO code (e.g., 'EN', 'DE', 'FR'). */
    sourceLang: string;
    /** Target language ISO code. */
    targetLang: string;
    /** Original source text that triggers this record. */
    sourceText: string;
    /** Target translation text that replaces or is suggested for the source. */
    targetText: string;
    /** Optional context or explanation for why this translation rule exists. */
    reason?: string;

    /** Scope determining which playbooks this record applies to. */
    scope: RecordScope;
    /** Playbook keys this record is scoped to — empty for ALL, multiple for SELECTED, single for THIS. */
    playbookKeys: string[];

    /** How this record was created (manual, learned, or auto-generated). */
    origin: RecordOrigin;

    /** Number of times this record was applied in translations. */
    usageCount: number;
    /** ISO timestamp of the last time this record was applied. */
    lastUsedAt?: string;

    /** User ID of the creator (undefined for system-generated records). */
    createdByUserId?: string;
    /** ISO timestamp when this record was created. */
    createdAt: string;
    /** ISO timestamp of the last modification. */
    updatedAt: string;

    // ── Adaptive Memory Fields ──────────────────────────────────────────

    /** Match type determining how this record is matched against source text. */
    matchType: RecordMatchType;
    /** Granularity of the source text (auto-detected on save). */
    granularity: RecordGranularity;
    /** If true, this is a negative constraint — targetText is the FORBIDDEN translation. */
    isNegative: boolean;
    /** Context conditions for ADAPTIVE match type (e.g., content_type, audience, tone). */
    contextConditions: { [key: string]: string };
    /** Priority — higher wins when multiple records match the same source text. */
    priority: number;
    /** Synonyms with per-synonym context for synonym-based matching (Layer 3). */
    synonyms: RecordSynonym[];
    /** Minimum cosine similarity (0-100) for SEMANTIC matches. */
    semanticThreshold: number;
    /** Soft-disable timestamp (null = active). */
    disabledAt?: string;
    /** Reason for disabling this record. */
    disabledReason?: string;
    /** Domain relevance score (0-100) against the assigned playbook. Null if not scored. */
    relevanceScore?: number | null;

    // ── Health Scan Fields ──────────────────────────────────────────────

    /** Health tier assigned by Auto-Curation (gold/silver/bronze/unclassified). */
    healthTier?: RecordTier | null;
    /** Recommended action from health scan. */
    healthAction?: string | null;
    /** ISO timestamp of last health scan. */
    healthScannedAt?: string | null;

    // ── Provenance Fields ───────────────────────────────────────────────

    /** Translation ID this record was learned from (LEARNED origin only). */
    sourceTranslationId?: string;
    /** Workflow instance ID that triggered record creation (LEARNED origin only). */
    sourceWorkflowInstanceId?: string;
    /** SQF dimension that triggered this suggestion-based record (e.g., 'accuracy'). */
    sourceDimension?: string;
    /** User ID of the last person who modified this record. */
    updatedByUserId?: string;
}

/** @deprecated Legacy record interface — used only during migration from v1 format. */
export interface LegacyRecord {
    id: string;
    sourceLang: string;
    targetLang: string;
    scope: LegacyRecordScope;
    playbookKey?: string;
    playbookName?: string;
    sourceText: string;
    targetText: string;
    reason?: string;
    createdByUserId?: string;
    createdAt: string;
    updatedAt: string;
}

/**
 * Convert a legacy v1 record to the current format.
 *
 * Mapping: GLOBAL → ALL, PLAYBOOK → THIS. All legacy records are treated as CURATED.
 */
export function migrateRecord(legacy: LegacyRecord): TranslationRecord {
    return {
        id: legacy.id,
        sourceLang: legacy.sourceLang,
        targetLang: legacy.targetLang,
        sourceText: legacy.sourceText,
        targetText: legacy.targetText,
        reason: legacy.reason,
        scope: legacy.scope === 'GLOBAL' ? 'ALL' : 'THIS',
        playbookKeys: legacy.playbookKey ? [legacy.playbookKey] : [],
        origin: 'CURATED',
        usageCount: 0,
        createdByUserId: legacy.createdByUserId,
        createdAt: legacy.createdAt,
        updatedAt: legacy.updatedAt,
        matchType: 'EXACT',
        granularity: 'PHRASE',
        isNegative: false,
        contextConditions: {},
        priority: 0,
        synonyms: [],
        semanticThreshold: 80,
    };
}

/** Result of matching a record against source text during translation. */
export interface RecordMatch {
    /** The matched record. */
    record: TranslationRecord;
    /** Whether the match was an exact string match or a fuzzy/similarity match. */
    matchType: 'EXACT' | 'FUZZY';
    /** Match confidence score (0–100). Exact matches are always 100. */
    confidence: number;
    /** Whether the match was auto-applied or only suggested to the user. */
    status: 'APPLIED' | 'SUGGESTED';
}

/** Configuration for a bulk CSV/TMX/XLSX import operation. */
export interface ImportOptions {
    /** Source language code for all imported rows. */
    sourceLang: string;
    /** Target language code for all imported rows. */
    targetLang: string;
    /** Scope to assign to all imported records. */
    scope: RecordScope;
    /** Playbook keys for SELECTED/THIS scope. */
    playbookKeys: string[];
    /** If true, existing records with the same sourceText are updated instead of skipped. */
    updateExisting: boolean;
    /** Original file name for audit trail. */
    fileName?: string;
    /** File format — determines the parser used. */
    fileType?: 'csv' | 'tmx' | 'xlsx';
}

/** Summary result of a bulk import operation. */
export interface ImportResult {
    /** Number of new records created. */
    imported: number;
    /** Number of existing records that were updated. */
    updated: number;
    /** Number of rows skipped (duplicates when updateExisting is false). */
    skipped: number;
    /** Per-row parsing or validation errors. */
    errors: { row: number; error: string }[];
}

/** A single row parsed from a CSV/TMX/XLSX import file. */
export interface ParsedImportRow {
    /** Source text extracted from the import row. */
    sourceText: string;
    /** Target text extracted from the import row. */
    targetText: string;
    /** Optional reason/context extracted from the import row. */
    reason?: string;
    // ── Enrichment overrides (populated after optional enrich step) ──
    /** Override match type for this row (default: EXACT). */
    matchType?: RecordMatchType;
    /** Context conditions for ADAPTIVE records. */
    contextConditions?: { [key: string]: string };
    /** Synonym entries for this record. */
    synonyms?: RecordSynonym[];
    /** Priority override (0 = default). */
    priority?: number;
}

// ============================================================================
// MULTI-FILE MONOLINGUAL ALIGNMENT
// ============================================================================

/** A monolingual file uploaded for multi-file alignment. */
export interface MonolingualFile {
    /** The original File object. */
    file: File;
    /** Detected or user-assigned language code (e.g., 'EN', 'DE'). */
    lang: string;
    /** Role: source language or target language file. */
    role: 'source' | 'target';
    /** Parsed text entries (one per translation unit). */
    entries: string[];
    /** Number of entries in the file. */
    entryCount: number;
    /** Optional TMX/XLIFF unit IDs (for ID-based alignment). */
    unitIds?: string[];
}

/** Result of aligning monolingual files into bilingual pairs. */
export interface AlignmentResult {
    /** Aligned source→target bilingual pairs. */
    pairs: ParsedImportRow[];
    /** Entries that couldn't be matched. */
    unmatched: { lang: string; text: string }[];
    /** Which alignment strategy was used. */
    method: 'position' | 'id' | 'anchor';
    /** Alignment confidence score (0-100). */
    confidence: number;
}

// ============================================================================
// SYNONYM GROUP DETECTION & AI ENRICHMENT
// ============================================================================

/** How a synonym group was detected. */
export type SynonymGroupType = 'same_source' | 'cross_source' | 'semantic';

/** A group of import rows that are conceptually related (synonyms/variants). */
export interface SynonymGroup {
    /** Canonical source text (user can change for cross-source groups). */
    sourceText: string;
    sourceLang: string;
    targetLang: string;
    /** The translation variants in this group. */
    variants: SynonymVariant[];
    /** Index of the primary (default/generic) variant. */
    primaryIndex: number;
    /** Import strategy: merge into one ADAPTIVE record or keep as separate records. */
    strategy: 'single_adaptive' | 'separate';
    /** Whether the user has accepted this group's configuration. */
    accepted: boolean;
    /** Whether the user has dismissed this group (imports as EXACT). */
    dismissed: boolean;
    /** How this group was detected. */
    groupType: SynonymGroupType;
    /** For cross-source/semantic groups: alternate source texts that are synonyms. */
    alternateSourceTexts?: string[];
}

/** A single translation variant within a synonym group. */
export interface SynonymVariant {
    /** Target translation text. */
    targetText: string;
    /** Source text (only for cross-source/semantic groups where it differs from group.sourceText). */
    sourceText?: string;
    /** Optional reason/context from the original import row. */
    reason?: string;
    /** AI-suggested or user-edited context conditions. */
    suggestedContext: { [key: string]: string };
    /** Whether this is the primary (default) translation. */
    isPrimary: boolean;
    /** Priority (0 for primary, 10-50 for specific variants). */
    priority: number;
    /** AI-generated explanation for the suggestion. */
    reasoning?: string;
}

/** Request payload for the backend enrichment endpoint. */
export interface EnrichmentRequest {
    sourceLang: string;
    targetLang: string;
    /** Same-source and cross-source groups detected client-side. */
    groups: Array<{
        sourceText: string;
        groupType: 'same_source' | 'cross_source';
        variants: Array<{ targetText: string; sourceText?: string; reason?: string }>;
    }>;
    /** Ungrouped terms for LLM semantic clustering (Phase C). */
    ungroupedTerms?: Array<{ sourceText: string; targetText: string }>;
}

/** Response from the backend enrichment endpoint. */
export interface EnrichmentResponse {
    /** Context suggestions for existing groups (Phase A+B). */
    suggestions: Array<{
        sourceText: string;
        primaryIndex: number;
        strategy: 'single_adaptive' | 'separate';
        variants: Array<{
            targetText: string;
            suggestedContext: { [key: string]: string };
            isPrimary: boolean;
            priority: number;
            reasoning: string;
        }>;
    }>;
    /** Semantic clusters discovered by LLM from ungrouped terms (Phase C). */
    discoveredClusters?: Array<{
        canonicalSourceText: string;
        members: Array<{ sourceText: string; targetText: string }>;
        reasoning: string;
    }>;
}

// ── Quality Gate Types ──────────────────────────────────────────────────

export interface QualityIssue {
    code: string;
    severity: 'error' | 'warning';
    message: string;
}

export interface QualityCheckResult {
    sourceText: string;
    targetText: string;
    issues: QualityIssue[];
    passesPreFilter: boolean;
}

export interface QualityCheckSummary {
    total: number;
    passed: number;
    failed: number;
    issuesByCode: Record<string, number>;
    results: QualityCheckResult[];
}

export interface RelevanceScore {
    sourceText: string;
    targetText: string;
    relevanceScore: number;
    relevanceReason: string;
}

export interface QualityGateResult {
    total: number;
    deterministicResult: QualityCheckSummary;
    relevanceScores: RelevanceScore[];
    flaggedRows: RelevanceScore[];
    passedCount: number;
}

/** Impact data for a record — usage stats, playbook associations, and recent translations. */
export interface RecordImpact {
    usageCount: number;
    lastUsedAt: string | null;
    playbooks: string[];
    recentTranslations: { sourcePreview: string; createdAt: string }[];
}

// ============================================================================
// TM HEALTH CHECK
// ============================================================================

/** Cost/duration estimate returned before running a TM health check. */
export interface HealthCheckEstimate {
    recordCount: number;
    estimatedCostUsd: number;
    estimatedDurationMs: number;
}

/** Per-record result from a TM health check run. */
export interface HealthCheckResult {
    recordId: string;
    sourceText: string;
    targetText: string;
    avgConfidence: number;
    unalignedSourceRatio: number;
    unalignedTargetRatio: number;
    maxGap: number;
    healthStatus: 'healthy' | 'needs_review' | 'critical';
}

// ── Health Scan Types (Single Tier Assessment) ──────────────────────────────

/**
 * Health Scan quality tier assigned by Auto-Curation.
 * - `gold`: High usage + high match scores — verified, effective record.
 * - `silver`: Moderate usage or moderate match quality — functional but could improve.
 * - `bronze`: Low effectiveness — rarely matched, low scores, or stale.
 * - `unclassified`: Not yet assessed by Health Scan.
 */
export type RecordTier = 'gold' | 'silver' | 'bronze' | 'unclassified';
export type RecommendedAction = 'keep' | 'review' | 'archive' | 'delete';

export interface HealthScanEstimate {
    totalRecords: number;
    recordsToScan: number;
    cachedRecords: number;
    termCount: number;
    phraseCount: number;
    sentenceCount: number;
    credits: number;
    creditsForFullRescan: number;
    estimatedDurationSeconds: number;
    lastScanDate: string | null;
}

export interface RecordHealthResult {
    recordId: string;
    sourceText: string;
    targetText: string;
    granularity: string;
    tier: RecordTier;
    recommendation: string;
    recommendedAction: RecommendedAction;
}

export interface HealthScanSummary {
    tier: { gold: number; silver: number; bronze: number; unclassified: number };
    actions: { keep: number; review: number; archive: number; delete: number };
    totalRecords: number;
}

export interface HealthScanResult {
    batchId: string;
    summary: HealthScanSummary;
    results: RecordHealthResult[];
    cachedResults: RecordHealthResult[];
    scannedAt: string;
    incremental: boolean;
    /** Number of records where SQF/LLM assessment failed (timeout, API down, etc.) */
    degradedCount: number;
    /** Number of grey-zone records skipped due to missing data (deleted playbook, no profile, etc.) */
    skippedCount: number;
    /** Warnings about scan quality (e.g., LLM unavailable, partial results) */
    warnings: string[];
}

/** Supported language codes with display labels for the record language selectors.
 *  Matches backend language-seed-data.ts (40 languages). */
export const SUPPORTED_LANGUAGES = [
    // Major European
    { code: 'EN', label: 'English' },
    { code: 'DE', label: 'German' },
    { code: 'FR', label: 'French' },
    { code: 'ES', label: 'Spanish' },
    { code: 'IT', label: 'Italian' },
    { code: 'PT', label: 'Portuguese' },
    { code: 'NL', label: 'Dutch' },
    { code: 'PL', label: 'Polish' },
    { code: 'SV', label: 'Swedish' },
    { code: 'DA', label: 'Danish' },
    { code: 'NO', label: 'Norwegian' },
    { code: 'FI', label: 'Finnish' },
    { code: 'EL', label: 'Greek' },
    { code: 'RO', label: 'Romanian' },
    { code: 'HU', label: 'Hungarian' },
    { code: 'CS', label: 'Czech' },
    { code: 'SK', label: 'Slovak' },
    { code: 'BG', label: 'Bulgarian' },
    { code: 'HR', label: 'Croatian' },
    { code: 'SL', label: 'Slovenian' },
    { code: 'UK', label: 'Ukrainian' },
    { code: 'RU', label: 'Russian' },
    // Asian
    { code: 'JA', label: 'Japanese' },
    { code: 'ZH', label: 'Chinese' },
    { code: 'KO', label: 'Korean' },
    { code: 'TH', label: 'Thai' },
    { code: 'VI', label: 'Vietnamese' },
    { code: 'ID', label: 'Indonesian' },
    { code: 'MS', label: 'Malay' },
    { code: 'HI', label: 'Hindi' },
    { code: 'BN', label: 'Bengali' },
    { code: 'TA', label: 'Tamil' },
    { code: 'TE', label: 'Telugu' },
    // Middle Eastern
    { code: 'AR', label: 'Arabic' },
    { code: 'HE', label: 'Hebrew' },
    { code: 'FA', label: 'Persian' },
    { code: 'TR', label: 'Turkish' },
    // Other
    { code: 'AF', label: 'Afrikaans' },
    { code: 'SW', label: 'Swahili' },
    { code: 'TL', label: 'Tagalog' },
] as const;

/** User-friendly display labels for each record scope value. */
export const SCOPE_LABELS: Record<RecordScope, string> = {
    'ALL': 'All Playbooks',
    'SELECTED': 'Selected Playbooks',
    'THIS': 'This Playbook Only'
};

/** Display labels and icon names for each record origin type. */
export const ORIGIN_LABELS: Record<RecordOrigin, { label: string; icon: string }> = {
    'CURATED': { label: 'Curated', icon: 'pencil' },
    'LEARNED': { label: 'Learned', icon: 'sparkles' },
    'AUTO': { label: 'Auto (Keep in Original)', icon: 'lock-closed' },
};

/** Display labels for match types. */
export const MATCH_TYPE_LABELS: Record<RecordMatchType, { label: string; icon: string }> = {
    'EXACT': { label: 'Exact', icon: 'equals' },
    'SEMANTIC': { label: 'Semantic', icon: 'magnifying-glass' },
    'ADAPTIVE': { label: 'Adaptive', icon: 'adjustments-horizontal' },
};

/** Display labels for granularity values. */
export const GRANULARITY_LABELS: Record<RecordGranularity, string> = {
    'TERM': 'Term',
    'PHRASE': 'Phrase',
    'SENTENCE': 'Sentence',
};

// ============================================================================
// RECORD SUGGESTION — Auto-detected translation record suggestions
// ============================================================================

/** A suggestion for a new translation record, auto-detected from glossary candidates. */
export interface RecordSuggestion {
    /** Unique suggestion identifier. */
    id: string;
    /** Workspace this suggestion belongs to. */
    workspaceId: string;
    /** Source language code. */
    sourceLang: string;
    /** Target language code. */
    targetLang: string;
    /** Suggested source term. */
    sourceTerm: string;
    /** Suggested target term. */
    targetTerm: string;
    /** Number of times this term pair was observed. */
    occurrenceCount: number;
    /** Granularity of the source term (TERM, PHRASE, SENTENCE). */
    granularity: string | null;
    /** Related terms detected alongside this suggestion. */
    relatedTerms: string[];
    /** IDs of glossary candidates that contributed to this suggestion. */
    candidateIds: string[];
    /** Current status of the suggestion. */
    status: 'pending' | 'accepted' | 'dismissed';
    /** Record ID if the suggestion was accepted and converted to a record. */
    acceptedRecordId: string | null;
    /** ISO timestamp when the suggestion was created. */
    createdAt: string;
    /** ISO timestamp when the suggestion was resolved (accepted/dismissed). */
    resolvedAt: string | null;
    /** How the suggestion was generated. */
    origin?: 'STATISTICAL' | 'LLM_EXTRACTED' | 'GLOSSARY_EVOLUTION' | 'SENTENCE_CLUSTER';
    /** Confidence score from the generation method (0-1). */
    confidence?: number | null;
    /** Domain relevance score (0-100). */
    relevanceScore?: number | null;
    /** LLM-generated reason for why this term pair is suggested. */
    reason?: string | null;
    /** Playbook key if this suggestion is scoped to a specific playbook. */
    playbookKey?: string | null;
    /** Optional context hint — explains when/where this term is used. */
    contextHint?: string | null;
    /** Optional example snippet from a real translation. */
    snippet?: string | null;
    /** Optional synonym terms that should be linked. */
    synonyms?: string[];
    /** Suggested context conditions (for ADAPTIVE record creation). */
    suggestedContext?: Record<string, string> | null;
    /** Necessity score — how urgently this should become a record (0-1). */
    necessityScore?: number | null;
}

// ============================================================================
// EFFECTIVENESS & STALE TRACKING
// ============================================================================

/** Effectiveness stats for a single record — how well it performs in translations. */
export interface RecordEffectivenessRow {
    id: string;
    sourceText: string;
    targetText: string;
    usageCount: number;
    scoredMatchCount: number;
    avgScore: number;
    overrideCount: number;
    overrideRate: number;
    effectiveness: 'high' | 'medium' | 'low';
}

/** Effectiveness detail for a single record including recent matches. */
export interface RecordEffectivenessDetail {
    stats: {
        scoredMatchCount: number;
        avgScore: number;
        overrideCount: number;
        overrideRate: number;
        effectiveness: string;
    } | null;
    recentMatches: Array<{
        id: string;
        sourceText: string;
        targetText: string;
        score: number | null;
        createdAt: string;
    }>;
}

/** A stale record with its reason for being flagged. */
export interface StaleRecord extends TranslationRecord {
    staleReason: 'never_used_30d' | 'unused_90d' | 'unknown';
}

/** Summary counts for stale record categories. */
export interface StaleSummary {
    neverUsed30d: number;
    unused90d: number;
}

/** Conflict detected when creating/updating a record with same sourceText. */
export interface RecordConflictWarning {
    conflictingRecordId: string;
    conflictingTargetText: string;
    suggestion: 'merge' | 'add-context' | 'archive-duplicate';
}

// ============================================================================
// CROSS-PLAYBOOK CONFLICT DETECTION
// ============================================================================

/** A group of records that share the same source text but differ across playbooks. */
export interface CrossPlaybookConflict {
    /** The shared source text that has conflicting translations. */
    sourceText: string;
    /** Source language code. */
    sourceLang: string;
    /** Target language code. */
    targetLang: string;
    /** The conflicting records from different playbooks. */
    records: {
        id: string;
        targetText: string;
        playbookKeys: string[];
        contextConditions: Record<string, string> | null;
        matchType: string;
        granularity: string;
        origin: string;
    }[];
    /** Recommended resolution strategy. */
    suggestion: 'scope' | 'merge' | 'archive';
}

/** Auto-Curation report from the weekly pipeline run. */
export interface AutoCurationReport {
    runId: string;
    workspaceId: string;
    runAt: string;
    tierCounts: { gold: number; silver: number; bronze: number; unclassified: number };
    disabled: number;
    archived: number;
    updated: number;
    synonymsLinked: number;
    suggestionsCreated: number;
    contextApplied: number;
}

/** Semantic conflict — records with similar meaning but different translations (Qdrant vectors). */
export interface SemanticConflict {
    recordA: { id: string; sourceText: string; targetText: string };
    recordB: { id: string; sourceText: string; targetText: string };
    sourceSimilarity: number;
    targetSimilarity: number;
}

// ============================================================================
// CONCEPT-GROUPED VIEW
// ============================================================================

/** A concept group — aggregated view of records sharing the same source text. */
export interface RecordConceptGroup {
    conceptKey: string;
    sourceText: string;
    recordCount: number;
    langPairs: string[];
    targetLangCount: number;
    maxUsageCount: number;
    lastUpdatedAt: string;
    primaryGranularity: RecordGranularity;
    hasSynonyms: boolean;
    worstHealthTier: RecordTier;
}

/** A pivot chain entry — language reachability via direct or bridged translations. */
export interface PivotChain {
    sourceLang: string;
    targetLang: string;
    isDirect: boolean;
    pivotLang: string | null;
}

// ── Backwards Compatibility Aliases (deprecated — will be removed) ──

/** @deprecated Use TranslationRecord instead */
export type Decision = TranslationRecord;
/** @deprecated Use RecordScope instead */
export type DecisionScope = RecordScope;
/** @deprecated Use RecordOrigin instead */
export type DecisionOrigin = RecordOrigin;
/** @deprecated Use RecordMatch instead */
export type DecisionMatch = RecordMatch;
/** @deprecated Use LegacyRecord instead */
export type LegacyDecision = LegacyRecord;
/** @deprecated Use LegacyRecordScope instead */
export type LegacyDecisionScope = LegacyRecordScope;
/** @deprecated Use migrateRecord instead */
export const migrateDecision = migrateRecord;

/** @deprecated Use TranslationRecord instead */
export type Memory = TranslationRecord;
/** @deprecated Use RecordScope instead */
export type MemoryScope = RecordScope;
/** @deprecated Use RecordOrigin instead */
export type MemoryOrigin = RecordOrigin;
/** @deprecated Use RecordMatch instead */
export type MemoryMatch = RecordMatch;
/** @deprecated Use LegacyRecord instead */
export type LegacyMemory = LegacyRecord;
/** @deprecated Use LegacyRecordScope instead */
export type LegacyMemoryScope = LegacyRecordScope;
/** @deprecated Use migrateRecord instead */
export const migrateMemory = migrateRecord;
