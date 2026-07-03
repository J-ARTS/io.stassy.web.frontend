/**
 * PlaybookSuggestionService -- Context-aware suggestion generation for playbook wizard steps.
 *
 * Provides step-specific suggestions (Voice DNA for step 2, Vocabulary for step 3)
 * based on the playbook's content type, existing traits, and brand context.
 *
 * Calls the backend LLM API (POST /v1/workspaces/{wsId}/playbooks/generate-suggestions).
 * When the backend is unavailable, returns an empty result so the user can fill the form manually.
 */
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import {
    SuggestionRequest,
    SuggestionResult,
} from './playbook.models';
@Injectable({ providedIn: 'root' })
export class PlaybookSuggestionService {

    // ============================================================
    // Injected Services
    // ============================================================

    private api = inject(ApiService);

    // ============================================================
    // Public API
    // ============================================================

    /**
     * Generate context-aware suggestions for the playbook wizard.
     * Calls the backend LLM API. When the backend is unavailable,
     * returns an empty result — the user fills the form manually.
     *
     * @param request - Suggestion request containing scope ('step2', 'step3', or 'full')
     *                  and context (content type, existing traits, brand info)
     * @returns Suggestion result with optional step2 and step3 suggestion objects
     */
    async generateSuggestions(request: SuggestionRequest): Promise<SuggestionResult> {
        try {
            const response = await firstValueFrom(
                this.api.post<{ data: SuggestionResult }>('/playbooks/generate-suggestions', request)
            );
            const body = response as { data?: SuggestionResult };
            return body?.data || response as unknown as SuggestionResult;
        } catch {
            // Backend unavailable — return empty result, user fills form manually
            return { confidence: 0 };
        }
    }
}
