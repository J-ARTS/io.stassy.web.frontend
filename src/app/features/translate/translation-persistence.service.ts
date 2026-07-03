/**
 * ============================================================================
 * Translation Persistence Service
 * ============================================================================
 *
 * Manages SERVER-SIDE translation persistence for audit and review workflows.
 * Now backed by the backend API via WorkflowRuntimeService (no more mock data).
 *
 * ## Key Differences from TranslationHistoryService:
 * | Aspect               | TranslationHistoryService | TranslationPersistenceService |
 * |----------------------|---------------------------|-------------------------------|
 * | Storage              | localStorage (browser)    | Backend API (server)          |
 * | Purpose              | Quick user history        | Audit trail + Review workflow |
 * | Status Tracking      | No                        | Yes (pending/in_pipeline/approved/rejected) |
 * | Reviewer Assignment  | No                        | Yes                           |
 * | Workspace Scoped     | No                        | Yes                           |
 *
 * ============================================================================
 */
import { Injectable, signal, computed, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Translation, TranslationStatus } from '../audit/audit.models';
import { WorkspaceService } from '../workspace/workspace.service';
import { WorkflowRuntimeService } from '../review/workflow-runtime.service';

@Injectable({
    providedIn: 'root'
})
export class TranslationPersistenceService {
    private platformId = inject(PLATFORM_ID);
    private workspaceService = inject(WorkspaceService);
    private workflowRuntime = inject(WorkflowRuntimeService);

    // ========================================================================
    // STATE - Backed by backend API
    // ========================================================================

    /** Internal mutable store of all translations loaded from the backend. */
    private translationsState = signal<Translation[]>([]);

    /** Read-only accessor for the full translations array. */
    readonly translations = this.translationsState.asReadonly();

    constructor() {
        if (!isPlatformBrowser(this.platformId)) return;
        this.loadTranslations();
    }

    // ========================================================================
    // LOAD FROM BACKEND
    // ========================================================================

    /**
     * Fetches the first page of translations from the backend API.
     *
     * Loads up to 100 records and logs a warning if the workspace
     * contains more translations than fit on a single page.
     */
    private loadTranslations(): void {
        // W12: Specify a reasonable limit. Backend caps at 100 per page.
        // Load first page and warn if there are more records than we fetched.
        this.workflowRuntime.listTranslations({ page: 1, limit: 100 }).subscribe({
            next: (result) => {
                this.translationsState.set([...result.data]);
                if (result.total > result.data.length) {
                    console.warn(
                        `[TranslationPersistenceService] Loaded ${result.data.length} of ${result.total} translations. ` +
                        `Consider implementing pagination for large workspaces.`,
                    );
                }
            },
            error: (err) => {
                console.error('[TranslationPersistenceService] Failed to load translations:', err);
            },
        });
    }

    /** Refresh translations from the backend. */
    refresh(): void {
        if (!isPlatformBrowser(this.platformId)) return;
        this.loadTranslations();
    }

    // ========================================================================
    // COMPUTED SIGNALS
    // ========================================================================

    /** Translations awaiting review (status 'pending' or 'in_pipeline'). */
    readonly pendingTranslations = computed(() =>
        this.translationsState().filter(t => t.status === 'pending' || t.status === 'in_pipeline')
    );

    /** Translations that have been approved by a reviewer. */
    readonly approvedTranslations = computed(() =>
        this.translationsState().filter(t => t.status === 'approved')
    );

    /** Translations that have been rejected by a reviewer. */
    readonly rejectedTranslations = computed(() =>
        this.translationsState().filter(t => t.status === 'rejected')
    );

    /** Number of translations awaiting review. */
    readonly pendingCount = computed(() => this.pendingTranslations().length);

    // ========================================================================
    // QUERY METHODS
    // ========================================================================

    /**
     * Looks up a single translation by its unique ID.
     *
     * @param id — Translation ID to find
     * @returns The matching translation, or `undefined` if not found
     */
    getTranslation(id: string): Translation | undefined {
        return this.translationsState().find(t => t.id === id);
    }

    /**
     * Returns all translations for a given language pair.
     *
     * @param sourceLang — Source language code (e.g. 'EN')
     * @param targetLang — Target language code (e.g. 'DE')
     */
    getTranslationsForPair(sourceLang: string, targetLang: string): Translation[] {
        return this.translationsState().filter(t =>
            t.sourceLang === sourceLang && t.targetLang === targetLang
        );
    }

    /**
     * Returns all translations associated with a specific playbook.
     *
     * @param playbookKey — Playbook identifier to filter by
     */
    getTranslationsForPlaybook(playbookKey: string): Translation[] {
        return this.translationsState().filter(t => t.playbookKey === playbookKey);
    }

    /**
     * Returns the most recent translations, sorted newest-first.
     *
     * @param limit — Maximum number of translations to return (default 50)
     */
    getRecentTranslations(limit = 50): Translation[] {
        return this.translationsState()
            .slice()
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, limit);
    }

    /**
     * Finds an existing translation by content hash + language pair + playbook.
     *
     * Used to detect duplicates before creating a new translation record.
     *
     * @param sourceText — The source text to hash and search for
     * @param sourceLang — Source language code
     * @param targetLang — Target language code
     * @param playbookKey — Playbook identifier
     * @returns The matching translation, or `undefined` if no duplicate exists
     */
    findExistingTranslation(
        sourceText: string,
        sourceLang: string,
        targetLang: string,
        playbookKey: string
    ): Translation | undefined {
        const hash = this.computeHash(sourceText);
        return this.translationsState().find(t =>
            t.sourceHash === hash &&
            t.sourceLang === sourceLang &&
            t.targetLang === targetLang &&
            t.playbookKey === playbookKey
        );
    }

    // ========================================================================
    // UTILITY METHODS
    // ========================================================================

    /**
     * Computes a simple DJB2-style hash of the given text.
     *
     * Used for fast duplicate detection via `sourceHash` comparisons.
     * The text is lowercased and trimmed before hashing to normalize input.
     *
     * @param text — Source text to hash
     * @returns Base-36 encoded hash string
     */
    computeHash(text: string): string {
        const normalized = text.toLowerCase().trim();
        let hash = 0;
        for (let i = 0; i < normalized.length; i++) {
            const char = normalized.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash;
        }
        return Math.abs(hash).toString(36);
    }
}
