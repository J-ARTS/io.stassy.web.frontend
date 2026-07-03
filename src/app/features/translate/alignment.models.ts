// ============================================================================
// ALIGNMENT MODELS — Types for word-level cross-lingual alignment
// ============================================================================

/** A single word/token in the alignment mapping. */
export interface AlignmentWord {
    /** The word/token text. */
    text: string;
    /** Position index in the original text (0-based). */
    pos: number;
    /** Alignment group ID — words with the same ID are aligned across languages. */
    id: number;
}

/** Word alignment arrays for source and target (used for UI rendering). */
export interface AlignmentResponse {
    source: AlignmentWord[];
    target: AlignmentWord[];
}

/** ColBERT confidence pair for a source-target word alignment. */
export interface AlignmentPair {
    sourceIdx: number;
    targetIdx: number;
    confidence: number;
}

/** Response from alignment endpoints (ColBERT + Band-IterMax). */
export interface AlignmentResult {
    /** Word arrays derived from pairs — used for frontend hover-highlighting. */
    alignment: AlignmentResponse;
    /** Raw ColBERT/Band-IterMax pairs with confidence scores. */
    pairs: AlignmentPair[];
}

/** Request body for alignment endpoints. */
export interface AlignmentRequest {
    sourceText: string;
    targetText: string;
    sourceLang: string;
    targetLang: string;
}

/** Request body for realignment after edit. */
export interface RealignRequest {
    sourceText: string;
    newTargetText: string;
    sourceLang: string;
    targetLang: string;
}
