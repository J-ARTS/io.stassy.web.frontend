// ============================================================================
// AUDIT LAYER DATA MODELS
// ============================================================================
// The audit layer provides append-only logging of all significant actions:
// translations, approvals, decision changes, playbook version snapshots,
// bulk imports, and workflow pipeline events. Every model here is immutable
// once written — no UPDATE or DELETE operations exist on audit records.

import { Playbook, ReviewStageType } from '../playbooks/playbook.models';
import { RecordScope } from '../records/record.models';
import { RecordEventType, RecordEvent, PlaybookDiffItem } from '../../shared/models';
// Backwards compat aliases
import type { DecisionEventType, DecisionEvent } from '../../shared/models';

// Re-export shared audit models for backwards compatibility
export type { RecordEventType, RecordSnapshot, RecordEvent, PlaybookDiffItem } from '../../shared/models';
export type { DecisionEventType, DecisionSnapshot, DecisionEvent } from '../../shared/models';

// ============================================================================
// Translation (Persisted)
// ============================================================================

/**
 * Translation status lifecycle:
 * - `pending`     — submitted, awaiting first review
 * - `in_pipeline` — inside a multi-stage workflow pipeline
 * - `approved`    — accepted by all required reviewers
 * - `rejected`    — rejected by a reviewer
 */
export type TranslationStatus = 'pending' | 'in_pipeline' | 'approved' | 'rejected';

/** A persisted translation record — created when a user submits text for review. */
export interface Translation {
    /** Unique identifier — server-assigned UUID. */
    id: string;
    /** Workspace this translation belongs to. */
    workspaceId: string;
    /** Playbook key used for this translation. */
    playbookKey: string;
    /** Playbook version string at time of translation (e.g., '2.1.0'). */
    playbookVersion: string;
    /** Source language ISO code (e.g., 'en', 'de'). */
    sourceLang: string;
    /** Target language ISO code. */
    targetLang: string;
    /** Original source text. */
    sourceText: string;
    /** Translated target text. */
    targetText: string;
    /** SHA-256 hash of sourceText for deduplication. */
    sourceHash: string;
    /** Current review status. */
    status: TranslationStatus;
    /** User ID of the translator who submitted this. */
    createdByUserId: string;
    /** Display name of the creator. */
    createdByName?: string;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** User ID of the reviewer who approved/rejected. */
    reviewerUserId?: string;
    /** Display name of the reviewer. */
    reviewerName?: string;
    /** ISO timestamp of the review action. */
    reviewedAt?: string;
    /** Reason provided when rejecting a translation. */
    rejectionReason?: string;
    /** How many unique reviewer approvals have been collected so far. */
    approvalCount?: number;
    /** How many approvals are required (copied from playbook.reviewConfig at creation time). */
    requiredApprovals?: number;
}

// ============================================================================
// Translation Approval (Append-only Audit Log)
// ============================================================================

/** An immutable approval record — one per reviewer per translation per stage. */
export interface TranslationApproval {
    /** Unique identifier — server-assigned UUID. */
    id: string;
    /** ID of the translation being approved. */
    translationId: string;
    /** Workspace scope. */
    workspaceId: string;
    /** Playbook key at time of approval. */
    playbookKey: string;
    /** Playbook version at time of approval. */
    playbookVersion: string;
    /** Source language at time of approval. */
    sourceLang: string;
    /** Target language at time of approval. */
    targetLang: string;
    /** Hash of source text at approval time (for integrity verification). */
    sourceHash: string;
    /** Hash of target text at approval time. */
    targetHash: string;
    /** User ID of the approver. */
    approvedByUserId: string;
    /** Display name of the approver. */
    approvedByName?: string;
    /** ISO timestamp of the approval action. */
    approvedAt: string;
    /** Snapshot of the final source text at approval time (for audit trail). */
    finalSourceText: string;
    /** Snapshot of the final target text at approval time. */
    finalTargetText: string;
    /** Stage ID this approval belongs to (from workflow pipeline). */
    stageId?: string;
    /** Stage type for quick filtering (review, insights, gate). */
    stageType?: ReviewStageType;
}

// ============================================================================
// Decision Event Helpers
// ============================================================================

/**
 * Generate a human-readable description of a record change event.
 *
 * @param event — The record event to describe
 * @returns A short description string (e.g., 'Updated source text, target text')
 */
export function generateRecordChangeDescription(event: RecordEvent): string {
    switch (event.type) {
        case 'CREATED':
            if (event.batchId) {
                return 'Imported from batch upload';
            }
            if (event.translationId) {
                return 'Learned from translation correction';
            }
            return 'Created manually';
        case 'UPDATED':
            const changes: string[] = [];
            if (event.before?.sourceText !== event.after?.sourceText) {
                changes.push('source text');
            }
            if (event.before?.targetText !== event.after?.targetText) {
                changes.push('target text');
            }
            if (event.before?.reason !== event.after?.reason) {
                changes.push('reason');
            }
            return changes.length > 0 ? `Updated ${changes.join(', ')}` : 'Updated';
        case 'DISABLED':
            return 'Disabled';
        case 'SCOPE_CHANGED':
            const oldScope = event.before?.scope || 'unknown';
            const newScope = event.after?.scope || 'unknown';
            return `Scope changed from ${oldScope} to ${newScope}`;
        default:
            return 'Unknown change';
    }
}

// ── Backwards Compatibility Aliases (deprecated — will be removed) ──

/** @deprecated Use RecordEventType instead */
export type MemoryEventType = RecordEventType;
/** @deprecated Use RecordEvent instead */
export type MemoryEvent = RecordEvent;
/** @deprecated Use generateRecordChangeDescription instead */
export const generateDecisionChangeDescription = generateRecordChangeDescription;
/** @deprecated Use generateRecordChangeDescription instead */
export const generateMemoryChangeDescription = generateRecordChangeDescription;

// ============================================================================
// Playbook Version (Append-only Snapshots)
// ============================================================================

/** An immutable snapshot of a playbook at a specific version — created on every save. */
export interface PlaybookVersion {
    /** Unique identifier — server-assigned UUID. */
    id: string;
    /** Internal playbook ID (database row reference). */
    playbookId: string;
    /** Playbook key (user-facing identifier, format: 'playbook-{uuid}'). */
    playbookKey: string;
    /** SemVer version string (e.g., '1.0.0', '1.1.0', '2.0.0'). */
    version: string;
    /** Full JSON snapshot of the playbook at this version. */
    contentJson: Playbook;
    /** User ID of the editor who created this version. */
    editedByUserId: string;
    /** Display name of the editor. */
    editedByName?: string;
    /** ISO timestamp when this version was created. */
    editedAt: string;
    /** User-entered change note describing what was modified. */
    changeSummary?: string;
    /** Computed JSON diff from the previous version (path-based changes). */
    diffJson: PlaybookDiffItem[];
    /** Auto-generated summary of which sections changed. */
    diffSummary?: string;
    /** User-defined label for this version (e.g., 'Launch Version', 'Pre-Rebrand'). */
    label?: string;
    /** If this version was created by restoring a previous version, the source version ID. */
    restoredFromVersionId?: string;
}

// ============================================================================
// Import Batch (Glossary/Decision Uploads)
// ============================================================================

/** A record of a bulk decision import operation (CSV, TMX, or XLSX upload). */
export interface ImportBatch {
    /** Unique identifier — server-assigned UUID. */
    id: string;
    /** Workspace this import belongs to. */
    workspaceId: string;
    /** Original file name as uploaded by the user. */
    fileName: string;
    /** File format that was parsed. */
    fileType: 'csv' | 'tmx' | 'xlsx';
    /** Total number of data rows in the uploaded file. */
    rowCount: number;
    /** Scope applied to all imported decisions. */
    appliedScope: RecordScope;
    /** Playbook keys for SELECTED/THIS scope. */
    playbookKeys?: string[];
    /** User ID of the person who initiated the import. */
    createdByUserId: string;
    /** Display name of the importer. */
    createdByName?: string;
    /** ISO timestamp of the import. */
    createdAt: string;
    /** Number of new decisions created from this import. */
    importedCount: number;
    /** Number of existing decisions updated by this import. */
    updatedCount: number;
    /** Number of rows skipped (duplicates or empty). */
    skippedCount: number;
    /** Number of rows that failed validation. */
    errorCount: number;
    /** Detailed per-row error information. */
    errors?: ImportError[];
}

/** A single row-level error from a bulk import. */
export interface ImportError {
    /** 1-based row number in the uploaded file. */
    row: number;
    /** Human-readable error message. */
    message: string;
    /** Source text from the failed row (for user identification). */
    sourceText?: string;
}

// ============================================================================
// Workflow Audit Events (Append-only)
// ============================================================================

/**
 * Event types for workflow pipeline actions.
 *
 * Each translation passing through a pipeline generates a sequence of these events
 * as it advances through stages (review → insights → gate → ...).
 */
export type WorkflowEventType =
    | 'STAGE_ENTERED'           // Translation advanced to this stage
    | 'REVIEW_SUBMITTED'        // Human reviewer submitted approval/rejection
    | 'INSIGHTS_RUN_STARTED'    // LLM insights analysis initiated
    | 'INSIGHTS_RUN_COMPLETED'  // LLM insights analysis finished (with results)
    | 'GATE_APPROVED'           // Gate sign-off approved
    | 'GATE_REJECTED'           // Gate sign-off rejected
    | 'STAGE_COMPLETED'          // All required conditions met, advancing
    | 'RECORD_LEARNED';         // Auto-created record from approved suggestion

/** A single audit event from the review workflow pipeline. */
export interface WorkflowAuditEvent {
    /** Unique identifier — server-assigned UUID. */
    id: string;
    /** Workspace scope. */
    workspaceId: string;
    /** Playbook key associated with this workflow. */
    playbookKey: string;
    /** Translation ID this event relates to. */
    translationId: string;
    /** Pipeline stage ID where the event occurred. */
    stageId: string;
    /** Stage type (review, insights, or gate). */
    stageType: ReviewStageType;
    /** What happened at this stage. */
    eventType: WorkflowEventType;
    /** User ID of the actor (reviewer, system, etc.). */
    actorUserId: string;
    /** Display name of the actor. */
    actorName?: string;
    /** ISO timestamp when the event occurred. */
    occurredAt: string;
    /** Structured details — content depends on eventType (scores, reasons, etc.). */
    details: Record<string, unknown>;
}

/** Human-readable labels for workflow event types (used in audit trail UI). */
export const WORKFLOW_EVENT_LABELS: Record<WorkflowEventType, string> = {
    STAGE_ENTERED: 'Entered Stage',
    REVIEW_SUBMITTED: 'Review Submitted',
    INSIGHTS_RUN_STARTED: 'Analysis Started',
    INSIGHTS_RUN_COMPLETED: 'Analysis Completed',
    GATE_APPROVED: 'Gate Approved',
    GATE_REJECTED: 'Gate Rejected',
    STAGE_COMPLETED: 'Stage Completed',
    RECORD_LEARNED: 'Record Learned',
};

/** Query filters for the workflow audit events tab. */
export interface WorkflowAuditQueryFilters {
    /** Filter by playbook key. */
    playbookKey?: string;
    /** Filter by translation ID. */
    translationId?: string;
    /** Filter by stage type (review, insights, gate). */
    stageType?: ReviewStageType;
    /** Filter by event type. */
    eventType?: WorkflowEventType;
    /** Filter by actor user ID. */
    actorUserId?: string;
    /** ISO date lower bound. */
    dateFrom?: string;
    /** ISO date upper bound. */
    dateTo?: string;
}

// ============================================================================
// Audit Query Types
// ============================================================================

/** Generic paginated result wrapper used by all audit tab queries. */
export interface PaginatedResult<T> {
    /** Page items (subset of total results). */
    items: T[];
    /** Total number of matching records across all pages. */
    total: number;
    /** Current page number (1-based). */
    page: number;
    /** Maximum items per page. */
    limit: number;
    /** Total number of pages. */
    totalPages: number;
}

/** Query filters for the approvals audit tab. */
export interface ApprovalQueryFilters {
    /** Filter by playbook key. */
    playbookKey?: string;
    /** Filter by source language code. */
    sourceLang?: string;
    /** Filter by target language code. */
    targetLang?: string;
    /** Filter by approver user ID. */
    approvedByUserId?: string;
    /** ISO date lower bound. */
    dateFrom?: string;
    /** ISO date upper bound. */
    dateTo?: string;
    /** Free-text search across source/target text. */
    searchQuery?: string;
}

/** Query filters for the decision events audit tab. */
export interface DecisionQueryFilters {
    /** Filter by specific decision ID. */
    decisionId?: string;
    /** Filter by event type (CREATED, UPDATED, DISABLED, SCOPE_CHANGED). */
    type?: DecisionEventType;
    /** Filter by actor user ID. */
    actorUserId?: string;
    /** ISO date lower bound. */
    dateFrom?: string;
    /** ISO date upper bound. */
    dateTo?: string;
    /** Free-text search across source/target text. */
    searchQuery?: string;
}

/** Query filters for the imports audit tab. */
export interface ImportQueryFilters {
    /** Filter by importer user ID. */
    createdByUserId?: string;
    /** ISO date lower bound. */
    dateFrom?: string;
    /** ISO date upper bound. */
    dateTo?: string;
    /** Free-text search across file names. */
    searchQuery?: string;
}

/** Query filters for the playbook changes audit tab. */
export interface PlaybookChangeQueryFilters {
    /** Filter by playbook key. */
    playbookKey?: string;
    /** Filter by editor user ID. */
    editedByUserId?: string;
    /** ISO date lower bound. */
    dateFrom?: string;
    /** ISO date upper bound. */
    dateTo?: string;
    /** Free-text search across change summaries. */
    searchQuery?: string;
}

// ============================================================================
// Display Helpers
// ============================================================================

/** Human-readable labels for decision event types (used in audit trail UI). */
export const DECISION_EVENT_LABELS: Record<DecisionEventType, string> = {
    CREATED: 'Created',
    UPDATED: 'Updated',
    DISABLED: 'Disabled',
    SCOPE_CHANGED: 'Scope Changed'
};

/** Inline SVG icons for decision event types (used in audit trail timeline). */
export const DECISION_EVENT_ICONS: Record<DecisionEventType, string> = {
    CREATED: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 4v16m8-8H4"/></svg>',
    UPDATED: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    DISABLED: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M4.93 4.93l14.14 14.14"/></svg>',
    SCOPE_CHANGED: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 12a9 9 0 11-6.219-8.56"/><path d="M21 3v6h-6"/></svg>'
};

// ── Backwards Compatibility Aliases (deprecated) ──

/** @deprecated Use DECISION_EVENT_LABELS instead */
export const MEMORY_EVENT_LABELS = DECISION_EVENT_LABELS;
/** @deprecated Use DECISION_EVENT_ICONS instead */
export const MEMORY_EVENT_ICONS = DECISION_EVENT_ICONS;

/** Human-readable labels for translation status values (used in badge/pill components). */
export const TRANSLATION_STATUS_LABELS: Record<TranslationStatus, string> = {
    pending: 'Pending Review',
    in_pipeline: 'In Pipeline',
    approved: 'Approved',
    rejected: 'Rejected'
};

/** CSS color values for translation status badges (uses design system CSS variables). */
export const TRANSLATION_STATUS_COLORS: Record<TranslationStatus, string> = {
    pending: 'var(--copper)',
    in_pipeline: 'var(--status-info, #3b82f6)',
    approved: 'var(--status-success)',
    rejected: 'var(--status-error)'
};
