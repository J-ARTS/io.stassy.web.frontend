// ============================================================================
// ANALYTICS SERVICE — API client for playbook quality analytics
// ============================================================================

import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import type {
    DailyTrend, ErrorBreakdownItem, ErrorBreakdownResponse, ScoreRecord, ScoreDetail,
    AnalyticsSummary, CalibrationResult, SavingsSummary, PlaybookSavings, SavingsTrendPoint,
    DimensionTrendPoint, WeeklyDigest,
} from './analytics.models';

/** P6: Optional language pair filter for analytics queries. */
export interface LangFilter {
    sourceLang?: string;
    targetLang?: string;
}

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
    private api = inject(ApiService);

    /** Build query params with optional lang filter. */
    private withLang(base: Record<string, string | number | boolean>, filter?: LangFilter): Record<string, string | number | boolean> {
        const params: Record<string, string | number | boolean> = { ...base };
        if (filter?.sourceLang) params['sourceLang'] = filter.sourceLang;
        if (filter?.targetLang) params['targetLang'] = filter.targetLang;
        return params;
    }

    /** Get daily score trends for a playbook. */
    getTrends(playbookKey: string, days = 30, lang?: LangFilter): Observable<DailyTrend[]> {
        return this.api.get<DailyTrend[]>(
            `/analytics/playbooks/${playbookKey}/trends`,
            { params: this.withLang({ days }, lang) },
        );
    }

    /** Get error type breakdown for a playbook.
     * Returns items + a truncated flag when the dataset was capped at 10,000 assessments. */
    getErrorBreakdown(playbookKey: string, days = 30, lang?: LangFilter): Observable<ErrorBreakdownResponse> {
        return this.api.get<ErrorBreakdownResponse>(
            `/analytics/playbooks/${playbookKey}/error-breakdown`,
            { params: this.withLang({ days }, lang) },
        );
    }

    /** Get recent individual scores for a playbook. */
    getRecentScores(playbookKey: string, limit = 20, lang?: LangFilter): Observable<ScoreRecord[]> {
        return this.api.get<ScoreRecord[]>(
            `/analytics/playbooks/${playbookKey}/recent-scores`,
            { params: this.withLang({ limit }, lang) },
        );
    }

    /** Get summary stats for dashboard KPI cards. */
    getSummary(playbookKey: string, lang?: LangFilter): Observable<AnalyticsSummary> {
        return this.api.get<AnalyticsSummary>(
            `/analytics/playbooks/${playbookKey}/summary`,
            { params: this.withLang({}, lang) },
        );
    }

    /** Get full score detail for drill-down (individual assessment). */
    getScoreDetail(playbookKey: string, scoreId: string): Observable<ScoreDetail> {
        return this.api.get<ScoreDetail>(
            `/analytics/playbooks/${playbookKey}/scores/${scoreId}`,
        );
    }

    /** P5: Mark or unmark a score as disputed (excludes it from calibration pool). */
    disputeScore(playbookKey: string, scoreId: string, disputed: boolean): Observable<{ id: string; disputed: boolean }> {
        return this.api.patch<{ id: string; disputed: boolean }>(
            `/analytics/playbooks/${playbookKey}/scores/${scoreId}/dispute`,
            { disputed },
        );
    }

    /** Get team calibration (Krippendorff's Alpha) for a playbook. */
    getCalibration(playbookKey: string, days = 30, lang?: LangFilter): Observable<CalibrationResult> {
        return this.api.get<CalibrationResult>(
            `/analytics/playbooks/${playbookKey}/calibration`,
            { params: this.withLang({ days }, lang) },
        );
    }

    /** P6: Get available language pairs for the filter dropdown. */
    getLanguagePairs(playbookKey: string): Observable<{ sourceLang: string; targetLang: string }[]> {
        return this.api.get<{ sourceLang: string; targetLang: string }[]>(
            `/analytics/playbooks/${playbookKey}/language-pairs`,
        );
    }

    /** Compare dimension breakdowns + record coverage across playbooks. */
    comparePlaybooks(keys: string[], days = 30): Observable<Record<string, PlaybookComparisonData>> {
        return this.api.get<Record<string, PlaybookComparisonData>>(
            `/analytics/compare`,
            { params: { keys: keys.join(','), days } },
        );
    }

    /** Export trends as CSV (returns blob URL). */
    exportTrendsCsv(playbookKey: string, days = 30): Observable<Blob> {
        return this.api.getBlob(`/analytics/playbooks/${playbookKey}/export/trends?days=${days}`);
    }

    /** Export scores as CSV. */
    exportScoresCsv(playbookKey: string, days = 30, limit = 500): Observable<Blob> {
        return this.api.getBlob(`/analytics/playbooks/${playbookKey}/export/scores?days=${days}&limit=${limit}`);
    }

    // ── Savings ──

    /** Get aggregated cost savings summary. */
    getSavingsSummary(days: number): Observable<SavingsSummary> {
        return this.api.get<SavingsSummary>(`/analytics/savings`, { params: { days } });
    }

    /** Get per-playbook savings breakdown. */
    getSavingsByPlaybook(days: number): Observable<PlaybookSavings[]> {
        return this.api.get<PlaybookSavings[]>(`/analytics/savings/by-playbook`, { params: { days } });
    }

    /** Get daily savings trend data points. */
    getSavingsTrend(days: number): Observable<SavingsTrendPoint[]> {
        return this.api.get<SavingsTrendPoint[]>(`/analytics/savings/trend`, { params: { days } });
    }

    // ── Playbook Dimension Trend ──

    /** Get weekly dimension score trend for a playbook with optional language filter. */
    getDimensionTrend(key: string, days: number, sourceLang?: string, targetLang?: string): Observable<DimensionTrendPoint[]> {
        const params: Record<string, string | number> = { days };
        if (sourceLang) params['sourceLang'] = sourceLang;
        if (targetLang) params['targetLang'] = targetLang;
        return this.api.get<DimensionTrendPoint[]>(`/analytics/playbooks/${key}/dimension-trend`, { params });
    }

    // ── Weekly Digest ──

    /** Get weekly digest summary stats. */
    getWeeklyDigest(): Observable<WeeklyDigest> {
        return this.api.get<WeeklyDigest>(`/analytics/weekly-digest`);
    }

    /** Get API key usage stats (workspace-wide, last 3 months). */
    getApiKeyUsage(): Observable<ApiKeyUsageStat[]> {
        return this.api.get<ApiKeyUsageStat[]>('/api-keys/stats');
    }

    /** Get all API keys for the workspace. */
    getApiKeys(): Observable<ApiKeyInfo[]> {
        return this.api.get<ApiKeyInfo[]>('/api-keys');
    }
}

/** Data shape returned by /compare for each playbook. */
export interface PlaybookComparisonData {
    dimensions: Array<{ dimension: string; avgScore: number }>;
    recordCoverage: { rate: number; totalTranslations: number; recordMatches: number };
}

/** Usage stat for a single API key in a single month. */
export interface ApiKeyUsageStat {
    apiKeyId: string;
    yearMonth: string;
    requestCount: number;
}

/** Minimal API key info for analytics display. */
export interface ApiKeyInfo {
    id: string;
    keyPrefix: string;
    name: string;
    isActive: boolean;
    playbookKey: string | null;
}
