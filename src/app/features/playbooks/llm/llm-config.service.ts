/**
 * LLM Config Service — Runtime configuration management (no API keys!)
 *
 * After Phase 5 migration, API keys live on the backend only.
 * This service manages non-sensitive preferences:
 *   - Model selection
 *   - Enabled/disabled toggle
 *   - Provider status (fetched from backend GET /v1/llm/status)
 *
 * Flow: localStorage (model prefs) + backend status → combined config
 */

import { Injectable, signal, computed, PLATFORM_ID, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { logger } from '../../../shared/utils/logger.util';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { LlmConfig } from './llm.models';

const PREFS_STORAGE_KEY = 'stassy_llm_prefs';

// ============================================================================
// Provider definitions
// ============================================================================

/** Descriptor for a supported LLM provider. */
export interface LlmProvider {
    /** Machine identifier (e.g. 'mistral'). */
    id: string;
    /** Human-readable provider name (e.g. 'Mistral'). */
    name: string;
    /** Default model ID to use when no explicit preference is set. */
    defaultModel: string;
}

export const LLM_PROVIDERS: LlmProvider[] = [
    { id: 'mistral', name: 'Mistral', defaultModel: 'mistral-large-latest' },
];

/** Non-sensitive user preferences (persisted to localStorage). */
interface LlmPrefs {
    /** Currently selected Mistral model ID (e.g. 'mistral-large-latest'). */
    model: string;
    /** Whether LLM features are enabled by the user. */
    enabled: boolean;
    /** Selected provider key (currently always 'mistral'). */
    selectedProvider: string;
}

// ============================================================================
// Service
// ============================================================================

@Injectable({ providedIn: 'root' })
export class LlmConfigService {
    private platformId = inject(PLATFORM_ID);
    private http = inject(HttpClient);
    private isBrowser = isPlatformBrowser(this.platformId);

    /** User preferences (non-sensitive, localStorage) */
    private readonly prefsSignal = signal<LlmPrefs>(this.loadPrefs());

    /** Backend provider availability (from GET /v1/llm/status) */
    private readonly backendStatusSignal = signal<{ mistral: boolean }>({
        mistral: false,
    });

    /** Whether we've fetched backend status yet */
    private statusFetched = false;

    /** Public: is Mistral available on the backend? */
    readonly mistralAvailable = computed(() => this.backendStatusSignal().mistral);

    /** Combined enabled check: user enabled + backend has Mistral configured */
    readonly isEnabled = computed(() => {
        const prefs = this.prefsSignal();
        const status = this.backendStatusSignal();
        return prefs.enabled && status.mistral;
    });

    /** Reactive config signal — compatible with existing consumers */
    readonly config = computed<LlmConfig>(() => {
        const prefs = this.prefsSignal();
        return {
            apiUrl: '',    // Not used — backend routes requests
            apiKey: '',    // Not stored client-side
            model: prefs.model,
            enabled: this.isEnabled(),
        };
    });

    // ========================================================================
    // Public API
    // ========================================================================

    /** Get the current LLM configuration (non-reactive). */
    getConfig(): LlmConfig {
        return this.config();
    }

    /**
     * Update non-sensitive config preferences (model, enabled).
     * Merges with existing preferences and persists to localStorage.
     *
     * @param config — Partial config with fields to override
     */
    setConfig(config: Partial<LlmConfig>): void {
        const current = this.prefsSignal();
        const merged: LlmPrefs = {
            ...current,
            model: config.model ?? current.model,
            enabled: config.enabled ?? current.enabled,
        };
        this.prefsSignal.set(merged);
        this.savePrefs(merged);
    }

    /** Reset to defaults and clear localStorage. */
    resetToDefaults(): void {
        this.removePrefs();
        this.prefsSignal.set(this.getDefaultPrefs());
    }

    /**
     * Fetch backend LLM status — call once on app startup.
     * Updates which providers are configured (have API keys) on the server.
     */
    async fetchBackendStatus(): Promise<void> {
        if (this.statusFetched) return;
        if (!this.isBrowser) return; // SSR: skip HTTP call (no backend during server render)

        try {
            const json = await firstValueFrom(
                this.http.get<{ data: { mistral: boolean } }>(
                    `${environment.apiUrl}/llm/status`,
                ),
            );

            logger.debug('[LLM Config] Backend status:', json.data);
            this.backendStatusSignal.set({ mistral: !!json.data.mistral });

            // Auto-enable if backend has Mistral configured and user hasn't explicitly disabled
            const prefs = this.prefsSignal();
            if (!prefs.enabled && json.data.mistral) {
                const updated = { ...prefs, enabled: true };
                this.prefsSignal.set(updated);
                this.savePrefs(updated);
                logger.debug('[LLM Config] Auto-enabled LLM features (Mistral available)');
            }

            logger.debug('[LLM Config] isEnabled =', this.isEnabled());
            this.statusFetched = true;
        } catch (error) {
            // Log full error details so we can diagnose issues
            console.warn('[LLM Config] Backend status fetch FAILED:', error);
        }
    }

    /**
     * Test connection to LLM via backend proxy.
     * Sends a minimal "Reply with exactly: OK" request through the backend.
     *
     * @returns An object with success status, human-readable message, and optional latency
     */
    async testConnection(): Promise<{ success: boolean; message: string; latencyMs?: number }> {
        const prefs = this.prefsSignal();

        if (!this.isEnabled()) {
            return { success: false, message: 'LLM features are not available — check backend configuration' };
        }

        const start = performance.now();

        try {
            await firstValueFrom(
                this.http.post(`${environment.apiUrl}/llm/complete`, {
                    provider: 'mistral',
                    messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
                    model: prefs.model,
                    max_completion_tokens: 5,
                    temperature: 0,
                }),
            );

            const latencyMs = Math.round(performance.now() - start);
            return { success: true, message: `Connected (${latencyMs}ms)`, latencyMs };
        } catch (error) {
            const latencyMs = Math.round(performance.now() - start);

            if (error instanceof Error) {
                if (error.message.includes('timeout') || error.name === 'TimeoutError') {
                    return { success: false, message: 'Connection timed out after 10s', latencyMs };
                }
                return { success: false, message: error.message, latencyMs };
            }

            return { success: false, message: 'Unknown connection error', latencyMs };
        }
    }

    // ========================================================================
    // Private helpers
    // ========================================================================

    /** Build the default preferences object (Mistral large, disabled until backend confirms). */
    private getDefaultPrefs(): LlmPrefs {
        return {
            model: environment.llm?.model || 'mistral-large-latest',
            enabled: false,
            selectedProvider: 'mistral',
        };
    }

    /** Load preferences from localStorage with model validation; falls back to defaults. */
    private loadPrefs(): LlmPrefs {
        const stored = this.readPrefs();
        if (stored) {
            // Validate model against known Mistral models — reset unknown models
            const validModels = new Set([
                'mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest',
            ]);
            if (!validModels.has(stored.model)) {
                console.warn('[LLM Config] Unknown model in localStorage:', stored.model, '→ resetting to mistral-large-latest');
                stored.model = 'mistral-large-latest';
                stored.selectedProvider = 'mistral';
                this.savePrefs(stored);
            }
            return stored;
        }
        return this.getDefaultPrefs();
    }

    /** Read raw preferences from localStorage; returns null if not available or invalid. */
    private readPrefs(): LlmPrefs | null {
        if (!this.isBrowser) return null;
        try {
            const raw = localStorage.getItem(PREFS_STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (typeof parsed === 'object' && parsed !== null && typeof parsed.model === 'string') {
                return parsed as LlmPrefs;
            }
            return null;
        } catch {
            return null;
        }
    }

    /** Persist preferences to localStorage (silently ignores quota errors). */
    private savePrefs(prefs: LlmPrefs): void {
        if (!this.isBrowser) return;
        try {
            localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
        } catch {
            // localStorage full — ignore
        }
    }

    /** Remove preferences from localStorage and clean up legacy API key storage. */
    private removePrefs(): void {
        if (!this.isBrowser) return;
        try {
            localStorage.removeItem(PREFS_STORAGE_KEY);
            // Also clean up old API key storage from pre-Phase 5
            localStorage.removeItem('stassy_llm_config');
        } catch {
            // ignore
        }
    }
}
