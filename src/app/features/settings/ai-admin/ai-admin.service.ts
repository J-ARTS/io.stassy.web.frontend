// ============================================================================
// AI Admin Service — HTTP layer for AI provider management
// ============================================================================
// Communicates with the backend admin AI endpoints.
//
// These endpoints are NOT workspace-scoped (they're platform-wide admin
// operations), so we use HttpClient directly with the /v1/admin/ai prefix
// rather than going through ApiService (which prepends /workspaces/{wsId}).
//
// The dev proxy (proxy.conf.json) forwards /v1/* to http://localhost:3000.

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import type {
    AiProviderView,
    AiFeatureRouting,
    MonthlyCostRow,
    TestResult,
    WorkspacePricing,
    WorkspaceRevenue,
    WorkspacePnlRow,
    AuditEvent,
    AuditStats,
} from './ai-admin.models';

/** Extract `.data` from an envelope response, pass through otherwise. */
function unwrap<T>(response: unknown): T {
    if (
        response !== null &&
        typeof response === 'object' &&
        'data' in response
    ) {
        return (response as Record<string, unknown>)['data'] as T;
    }
    return response as T;
}

// ── API endpoints ───────────────────────────────────────────────────────────

const BASE = '/v1/admin/ai';

const ENDPOINTS = {
    PROVIDERS: `${BASE}/providers`,
    PROVIDER: (id: string) => `${BASE}/providers/${encodeURIComponent(id)}`,
    PROVIDER_TEST: (id: string) => `${BASE}/providers/${encodeURIComponent(id)}/test`,
    FEATURES: `${BASE}/features`,
    FEATURE: (slug: string) => `${BASE}/features/${encodeURIComponent(slug)}`,
    COSTS: `${BASE}/costs`,
    WS_PRICING: (wsId: string) => `${BASE}/workspaces/${encodeURIComponent(wsId)}/pricing`,
    WS_REVENUE: (wsId: string) => `${BASE}/workspaces/${encodeURIComponent(wsId)}/revenue`,
    WS_REVENUE_MANUAL: (wsId: string) => `${BASE}/workspaces/${encodeURIComponent(wsId)}/revenue`,
    WS_REVENUE_CALCULATE: (wsId: string) => `${BASE}/workspaces/${encodeURIComponent(wsId)}/revenue/calc`,
    WS_PNL: (wsId: string) => `${BASE}/workspaces/${encodeURIComponent(wsId)}/pnl`,
    PNL_ALL: `${BASE}/pnl`,
    // Control Plane endpoints
    WS_SETTINGS: (wsId: string) => `${BASE}/workspaces/${encodeURIComponent(wsId)}/settings`,
    WS_USAGE: (wsId: string) => `/v1/workspaces/${encodeURIComponent(wsId)}/usage`,
    WS_USAGE_HISTORY: (wsId: string) => `/v1/workspaces/${encodeURIComponent(wsId)}/usage/history`,
    WS_FEATURES: (wsId: string) => `/v1/workspaces/${encodeURIComponent(wsId)}/features`,
    WS_AUDIT: (wsId: string) => `/v1/workspaces/${encodeURIComponent(wsId)}/audit/unified`,
    WS_AUDIT_STATS: (wsId: string) => `/v1/workspaces/${encodeURIComponent(wsId)}/audit/stats`,
    WS_AUDIT_EXPORT: (wsId: string) => `/v1/workspaces/${encodeURIComponent(wsId)}/audit/export/csv`,
} as const;

// ── Service ─────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class AiAdminService {
    private http = inject(HttpClient);

    // ========================================================================
    // Provider CRUD
    // ========================================================================

    /** List all registered AI providers. */
    getProviders(): Observable<AiProviderView[]> {
        return this.http
            .get<unknown>(ENDPOINTS.PROVIDERS)
            .pipe(map(res => unwrap<AiProviderView[]>(res)));
    }

    /** Register a new AI provider. */
    createProvider(data: Partial<AiProviderView> & { apiKey?: string }): Observable<AiProviderView> {
        return this.http
            .post<unknown>(ENDPOINTS.PROVIDERS, data)
            .pipe(map(res => unwrap<AiProviderView>(res)));
    }

    /** Update an existing AI provider. */
    updateProvider(id: string, data: Partial<AiProviderView> & { apiKey?: string }): Observable<AiProviderView> {
        return this.http
            .put<unknown>(ENDPOINTS.PROVIDER(id), data)
            .pipe(map(res => unwrap<AiProviderView>(res)));
    }

    /** Soft-deactivate a provider (sets isActive = false). */
    deactivateProvider(id: string): Observable<void> {
        return this.http
            .delete<unknown>(ENDPOINTS.PROVIDER(id))
            .pipe(map(() => undefined));
    }

    /** Run a connectivity / health test against a provider. */
    testProvider(id: string): Observable<TestResult> {
        return this.http
            .post<unknown>(ENDPOINTS.PROVIDER_TEST(id), {})
            .pipe(map(res => unwrap<TestResult>(res)));
    }

    // ========================================================================
    // Feature Routing
    // ========================================================================

    /** List all feature-to-provider routing entries. */
    getFeatures(): Observable<AiFeatureRouting[]> {
        return this.http
            .get<unknown>(ENDPOINTS.FEATURES)
            .pipe(map(res => unwrap<AiFeatureRouting[]>(res)));
    }

    /** Update the routing for a single feature (provider, model, batch flag, language/content patterns). */
    updateFeature(
        slug: string,
        data: {
            providerId: string;
            model?: string | null;
            languagePairPattern?: string;
            contentTypePattern?: string;
        },
    ): Observable<void> {
        return this.http
            .put<unknown>(ENDPOINTS.FEATURE(slug), data)
            .pipe(map(() => undefined));
    }

    /** Create a new language/content-specific routing override for a feature. */
    createFeatureOverride(data: {
        slug: string;
        providerId: string;
        model?: string | null;
        languagePairPattern: string;
        contentTypePattern: string;
    }): Observable<void> {
        return this.http
            .post<unknown>(`${ENDPOINTS.FEATURES}/overrides`, data)
            .pipe(map(() => undefined));
    }

    // ========================================================================
    // Cost Dashboard
    // ========================================================================

    /** Fetch monthly cost breakdown, optionally filtered by month and/or workspace. */
    getCosts(month?: string, workspaceId?: string): Observable<MonthlyCostRow[]> {
        let params = new HttpParams();
        if (month) params = params.set('month', month);
        if (workspaceId) params = params.set('workspaceId', workspaceId);

        return this.http
            .get<{ data: { rows: MonthlyCostRow[]; summary: any } }>(ENDPOINTS.COSTS, { params })
            .pipe(map(res => res?.data?.rows ?? (res as any) ?? []));
    }

    // ========================================================================
    // Workspace Pricing
    // ========================================================================

    /** Get pricing configuration for a workspace. */
    getPricing(wsId: string): Observable<WorkspacePricing | null> {
        return this.http
            .get<unknown>(ENDPOINTS.WS_PRICING(wsId))
            .pipe(map(res => unwrap<WorkspacePricing | null>(res)));
    }

    /** Update pricing configuration for a workspace. */
    updatePricing(wsId: string, data: Partial<WorkspacePricing>): Observable<WorkspacePricing> {
        return this.http
            .put<unknown>(ENDPOINTS.WS_PRICING(wsId), data)
            .pipe(map(res => unwrap<WorkspacePricing>(res)));
    }

    // ========================================================================
    // Workspace Revenue
    // ========================================================================

    /** Get revenue breakdown for a workspace in a given month. */
    getRevenue(wsId: string, month: string): Observable<WorkspaceRevenue[]> {
        const params = new HttpParams().set('month', month);
        return this.http
            .get<unknown>(ENDPOINTS.WS_REVENUE(wsId), { params })
            .pipe(map(res => unwrap<WorkspaceRevenue[]>(res)));
    }

    /** Set or clear a manual revenue override. */
    setManualRevenue(
        wsId: string,
        data: { month: string; category: string; manualRevenue: number | null; manualNote?: string },
    ): Observable<void> {
        return this.http
            .put<unknown>(ENDPOINTS.WS_REVENUE_MANUAL(wsId), data)
            .pipe(map(() => undefined));
    }

    /** Trigger server-side revenue recalculation for a workspace/month. */
    calculateRevenue(wsId: string, month: string): Observable<void> {
        const params = new HttpParams().set('month', month);
        return this.http
            .post<unknown>(ENDPOINTS.WS_REVENUE_CALCULATE(wsId), {}, { params })
            .pipe(map(() => undefined));
    }

    // ========================================================================
    // P&L
    // ========================================================================

    /** Get P&L rows for a single workspace (all months). */
    getPnl(wsId: string): Observable<WorkspacePnlRow[]> {
        return this.http
            .get<unknown>(ENDPOINTS.WS_PNL(wsId))
            .pipe(map(res => unwrap<WorkspacePnlRow[]>(res)));
    }

    /** Get P&L rows for all workspaces in a given month. */
    getPnlAll(month: string): Observable<WorkspacePnlRow[]> {
        const params = new HttpParams().set('month', month);
        return this.http
            .get<unknown>(ENDPOINTS.PNL_ALL, { params })
            .pipe(map(res => unwrap<WorkspacePnlRow[]>(res)));
    }

    // ========================================================================
    // Control Plane — Workspace Settings, Usage, Feature Flags, Audit
    // ========================================================================

    /** Get all settings for a workspace (with defaults + isDefault flags). */
    getWorkspaceSettings(wsId: string): Observable<Record<string, { value: unknown; isDefault: boolean }>> {
        return this.http
            .get<unknown>(ENDPOINTS.WS_SETTINGS(wsId))
            .pipe(map(res => unwrap<Record<string, { value: unknown; isDefault: boolean }>>(res)));
    }

    /** Update workspace settings (partial — only changed keys). */
    updateWorkspaceSettings(wsId: string, settings: Record<string, unknown>): Observable<void> {
        return this.http
            .put<unknown>(ENDPOINTS.WS_SETTINGS(wsId), settings)
            .pipe(map(() => undefined));
    }

    /** Get current month usage for a workspace. */
    getWorkspaceUsage(wsId: string): Observable<unknown> {
        return this.http
            .get<unknown>(ENDPOINTS.WS_USAGE(wsId))
            .pipe(map(res => unwrap<unknown>(res)));
    }

    /** Get 12-month usage history for a workspace. */
    getWorkspaceUsageHistory(wsId: string): Observable<unknown[]> {
        return this.http
            .get<unknown>(ENDPOINTS.WS_USAGE_HISTORY(wsId))
            .pipe(map(res => unwrap<unknown[]>(res)));
    }

    /** Get all feature flags for a workspace. */
    getFeatureFlags(wsId: string): Observable<Record<string, boolean>> {
        return this.http
            .get<unknown>(ENDPOINTS.WS_FEATURES(wsId))
            .pipe(map(res => unwrap<Record<string, boolean>>(res)));
    }

    /** Get workspace audit log (unified timeline). */
    getAuditLog(wsId: string, options: { limit?: number; cursor?: string; source?: string; search?: string } = {}): Observable<{ data: AuditEvent[]; total: number; nextCursor: string | null }> {
        let params = new HttpParams().set('limit', options.limit ?? 50);
        if (options.cursor) params = params.set('cursor', options.cursor);
        if (options.source) params = params.set('source', options.source);
        if (options.search) params = params.set('search', options.search);
        return this.http
            .get<{ data: AuditEvent[]; total: number; nextCursor: string | null }>(ENDPOINTS.WS_AUDIT(wsId), { params });
    }

    /** Get audit stats (event counts by source). */
    getAuditStats(wsId: string): Observable<AuditStats> {
        return this.http
            .get<unknown>(ENDPOINTS.WS_AUDIT_STATS(wsId))
            .pipe(map(res => unwrap<AuditStats>(res)));
    }

    /** Get audit CSV export URL. */
    getAuditExportUrl(wsId: string): string {
        return ENDPOINTS.WS_AUDIT_EXPORT(wsId);
    }
}
