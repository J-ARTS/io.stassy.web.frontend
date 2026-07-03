/**
 * Document Review Models
 * Types for the document translation review workflow with live overflow warnings.
 */

/** A single translatable segment from the document */
export interface DocSegment {
    nodeId: number;
    source: string;
    target: string;
    /** Container info for overflow detection */
    container?: {
        widthTwips: number;
        fontSizeHalfPt: number;
        fontFamily?: string;
        type: 'table-cell' | 'text-box' | 'shape' | 'header' | 'footer';
    };
    /** Current review status */
    status: 'pending' | 'approved' | 'edited';
}

/** Result from the check-overflow endpoint */
export interface OverflowCheckResult {
    fits: boolean;
    overflowChars: number;
    maxChars: number;
    currentChars: number;
    suggestion?: string;
    layoutImpact?: {
        type: 'font-reduction' | 'column-redistribution' | 'tcFitText';
        description: string;
    };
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

/** An overflow that the user needs to decide on */
export interface UnresolvedOverflow {
    nodeId: number;
    sourceText: string;
    currentTranslation: string;
    maxChars: number;
    currentChars: number;
    overflowChars: number;
    containerType: 'table-cell' | 'text-box' | 'shape' | 'header' | 'footer';
    options: {
        fontReduction?: { newSizeHalfPt: number; description: string };
        tcFitText?: boolean;
        acceptOverflow?: boolean;
    };
    /** LLM-generated shorter alternatives with validation */
    suggestions?: OverflowSuggestion[];
}

/** Warning about page-anchored graphic that may overlap */
export interface AnchorConflictWarning {
    anchorIndex: number;
    positionType: 'page' | 'margin';
    axis: 'vertical' | 'horizontal' | 'both';
    expectedExpansion: number;
    message: string;
}

/** User decision for an overflow */
export interface OverflowDecision {
    nodeId: number;
    action: 'font-reduce' | 'tcFitText' | 'accept' | 'use-suggestion';
    /** Index of chosen suggestion (when action = 'use-suggestion') */
    suggestionIndex?: number;
}

/** Document-level review state */
export interface DocReviewState {
    segments: DocSegment[];
    sourceLanguage: string;
    targetLanguage: string;
    documentName: string;
    /** Overall approval status */
    allApproved: boolean;
    /** Unresolved overflows from the translation pipeline */
    unresolvedOverflows?: UnresolvedOverflow[];
    /** Anchor conflict warnings */
    anchorConflictWarnings?: AnchorConflictWarning[];
}

/** Job status response from the backend */
export interface DocTranslationJobStatus {
    status: 'processing' | 'review' | 'complete' | 'error' | 'not_found';
    stage?: string;
    progress?: number;
    unresolvedOverflows?: UnresolvedOverflow[];
    anchorConflictWarnings?: AnchorConflictWarning[];
    stats?: Record<string, unknown>;
    error?: string;
}
