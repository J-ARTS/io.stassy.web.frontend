// ============================================================================
// SELECTION POPUP SERVICE — Manages text selection state in the output area
// ============================================================================
// Listens for text selection in the translation output and provides
// state for the selection popup (position, selected text, visibility).

import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

const DEFAULT_WORKSPACE_ID = 'ws-default';

/** A single alternative suggestion from the LLM. */
export interface AlternativeSuggestion {
    text: string;
    reason: string;
    confidence: number;
}

@Injectable({ providedIn: 'root' })
export class SelectionPopupService {

    private http = inject(HttpClient);

    // ── Selection State ──────────────────────────────────────────────

    /** Whether the selection popup toolbar is visible. */
    readonly toolbarVisible = signal(false);

    /** The selected text from the output area. */
    readonly selectedText = signal('');

    /** Bounding rect of the selection (relative to viewport). */
    readonly selectionRect = signal<DOMRect | null>(null);

    // ── Alternatives State ───────────────────────────────────────────

    /** Whether the full alternatives panel is open (step 2). */
    readonly panelOpen = signal(false);

    /** User context input for why they want to change this. */
    readonly userContext = signal('');

    /** Whether alternatives are loading from the API. */
    readonly isLoading = signal(false);

    /** Loaded alternative suggestions. */
    readonly alternatives = signal<AlternativeSuggestion[]>([]);

    /** Error message if alternatives loading failed. */
    readonly error = signal<string | null>(null);

    // ── Public API ───────────────────────────────────────────────────

    /**
     * Called when user makes a text selection in the output area.
     * Shows the floating toolbar above the selection.
     */
    showToolbar(selectedText: string, rect: DOMRect): void {
        this.selectedText.set(selectedText);
        this.selectionRect.set(rect);
        this.toolbarVisible.set(true);
        // Reset panel state
        this.panelOpen.set(false);
        this.alternatives.set([]);
        this.error.set(null);
        this.userContext.set('');
    }

    /** Open the full alternatives panel (step 2 after clicking "Rephrase"). */
    openPanel(): void {
        this.panelOpen.set(true);
    }

    /** Close everything. */
    close(): void {
        this.toolbarVisible.set(false);
        this.panelOpen.set(false);
        this.selectedText.set('');
        this.selectionRect.set(null);
        this.alternatives.set([]);
        this.error.set(null);
        this.userContext.set('');
        this.isLoading.set(false);
    }

    /**
     * Fetch alternative suggestions from the backend.
     */
    async fetchAlternatives(params: {
        sourceText: string;
        targetText: string;
        selectedText: string;
        context?: string;
        playbookKey: string;
        sourceLang: string;
        targetLang: string;
    }): Promise<void> {
        this.isLoading.set(true);
        this.error.set(null);
        this.alternatives.set([]);

        try {
            const wsId = DEFAULT_WORKSPACE_ID;
            const response = await firstValueFrom(
                this.http.post<{ data: { alternatives: AlternativeSuggestion[] } }>(
                    `/v1/workspaces/${wsId}/translate/alternatives`,
                    params,
                ),
            );

            this.alternatives.set(response.data.alternatives || []);
        } catch (err: any) {
            const msg = err?.error?.message || err?.message || 'Failed to get alternatives';
            this.error.set(msg);
        } finally {
            this.isLoading.set(false);
        }
    }
}
