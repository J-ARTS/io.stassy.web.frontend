// ============================================================================
// Workflow Runtime Models — Pipeline execution state types
// ============================================================================
// D8: All interfaces and type guards documented for maintainability.
// These types represent the frontend's view of the workflow pipeline.
// Backend returns snake_case; the WorkflowRuntimeService maps to these camelCase shapes.

import { ReviewStageType, WorkflowColumn, ReviewStage, InsightCheckType } from '../playbooks/playbook.models';
import { Translation, TranslationApproval, WorkflowAuditEvent } from '../audit/audit.models';

// ── Workflow Runtime State ──────────────────────────────────────────────

/** Workflow lifecycle: running → completed/rejected/cancelled. */
export type WorkflowStatus = 'running' | 'completed' | 'rejected' | 'cancelled';

/** Per-stage lifecycle: pending → running → passed/failed/skipped. */
export type StageResultStatus = 'pending' | 'running' | 'passed' | 'failed' | 'skipped';

/**
 * A workflow instance tracks the execution of a translation through a pipeline.
 * Contains a snapshot of the pipeline config (columns/stages) and the current position.
 */
export interface WorkflowInstance {
    readonly id: string;
    readonly translationId: string;
    readonly workspaceId: string;
    readonly playbookKey: string;
    /** Snapshot of pipeline columns at workflow creation time (immutable during execution). */
    readonly pipelineConfig: readonly WorkflowColumn[];
    /** Zero-based index of the currently active column in the pipeline. */
    readonly currentColumnIndex: number;
    /** The working copy of the translated text — may be edited by reviewers during the pipeline. */
    readonly currentTargetText: string;
    readonly status: WorkflowStatus;
    readonly createdAt: string;
    readonly updatedAt: string;
    readonly completedAt?: string;
}

/**
 * Result of a single stage (review, insights, or gate) within a pipeline column.
 * The `result` field is polymorphic — use isInsightsResult()/isGateResult() type guards.
 */
export interface StageResult {
    readonly id: string;
    readonly workflowInstanceId: string;
    readonly stageId: string;
    readonly columnIndex: number;
    readonly stageType: ReviewStageType;
    readonly status: StageResultStatus;
    /** Stage-specific payload: InsightsStageResult | ReviewStageResult | GateStageResult. */
    readonly result: InsightsStageResult | ReviewStageResult | GateStageResult | Record<string, never>;
    readonly actorUserId?: string;
    readonly startedAt?: string;
    readonly completedAt?: string;
    /** User IDs who have already approved this stage (for multi-approval duplicate prevention). */
    readonly approverUserIds?: readonly string[];
    /** Display names of users who have already approved this stage. */
    readonly approverUserNames?: readonly string[];
}

// ── Stage-Specific Result Types ─────────────────────────────────────────

/**
 * Result payload from a STASSY Insights (LLM analysis) stage.
 * Contains per-dimension quality scores, detected issues, and optional
 * SQF 3-layer assessment detail (when a quality profile exists).
 */
export interface InsightsStageResult {
    readonly issues: readonly InsightIssue[];
    /** Weighted overall score (0–100). */
    readonly overallScore: number;
    /**
     * Per-dimension quality scores. Static keys (always present):
     * - `playbookAccuracy`, `grammar`, `contentFit`, `culturalFit`
     * Dynamic keys added per playbook quality profile (e.g. `legalPrecision`, `emotionalResonance`).
     */
    readonly checkScores?: Readonly<Record<string, number>>;
    readonly passedChecks: readonly string[];
    readonly failedChecks: readonly string[];
    readonly error?: string;

    // ── SQF 3-Layer Assessment (present when quality profile exists) ──

    /** Full SQF assessment result with layer detail. Null if SQF not used. */
    readonly assessment?: SqfAssessmentDetail | null;
    /** Whether insights were skipped (e.g. record-matched translation). */
    readonly skipped?: boolean;
    /** Whether the assessment is degraded (e.g. LLM timeout — Layer 1 only). */
    readonly degraded?: boolean;
}

/** SQF 3-layer assessment detail for UI drill-down. */
export interface SqfAssessmentDetail {
    readonly dimensionScores: Readonly<Record<string, number>>;
    readonly overallScore: number;
    readonly layers: {
        readonly deterministic: {
            readonly score: number;
            readonly checks: readonly DeterministicCheck[];
        };
        readonly errorDetection: {
            readonly score: number;
            readonly errors: readonly SqfDetectedError[];
        };
        readonly qualityRubric: {
            readonly score: number;
            readonly rubricScores: Readonly<Record<string, number>>;
        };
    };
    readonly passedChecks: readonly string[];
    readonly failedChecks: readonly string[];
    readonly explanation?: {
        readonly summary: string;
        readonly segments: readonly {
            readonly source: string;
            readonly translation: string;
            readonly backTranslation: string;
            readonly reasoning: string;
            readonly confidence: 'high' | 'medium' | 'low';
            readonly meaningShift: boolean;
            readonly sourceTag: string;
        }[];
    };
    readonly suggestions?: {
        readonly sentences: readonly { readonly original: string; readonly suggested: string; readonly reason: string; readonly dimension: string }[];
        readonly words: readonly { readonly original: string; readonly suggested: string; readonly context: string; readonly reason: string; readonly dimension: string }[];
    };
}

/** A single deterministic check result (Layer 1). */
export interface DeterministicCheck {
    readonly name: string;
    readonly passed: boolean;
    readonly details?: string;
    readonly severity: 'minor' | 'major' | 'critical';
}

/** An error detected by the LLM (Layer 2). */
export interface SqfDetectedError {
    readonly span?: string;
    readonly errorType: string;
    readonly severity: 'minor' | 'major' | 'critical';
    readonly dimension: string;
    readonly message: string;
    readonly suggestion?: string;
}

/** A single issue detected by the insights LLM analysis. */
export interface InsightIssue {
    readonly type: InsightCheckType | string;
    readonly severity: 'error' | 'warning' | 'info';
    readonly message: string;
    readonly suggestion?: string;
}

/** Result payload from a human Review stage (approval tracking). */
export interface ReviewStageResult {
    readonly approvalCount: number;
    readonly requiredApprovals: number;
    readonly learnAsRecord?: boolean;
    readonly acceptedSuggestions?: readonly AcceptedSuggestion[];
}

/** Result payload from a Gate (sign-off) stage. */
export interface GateStageResult {
    readonly approved: boolean;
    readonly signOffUserId: string;
    readonly signOffUserName?: string;
    readonly comment?: string;
}

// ── API Response Types ──────────────────────────────────────────────────

/** Full detail view of a translation including workflow state, approvals, and audit trail. */
export interface TranslationDetail {
    readonly translation: Translation;
    readonly workflowInstance: WorkflowInstance | null;
    readonly stageResults: readonly StageResult[];
    readonly approvals: readonly TranslationApproval[];
    readonly auditEvents: readonly WorkflowAuditEvent[];
}

/** A review queue item = Translation + optional workflow overlay (for pipeline translations). */
export interface ReviewQueueItem extends Translation {
    readonly workflowInstanceId?: string;
    readonly pipelineConfig?: readonly WorkflowColumn[];
    readonly currentColumnIndex?: number;
    readonly currentTargetText?: string;
    readonly workflowStatus?: WorkflowStatus;
    readonly stageResults?: readonly StageResult[];
    readonly risk?: SegmentRisk;
}

// ── Action Types ────────────────────────────────────────────────────────

/** A suggestion the user explicitly clicked "Apply" on during review. */
export interface AcceptedSuggestion {
    readonly original: string;
    readonly suggested: string;
    readonly reason: string;
    readonly dimension: string;
    readonly type: 'word' | 'sentence';
}

/** Payload for POST /:id/review — approve or reject at a review stage. */
export interface ReviewAction {
    readonly action: 'approve' | 'reject';
    readonly stageId: string;
    readonly finalTargetText?: string;
    readonly comment?: string;
    readonly rejectionReason?: string;
    readonly learnAsRecord?: boolean;
    readonly acceptedSuggestions?: readonly AcceptedSuggestion[];
}

/** Payload for POST /:id/gate — approve or reject at a gate stage. */
export interface GateAction {
    readonly action: 'approve' | 'reject';
    readonly stageId: string;
    readonly comment?: string;
    readonly rejectionReason?: string;
}

// ── Filter Types ────────────────────────────────────────────────────────

/** Query params for GET /translations (list endpoint). */
export interface TranslationListFilters {
    readonly status?: string;
    readonly playbookKey?: string;
    readonly sourceLang?: string;
    readonly targetLang?: string;
    readonly search?: string;
    readonly page?: number;
    readonly limit?: number;
}

// ── Paginated Result ────────────────────────────────────────────────────

/** Standard paginated response envelope used by list endpoints. */
export interface PaginatedResponse<T> {
    readonly data: readonly T[];
    readonly total: number;
    readonly page: number;
    readonly limit: number;
    readonly totalPages: number;
}

// ── Discovery Suggestions (surfaced in Insights panel) ──────────────────

/** A record suggestion surfaced inline in the Insights panel during review. */
export interface DiscoverySuggestion {
    readonly id: string;
    readonly sourceTerm: string;
    readonly targetTerm: string;
    readonly confidence: number | null;
    readonly reason: string | null;
    readonly origin: string;
    readonly contextHint: string | null;
}

// ── Predictive Routing ──────────────────────────────────────────────────

/** Risk assessment for a single translation segment (from predictive routing). */
export interface SegmentRisk {
    readonly translationId: string;
    readonly riskScore: number;
    readonly riskLevel: 'low' | 'medium' | 'high';
    readonly riskFactors: readonly string[];
    readonly primaryRiskDimension?: string;
}

// ── Type Guards ─────────────────────────────────────────────────────────

/** Narrow a stage result payload to InsightsStageResult (checks for `overallScore`). */
export function isInsightsResult(result: unknown): result is InsightsStageResult {
    return result != null && typeof result === 'object' && 'overallScore' in result;
}

/** Narrow a stage result payload to GateStageResult (checks for `signOffUserId`). */
export function isGateResult(result: unknown): result is GateStageResult {
    return result != null && typeof result === 'object' && 'signOffUserId' in result;
}
