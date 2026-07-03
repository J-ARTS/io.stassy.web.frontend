// ============================================================================
// PROMPT STUDIO API SERVICE — HTTP layer for admin prompt management
// ============================================================================
// Direct HTTP calls to /v1/admin/prompts/* and /v1/prompts/* endpoints.
// Uses HttpClient directly (not ApiService) because these endpoints
// are NOT workspace-scoped.

import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable, of, map } from 'rxjs';
import type {
    PromptTemplateView,
    PromptLabelView,
    PromptVersion,
    PromptTestRequest,
    PromptTestResult,
    PipelineDefinition,
    LlmProviderView,
    UpdateTemplateBody,
    CreateProviderBody,
    UpdateProviderBody,
} from '../prompt-studio.models';
import type {
    SandboxPlaybook,
    SandboxRunRequest,
    SandboxResult,
    SandboxOptimizeRequest,
    OptimizationResult,
    LanguageOption,
    TranslationRecordView,
    WorkspaceRecordSummary,
    MatchTestResult,
} from '../components/translation-sandbox/translation-sandbox.models';
import type {
    PlaybookInspectResult,
    RegenerateTechniqueRequest,
    RegenerateTechniqueResult,
    SaveTechniqueRequest,
} from '../components/playbook-lab/playbook-lab.models';

// ── API base paths ───────────────────────────────────────────────────────────

const PUBLIC_API = '/v1/prompts';
const ADMIN_API = '/v1/admin/prompts';

// ── Service ──────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class PromptStudioApiService {
    private http = inject(HttpClient);
    private platformId = inject(PLATFORM_ID);

    // ── Read (public API) ─────────────────────────────────────────────────

    /** Get all active templates, optionally filtered by label slug. */
    getTemplates(labelSlug?: string): Observable<PromptTemplateView[]> {
        if (!isPlatformBrowser(this.platformId)) return of([]);
        const params = labelSlug ? `?label=${encodeURIComponent(labelSlug)}` : '';
        return this.http.get<{ data: PromptTemplateView[] }>(`${PUBLIC_API}${params}`).pipe(
            map(res => res.data),
        );
    }

    /** Get a single template by slug and role. */
    getTemplate(slug: string, role: string): Observable<PromptTemplateView> {
        return this.http.get<{ data: PromptTemplateView }>(`${PUBLIC_API}/${slug}/${role}`).pipe(
            map(res => res.data),
        );
    }

    /** Get all labels. */
    getLabels(): Observable<PromptLabelView[]> {
        if (!isPlatformBrowser(this.platformId)) return of([]);
        return this.http.get<{ data: PromptLabelView[] }>(`${PUBLIC_API}/labels`).pipe(
            map(res => res.data),
        );
    }

    // ── Write (admin API) ──────────────────────────────────────────────────

    /** Update a template (creates a new version). */
    updateTemplate(slug: string, role: string, body: UpdateTemplateBody): Observable<PromptTemplateView> {
        return this.http.put<{ data: PromptTemplateView }>(`${ADMIN_API}/${slug}/${role}`, body).pipe(
            map(res => res.data),
        );
    }

    /** Get all versions of a template (including inactive). */
    getVersions(slug: string, role: string): Observable<PromptVersion[]> {
        return this.http.get<{ data: PromptVersion[] }>(`${ADMIN_API}/${slug}/${role}/versions`).pipe(
            map(res => res.data),
        );
    }

    /** Rollback a template to a previous version. */
    rollback(slug: string, role: string, targetVersion: number): Observable<PromptTemplateView> {
        return this.http.post<{ data: PromptTemplateView }>(`${ADMIN_API}/${slug}/${role}/rollback`, { targetVersion }).pipe(
            map(res => res.data),
        );
    }

    /** Test a prompt against an LLM provider. */
    testPrompt(request: PromptTestRequest): Observable<PromptTestResult> {
        return this.http.post<{ data: PromptTestResult }>(`${ADMIN_API}/test`, request).pipe(
            map(res => res.data),
        );
    }

    // ── Pipelines ──────────────────────────────────────────────────────────

    /** Get all pipeline definitions. */
    getPipelines(): Observable<PipelineDefinition[]> {
        if (!isPlatformBrowser(this.platformId)) return of([]);
        return this.http.get<{ data: PipelineDefinition[] }>(`${ADMIN_API}/pipelines`).pipe(
            map(res => res.data),
        );
    }

    // ── Providers ──────────────────────────────────────────────────────────

    /** Get all active LLM providers (without API keys). */
    getProviders(): Observable<LlmProviderView[]> {
        if (!isPlatformBrowser(this.platformId)) return of([]);
        return this.http.get<{ data: LlmProviderView[] }>(`${ADMIN_API}/providers`).pipe(
            map(res => res.data),
        );
    }

    /** Create a new LLM provider. */
    createProvider(body: CreateProviderBody): Observable<LlmProviderView> {
        return this.http.post<{ data: LlmProviderView }>(`${ADMIN_API}/providers`, body).pipe(
            map(res => res.data),
        );
    }

    /** Update an existing LLM provider. */
    updateProvider(id: string, body: UpdateProviderBody): Observable<LlmProviderView> {
        return this.http.put<{ data: LlmProviderView }>(`${ADMIN_API}/providers/${id}`, body).pipe(
            map(res => res.data),
        );
    }

    /** Deactivate (soft-delete) an LLM provider. */
    deleteProvider(id: string): Observable<void> {
        return this.http.delete<void>(`${ADMIN_API}/providers/${id}`);
    }

    /** Test a provider connection. */
    testProvider(id: string): Observable<{ success: boolean; message: string; latencyMs: number; response?: string }> {
        return this.http.post<{ data: { success: boolean; message: string; latencyMs: number; response?: string } }>(
            `${ADMIN_API}/providers/${id}/test`, {},
        ).pipe(map(res => res.data));
    }

    // ── Export / Import ────────────────────────────────────────────────────

    /** Export all active templates as JSON. */
    exportAll(): Observable<object> {
        return this.http.get<{ data: object }>(`${ADMIN_API}/export`).pipe(
            map(res => res.data),
        );
    }

    /** Import templates from JSON. */
    importTemplates(body: { templates: unknown[] }): Observable<{ imported: number; skipped: number; total: number }> {
        return this.http.post<{ data: { imported: number; skipped: number; total: number } }>(
            `${ADMIN_API}/import`, body,
        ).pipe(map(res => res.data));
    }

    // ── Sandbox ─────────────────────────────────────────────────────────────

    /** Get all playbooks for the sandbox dropdown. */
    getSandboxPlaybooks(): Observable<SandboxPlaybook[]> {
        if (!isPlatformBrowser(this.platformId)) return of([]);
        return this.http.get<{ data: SandboxPlaybook[] }>(`${ADMIN_API}/sandbox/playbooks`).pipe(
            map(res => res.data),
        );
    }

    /** Get all supported languages (public API). */
    getLanguages(): Observable<LanguageOption[]> {
        if (!isPlatformBrowser(this.platformId)) return of([]);
        return this.http.get<{ data: LanguageOption[] }>('/v1/languages').pipe(
            map(res => res.data),
        );
    }

    /** Run the translation pipeline in debug/sandbox mode. */
    runSandbox(request: SandboxRunRequest): Observable<SandboxResult> {
        return this.http.post<{ data: SandboxResult }>(`${ADMIN_API}/sandbox/run`, request).pipe(
            map(res => res.data),
        );
    }

    /** Get optimization suggestions for a scored translation. */
    runOptimize(request: SandboxOptimizeRequest): Observable<OptimizationResult> {
        return this.http.post<{ data: OptimizationResult }>(`${ADMIN_API}/sandbox/optimize`, request).pipe(
            map(res => res.data),
        );
    }

    // ── Playbook Lab ────────────────────────────────────────────────────────

    /** Inspect all compilation artifacts of a playbook. */
    inspectPlaybook(playbookKey: string): Observable<PlaybookInspectResult> {
        return this.http.get<{ data: PlaybookInspectResult }>(`${ADMIN_API}/sandbox/playbooks/${playbookKey}/inspect`).pipe(
            map(res => res.data),
        );
    }

    /** Regenerate the technique block with a specific provider. */
    regenerateTechnique(playbookKey: string, request: RegenerateTechniqueRequest): Observable<RegenerateTechniqueResult> {
        return this.http.post<{ data: RegenerateTechniqueResult }>(
            `${ADMIN_API}/sandbox/playbooks/${playbookKey}/regenerate-technique`, request,
        ).pipe(map(res => res.data));
    }

    /** Save a regenerated technique as the active technique block. */
    saveTechnique(playbookKey: string, body: SaveTechniqueRequest): Observable<{ success: boolean }> {
        return this.http.post<{ data: { success: boolean } }>(
            `${ADMIN_API}/sandbox/playbooks/${playbookKey}/save-technique`, body,
        ).pipe(map(res => res.data));
    }

    // ── Records ───────────────────────────────────────────────────────────────

    /** Get all workspaces that have records. */
    getRecordWorkspaces(): Observable<WorkspaceRecordSummary[]> {
        if (!isPlatformBrowser(this.platformId)) return of([]);
        return this.http.get<{ data: WorkspaceRecordSummary[] }>(`${ADMIN_API}/records/workspaces`).pipe(
            map(res => res.data),
        );
    }

    /** Browse records with filtering & pagination. */
    getRecords(params: {
        wsId: string;
        sourceLang?: string;
        targetLang?: string;
        search?: string;
        matchType?: string;
        origin?: string;
        granularity?: string;
        limit?: number;
        offset?: number;
    }): Observable<{ records: TranslationRecordView[]; total: number }> {
        if (!isPlatformBrowser(this.platformId)) return of({ records: [], total: 0 });
        const query = new URLSearchParams();
        query.set('wsId', params.wsId);
        if (params.sourceLang) query.set('sourceLang', params.sourceLang);
        if (params.targetLang) query.set('targetLang', params.targetLang);
        if (params.search) query.set('search', params.search);
        if (params.matchType) query.set('matchType', params.matchType);
        if (params.origin) query.set('origin', params.origin);
        if (params.granularity) query.set('granularity', params.granularity);
        if (params.limit) query.set('limit', String(params.limit));
        if (params.offset) query.set('offset', String(params.offset));
        return this.http.get<{ data: { records: TranslationRecordView[]; total: number } }>(
            `${ADMIN_API}/records?${query.toString()}`,
        ).pipe(map(res => res.data));
    }

    /** Test 6-layer memory retrieval against source text. */
    testRecordMatch(body: {
        workspaceId: string;
        sourceText: string;
        sourceLang: string;
        targetLang: string;
        context?: { contentType?: string; surface?: string; audience?: string; translationMode?: string };
    }): Observable<MatchTestResult> {
        return this.http.post<{ data: MatchTestResult }>(`${ADMIN_API}/records/match-test`, body).pipe(
            map(res => res.data),
        );
    }
}
