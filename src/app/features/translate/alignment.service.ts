// ============================================================================
// ALIGNMENT SERVICE — Word-level cross-lingual alignment
// ============================================================================
// Manages bidirectional word alignment between source and target text.
// Uses ColBERT embeddings + Band-IterMax (no LLM call, ~500ms total).
//
// Data flow:
//   Translation completes → fetchAlignment() fired (non-blocking)
//   → ColBERT embeds source+target → Band-IterMax finds pairs
//   → pairs converted to AlignedWord[] → hover highlighting works

import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
    AlignmentWord,
    AlignmentResult,
    AlignmentPair,
} from './alignment.models';

const DEFAULT_WORKSPACE_ID = 'ws-default';

const API = {
    INITIAL: (wsId: string) => `/v1/workspaces/${wsId}/translate/alignment/initial`,
    REALIGN: (wsId: string) => `/v1/workspaces/${wsId}/translate/alignment/realign`,
} as const;

/** Max text length for alignment (Jina ColBERT handles up to ~30K chars). */
const MAX_ALIGNMENT_LENGTH = 100_000;

@Injectable({ providedIn: 'root' })
export class AlignmentService {

    private http = inject(HttpClient);

    // ── State ────────────────────────────────────────────────────────

    /** Source words with alignment IDs. */
    readonly sourceWords = signal<AlignmentWord[]>([]);

    /** Target words with alignment IDs. */
    readonly targetWords = signal<AlignmentWord[]>([]);

    /** ColBERT confidence pairs (optional, from hybrid alignment). */
    readonly confidencePairs = signal<AlignmentPair[]>([]);

    /** Whether alignment is currently loading. */
    readonly isLoading = signal(false);

    /** The alignment ID currently being hovered (null = none). */
    readonly hoveredAlignmentId = signal<number | null>(null);

    /** Whether alignment data is available. */
    readonly hasAlignment = computed(() => this.sourceWords().length > 0 && this.targetWords().length > 0);

    // ── Guard against stale requests ─────────────────────────────────

    private activeRequestId = 0;

    // ── Public API ───────────────────────────────────────────────────

    /**
     * Fetch word-level alignment for a source/target text pair.
     * Uses ColBERT + Band-IterMax (no LLM, ~500ms).
     * Non-blocking — call this fire-and-forget after translation.
     */
    async fetchAlignment(
        sourceText: string,
        targetText: string,
        sourceLang: string,
        targetLang: string,
    ): Promise<void> {
        // Skip if text exceeds safety limit
        if (sourceText.length > MAX_ALIGNMENT_LENGTH || targetText.length > MAX_ALIGNMENT_LENGTH) {
            this.reset();
            return;
        }

        const requestId = ++this.activeRequestId;
        this.isLoading.set(true);

        try {
            const wsId = DEFAULT_WORKSPACE_ID;
            const response = await firstValueFrom(
                this.http.post<{ data: AlignmentResult }>(
                    API.INITIAL(wsId),
                    { sourceText, targetText, sourceLang, targetLang },
                ),
            );

            // Guard: if a new request started while we were waiting, discard
            if (this.activeRequestId !== requestId) return;

            const { alignment, pairs } = response.data;
            this.sourceWords.set(alignment.source);
            this.targetWords.set(alignment.target);
            this.confidencePairs.set(pairs || []);
        } catch (err) {
            console.warn('[AlignmentService] Alignment failed, continuing without:', err);
            // Non-critical — translation still works without alignment
            if (this.activeRequestId === requestId) {
                this.reset();
            }
        } finally {
            if (this.activeRequestId === requestId) {
                this.isLoading.set(false);
            }
        }
    }

    /**
     * Re-align after user edits the target text.
     * Uses ColBERT-only endpoint (no LLM cost for small edits).
     */
    async realign(
        sourceText: string,
        newTargetText: string,
        sourceLang: string,
        targetLang: string,
    ): Promise<void> {
        if (sourceText.length > MAX_ALIGNMENT_LENGTH || newTargetText.length > MAX_ALIGNMENT_LENGTH) {
            return;
        }

        const requestId = ++this.activeRequestId;

        try {
            const wsId = DEFAULT_WORKSPACE_ID;
            const response = await firstValueFrom(
                this.http.post<{ data: { pairs: AlignmentPair[] } }>(
                    API.REALIGN(wsId),
                    { sourceText, newTargetText, sourceLang, targetLang },
                ),
            );

            if (this.activeRequestId !== requestId) return;
            this.confidencePairs.set(response.data.pairs || []);
        } catch (err) {
            console.warn('[AlignmentService] Realignment failed:', err);
        }
    }

    /** Set the currently hovered alignment group. */
    setHoveredId(id: number | null): void {
        this.hoveredAlignmentId.set(id);
    }

    /** Reset all alignment state. */
    reset(): void {
        this.sourceWords.set([]);
        this.targetWords.set([]);
        this.confidencePairs.set([]);
        this.hoveredAlignmentId.set(null);
    }
}
