/**
 * Document Queue Models
 * Shared types for document translation queue management.
 */

export type DocumentStatus = 'pending' | 'processing' | 'complete' | 'error';

export interface DocumentQueueItem {
  id: string;
  name: string;
  size: number;
  status: DocumentStatus;
  progress: number;
  error?: string;
  wordCount?: number;
  /** The original file — kept for retry capability. */
  file?: File;
  /** Security: Retry attempt counter for rate limiting */
  retryCount?: number;
  /** Security: Timestamp of last retry for cooldown enforcement */
  lastRetryAt?: number;
}

/**
 * API Response for document translation
 *
 * ## For Backend Developers:
 * This is the expected response format from POST /api/documents/translate
 */
export interface DocumentTranslationResponse {
  /** Unique document ID for download/status checks */
  documentId: string;
  /** Original filename */
  originalName: string;
  /** Translated filename */
  translatedName: string;
  /** Word count of source document */
  wordCount: number;
  /** Translation status */
  status: DocumentStatus;
  /** Download URL for translated document */
  downloadUrl?: string;
  /** Error message if status is 'error' */
  error?: string;
}
