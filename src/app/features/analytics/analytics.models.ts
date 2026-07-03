// ============================================================================
// ANALYTICS MODELS — Types for the playbook quality analytics dashboard
// ============================================================================

/** Daily trend data point for a playbook. */
export interface DailyTrend {
    date: string;
    translationCount: number;
    recordMatchCount: number;
    avgOverallScore: number;
    dimensionAvgs: Record<string, number>;
    errorTypeCounts: Record<string, number>;
    totalErrors: number;
    playbookVersion: string;
}

/** Error type frequency entry. */
export interface ErrorBreakdownItem {
    errorType: string;
    count: number;
}

/** Error breakdown API response — includes a truncated flag when >10k assessments exist. */
export interface ErrorBreakdownResponse {
    items: ErrorBreakdownItem[];
    /** True when the dataset was capped at 10,000 assessments — breakdown is approximate. */
    truncated: boolean;
}

/** Individual translation score record. */
export interface ScoreRecord {
    id: string;
    translationId: string;
    sourceLang: string;
    targetLang: string;
    sourceTextPreview: string;
    targetTextPreview: string;
    overallScore: number;
    dimensionScores: Record<string, number>;
    layerScores: { deterministic: number; errorDetection: number; qualityRubric: number };
    errorTypes: string[];
    errorCount: number;
    rubricScores: Record<string, number>;
    isRecordMatch: boolean;
    scoredAt: string;
    playbookVersion: string;
}

/** Full score detail for drill-down view. */
export interface ScoreDetail {
    id: string;
    translationId: string;
    sourceLang: string;
    targetLang: string;
    sourceTextFull: string;
    targetTextFull: string;
    sourceTextPreview: string;
    targetTextPreview: string;
    overallScore: number;
    dimensionScores: Record<string, number>;
    layerScores: { deterministic: number; errorDetection: number; qualityRubric: number };
    errorTypes: string[];
    errorCount: number;
    rubricScores: Record<string, number>;
    isRecordMatch: boolean;
    disputed?: boolean;
    scoredAt: string;
    playbookVersion: string;
    explanation?: {
        summary?: string;
        segments?: { source: string; translation: string; reasoning: string; source_tag: string }[];
    };
    suggestions?: {
        sentences?: { original: string; suggested: string; reason: string; dimension: string }[];
        words?: { original: string; suggested: string; context: string; reason: string; dimension: string }[];
    };
}

/** Per-dimension calibration entry (Krippendorff's Alpha). */
export interface DimensionCalibration {
    dimension: string;
    calibration: number;
    teamAvg: number;
    reviewerSpread: number;
}

/** Team calibration result — inter-reviewer agreement. */
export interface CalibrationResult {
    calibrationScore: number;
    reviewerCount: number;
    totalReviews: number;
    dimensionCalibration: DimensionCalibration[];
}

// ── Savings ──

/** Aggregated cost savings summary for a period. */
export interface SavingsSummary {
    totalWords: number;
    aiCostUsd: number;
    agencyCostEur: number;
    savingsEur: number;
    savingsPercent: number;
    matchedDomain: string;
    domainLabel: string;
}

/** Per-playbook savings breakdown. */
export interface PlaybookSavings {
    playbookKey: string;
    playbookName: string;
    domain: string;
    words: number;
    aiCostUsd: number;
    agencyCostEur: number;
    savingsEur: number;
    savingsPercent: number;
}

/** Single data point in the savings trend line chart. */
export interface SavingsTrendPoint {
    date: string;
    aiCostUsd: number;
    agencyCostEur: number;
    savingsEur: number;
}

// ── Playbook Dimension Trend ──

/** Weekly dimension score trend point. */
export interface DimensionTrendPoint {
    week: string;
    dimension: string;
    avgScore: number;
    sampleSize: number;
}

// ── Weekly Digest ──

/** Weekly digest summary stats. */
export interface WeeklyDigest {
    approvals: number;
    rejections: number;
    recordsCreated: number;
    avgQualityScore: number;
    qualityDrift: number;
    translationsScored: number;
}

/** Summary stats for dashboard KPI cards. */
export interface AnalyticsSummary {
    period: string;
    totalTranslations: number;
    recordMatchCount: number;
    recordMatchRate: number;
    avgOverallScore: number | null;
    avgErrorsPerTranslation: number | null;
    totalErrors: number;
    hasQualityProfile: boolean;
    qualityProfileVersion: string | null;
}
