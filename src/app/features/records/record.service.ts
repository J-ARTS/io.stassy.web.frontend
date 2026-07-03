// ============================================================================
// RECORD SERVICE — Singleton state manager for translation records
// ============================================================================
// Manages the in-memory collection of translation records (source→target rules).
// Provides CRUD, bulk operations, import/export, matching against source text,
// and scope management. All mutations are logged to the RecordEventService
// (audit trail) and WorkspaceService (activity feed).
//
// State: Signal-based, in-memory. Initialized from legacy seed data.
// Future: Will be backed by API calls to the backend.

import { Injectable, signal, computed, inject } from '@angular/core';
import {
    TranslationRecord,
    RecordMatch,
    RecordScope,
    RecordOrigin,
    LegacyRecord,
    migrateRecord,
    ImportOptions,
    ImportResult,
    ParsedImportRow
} from './record.models';
import { WorkspaceService } from '../workspace/workspace.service';
import { RecordEventService } from '../audit/record-event.service';
import { ImportBatch } from '../audit/audit.models';
import { detectGranularity } from './record-granularity.utils';

/**
 * RecordService — Singleton state manager for translation records.
 *
 * - Holds the authoritative in-memory list of all decisions
 * - Provides matching logic (exact + fuzzy) for translation suggestions
 * - Manages scope (ALL / SELECTED / THIS) and bulk operations
 * - Handles CSV/TMX/XLSX import with conflict detection
 * - Logs all mutations to the audit trail (RecordEventService)
 */
@Injectable({
    providedIn: 'root'
})
export class RecordService {
    private workspaceService = inject(WorkspaceService);
    private recordEventService = inject(RecordEventService);

    /** Internal writable signal holding all decisions. */
    private recordsState = signal<TranslationRecord[]>(this.getInitialData());
    /** Public readonly accessor for the decision list. */
    readonly records = this.recordsState.asReadonly();

    /** Internal writable signal holding import batch records. */
    private importBatchesState = signal<ImportBatch[]>([]);
    /** Public readonly accessor for import batch history. */
    readonly importBatches = this.importBatchesState.asReadonly();

    /** Total number of decisions in the store. */
    readonly recordCount = computed(() => this.recordsState().length);

    /** Unique language pairs with per-pair decision counts, sorted by count descending. */
    readonly languagePairCounts = computed(() => {
        const counts = new Map<string, { sourceLang: string; targetLang: string; count: number }>();
        for (const decision of this.recordsState()) {
            const key = `${decision.sourceLang}-${decision.targetLang}`;
            if (!counts.has(key)) {
                counts.set(key, { sourceLang: decision.sourceLang, targetLang: decision.targetLang, count: 0 });
            }
            counts.get(key)!.count++;
        }
        return Array.from(counts.values()).sort((a, b) => b.count - a.count);
    });

    /** Load seed data from legacy format and migrate to current Decision model. */
    private getInitialData(): TranslationRecord[] {
        const legacyData: LegacyRecord[] = [
            {
                id: 'rec-1',
                sourceLang: 'EN',
                targetLang: 'DE',
                scope: 'GLOBAL',
                sourceText: 'performance gear',
                targetText: 'Leistungsbekleidung',
                reason: 'Technical term for athletic audience - used in marketing materials',
                createdAt: '2026-01-20T10:00:00Z',
                updatedAt: '2026-01-20T10:00:00Z'
            },
            {
                id: 'rec-2',
                sourceLang: 'EN',
                targetLang: 'DE',
                scope: 'GLOBAL',
                sourceText: 'push your limits',
                targetText: 'überschreite deine Grenzen',
                reason: 'Brand tagline - uses informal "du" form for youth audience',
                createdAt: '2026-01-21T10:00:00Z',
                updatedAt: '2026-01-21T10:00:00Z'
            },
            {
                id: 'rec-3',
                sourceLang: 'EN',
                targetLang: 'FR',
                scope: 'PLAYBOOK',
                playbookKey: 'voltex-marketing',
                playbookName: 'VOLTEX Marketing',
                sourceText: 'push your limits',
                targetText: 'dépasse tes limites',
                reason: 'Brand tagline - informal "tu" form for youth audience in France',
                createdAt: '2026-01-22T10:00:00Z',
                updatedAt: '2026-01-22T10:00:00Z'
            },
            {
                id: 'rec-4',
                sourceLang: 'EN',
                targetLang: 'DE',
                scope: 'GLOBAL',
                sourceText: 'AeroMesh',
                targetText: 'AeroMesh',
                reason: 'Brand technology name - do not translate',
                createdAt: '2026-01-23T10:00:00Z',
                updatedAt: '2026-01-23T10:00:00Z'
            },
            {
                id: 'rec-5',
                sourceLang: 'EN',
                targetLang: 'ES',
                scope: 'GLOBAL',
                sourceText: 'performance gear',
                targetText: 'equipamiento de rendimiento',
                reason: 'Standard term for athletic equipment in Spanish marketing',
                createdAt: '2026-01-24T10:00:00Z',
                updatedAt: '2026-01-24T10:00:00Z'
            }
        ];

        return legacyData.map(migrateRecord);
    }

    // ========================================
    // Query Methods
    // ========================================

    /**
     * Look up a single decision by ID.
     *
     * @param id — Decision ID to find
     * @returns The decision, or undefined if not found
     */
    getRecord(id: string): TranslationRecord | undefined {
        return this.recordsState().find(m => m.id === id);
    }

    /**
     * Get all decisions for a specific language pair.
     *
     * @param sourceLang — Source language code (e.g., 'EN')
     * @param targetLang — Target language code (e.g., 'DE')
     * @returns All decisions matching the language pair (any scope)
     */
    getRecordsForPair(sourceLang: string, targetLang: string): TranslationRecord[] {
        return this.recordsState().filter(m =>
            m.sourceLang === sourceLang && m.targetLang === targetLang
        );
    }

    /**
     * Get decisions applicable to a translation context (language pair + optional playbook).
     *
     * Scope filtering logic:
     * - ALL scope decisions always match
     * - SELECTED scope matches if the playbook is in the decision's playbookKeys
     * - THIS scope matches only if it's scoped to exactly that playbook
     *
     * @param sourceLang — Source language code
     * @param targetLang — Target language code
     * @param playbookKey — Optional playbook key to filter by scope
     * @returns Decisions applicable to the given context
     */
    getApplicableRecords(sourceLang: string, targetLang: string, playbookKey?: string): TranslationRecord[] {
        return this.recordsState().filter(m => {
            if (m.sourceLang !== sourceLang || m.targetLang !== targetLang) {
                return false;
            }
            if (m.scope === 'ALL') {
                return true;
            }
            if (m.scope === 'SELECTED' && playbookKey) {
                return m.playbookKeys.includes(playbookKey);
            }
            if (m.scope === 'THIS' && playbookKey) {
                return m.playbookKeys.length === 1 && m.playbookKeys[0] === playbookKey;
            }
            return false;
        });
    }

    /**
     * Find decision matches within source text (exact + fuzzy).
     *
     * Exact matches (source text contains the decision phrase) are auto-applied.
     * Fuzzy matches (word overlap ≥ 70%) are suggested to the user.
     * Results are sorted by confidence descending.
     *
     * @param sourceText — The full source text to search within
     * @param sourceLang — Source language code
     * @param targetLang — Target language code
     * @param playbookKey — Optional playbook key for scope filtering
     * @returns Sorted array of matches with confidence scores
     */
    findMatches(sourceText: string, sourceLang: string, targetLang: string, playbookKey?: string): RecordMatch[] {
        const applicable = this.getApplicableRecords(sourceLang, targetLang, playbookKey);
        const matches: RecordMatch[] = [];
        const normalizedSource = sourceText.toLowerCase();

        for (const record of applicable) {
            const normalizedRecordSource = record.sourceText.toLowerCase();

            if (normalizedSource.includes(normalizedRecordSource)) {
                matches.push({
                    record,
                    matchType: 'EXACT',
                    confidence: 100,
                    status: 'APPLIED'
                });
            } else {
                const confidence = this.calculateFuzzyMatch(normalizedSource, normalizedRecordSource);
                if (confidence >= 70) {
                    matches.push({
                        record,
                        matchType: 'FUZZY',
                        confidence,
                        status: 'SUGGESTED'
                    });
                }
            }
        }

        return matches.sort((a, b) => b.confidence - a.confidence);
    }

    /**
     * Calculate fuzzy match score based on word overlap.
     *
     * @param text — Normalized (lowercased) source text
     * @param phrase — Normalized decision source phrase
     * @returns Confidence score 0–100 (percentage of phrase words found in text)
     */
    private calculateFuzzyMatch(text: string, phrase: string): number {
        const textWords = new Set(text.split(/\s+/).filter(w => w.length > 2));
        const phraseWords = phrase.split(/\s+/).filter(w => w.length > 2);

        if (phraseWords.length === 0) return 0;

        let matchCount = 0;
        for (const word of phraseWords) {
            if (textWords.has(word)) {
                matchCount++;
            }
        }

        return Math.round((matchCount / phraseWords.length) * 100);
    }

    // ========================================
    // Conflict Detection
    // ========================================

    /**
     * Find an existing decision by exact source text match and language pair.
     * Used for duplicate detection during import and manual creation.
     *
     * @param sourceText — Source text to search for (case-insensitive, trimmed)
     * @param sourceLang — Source language code
     * @param targetLang — Target language code
     * @returns The matching decision, or null if none found
     */
    findBySourceAndPair(sourceText: string, sourceLang: string, targetLang: string): TranslationRecord | null {
        const normalized = sourceText.toLowerCase().trim();
        return this.recordsState().find(m =>
            m.sourceText.toLowerCase().trim() === normalized &&
            m.sourceLang === sourceLang &&
            m.targetLang === targetLang
        ) || null;
    }

    // ========================================
    // CRUD Operations
    // ========================================

    /**
     * Create a new decision and log it to the audit trail + activity feed.
     *
     * @param decision — Decision data (without id, timestamps, or usageCount)
     * @param translationId — Optional translation ID if learned from a correction
     * @param batchId — Optional batch ID if created via bulk import
     * @returns The generated decision ID
     */
    createRecord(
        decision: Partial<TranslationRecord> & Pick<TranslationRecord, 'sourceLang' | 'targetLang' | 'sourceText' | 'targetText' | 'scope' | 'playbookKeys' | 'origin'>,
        translationId?: string,
        batchId?: string
    ): string {
        const newId = `rec-${Date.now()}`;
        const now = new Date().toISOString();
        const newRecord: TranslationRecord = {
            matchType: 'EXACT',
            granularity: detectGranularity(decision.sourceText),
            isNegative: false,
            contextConditions: {},
            priority: 0,
            synonyms: [],
            semanticThreshold: 80,
            ...decision,
            id: newId,
            usageCount: 0,
            createdAt: now,
            updatedAt: now
        };
        this.recordsState.update(current => [...current, newRecord]);

        this.recordEventService.logCreated(newRecord, translationId, batchId);

        const activityType = decision.origin === 'LEARNED' ? 'memory_learned' : 'memory_created';
        this.workspaceService.logActivity({
            type: activityType,
            metadata: {
                type: activityType,
                sourceText: decision.sourceText,
                targetText: decision.targetText,
                languagePair: { source: decision.sourceLang, target: decision.targetLang }
            }
        });

        return newId;
    }

    /**
     * Update an existing decision with partial data.
     *
     * Automatically detects scope changes vs. content changes and logs
     * the appropriate event type to the audit trail.
     *
     * @param id — Decision ID to update
     * @param partial — Fields to update (merged with existing)
     * @param skipEventLog — If true, skip audit/activity logging (used for internal updates like usageCount)
     */
    updateRecord(id: string, partial: Partial<TranslationRecord>, skipEventLog = false): void {
        const before = this.getRecord(id);
        if (!before) return;

        const isScopeChange = (partial.scope !== undefined && partial.scope !== before.scope) ||
            (partial.playbookKeys !== undefined &&
                JSON.stringify(partial.playbookKeys) !== JSON.stringify(before.playbookKeys));

        this.recordsState.update(current =>
            current.map(m => m.id === id ? {
                ...m,
                ...partial,
                updatedAt: new Date().toISOString()
            } : m)
        );

        if (!skipEventLog) {
            if (isScopeChange) {
                this.recordEventService.logScopeChanged(
                    id,
                    { scope: before.scope, playbookKeys: before.playbookKeys },
                    { scope: partial.scope ?? before.scope, playbookKeys: partial.playbookKeys ?? before.playbookKeys }
                );
            } else {
                this.recordEventService.logUpdated(id, before, partial);
            }
            this.workspaceService.logActivity({
                type: 'memory_updated',
                metadata: {
                    type: 'memory_updated',
                    memoryId: id,
                    sourceText: before.sourceText,
                    changeType: isScopeChange ? `scope: ${before.scope} → ${partial.scope ?? before.scope}` : 'content updated'
                }
            });
        }
    }

    /**
     * Delete (disable) a decision. Logs to audit trail before removal.
     *
     * @param id — Decision ID to delete
     */
    deleteRecord(id: string): void {
        const before = this.getRecord(id);
        if (before) {
            this.recordEventService.logDisabled(id, before);
        }
        this.recordsState.update(current => current.filter(m => m.id !== id));
    }

    // ========================================
    // Bulk Operations
    // ========================================

    /**
     * Update scope for multiple decisions at once.
     *
     * @param ids — Decision IDs to update
     * @param scope — New scope to apply
     * @param playbookKeys — Playbook keys for the new scope
     */
    bulkUpdateScope(ids: string[], scope: RecordScope, playbookKeys: string[]): void {
        const now = new Date().toISOString();

        for (const id of ids) {
            const before = this.getRecord(id);
            if (before) {
                this.recordEventService.logScopeChanged(
                    id,
                    { scope: before.scope, playbookKeys: before.playbookKeys },
                    { scope, playbookKeys }
                );
            }
        }

        this.recordsState.update(current =>
            current.map(m => ids.includes(m.id) ? {
                ...m,
                scope,
                playbookKeys,
                updatedAt: now
            } : m)
        );
    }

    /**
     * Delete multiple decisions at once. Logs disable events for each.
     *
     * @param ids — Decision IDs to delete
     */
    bulkDelete(ids: string[]): void {
        const idSet = new Set(ids);

        for (const id of ids) {
            const before = this.getRecord(id);
            if (before) {
                this.recordEventService.logDisabled(id, before);
            }
        }

        this.recordsState.update(current => current.filter(m => !idSet.has(m.id)));
    }

    /**
     * Add playbook assignments to multiple decisions (merge, don't replace).
     *
     * ALL-scope decisions are left unchanged. THIS/SELECTED decisions get
     * the new playbooks merged into their existing list, with scope auto-adjusted.
     *
     * @param ids — Decision IDs to update
     * @param playbookKeysToAdd — Playbook keys to add to each decision's list
     */
    bulkAssignPlaybooks(ids: string[], playbookKeysToAdd: string[]): void {
        const now = new Date().toISOString();

        for (const id of ids) {
            const m = this.getRecord(id);
            if (!m || m.scope === 'ALL') continue;

            const mergedKeys = [...new Set([...m.playbookKeys, ...playbookKeysToAdd])];
            const newScope: RecordScope = mergedKeys.length === 1 ? 'THIS' : 'SELECTED';

            if (m.scope !== newScope || JSON.stringify(m.playbookKeys) !== JSON.stringify(mergedKeys)) {
                this.recordEventService.logScopeChanged(
                    id,
                    { scope: m.scope, playbookKeys: m.playbookKeys },
                    { scope: newScope, playbookKeys: mergedKeys }
                );
            }
        }

        this.recordsState.update(current =>
            current.map(m => {
                if (!ids.includes(m.id)) return m;
                const mergedKeys = [...new Set([...m.playbookKeys, ...playbookKeysToAdd])];
                const newScope: RecordScope = m.scope === 'ALL' ? 'ALL' :
                    mergedKeys.length === 1 ? 'THIS' : 'SELECTED';
                return {
                    ...m,
                    scope: newScope,
                    playbookKeys: m.scope === 'ALL' ? m.playbookKeys : mergedKeys,
                    updatedAt: now
                };
            })
        );
    }

    /**
     * Promote a decision to ALL scope (applies to every playbook).
     *
     * @param id — Decision ID to promote
     */
    promoteToAll(id: string): void {
        this.updateRecord(id, {
            scope: 'ALL',
            playbookKeys: []
        });
    }

    /**
     * Demote a decision to THIS scope (single playbook only).
     *
     * @param id — Decision ID to demote
     * @param playbookKey — The single playbook to scope to
     */
    demoteToPlaybook(id: string, playbookKey: string): void {
        this.updateRecord(id, {
            scope: 'THIS',
            playbookKeys: [playbookKey]
        });
    }

    /**
     * Increment the usage counter for a decision (called when applied in translation).
     * Skips audit logging since usage count is an internal metric, not a content change.
     *
     * @param id — Decision ID whose counter to increment
     */
    incrementUsage(id: string): void {
        const decision = this.getRecord(id);
        if (decision) {
            this.updateRecord(id, {
                usageCount: decision.usageCount + 1,
                lastUsedAt: new Date().toISOString()
            }, true);
        }
    }

    // ========================================
    // Import/Export
    // ========================================

    /**
     * Import decisions from parsed rows (CSV, TMX, or XLSX).
     *
     * Creates new decisions or updates existing ones based on ImportOptions.
     * Validates each row, detects duplicates by source text + language pair,
     * and records the import as an ImportBatch for audit trail.
     *
     * @param rows — Parsed import rows (sourceText + targetText + optional reason)
     * @param options — Import configuration (language pair, scope, update behavior)
     * @returns Summary with counts of imported, updated, skipped, and errors
     */
    importRecords(rows: ParsedImportRow[], options: ImportOptions): ImportResult {
        const result: ImportResult = {
            imported: 0,
            updated: 0,
            skipped: 0,
            errors: []
        };

        const now = new Date().toISOString();

        const batchId = `batch-${Date.now()}`;
        const currentMember = this.workspaceService.currentMember();
        const currentWorkspace = this.workspaceService.workspace();

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];

            if (!row.sourceText?.trim() || !row.targetText?.trim()) {
                result.errors.push({ row: i + 1, error: 'Missing source or target text' });
                result.skipped++;
                continue;
            }

            const existing = this.findBySourceAndPair(
                row.sourceText,
                options.sourceLang,
                options.targetLang
            );

            if (existing) {
                if (options.updateExisting) {
                    this.updateRecord(existing.id, {
                        targetText: row.targetText.trim(),
                        reason: row.reason?.trim(),
                        scope: options.scope,
                        playbookKeys: options.playbookKeys,
                        // Enrichment overrides (populated by enrich step)
                        ...(row.matchType != null ? { matchType: row.matchType } : {}),
                        ...(row.contextConditions != null ? { contextConditions: row.contextConditions } : {}),
                        ...(row.synonyms != null ? { synonyms: row.synonyms } : {}),
                        ...(row.priority != null ? { priority: row.priority } : {}),
                    });
                    result.updated++;
                } else {
                    result.skipped++;
                }
            } else {
                this.createRecord({
                    sourceLang: options.sourceLang,
                    targetLang: options.targetLang,
                    sourceText: row.sourceText.trim(),
                    targetText: row.targetText.trim(),
                    reason: row.reason?.trim(),
                    scope: options.scope,
                    playbookKeys: options.playbookKeys,
                    origin: 'CURATED',
                    // Enrichment overrides (populated by enrich step)
                    ...(row.matchType != null ? { matchType: row.matchType } : {}),
                    ...(row.contextConditions != null ? { contextConditions: row.contextConditions } : {}),
                    ...(row.synonyms != null ? { synonyms: row.synonyms } : {}),
                    ...(row.priority != null ? { priority: row.priority } : {}),
                }, undefined, batchId);
                result.imported++;
            }
        }

        const importBatch: ImportBatch = {
            id: batchId,
            workspaceId: currentWorkspace?.id ?? '',
            fileName: options.fileName ?? 'import.csv',
            fileType: options.fileType ?? 'csv',
            rowCount: rows.length,
            appliedScope: options.scope,
            playbookKeys: options.playbookKeys,
            createdByUserId: currentMember?.userId ?? '',
            createdByName: currentMember?.name,
            createdAt: now,
            importedCount: result.imported,
            updatedCount: result.updated,
            skippedCount: result.skipped,
            errorCount: result.errors.length,
            errors: result.errors.map(e => ({
                row: e.row,
                message: e.error,
                sourceText: rows[e.row - 1]?.sourceText
            }))
        };

        this.importBatchesState.update(current => [...current, importBatch]);

        if (result.imported > 0 || result.updated > 0) {
            this.workspaceService.logActivity({
                type: 'import_batch_completed',
                metadata: {
                    type: 'import_batch_completed',
                    fileName: importBatch.fileName,
                    importedCount: result.imported,
                    updatedCount: result.updated,
                    skippedCount: result.skipped
                }
            });
        }

        return result;
    }

    /**
     * Look up an import batch record by ID.
     *
     * @param id — Batch ID to find
     * @returns The import batch, or undefined if not found
     */
    getImportBatch(id: string): ImportBatch | undefined {
        return this.importBatchesState().find(b => b.id === id);
    }

    /**
     * Get recent import batches sorted by date (newest first).
     *
     * @param limit — Maximum number of batches to return (default: 20)
     * @returns Sorted array of import batch records
     */
    getRecentImportBatches(limit = 20): ImportBatch[] {
        return this.importBatchesState()
            .slice()
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, limit);
    }

    /**
     * Export decisions to a CSV string with headers.
     *
     * @param decisions — Decisions to export (pre-filtered by caller)
     * @returns CSV string with headers: sourceText, targetText, sourceLang, targetLang, scope, playbooks, reason
     */
    exportToCSV(records: TranslationRecord[]): string {
        const headers = ['sourceText', 'targetText', 'sourceLang', 'targetLang', 'scope', 'playbooks', 'reason'];
        const rows = records.map(m => [
            this.escapeCSV(m.sourceText),
            this.escapeCSV(m.targetText),
            m.sourceLang,
            m.targetLang,
            m.scope,
            m.playbookKeys.join(','),
            this.escapeCSV(m.reason || '')
        ].join(','));

        return [headers.join(','), ...rows].join('\n');
    }

    /** Escape a CSV field value — wraps in quotes if needed, neutralizes formula injection. */
    private escapeCSV(value: string): string {
        // Neutralize CSV formula injection: prefix dangerous chars with a single quote
        const FORMULA_CHARS = /^[=+\-@\t\r]/;
        let safe = value;
        if (FORMULA_CHARS.test(safe)) {
            safe = `'${safe}`;
        }
        if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe !== value) {
            return `"${safe.replace(/"/g, '""')}"`;
        }
        return safe;
    }

    // ========================================
    // Utility Methods
    // ========================================

    /**
     * Get unique language pairs across all decisions.
     *
     * @returns Array of { sourceLang, targetLang } objects (deduplicated)
     */
    getLanguagePairs(): Array<{ sourceLang: string; targetLang: string }> {
        const pairs = new Map<string, { sourceLang: string; targetLang: string }>();
        for (const decision of this.recordsState()) {
            const key = `${decision.sourceLang}-${decision.targetLang}`;
            if (!pairs.has(key)) {
                pairs.set(key, { sourceLang: decision.sourceLang, targetLang: decision.targetLang });
            }
        }
        return Array.from(pairs.values());
    }

    /**
     * Build a user-friendly scope label for a decision.
     *
     * @param record — The record to label
     * @param playbooks — Available playbooks for name resolution
     * @returns Display string (e.g., 'All Playbooks', 'VOLTEX Marketing', '3 Playbooks')
     */
    getScopeDisplayLabel(record: TranslationRecord, playbooks: Array<{ playbookKey: string; name: string }>): string {
        if (record.scope === 'ALL') {
            return 'All Playbooks';
        }
        if (record.playbookKeys.length === 0) {
            return 'All Playbooks';
        }
        if (record.playbookKeys.length === 1) {
            const pb = playbooks.find(p => p.playbookKey === record.playbookKeys[0]);
            return pb?.name || record.playbookKeys[0];
        }
        return `${record.playbookKeys.length} Playbooks`;
    }
}
