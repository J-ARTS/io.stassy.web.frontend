/**
 * TranslationInsightsService — LLM-powered translation insights.
 *
 * Sends source + translated text to POST /v1/llm/insights-check on the backend.
 * The backend loads playbook context (vocabulary, tone, rules) and runs
 * the configured insight checks via Mistral LLM.
 *
 * Returns structured issues with severity, suggestions, and an overall score.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, map, catchError, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { InsightCheckType } from '../playbook.models';

// ── Request / Response Types ────────────────────────────────────────────

/** Request payload for a translation insights check */
export interface InsightsCheckRequest {
    /** Original source text */
    sourceText: string;
    /** Candidate translation to validate */
    translatedText: string;
    /** Source language name (e.g. 'English') */
    sourceLang: string;
    /** Target language name (e.g. 'German') */
    targetLang: string;
    /** Playbook key — loads vocabulary, tone, and rules context */
    playbookKey?: string;
    /** Which insight checks to run */
    checkTypes: InsightCheckType[];
}

/** A single insight found by the LLM */
export interface InsightIssue {
    /** Which check type found this issue */
    type: InsightCheckType;
    /** Issue severity: error = must fix, warning = should fix, info = optional */
    severity: 'error' | 'warning' | 'info';
    /** Clear description of the issue */
    message: string;
    /** How to fix it (optional) */
    suggestion?: string;
}

/** Result of a translation insights check */
export interface InsightsCheckResponse {
    /** List of issues found (empty = all checks passed) */
    issues: InsightIssue[];
    /** Overall quality score (0–100) */
    overallScore: number;
    /** Check types that passed without issues */
    passedChecks: InsightCheckType[];
    /** Check types that found issues */
    failedChecks: InsightCheckType[];
    /** LLM token usage (for monitoring) */
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

// ── Service ─────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class TranslationInsightsService {
    private http = inject(HttpClient);

    private readonly apiUrl = `${environment.apiUrl}/v1/llm/insights-check`;

    /**
     * Run LLM-powered insights checks on a translation.
     *
     * @param request - Source text, translation, languages, and check types
     * @returns Observable with structured insights results
     */
    runInsightsCheck(request: InsightsCheckRequest): Observable<InsightsCheckResponse> {
        return this.http.post<{ data: InsightsCheckResponse }>(this.apiUrl, request).pipe(
            map(response => response.data),
            catchError((error: HttpErrorResponse) => {
                const message = error.error?.error?.message
                    || error.error?.message
                    || 'Insights check failed. Please try again.';
                return throwError(() => new Error(message));
            }),
        );
    }
}
