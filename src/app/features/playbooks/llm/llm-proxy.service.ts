/**
 * LLM Proxy Service — Routes requests through backend proxy
 *
 * All LLM requests go through POST /v1/llm/complete on the backend.
 * The backend holds API keys server-side — no keys in the browser.
 *
 * Features:
 * - JSON mode enforcement (response_format: json_object)
 * - 30s timeout with 2x retry on 429/500
 * - Provider: Mistral (all requests routed to Mistral)
 * - Config delegated to LlmConfigService (model/temperature preferences only)
 * - Runtime model validation — invalid models are auto-corrected to mistral-large-latest
 */

import { Injectable, inject } from '@angular/core';
import { logger } from '../../../shared/utils/logger.util';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout, retry, timer } from 'rxjs';
import { LlmConfig, LlmChatRequest, LlmApiError } from './llm.models';
import { LlmConfigService } from './llm-config.service';
import { environment } from '../../../../environments/environment';

/**
 * Shape returned by POST /v1/llm/complete on the Express backend.
 * Wraps the upstream Mistral API response in a normalized envelope.
 */
interface LlmProxyResponse {
    data: {
        /** The LLM-generated text content (typically JSON). */
        content: string;
        /** The model that actually served the request. */
        model: string;
        /** Token usage breakdown from the upstream provider. */
        usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
}

@Injectable({ providedIn: 'root' })
export class LlmProxyService {
    private http = inject(HttpClient);
    private configService = inject(LlmConfigService);

    /** S9: Sliding-window rate limiter — max 10 requests per 60 seconds */
    private readonly RATE_LIMIT_MAX = 10;
    private readonly RATE_LIMIT_WINDOW_MS = 60_000;
    private requestTimestamps: number[] = [];

    /** Valid Mistral models — used for runtime validation */
    private readonly VALID_MODELS = new Set([
        'mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest',
    ]);

    /**
     * Send a chat completion request via Mistral.
     * Routes through the backend proxy (POST /v1/llm/complete).
     *
     * @throws LlmApiError on network/API errors
     */
    async complete(request: LlmChatRequest): Promise<string> {
        return this._doComplete(request, 'mistral');
    }

    /**
     * Send a chat completion request using a specific config.
     * All requests are routed to Mistral.
     *
     * @throws LlmApiError on network/API errors
     */
    async completeWithConfig(request: LlmChatRequest, _config: LlmConfig): Promise<string> {
        return this._doComplete(request, 'mistral');
    }

    /** Get the current LLM configuration (delegated to LlmConfigService). */
    getConfig(): LlmConfig {
        return this.configService.getConfig();
    }

    /** Check if LLM features are available (backend has keys configured). */
    isAvailable(): boolean {
        return this.configService.isEnabled();
    }

    /** Get the Mistral config (model preference only, keys are on backend). */
    getMistralConfig(): LlmConfig {
        return {
            apiUrl: '', // Not needed — backend has it
            apiKey: '', // Not needed — backend has it
            model: environment.llm?.model || 'mistral-large-latest',
            enabled: this.configService.mistralAvailable(),
        };
    }

    /** Check if Mistral is available (backend has key configured). */
    isMistralAvailable(): boolean {
        return this.configService.mistralAvailable();
    }

    // ========================================================================
    // Core HTTP execution — routes through backend proxy
    // ========================================================================

    /**
     * Core HTTP execution — sends a chat completion request to the backend proxy.
     *
     * Pipeline: validate config -> validate model -> rate limit -> POST /v1/llm/complete
     * -> 95s timeout -> retry (2x on 429/5xx) -> extract content -> return.
     *
     * @param request — The chat messages, model, temperature, and token limit
     * @param provider — The upstream LLM provider identifier ('mistral')
     * @returns The raw text content from the LLM response
     * @throws LlmApiError on disabled config, rate limits, network errors, or empty responses
     */
    private async _doComplete(request: LlmChatRequest, provider: 'mistral'): Promise<string> {
        const config = this.configService.getConfig();
        if (!config.enabled) {
            console.warn('[LLM Proxy] LLM features disabled — config.enabled:', config.enabled);
            throw new LlmApiError('LLM features are disabled', undefined, 'DISABLED');
        }

        // Runtime model validation — auto-correct invalid models
        let model = request.model || config.model;
        if (!this.VALID_MODELS.has(model)) {
            console.warn('[LLM Proxy] Invalid model, falling back:', model, '→ mistral-large-latest');
            model = 'mistral-large-latest';
        }

        logger.debug('[LLM Proxy] Sending request to', provider, '— model:', model);

        // S9: Client-side rate limiting
        const now = Date.now();
        this.requestTimestamps = this.requestTimestamps.filter(t => now - t < this.RATE_LIMIT_WINDOW_MS);
        if (this.requestTimestamps.length >= this.RATE_LIMIT_MAX) {
            throw new LlmApiError('Too many requests — please wait a moment before trying again', 429, 'RATE_LIMITED');
        }
        this.requestTimestamps.push(now);

        const url = `${environment.apiUrl}/llm/complete`;

        const body = {
            provider,
            messages: request.messages,
            model,
            temperature: request.temperature,
            max_completion_tokens: request.max_completion_tokens,
        };

        try {
            const response = await firstValueFrom(
                this.http.post<LlmProxyResponse>(url, body).pipe(
                    timeout(95_000), // Slightly longer than backend's 90s timeout
                    retry({
                        count: 2,
                        delay: (error, retryCount) => {
                            if (error instanceof HttpErrorResponse) {
                                if (error.status === 429 || error.status >= 500) {
                                    return timer(1000 * retryCount);
                                }
                            }
                            throw error;
                        },
                    }),
                )
            );

            const content = response?.data?.content;
            if (!content) {
                console.warn('[LLM Proxy] Empty response from LLM — response:', response);
                throw new LlmApiError('Empty response from LLM', undefined, 'EMPTY_RESPONSE');
            }
            logger.debug('[LLM Proxy] Got response — content length:', content.length);

            return content;
        } catch (error) {
            if (error instanceof LlmApiError) throw error;

            if (error instanceof HttpErrorResponse) {
                const apiMessage = error.error?.message || error.error?.error?.message;

                if (error.status === 401) {
                    throw new LlmApiError('Authentication failed — please refresh the page', 401, 'AUTH_ERROR');
                }
                if (error.status === 503) {
                    // S12: Don't leak provider name in error message
                    throw new LlmApiError(
                        apiMessage || 'LLM service is temporarily unavailable',
                        503,
                        'PROVIDER_NOT_CONFIGURED'
                    );
                }
                if (error.status === 502) {
                    throw new LlmApiError(
                        apiMessage || 'LLM provider returned an error',
                        502,
                        'PROVIDER_ERROR'
                    );
                }
                if (error.status === 504) {
                    throw new LlmApiError('LLM request timed out', 504, 'TIMEOUT');
                }
                if (error.status === 429) {
                    throw new LlmApiError('Rate limited — please wait a moment', 429, 'RATE_LIMITED');
                }

                const message = apiMessage || error.message || 'Unknown API error';
                throw new LlmApiError(message, error.status);
            }

            if (error instanceof Error && error.name === 'TimeoutError') {
                throw new LlmApiError('LLM request timed out after 95s', undefined, 'TIMEOUT');
            }

            throw new LlmApiError(
                error instanceof Error ? error.message : 'Unknown error',
                undefined,
                'UNKNOWN'
            );
        }
    }
}
