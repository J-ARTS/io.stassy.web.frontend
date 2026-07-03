/**
 * ============================================================================
 * Translation History Service — Backend-persisted, per-user
 * ============================================================================
 *
 * Stores translation history in the backend database (per workspace + user).
 * Persists across browsers, devices, and sessions.
 *
 * ## Key Features:
 * - Maximum 50 entries per user (enforced server-side)
 * - Pinned entries are preserved when limit is reached
 * - Duplicate detection (same source text + language pair)
 * - Sorted: pinned first, then by timestamp (newest first)
 * - Grouped by date (Today, Yesterday, etc.) for UI display
 *
 * ============================================================================
 */
import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { formatRelativeTime } from '../../shared/utils/formatting.utils';

// ============================================================================
// INTERFACES
// ============================================================================

export interface TranslationHistoryEntry {
    id: string;
    timestamp: string;
    sourceText: string;
    targetText: string;
    sourceLang: string;
    targetLang: string;
    voiceId?: string;
    voiceName?: string;
    glossaryId?: string;
    glossaryName?: string;
    wordCount: number;
    isPinned: boolean;
}

// ============================================================================
// CONSTANTS
// ============================================================================

const DEFAULT_WORKSPACE_ID = 'ws-default';

// ============================================================================
// SERVICE
// ============================================================================

@Injectable({ providedIn: 'root' })
export class TranslationHistoryService {

    private http = inject(HttpClient);

    /** Primary state: array of all history entries. */
    private historyState = signal<TranslationHistoryEntry[]>([]);

    /** Read-only accessor for the raw history array. */
    readonly history = this.historyState.asReadonly();

    /** Whether initial load from backend is complete. */
    readonly loaded = signal(false);

    /** Sorted: pinned first, then by timestamp (newest first). */
    readonly sortedHistory = computed(() => {
        const entries = this.historyState();
        return [...entries].sort((a, b) => {
            if (a.isPinned && !b.isPinned) return -1;
            if (!a.isPinned && b.isPinned) return 1;
            return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
        });
    });

    /** History grouped by date for UI display. */
    readonly groupedHistory = computed(() => {
        const sorted = this.sortedHistory();
        const groups: { label: string; entries: TranslationHistoryEntry[] }[] = [];

        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);

        const getDateLabel = (dateStr: string): string => {
            const date = new Date(dateStr);
            if (date.toDateString() === today.toDateString()) return 'Today';
            if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
            return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        };

        sorted.forEach(entry => {
            const label = getDateLabel(entry.timestamp);
            let group = groups.find(g => g.label === label);
            if (!group) {
                group = { label, entries: [] };
                groups.push(group);
            }
            group.entries.push(entry);
        });

        return groups;
    });

    /** Total entry count. */
    readonly count = computed(() => this.historyState().length);

    /** Whether history has any entries. */
    readonly hasEntries = computed(() => this.historyState().length > 0);

    constructor() {
        this.loadHistory();
    }

    // ========================================================================
    // PRIVATE — Backend communication
    // ========================================================================

    private getBaseUrl(): string {
        return `/v1/workspaces/${DEFAULT_WORKSPACE_ID}/translate/history`;
    }

    private async loadHistory(): Promise<void> {
        try {
            const response = await firstValueFrom(
                this.http.get<{ data: any[] }>(this.getBaseUrl()),
            );
            this.historyState.set(
                (response.data || []).map(row => this.mapRow(row)),
            );
        } catch {
            // Backend unavailable — start with empty history
        }
        this.loaded.set(true);
    }

    private mapRow(row: any): TranslationHistoryEntry {
        return {
            id: row.id,
            timestamp: row.created_at,
            sourceText: row.source_text,
            targetText: row.target_text,
            sourceLang: row.source_lang,
            targetLang: row.target_lang,
            wordCount: row.word_count ?? 0,
            isPinned: row.is_pinned ?? false,
            voiceId: row.playbook_key ?? undefined,
        };
    }

    // ========================================================================
    // PUBLIC — CRUD operations (same API as before for components)
    // ========================================================================

    /** Add a new translation to history. Dedup + max 50 enforced server-side. */
    addEntry(entry: Omit<TranslationHistoryEntry, 'id' | 'timestamp' | 'isPinned'>): void {
        // Optimistic update: add to local state immediately
        const newEntry: TranslationHistoryEntry = {
            ...entry,
            id: `hist-${Date.now()}`,
            timestamp: new Date().toISOString(),
            isPinned: false,
        };

        this.historyState.update(history => {
            // Remove duplicate (same source + lang pair)
            const filtered = history.filter(h =>
                !(h.sourceText === entry.sourceText &&
                  h.sourceLang === entry.sourceLang &&
                  h.targetLang === entry.targetLang),
            );
            return [newEntry, ...filtered].slice(0, 50);
        });

        // Persist to backend (fire-and-forget, optimistic)
        firstValueFrom(
            this.http.post<{ data: { id: string } }>(this.getBaseUrl(), {
                sourceText: entry.sourceText,
                targetText: entry.targetText,
                sourceLang: entry.sourceLang,
                targetLang: entry.targetLang,
                playbookKey: entry.voiceId,
                wordCount: entry.wordCount,
            }),
        ).then(res => {
            // Update the optimistic ID with the real server ID
            this.historyState.update(h =>
                h.map(e => e.id === newEntry.id ? { ...e, id: res.data.id } : e),
            );
        }).catch(() => {
            // Backend save failed — entry stays in local state until next refresh
        });
    }

    /** Toggle pin status of an entry. */
    togglePin(id: string): void {
        // Optimistic update
        this.historyState.update(history =>
            history.map(e => e.id === id ? { ...e, isPinned: !e.isPinned } : e),
        );

        // Persist
        firstValueFrom(
            this.http.patch(`${this.getBaseUrl()}/${id}/pin`, {}),
        ).catch(() => {
            // Revert on failure
            this.historyState.update(history =>
                history.map(e => e.id === id ? { ...e, isPinned: !e.isPinned } : e),
            );
        });
    }

    /** Delete a single entry. */
    deleteEntry(id: string): void {
        const backup = this.historyState();
        this.historyState.update(history => history.filter(e => e.id !== id));

        firstValueFrom(
            this.http.delete(`${this.getBaseUrl()}/${id}`),
        ).catch(() => {
            this.historyState.set(backup); // Revert
        });
    }

    /** Format a timestamp as relative time (e.g., "2 hours ago"). */
    formatRelativeTime(dateStr: string): string {
        return formatRelativeTime(dateStr);
    }

    /** Clear all unpinned entries. */
    clearAll(): void {
        const backup = this.historyState();
        this.historyState.update(history => history.filter(e => e.isPinned));

        firstValueFrom(
            this.http.delete(this.getBaseUrl()),
        ).catch(() => {
            this.historyState.set(backup); // Revert
        });
    }
}
