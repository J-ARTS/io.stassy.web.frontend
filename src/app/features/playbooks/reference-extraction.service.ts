/**
 * ReferenceExtractionService — Upload documents, get structured translation examples.
 *
 * Component-scoped service (provided in PlaybookFormComponent).
 * Posts source + target files to the backend, which extracts text and calls
 * the LLM to generate structured translation examples grouped by category.
 *
 * Handles:
 * - File upload via multipart/form-data to POST /references/extract
 * - Custom content type resolution (standard vs. custom with structural guidance)
 * - Extraction state management (idle -> uploading -> done/error)
 * - AbortController-based cancellation for in-flight requests
 * - User-friendly error message extraction from HTTP error responses
 */

import { Injectable, inject, signal, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { timeout } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { WorkspaceService } from '../workspace/workspace.service';
import { PlaybookFormStateService } from './playbook-form-state.service';
import { LlmPlaybookService } from './llm/llm-playbook.service';
import type { TranslationExample } from './playbook.models';

export type ExtractionState = 'idle' | 'uploading' | 'done' | 'error';

/** Response shape from POST /references/extract (after envelope unwrap) */
interface ExtractionResponse {
    examples: { category: string; examples: { source: string; translated: string; note: string }[] }[];
    sourceChars: number;
    targetChars: number;
    warnings: string[];
}

@Injectable()
export class ReferenceExtractionService implements OnDestroy {
    /** HttpClient for direct API calls (not via ApiService — needs raw FormData support) */
    private http = inject(HttpClient);
    /** Workspace service — provides the current workspace ID for the API URL */
    private workspace = inject(WorkspaceService);
    /** Form state — reads form fields (languages, manifesto) for the extraction context */
    private state = inject(PlaybookFormStateService);
    /** LLM service — used to resolve custom content types via analyzeCustomContentType() */
    private llm = inject(LlmPlaybookService);

    /** Current extraction state for UI binding */
    readonly extractionState = signal<ExtractionState>('idle');

    /** Error message if extraction failed */
    readonly extractionError = signal('');

    /** Extraction results (translation examples) */
    readonly extractionResults = signal<TranslationExample[]>([]);

    /** Warnings from the extraction (e.g. truncated text, parse errors) */
    readonly extractionWarnings = signal<string[]>([]);

    /** AbortController for cancelling in-flight requests */
    private abortController: AbortController | null = null;

    ngOnDestroy(): void {
        // Cancel any in-flight extraction when the component is destroyed
        this.abortController?.abort();
    }

    /**
     * Upload source and target files to the backend for example extraction.
     * The backend handles document parsing + LLM call.
     * Cancels any previous in-flight request before starting.
     * @param sourceFiles — Map of filename -> File for source language documents
     * @param targetFiles — Map of filename -> File for target language documents
     */
    async extract(
        sourceFiles: Map<string, File>,
        targetFiles: Map<string, File>,
    ): Promise<void> {
        // Cancel any previous in-flight request
        this.abortController?.abort();
        this.abortController = new AbortController();

        this.extractionState.set('uploading');
        this.extractionError.set('');
        this.extractionResults.set([]);
        this.extractionWarnings.set([]);

        try {
            const formData = new FormData();

            // Add text fields
            formData.append('sourceLanguage', this.state.form().references.sourceLanguage || 'Unknown');
            formData.append('targetLanguage', this.state.form().references.targetLanguage || 'Unknown');
            if (this.state.form().manifesto) {
                formData.append('manifestoContext', this.state.form().manifesto);
            }

            // Resolve effective domain + optional custom structural guidance
            const { contentType: resolvedDomain, structuralGuidance } = await this.resolveContentContext();
            if (resolvedDomain) {
                formData.append('contentType', resolvedDomain);
            }
            if (structuralGuidance) {
                formData.append('structuralGuidance', structuralGuidance);
            }

            // Add source files
            for (const file of sourceFiles.values()) {
                formData.append('sourceFiles', file, file.name);
            }

            // Add target files
            for (const file of targetFiles.values()) {
                formData.append('targetFiles', file, file.name);
            }

            // Build URL
            const wsId = this.workspace.workspace().id;
            const url = `${environment.apiUrl}/workspaces/${wsId}/references/extract`;

            // POST to backend — 120s timeout (backend has 90s LLM timeout + extraction time)
            const response = await firstValueFrom(
                this.http.post<{ data: ExtractionResponse }>(url, formData).pipe(
                    timeout(120_000),
                ),
            );

            // Unwrap envelope
            const data = response && typeof response === 'object' && 'data' in response
                ? (response as { data: ExtractionResponse }).data
                : response as unknown as ExtractionResponse;

            // Map to TranslationExample[]
            const examples: TranslationExample[] = (data?.examples || []).map(cat => ({
                category: cat.category,
                examples: cat.examples.map(ex => ({
                    source: ex.source,
                    translated: ex.translated,
                    note: ex.note,
                })),
            }));

            this.extractionResults.set(examples);
            this.extractionWarnings.set(data?.warnings || []);
            this.extractionState.set('done');

        } catch (err: unknown) {
            if ((err as Error)?.name === 'AbortError') return; // Cancelled, ignore

            const message = extractErrorMessage(err);
            this.extractionError.set(message);
            this.extractionState.set('error');
            console.error('[ReferenceExtraction] Extraction failed:', message);
        }
    }

    /** Standard domain keys — anything not in this set is a custom type. */
    private static readonly STANDARD_DOMAINS = new Set([
        'marketing', 'support', 'manual', 'legal', 'app-ui', 'display-hmi',
    ]);

    /**
     * Resolve the effective content context for reference extraction.
     * Standard types: returns just the domain key (structuralGuidance = undefined).
     * Custom types: returns the fallback domain key + LLM-generated structural guidance JSON.
     * @returns object with contentType (domain key) and optional structuralGuidance (JSON string)
     */
    private async resolveContentContext(): Promise<{ contentType: string; structuralGuidance?: string }> {
        const rawType = this.state.form().content.type;
        if (!rawType) return { contentType: 'marketing' };

        // Standard type → use directly, no custom guidance needed
        if (ReferenceExtractionService.STANDARD_DOMAINS.has(rawType)) {
            return { contentType: rawType };
        }

        // Custom type → resolve via CustomTypeAnalysis (should be cached by Step 5)
        const customLabel = this.state.customContentType() || rawType;
        const form = this.state.form();
        const analysis = await this.llm.analyzeCustomContentType({
            customContentType: customLabel,
            name: form.name,
            headline: form.headline,
            manifesto: form.manifesto,
            audience: form.content.audience,
            surface: form.content.surface,
        });

        return {
            contentType: analysis?.recommendedFewShotDomain || 'marketing',
            structuralGuidance: analysis?.structuralGuidance?.length
                ? JSON.stringify(analysis.structuralGuidance)
                : undefined,
        };
    }

    /** Reset state (e.g. when user dismisses results) */
    reset(): void {
        this.extractionState.set('idle');
        this.extractionError.set('');
        this.extractionResults.set([]);
        this.extractionWarnings.set([]);
    }
}

/**
 * Extract a user-friendly error message from an HTTP error.
 * Handles Angular HttpErrorResponse, common HTTP status codes, and generic errors.
 * @param err — the caught error (typically HttpErrorResponse or Error)
 * @returns a human-readable error message suitable for UI display
 */
function extractErrorMessage(err: unknown): string {
    if (err && typeof err === 'object') {
        // HttpErrorResponse from Angular
        const httpErr = err as { error?: { message?: string }; message?: string; status?: number };
        if (httpErr.error?.message) return httpErr.error.message;
        if (httpErr.status === 0) return 'Network error — please check your connection.';
        if (httpErr.status === 413) return 'Files are too large. Max 10 MB per file.';
        if (httpErr.status === 429) return 'Too many requests. Please wait a moment.';
        if (httpErr.status === 504) return 'Analysis timed out. Try with smaller documents.';
        if (httpErr.message) return httpErr.message;
    }
    return 'An unexpected error occurred. Please try again.';
}
