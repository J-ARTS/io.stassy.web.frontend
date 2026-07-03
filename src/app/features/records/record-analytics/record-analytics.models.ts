// ============================================================================
// RECORD ANALYTICS MODELS — Interfaces for TM analytics dashboard
// ============================================================================

export interface HealthDistributionItem {
    tier: 'gold' | 'silver' | 'bronze' | 'stale' | 'unclassified';
    count: number;
}

export interface GrowthDataPoint {
    date: string;
    origin: string;
    count: number;
}

export interface OriginBreakdownItem {
    origin: string;
    count: number;
}

export interface LanguageCoverageItem {
    sourceLang: string;
    targetLang: string;
    recordCount: number;
    totalUsage: number;
}

export interface RecordAnalyticsSummary {
    totalActive: number;
    totalDisabled: number;
    staleCount: number;
    learnedThisPeriod: number;
    utilizationRate: number | null;
    healthDistribution: HealthDistributionItem[];
}

export interface UtilizationData {
    rate: number | null;
    totalTranslations: number;
    recordMatches: number;
}
