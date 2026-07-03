// ============================================================================
// TRANSLATE SERVICE — Core translation state management
// ============================================================================
// Central service for the translation feature. Manages all translation state
// (signals) and communicates with the backend translation pipeline.
//
// Data flow:
//   User types text → sourceText updates → textStats recomputes
//   User clicks translate → translate() → API call → translatedText updates
//                                                  → insights polling starts
//
// Two-phase architecture:
//   Phase 1 (sync):  POST /translate → translatedText shown immediately
//   Phase 2 (async): Poll GET /translate/:id/insights → markers overlayed

import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
    Language,
    BrandVoice,
    Glossary,
    TranslationRequest,
    TranslationPipelineResponse,
} from './translate.models';
import { ApiError, parseHttpError } from './translate.errors';
import {
    InsightsResult,
    InsightsPollingResponse,
    TextMarker,
    generateTextMarkers,
} from './insights.models';
import { PlaybookService } from '../playbooks/playbook.service';
import { Playbook } from '../playbooks/playbook.models';
import { TextStatsService } from './text-stats.service';
import { AlignmentService } from './alignment.service';
import { SseService, type SSEConnection } from './sse.service';

// ── API Configuration ───────────────────────────────────────────────────────

const API_ENDPOINTS = {
    /** POST /v1/workspaces/{wsId}/translate/async — Enqueue async translation job. */
    TRANSLATE_ASYNC: (wsId: string) => `/v1/workspaces/${wsId}/translate/async`,

    /** GET /v1/workspaces/{wsId}/translate/jobs/{jobId} — Poll translation job status. */
    TRANSLATE_JOB: (wsId: string, jobId: string) =>
        `/v1/workspaces/${wsId}/translate/jobs/${jobId}`,

    /** GET /v1/workspaces/{wsId}/translate/stream/{jobId} — SSE stream for real-time progress + result. */
    TRANSLATE_STREAM: (wsId: string, jobId: string) =>
        `/v1/workspaces/${wsId}/translate/stream/${jobId}`,

    /** GET /v1/workspaces/{wsId}/translate/{id}/insights — Insights polling. */
    INSIGHTS: (wsId: string, translationId: string) =>
        `/v1/workspaces/${wsId}/translate/${translationId}/insights`,

    /** GET /v1/languages — Available languages. */
    LANGUAGES: '/v1/languages',

    // LLM_INSIGHTS_CHECK removed — no re-check after user edit
} as const;

/** Default workspace ID — will be dynamic when multi-workspace is implemented. */
const DEFAULT_WORKSPACE_ID = 'ws-default';

/** Max polling attempts for insights (~500ms intervals = ~15s max). */
const INSIGHTS_MAX_POLLS = 30;

/** Polling interval for insights in milliseconds. */
const INSIGHTS_POLL_INTERVAL_MS = 500;

// Translation polling REMOVED — SSE streaming via BullMQ QueueEvents

// ── Service ─────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class TranslateService {

    // ── Dependencies ────────────────────────────────────────────────────

    private http = inject(HttpClient);
    private playbookService = inject(PlaybookService);
    private textStatsService = inject(TextStatsService);
    private alignmentService = inject(AlignmentService);
    private sseService = inject(SseService);
    private activeSSE: SSEConnection | null = null;

    // ── Available Options ───────────────────────────────────────────────

    /** Available languages (default set, overwritten by loadLanguages()). */
    readonly languages = signal<Language[]>([
        { code: 'en', name: 'English', nativeName: 'English' },
        { code: 'de', name: 'German', nativeName: 'Deutsch' },
        { code: 'fr', name: 'French', nativeName: 'Français' },
        { code: 'es', name: 'Spanish', nativeName: 'Español' },
        { code: 'it', name: 'Italian', nativeName: 'Italiano' },
        { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
        { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
        { code: 'pl', name: 'Polish', nativeName: 'Polski' },
        { code: 'ja', name: 'Japanese', nativeName: '日本語' },
        { code: 'zh', name: 'Chinese', nativeName: '中文' },
    ]);

    /** Voice options — derived from system + user playbooks. */
    readonly voiceOptions = computed(() => {
        const systemDefaults = this.playbookService.systemPlaybooks();
        const userPlaybooks = this.playbookService.userPlaybooks();
        return [
            ...systemDefaults.map(p => this.playbookToVoice(p)),
            ...userPlaybooks.map(p => this.playbookToVoice(p)),
        ];
    });

    /** Legacy alias for backward compatibility. */
    readonly brandVoices = this.voiceOptions;

    /** Available glossaries (will come from API in the future). */
    readonly glossaries = signal<Glossary[]>([]);

    // ── Current State ───────────────────────────────────────────────────

    readonly sourceLanguage = signal<Language | null>(null);
    readonly targetLanguage = signal<Language | null>(null);
    readonly selectedVoice = signal<BrandVoice | null>(null);
    readonly selectedGlossary = signal<Glossary | null>(null);
    readonly sourceText = signal<string>('');
    readonly translatedText = signal<string>('');
    readonly isTranslating = signal<boolean>(false);
    readonly error = signal<ApiError | null>(null);
    readonly errorMessage = computed(() => this.error()?.message || null);

    // ── Insights (async, populated after translation) ───────────────────

    readonly insightsResult = signal<InsightsResult | null>(null);
    readonly insightsLoading = signal<boolean>(false);
    readonly lastPipelineResponse = signal<TranslationPipelineResponse | null>(null);

    /**
     * Guards against stale insights polling. When a new translation starts,
     * this is updated so any in-flight poll from the previous translation stops.
     */
    private activeTranslationId: string | null = null;

    /** Active BullMQ job ID for cancel support. */
    readonly translationJobId = signal<string | null>(null);

    /** Translation progress from BullMQ job (stage, percent, message). */
    readonly translationProgress = signal<{ stage: string; percent: number; message: string } | null>(null);

    /** True when insights polling failed or timed out — enables retry button. */
    readonly insightsFailed = signal(false);

    /** Text markers for highlighting insights annotations in the translated text. */
    readonly textMarkers = computed<TextMarker[]>(() =>
        generateTextMarkers(this.translatedText(), this.insightsResult())
    );

    // ── Computed Values ─────────────────────────────────────────────────

    /** Text statistics (word count, reading time, etc.). */
    readonly textStats = computed(() =>
        this.textStatsService.calculate(
            this.sourceText(),
            this.sourceLanguage()?.code || 'en',
            this.targetLanguage()?.code || 'de',
        )
    );

    /** True if translation can be performed (text present, languages differ, not loading). */
    readonly canTranslate = computed(() => {
        const source = this.sourceLanguage();
        const target = this.targetLanguage();
        return (
            this.sourceText().trim().length > 0 &&
            source !== null &&
            target !== null &&
            source.code !== target.code &&
            !this.isTranslating()
        );
    });

    /** Error message if source and target language are the same, null otherwise. */
    readonly languageError = computed(() => {
        const source = this.sourceLanguage();
        const target = this.targetLanguage();
        if (source && target && source.code === target.code) {
            return 'Source and target languages cannot be the same';
        }
        return null;
    });

    /** Glossaries filtered to the currently selected language pair. */
    readonly availableGlossaries = computed(() => {
        const source = this.sourceLanguage();
        const target = this.targetLanguage();
        if (!source || !target) return this.glossaries();
        return this.glossaries().filter(glossary =>
            glossary.languagePairs.some(
                pair => pair.source === source.code && pair.target === target.code
            )
        );
    });

    // ── Constructor ─────────────────────────────────────────────────────

    constructor() {
        this.sourceLanguage.set(this.languages()[0]); // English
        this.targetLanguage.set(this.languages()[1]); // German

        const defaultVoice = this.voiceOptions()[0];
        if (defaultVoice) {
            this.selectedVoice.set(defaultVoice);
        }
    }

    // ── State Modification ──────────────────────────────────────────────

    /** Set source language. Auto-swaps if it matches the current target. */
    setSourceLanguage(language: Language): void {
        const currentTarget = this.targetLanguage();
        if (currentTarget && language.code === currentTarget.code) {
            const currentSource = this.sourceLanguage();
            this.sourceLanguage.set(language);
            this.targetLanguage.set(currentSource);
        } else {
            this.sourceLanguage.set(language);
        }
        this.validateGlossarySelection();
    }

    /** Set target language. Auto-swaps if it matches the current source. */
    setTargetLanguage(language: Language): void {
        const currentSource = this.sourceLanguage();
        if (currentSource && language.code === currentSource.code) {
            const currentTarget = this.targetLanguage();
            this.targetLanguage.set(language);
            this.sourceLanguage.set(currentTarget);
        } else {
            this.targetLanguage.set(language);
        }
        this.validateGlossarySelection();
    }

    /** Swap source and target languages (and texts if a translation exists). */
    swapLanguages(): void {
        const source = this.sourceLanguage();
        const target = this.targetLanguage();
        if (!source || !target) return;

        this.sourceLanguage.set(target);
        this.targetLanguage.set(source);

        if (this.translatedText()) {
            const originalSource = this.sourceText();
            this.sourceText.set(this.translatedText());
            this.translatedText.set(originalSource);
        }
        this.validateGlossarySelection();
    }

    setVoice(voice: BrandVoice): void { this.selectedVoice.set(voice); }
    setGlossary(glossary: Glossary | null): void { this.selectedGlossary.set(glossary); }
    setSourceText(text: string): void { this.sourceText.set(text); }
    clearTranslation(): void { this.translatedText.set(''); }
    clearError(): void { this.error.set(null); }

    /** Clear glossary selection if it no longer applies to the current language pair. */
    private validateGlossarySelection(): void {
        const glossary = this.selectedGlossary();
        if (!glossary) return;
        const available = this.availableGlossaries();
        if (!available.find(g => g.id === glossary.id)) {
            this.selectedGlossary.set(null);
        }
    }

    // ── Translation API ─────────────────────────────────────────────────

    /**
     * Run translation via async BullMQ pipeline.
     *
     * Phase 1: POST /translate/async → enqueue job → get jobId
     * Phase 2: Poll GET /translate/jobs/:jobId until complete
     * Phase 3: Fire insights + alignment in parallel (non-blocking)
     */
    async translate(): Promise<void> {
        if (!this.canTranslate()) return;

        // Reset state — close SSE, cancel insights polling, reset alignment
        this.activeSSE?.close();
        this.activeSSE = null;
        this.isTranslating.set(true);
        this.error.set(null);
        this.insightsResult.set(null);
        this.insightsLoading.set(false);
        this.insightsFailed.set(false);
        this.lastPipelineResponse.set(null);
        this.translationJobId.set(null);
        this.translationProgress.set(null);
        this.activeTranslationId = null;
        this.alignmentService.reset();

        const request: TranslationRequest = {
            text: this.sourceText(),
            sourceLanguage: this.sourceLanguage()!.code,
            targetLanguage: this.targetLanguage()!.code,
            playbookKey: this.selectedVoice()?.id || 'tone-stassy-native',
            glossaryId: this.selectedGlossary()?.id,
        };

        try {
            const wsId = DEFAULT_WORKSPACE_ID;

            // Phase 1: Enqueue async translation job
            const enqueueResponse = await firstValueFrom(
                this.http.post<{ data: { jobId: string; message: string } }>(
                    API_ENDPOINTS.TRANSLATE_ASYNC(wsId),
                    {
                        text: request.text,
                        sourceLanguage: request.sourceLanguage,
                        targetLanguage: request.targetLanguage,
                        playbookKey: request.playbookKey,
                    },
                ),
            );

            const jobId = enqueueResponse.data.jobId;
            this.translationJobId.set(jobId);

            // Phase 2: Stream translation result via SSE (real-time, no polling)
            const pipelineResult = await this.streamTranslationResult(wsId, jobId);
            if (!pipelineResult) return; // Cancelled or failed (error already set)

            this.translatedText.set(pipelineResult.translatedText);
            this.lastPipelineResponse.set(pipelineResult);

            // Phase 3: Fire BOTH insights + alignment in parallel (non-blocking)
            if (pipelineResult.translationId) {
                this.activeTranslationId = pipelineResult.translationId;
                this.pollForInsights(wsId, pipelineResult.translationId);
            }

            this.alignmentService.fetchAlignment(
                request.text,
                pipelineResult.translatedText,
                request.sourceLanguage,
                request.targetLanguage,
            );
        } catch (err) {
            const apiError = parseHttpError(err);
            this.error.set(apiError);
            console.error('Translation error:', apiError.code, apiError.details || err);
        } finally {
            this.isTranslating.set(false);
            this.translationJobId.set(null);
            this.translationProgress.set(null);
        }
    }

    // Translation cancel REMOVED — user pays for what they start.
    // Refunds happen server-side ONLY on LLM validation failures (empty, refusal, etc.)

    /**
     * Stream translation result via SSE (Server-Sent Events).
     * BullMQ QueueEvents push progress + completion in real-time — no polling.
     */
    private streamTranslationResult(wsId: string, jobId: string): Promise<TranslationPipelineResponse | null> {
        return new Promise((resolve) => {
            this.activeSSE?.close();

            this.activeSSE = this.sseService.connect(
                API_ENDPOINTS.TRANSLATE_STREAM(wsId, jobId),
                {
                    onProgress: (data) => {
                        this.translationProgress.set(data);
                    },
                    onComplete: (data) => {
                        this.activeSSE = null;
                        resolve(data as TranslationPipelineResponse);
                    },
                    onFailed: (data) => {
                        this.activeSSE = null;
                        this.error.set({
                            code: 'SERVER_ERROR',
                            message: data.error || 'Translation failed. Please try again.',
                            retryable: true,
                        });
                        resolve(null);
                    },
                    onTimeout: () => {
                        this.activeSSE = null;
                        this.error.set({
                            code: 'TIMEOUT_ERROR',
                            message: 'Translation is taking longer than expected. Please try again.',
                            retryable: true,
                        });
                        resolve(null);
                    },
                },
            );
        });
    }

    /**
     * Poll for async insights result.
     * Runs in the background — the user reads the translation while we poll.
     * Stops when: result ready, error, not_found, max polls, or new translation started.
     */
    private async pollForInsights(wsId: string, translationId: string): Promise<void> {
        this.insightsLoading.set(true);

        try {
            // Initial delay — give the backend time to start insights processing
            await new Promise(resolve => setTimeout(resolve, 1000));

            for (let attempt = 0; attempt < INSIGHTS_MAX_POLLS; attempt++) {
                if (this.activeTranslationId !== translationId) return;

                if (attempt > 0) {
                    await new Promise(resolve => setTimeout(resolve, INSIGHTS_POLL_INTERVAL_MS));
                }

                // Re-check after delay — new translation may have started
                if (this.activeTranslationId !== translationId) return;

                try {
                    const response = await firstValueFrom(
                        this.http.get<{ data: InsightsPollingResponse }>(
                            API_ENDPOINTS.INSIGHTS(wsId, translationId),
                        ),
                    );

                    const poll = response.data;

                    if (poll.status === 'ready' && poll.insights) {
                        if (this.activeTranslationId === translationId) {
                            this.insightsResult.set(poll.insights);
                        }
                        return;
                    }

                    if (poll.status === 'skipped') {
                        // No quality profile — insights not available for this playbook
                        return;
                    }

                    if (poll.status === 'error' || poll.status === 'not_found') {
                        console.warn('[Translate] Insights polling ended:', poll.status, poll.error);
                        this.insightsFailed.set(true);
                        return;
                    }
                } catch {
                    console.warn('[Translate] Insights polling request failed, stopping');
                    this.insightsFailed.set(true);
                    return;
                }
            }

            console.warn('[Translate] Insights polling timed out after max attempts');
            this.insightsFailed.set(true);
        } finally {
            if (this.activeTranslationId === translationId) {
                this.insightsLoading.set(false);
            }
        }
    }

    // Re-check after user edit REMOVED — wenn der User editiert, weiß er es besser.
    // Insights gelten nur für die initiale LLM-Translation.
    // Stattdessen: Alignment-Feature schlägt Record-Eintrag vor.

    // ── Data Loading ────────────────────────────────────────────────────

    /** Fetch available languages from the API. */
    async loadLanguages(): Promise<ApiError | null> {
        try {
            const languages = await firstValueFrom(
                this.http.get<Language[]>(API_ENDPOINTS.LANGUAGES),
            );
            this.languages.set(languages);
            return null;
        } catch (err) {
            const apiError = parseHttpError(err);
            console.error('Failed to load languages:', apiError.code);
            return apiError;
        }
    }

    // ── Helpers ──────────────────────────────────────────────────────────

    /** Convert a Playbook to BrandVoice for UI compatibility. */
    private playbookToVoice(playbook: Playbook): BrandVoice {
        return {
            id: playbook.playbookKey,
            name: playbook.name,
            description: playbook.manifesto,
            isDefault: playbook.isSystemDefault,
            isCustom: !playbook.isSystemDefault,
        };
    }
}
