// ============================================================================
// RECORD ANALYTICS SERVICE — API client for TM analytics dashboard
// ============================================================================

import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import type {
    RecordAnalyticsSummary,
    HealthDistributionItem,
    GrowthDataPoint,
    UtilizationData,
    OriginBreakdownItem,
    LanguageCoverageItem,
} from './record-analytics.models';

@Injectable({ providedIn: 'root' })
export class RecordAnalyticsService {
    private api = inject(ApiService);

    getSummary(days = 30): Observable<RecordAnalyticsSummary> {
        return this.api.get<RecordAnalyticsSummary>(
            '/records/analytics/summary',
            { params: { days } },
        );
    }

    getHealthDistribution(): Observable<HealthDistributionItem[]> {
        return this.api.get<HealthDistributionItem[]>(
            '/records/analytics/health-distribution',
        );
    }

    getGrowth(days = 30): Observable<GrowthDataPoint[]> {
        return this.api.get<GrowthDataPoint[]>(
            '/records/analytics/growth',
            { params: { days } },
        );
    }

    getUtilization(days = 30): Observable<UtilizationData> {
        return this.api.get<UtilizationData>(
            '/records/analytics/utilization',
            { params: { days } },
        );
    }

    getOriginBreakdown(): Observable<OriginBreakdownItem[]> {
        return this.api.get<OriginBreakdownItem[]>(
            '/records/analytics/origin-breakdown',
        );
    }

    getLanguageCoverage(): Observable<LanguageCoverageItem[]> {
        return this.api.get<LanguageCoverageItem[]>(
            '/records/analytics/language-coverage',
        );
    }
}
