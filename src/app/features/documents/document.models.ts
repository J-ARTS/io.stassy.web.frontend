// ============================================================================
// DOCUMENT MODELS — TypeScript interfaces for document translation
// ============================================================================

/** Document status lifecycle */
export type DocumentStatus = 'uploaded' | 'translating' | 'translated' | 'in_review' | 'approved' | 'archived';

/** Backend stores the original file extension as the document format. */
export type DocumentFormat = string;

/** Document metadata from the backend */
export interface Document {
    id: string;
    workspaceId: string;
    originalFilename: string;
    format: DocumentFormat;
    status: DocumentStatus;
    sourceLanguage: string;
    targetLanguage: string;
    playbookKey: string | null;
    fileSizeBytes: number;
    totalSegments: number;
    translatedSegments: number;
    sqfScore: number | null;
    uploadedByUserId: string;
    uploadedByName: string | null;
    reviewerUserId: string | null;
    reviewerName: string | null;
    approvedAt: string | null;
    recordsSyncedCount: number;
    createdAt: string;
    updatedAt: string;
    /** Unresolved overflows (only when status = translated/in_review) */
    unresolvedOverflows?: UnresolvedOverflow[];
    /** Anchor conflict warnings */
    anchorConflictWarnings?: AnchorConflictWarning[];
}

/** A single translatable segment from the document */
export interface DocumentSegment {
    id: string;
    documentId: string;
    nodeId: number;
    sourceText: string;
    targetText: string;
    originalTargetText: string;
    xmlFile: string;
    containerJson: string | null;
    fontFamily: string | null;
    headingLevel: number | null;
    sqfScore: number | null;
    status: 'pending' | 'edited' | 'approved';
    editedByUserId: string | null;
    editedAt: string | null;
}

/** Validation result for a single overflow suggestion */
export interface SuggestionValidation {
    playbookCompliant: boolean;
    playbookNote?: string;
    recordsPreserved: boolean;
    brokenRecords: string[];
    consistent: boolean;
    consistencyNote?: string;
}

/** An LLM-generated shorter alternative for an overflow */
export interface OverflowSuggestion {
    text: string;
    charCount: number;
    fits: boolean;
    qualityScore: number;
    recommended: boolean;
    validation: SuggestionValidation;
}

/** Overflow that needs user decision */
export interface UnresolvedOverflow {
    nodeId: number;
    sourceText: string;
    currentTranslation: string;
    maxChars: number;
    currentChars: number;
    overflowChars: number;
    containerType: string;
    options: {
        fontReduction?: { newSizeHalfPt: number; description: string };
        tcFitText?: boolean;
        acceptOverflow?: boolean;
    };
    /** LLM-generated shorter alternatives with validation */
    suggestions?: OverflowSuggestion[];
}

/** Anchor conflict warning */
export interface AnchorConflictWarning {
    anchorIndex: number;
    positionType: 'page' | 'margin';
    axis: 'vertical' | 'horizontal' | 'both';
    expectedExpansion: number;
    message: string;
}

/** Audit event */
export interface DocumentAuditEvent {
    id: string;
    documentId: string;
    eventType: string;
    actorUserId: string;
    actorName: string | null;
    occurredAt: string;
    detailsJson: string;
}

/** Overflow decision */
export interface OverflowDecision {
    nodeId: number;
    action: 'font-reduce' | 'tcFitText' | 'accept' | 'use-suggestion';
    /** Index of chosen suggestion (when action = 'use-suggestion') */
    suggestionIndex?: number;
}

/** Status badge configuration */
export const STATUS_CONFIG: Record<DocumentStatus, { label: string; color: string; bgColor: string }> = {
    uploaded: { label: 'Uploaded', color: '#6b7280', bgColor: '#f3f4f6' },
    translating: { label: 'Translating...', color: '#d97706', bgColor: '#fef3c7' },
    translated: { label: 'Translated', color: '#2563eb', bgColor: '#dbeafe' },
    in_review: { label: 'In Review', color: '#7c3aed', bgColor: '#ede9fe' },
    approved: { label: 'Approved', color: '#059669', bgColor: '#d1fae5' },
    archived: { label: 'Archived', color: '#9ca3af', bgColor: '#f9fafb' },
};
