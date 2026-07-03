/**
 * ============================================================================
 * DOCUMENT QUEUE SERVICE - Batch Document Translation Management
 * ============================================================================
 *
 * This service manages the queue of documents for batch translation.
 * Users can upload multiple documents, and this service handles:
 * - Adding files to the queue
 * - Validating file types and sizes
 * - Tracking translation progress
 * - Handling errors and retries
 * - Downloading translated documents
 *
 * ## Document Lifecycle
 * Each document goes through these states:
 * ```
 * pending → processing → complete
 *                     ↘ error → (retry) → pending
 * ```
 *
 * ## Security Features
 * - File type validation using magic bytes (not just extension)
 * - File size limits (max 5MB)
 * - Rate limiting for retries (prevents DoS attacks)
 * - Max 3 retries per document
 * - 5 second cooldown between retries
 *
 * ## For Backend Developers
 * Currently uses mock data. To connect to real backend:
 * 1. Set USE_REAL_API = true
 * 2. Update API_ENDPOINTS to match your routes
 * 3. Implement actual HTTP calls in translateDocument()
 *
 * Expected backend endpoints:
 * - POST /api/documents/translate - Upload and translate
 * - GET /api/documents/{id}/download - Download result
 * - POST /api/documents/review - Submit for review
 */
import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { DocumentParserService } from './document-parser.service';
import { TranslateService } from './translate.service';
import { DocumentQueueItem, DocumentTranslationResponse } from './document-queue.models';
import { parseHttpError } from './translate.errors';

// ============================================================================
// API CONFIGURATION
// ============================================================================

/**
 * Backend API Endpoints for Document Translation
 *
 * ## For Backend Developers:
 * Update these URLs to match your backend routes.
 */
/** Default workspace ID — will be dynamic when multi-workspace is implemented. */
const DEFAULT_WORKSPACE_ID = 'ws-default';

const API_ENDPOINTS = {
    /** POST - Upload DOCX and receive translated DOCX back (multipart/form-data) */
    DOC_TRANSLATE: (wsId: string) => `/v1/workspaces/${wsId}/doc-translate`,
} as const;

// ============================================================================
// SERVICE DEFINITION
// ============================================================================

@Injectable({ providedIn: 'root' })
export class DocumentQueueService {

  // ===========================================================================
  // DEPENDENCY INJECTION
  // ===========================================================================

  /** HTTP client for API requests */
  private readonly http = inject(HttpClient);

  /** Service for parsing document contents */
  private readonly parserService = inject(DocumentParserService);

  /** Main translation service (for language selection) */
  private readonly translateService = inject(TranslateService);

  // ===========================================================================
  // CONFIGURATION
  // ===========================================================================

  /**
   * Stores the translated document blobs keyed by queue item ID.
   * Populated after successful translation, consumed on download.
   */
  private readonly translatedBlobs = new Map<string, Blob>();

  /**
   * Security: Maximum Retry Attempts
   *
   * Limits how many times a user can retry a failed document.
   * Prevents abuse of the retry system.
   */
  private readonly MAX_RETRIES = 3;

  /**
   * Security: Retry Cooldown
   *
   * Minimum time (ms) between retry attempts.
   * Prevents rapid-fire retry clicking.
   */
  private readonly RETRY_COOLDOWN_MS = 5000; // 5 seconds

  // ===========================================================================
  // STATE
  // ===========================================================================

  /**
   * Document Queue
   *
   * Array of all documents in the queue with their current status.
   * This is the "source of truth" for the queue.
   */
  readonly documentQueue = signal<DocumentQueueItem[]>([]);

  // ===========================================================================
  // COMPUTED VALUES - Derived from queue state
  // ===========================================================================

  /**
   * Can Translate Documents?
   *
   * True if:
   * - There are pending documents in the queue
   * - Languages are selected
   */
  readonly canTranslateDocuments = computed(() =>
    this.documentQueue().some(d => d.status === 'pending') &&
    this.translateService.sourceLanguage() !== null &&
    this.translateService.targetLanguage() !== null
  );

  /**
   * Is Currently Translating?
   *
   * True if any document is in 'processing' state.
   * Used to show loading indicators.
   */
  readonly isTranslatingDocuments = computed(() =>
    this.documentQueue().some(d => d.status === 'processing')
  );

  /**
   * Has Completed Documents?
   *
   * True if any document has finished translating.
   * Used to enable "Download All" button.
   */
  readonly hasCompletedDocuments = computed(() =>
    this.documentQueue().some(d => d.status === 'complete')
  );

  /**
   * Total Word Count
   *
   * Sum of word counts across all queued documents.
   * Used for pricing/estimation.
   */
  readonly totalDocumentWords = computed(() =>
    this.documentQueue().reduce((sum, d) => sum + (d.wordCount || 0), 0)
  );

  /**
   * Pending Documents
   *
   * Documents waiting to be translated.
   */
  readonly pendingDocuments = computed(() =>
    this.documentQueue().filter(d => d.status === 'pending')
  );

  /**
   * Completed Documents
   *
   * Documents that have been successfully translated.
   */
  readonly completedDocuments = computed(() =>
    this.documentQueue().filter(d => d.status === 'complete')
  );

  // ===========================================================================
  // QUEUE MANAGEMENT METHODS
  // ===========================================================================

  /**
   * Add File to Queue
   *
   * Validates the file, adds it to the queue, and starts translation.
   *
   * ## Validation Steps:
   * 1. Check file type using magic bytes (not just extension)
   * 2. Check file size (max 5MB)
   *
   * @param file - The file to add
   * @returns Error message if validation fails, null if successful
   *
   * ## Security Note:
   * We validate using magic bytes because file extensions can be faked.
   * A malicious user could rename "virus.exe" to "document.pdf".
   * Magic bytes are the first few bytes of a file that identify its true type.
   */
  async addFileToQueue(file: File): Promise<string | null> {
    // Step 1: Validate file type using magic bytes
    const isValid = await this.parserService.isValidFileType(file);
    if (!isValid) {
      return `Unsupported or invalid format: ${file.name}`;
    }

    // Step 2: Validate file size
    if (file.size > this.parserService.MAX_FILE_SIZE) {
      return `File too large: ${file.name} (max 5MB)`;
    }

    // Step 3: Create queue item
    const id = crypto.randomUUID();
    const item: DocumentQueueItem = {
      id,
      name: file.name,
      size: file.size,
      status: 'pending',
      progress: 0,
      file, // Keep the file reference for retry capability
    };

    // Step 4: Add to queue
    this.documentQueue.update(q => [...q, item]);

    // Step 5: Extract word count in background (non-blocking)
    this.extractWordCount(id, file);

    // Step 6: Auto-start translation (pass the file for upload)
    this.translateDocument(id, file);

    return null; // Success
  }

  /**
   * Remove Document from Queue
   *
   * Removes a single document from the queue.
   */
  removeFromQueue(docId: string): void {
    this.documentQueue.update(queue => queue.filter(d => d.id !== docId));
  }

  /**
   * Clear Entire Queue
   *
   * Removes all documents from the queue.
   */
  clearQueue(): void {
    this.documentQueue.set([]);
  }

  // ===========================================================================
  // TRANSLATION METHODS
  // ===========================================================================

  /**
   * Translate Single Document
   *
   * Processes one document through the translation pipeline.
   *
   * ## Current Implementation (Mock):
   * Simulates progress from 0-100% over 3 seconds.
   *
   * ## Future Implementation (Real API):
   * 1. Upload file to backend
   * 2. Poll for progress
   * 3. Download translated file when complete
   */
  async translateDocument(docId: string, file?: File): Promise<void> {
    // Resolve file: prefer explicit param, fall back to file stored in queue item
    const resolvedFile = file ?? this.documentQueue().find(d => d.id === docId)?.file;

    // Set status to "processing"
    this.documentQueue.update(q => q.map(d =>
      d.id === docId ? { ...d, status: 'processing' as const, progress: 0 } : d
    ));

    try {
      const source = this.translateService.sourceLanguage();
      const target = this.translateService.targetLanguage();

      if (!source || !target) {
        throw new Error('Source and target languages must be selected');
      }

      if (!resolvedFile) {
        throw new Error('File not available — please re-upload the document');
      }

      // Show indeterminate progress — the backend processes the whole document
      this.documentQueue.update(q => q.map(d =>
        d.id === docId ? { ...d, progress: 30 } : d
      ));

      // Build form data for the doc-translate endpoint
      const formData = new FormData();
      formData.append('file', resolvedFile);
      formData.append('sourceLanguage', source.code);
      formData.append('targetLanguage', target.code);

      // Get playbook key if a voice/playbook is selected
      const voice = this.translateService.selectedVoice();
      if (voice) {
        formData.append('playbookKey', voice.id);
      }

      const wsId = DEFAULT_WORKSPACE_ID;

      // POST to doc-translate endpoint — response is binary DOCX
      const blob = await firstValueFrom(
        this.http.post(API_ENDPOINTS.DOC_TRANSLATE(wsId), formData, {
          responseType: 'blob',
        })
      );

      // Store the translated blob for download
      this.translatedBlobs.set(docId, blob);

      // Set status to "complete"
      this.documentQueue.update(q => q.map(d =>
        d.id === docId ? { ...d, status: 'complete' as const, progress: 100 } : d
      ));

    } catch (error) {
      const apiError = parseHttpError(error);
      this.documentQueue.update(q => q.map(d =>
        d.id === docId ? { ...d, status: 'error' as const, error: apiError.message } : d
      ));
    }
  }

  /**
   * Translate All Pending Documents
   *
   * Processes all documents that are waiting for translation.
   * Documents are translated sequentially (one at a time).
   */
  async translateAllDocuments(): Promise<void> {
    const pendingDocs = this.pendingDocuments();

    for (const doc of pendingDocs) {
      await this.translateDocument(doc.id);
    }
  }

  // ===========================================================================
  // RETRY MECHANISM
  // ===========================================================================

  /**
   * Retry Failed Document
   *
   * Attempts to translate a failed document again.
   *
   * ## Security: Rate Limiting
   * To prevent abuse, we enforce:
   * - Maximum 3 retries per document
   * - 5 second cooldown between attempts
   *
   * @param doc - The document to retry
   * @returns Error message if rate-limited, null if retry started
   */
  retryDocument(doc: DocumentQueueItem): string | null {
    // Guard 1: Already processing
    if (doc.status === 'processing') {
      return 'Translation in progress';
    }

    // Guard 2: Max retries exceeded
    const retryCount = doc.retryCount || 0;
    if (retryCount >= this.MAX_RETRIES) {
      return `Maximum retries (${this.MAX_RETRIES}) reached`;
    }

    // Guard 3: Cooldown period
    const lastRetry = doc.lastRetryAt || 0;
    const timeSinceRetry = Date.now() - lastRetry;
    if (timeSinceRetry < this.RETRY_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((this.RETRY_COOLDOWN_MS - timeSinceRetry) / 1000);
      return `Please wait ${waitSeconds}s before retrying`;
    }

    // Update queue with retry metadata
    this.documentQueue.update(q => q.map(d =>
      d.id === doc.id ? {
        ...d,
        status: 'pending' as const,
        progress: 0,
        error: undefined,
        retryCount: retryCount + 1,
        lastRetryAt: Date.now()
      } : d
    ));

    // Start translation
    this.translateDocument(doc.id);

    return null; // Success
  }

  // ===========================================================================
  // DOWNLOAD METHODS
  // ===========================================================================

  /**
   * Download Translated Document
   *
   * Downloads the translated version of a document.
   *
   * ## Current Implementation (Mock):
   * Creates a blob with placeholder text.
   *
   * ## Future Implementation (Real API):
   * Fetch file from: GET /api/documents/{id}/download
   */
  downloadDocument(doc: DocumentQueueItem): void {
    const blob = this.translatedBlobs.get(doc.id);
    if (!blob) {
      console.error('No translated document available for download:', doc.id);
      return;
    }

    // Build filename: original_name_targetLang.docx
    const target = this.translateService.targetLanguage();
    const baseName = doc.name.replace(/\.docx$/i, '');
    const suffix = target ? `_${target.code}` : '_translated';
    const fileName = `${baseName}${suffix}.docx`;

    // Trigger browser download
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  // ===========================================================================
  // REVIEW SUBMISSION
  // ===========================================================================

  /**
   * Submit Single Document for Review
   *
   * Full flow: upload original file → trigger Phase A translation (async) →
   * poll until translated → send to review.
   *
   * The queue item status is updated to 'processing' during Phase A so the
   * panel can show a spinner. On success the item returns to 'complete'.
   */
  async submitDocForReview(doc: DocumentQueueItem): Promise<string> {
    if (!doc.file) {
      return 'Original file not available — please re-upload the document';
    }

    const source = this.translateService.sourceLanguage();
    const target = this.translateService.targetLanguage();
    if (!source || !target) {
      return 'Source and target languages must be selected';
    }

    const voice = this.translateService.selectedVoice();
    const wsId = DEFAULT_WORKSPACE_ID;

    // Show processing state while Phase A runs
    this.documentQueue.update(q => q.map(d =>
      d.id === doc.id ? { ...d, status: 'processing' as const, progress: 10 } : d
    ));

    try {
      // Step 1: Upload to Documents pipeline (creates DB record in 'uploaded' state)
      const formData = new FormData();
      formData.append('file', doc.file);
      formData.append('sourceLanguage', source.code);
      formData.append('targetLanguage', target.code);
      if (voice) formData.append('playbookKey', voice.id);

      const uploadResp = await firstValueFrom(
        this.http.post<{ data: { id: string } }>(
          `/v1/workspaces/${wsId}/documents`,
          formData,
        ),
      );
      const backendDocId = uploadResp.data.id;

      this.documentQueue.update(q => q.map(d =>
        d.id === doc.id ? { ...d, progress: 25 } : d
      ));

      // Step 2: Trigger Phase A (fire-and-forget on backend, returns 202)
      await firstValueFrom(
        this.http.post(`/v1/workspaces/${wsId}/documents/${backendDocId}/translate`, {}),
      );

      this.documentQueue.update(q => q.map(d =>
        d.id === doc.id ? { ...d, progress: 40 } : d
      ));

      // Step 3: Poll until status = 'translated' (or 'error') — max 5 minutes
      const POLL_INTERVAL_MS = 3_000;
      const MAX_POLLS = 100; // 100 × 3s = 5 min
      let polls = 0;
      while (polls < MAX_POLLS) {
        await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
        polls++;

        const statusResp = await firstValueFrom(
          this.http.get<{ data: { status: string; progress?: number } }>(
            `/v1/workspaces/${wsId}/documents/${backendDocId}`,
          ),
        );
        const docStatus = statusResp.data.status;

        // Update progress from backend if available, otherwise increment slowly.
        // Cap at 99 to leave 100 exclusively for confirmed success.
        const progressVal = statusResp.data.progress
          ? Math.min(40 + statusResp.data.progress * 0.5, 99)
          : Math.min(40 + polls * 0.5, 99);
        this.documentQueue.update(q => q.map(d =>
          d.id === doc.id ? { ...d, progress: progressVal } : d
        ));

        if (docStatus === 'translated') break;
        if (docStatus === 'error') {
          throw new Error('Translation failed during processing');
        }
      }

      if (polls >= MAX_POLLS) {
        throw new Error('Translation timed out — please try again');
      }

      this.documentQueue.update(q => q.map(d =>
        d.id === doc.id ? { ...d, progress: 95 } : d
      ));

      // Step 4: Send to review
      await firstValueFrom(
        this.http.post(`/v1/workspaces/${wsId}/documents/${backendDocId}/review`, {}),
      );

      // Restore to complete (review submitted — download of original result still works)
      this.documentQueue.update(q => q.map(d =>
        d.id === doc.id ? { ...d, status: 'complete' as const, progress: 100 } : d
      ));

      return `"${doc.name}" submitted for review`;
    } catch (err) {
      const message = (err as { error?: { message?: string } })?.error?.message
        || (err as Error)?.message
        || 'Submission failed';
      this.documentQueue.update(q => q.map(d =>
        d.id === doc.id ? { ...d, status: 'complete' as const, progress: 100 } : d
      ));
      return `Failed: ${message}`;
    }
  }

  /**
   * Submit All Completed Documents for Review
   *
   * Sends all completed documents to the review workflow.
   */
  async submitAllForReview(): Promise<string> {
    const completed = this.completedDocuments();
    if (completed.length === 0) return 'No completed documents to submit';

    let successCount = 0;
    for (const doc of completed) {
      const result = await this.submitDocForReview(doc);
      if (!result.startsWith('Failed')) successCount++;
    }
    return `${successCount}/${completed.length} document(s) submitted for review`;
  }

  // ===========================================================================
  // UTILITY METHODS
  // ===========================================================================

  /**
   * Extract Word Count from File
   *
   * Parses the file content and counts words.
   * Runs asynchronously and updates the queue when done.
   *
   * This is done separately from validation because:
   * - Word counting takes longer
   * - We don't want to block the UI
   * - It's okay if it fails (we just won't show word count)
   */
  private async extractWordCount(docId: string, file: File): Promise<void> {
    try {
      // Parse file to extract text
      const text = await this.parserService.parseFile(file);

      // Count words
      const wordCount = this.parserService.extractWordCount(text);

      // Update queue item with word count
      this.documentQueue.update(q => q.map(d =>
        d.id === docId ? { ...d, wordCount } : d
      ));
    } catch {
      // Silently ignore word count extraction errors
      // The translation can still proceed without knowing word count
    }
  }
}
