/**
 * ============================================================================
 * SHARED AUDIT MODELS
 * ============================================================================
 *
 * Shared audit-related interfaces used across features.
 * Extracted from features/audit to resolve circular dependencies.
 *
 * Note: RecordSnapshot is a lightweight version of TranslationRecord, containing
 * only the fields needed for audit event descriptions and diff display.
 * ============================================================================
 */

// ============================================================================
// Record Event Types
// ============================================================================

export type RecordEventType = 'CREATED' | 'UPDATED' | 'DISABLED' | 'SCOPE_CHANGED';

/**
 * Lightweight snapshot of a TranslationRecord for audit trail purposes.
 * Contains only the fields used by event description utilities.
 */
export interface RecordSnapshot {
    sourceText?: string;
    targetText?: string;
    reason?: string;
    scope?: string;
    playbookKeys?: string[];
    origin?: string;
    sourceLang?: string;
    targetLang?: string;
}

export interface RecordEvent {
    id: string;
    recordId: string;
    workspaceId: string;
    type: RecordEventType;
    actorUserId: string;
    actorName?: string;
    occurredAt: string;
    // Partial snapshots for audit trail
    before?: RecordSnapshot;
    after?: RecordSnapshot;
    // Link to translation if learned from correction
    translationId?: string;
    // Link to import batch if from bulk import
    batchId?: string;
    // Human-readable change description
    changeDescription?: string;
}

// ── Backwards Compatibility Aliases (deprecated — will be removed) ──

/** @deprecated Use RecordEventType instead */
export type DecisionEventType = RecordEventType;
/** @deprecated Use RecordSnapshot instead */
export type DecisionSnapshot = RecordSnapshot;
/** @deprecated Use RecordEvent instead */
export type DecisionEvent = RecordEvent;

// ============================================================================
// Playbook Diff Types
// ============================================================================

export interface PlaybookDiffItem {
    path: string;  // e.g., "tone.pillars[2].description"
    op: 'add' | 'remove' | 'replace';
    before?: unknown;
    after?: unknown;
    // Human-readable section name
    section?: string;
}
