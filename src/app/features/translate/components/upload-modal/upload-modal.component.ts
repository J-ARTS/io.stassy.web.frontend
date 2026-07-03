// ============================================================================
// UPLOAD MODAL COMPONENT — Document upload, preview, and text extraction
// ============================================================================

import {
  Component,
  Input,
  Output,
  EventEmitter,
  inject,
  signal,
  ViewEncapsulation,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DocumentParserService } from '../../document-parser.service';
import { ToastService } from '../../../../shared/toast/toast.service';
import { formatFileSize, getFileExtension, truncateText } from '../../../../shared/utils/formatting.utils';
import { FileIconComponent } from '../../../../shared/components/file-icon/file-icon.component';

@Component({
  selector: 'app-upload-modal',
  standalone: true,
  imports: [CommonModule, FileIconComponent],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './upload-modal.component.html',
  styleUrl: './upload-modal.component.scss'
})

/**
 * UploadModalComponent — Modal dialog for uploading documents and extracting translatable text.
 *
 * - Manages the full upload lifecycle: upload -> processing -> preview -> confirm/error
 * - Validates file types via magic bytes (not just extension) using DocumentParserService
 * - Supports drag-and-drop and file-picker input
 */
export class UploadModalComponent {
  /** Handles file parsing and type validation. */
  private documentParserService = inject(DocumentParserService);

  /** Displays success/error toasts after upload actions. */
  private toastService = inject(ToastService);

  // ---- Inputs ----

  /** Whether the modal overlay is visible. */
  @Input() show = false;

  /** Maximum character count for extracted text (truncated if exceeded). */
  @Input() maxTextLength = 100000;

  // ---- Outputs ----

  /** Emits the extracted plain text when the user confirms the upload. */
  @Output() textLoaded = new EventEmitter<string>();

  /** Emits when the modal is closed (via cancel or post-confirm). */
  @Output() closed = new EventEmitter<void>();

  // ---- Internal State ----

  /** Current step in the upload wizard flow. */
  uploadStep = signal<'upload' | 'preview' | 'processing' | 'error'>('upload');

  /** Reference to the file the user selected or dropped. */
  uploadedFile = signal<File | null>(null);

  /** Plain text extracted from the uploaded file. */
  extractedText = signal<string>('');

  /** Human-readable error message when upload or parsing fails. */
  uploadError = signal<string | null>(null);

  /** Whether a file is currently being dragged over the drop zone. */
  isDraggingFile = signal(false);

  /** Resets state and emits the `closed` output. */
  close(): void {
    this.resetUpload();
    this.closed.emit();
  }

  /** Resets all upload state back to the initial step. */
  resetUpload(): void {
    this.uploadStep.set('upload');
    this.uploadedFile.set(null);
    this.extractedText.set('');
    this.uploadError.set(null);
    this.isDraggingFile.set(false);
  }

  /** Prevents default browser handling and activates the drag highlight. */
  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingFile.set(true);
  }

  /** Deactivates the drag highlight when the cursor leaves the drop zone. */
  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingFile.set(false);
  }

  /** Handles a file dropped onto the drop zone and begins processing. */
  onFileDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingFile.set(false);

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleFileSelection(files[0]);
    }
  }

  /** Handles file selection from the native file-picker input. */
  onFileSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleFileSelection(input.files[0]);
      input.value = '';
    }
  }

  /**
   * Validates the file, extracts text, and advances the upload step.
   *
   * @param file — The File object selected or dropped by the user
   */
  async handleFileSelection(file: File): Promise<void> {
    const isValid = await this.documentParserService.isValidFileType(file);
    if (!isValid) {
      this.uploadError.set('Please upload a valid .txt, .docx, .pdf, or .pptx file');
      this.uploadStep.set('error');
      return;
    }

    if (file.size > this.documentParserService.MAX_FILE_SIZE) {
      this.uploadError.set('File exceeds 5MB limit');
      this.uploadStep.set('error');
      return;
    }

    this.uploadedFile.set(file);
    this.uploadStep.set('processing');

    try {
      let text = await this.documentParserService.parseFile(file);

      if (text.length > this.maxTextLength) {
        text = text.substring(0, this.maxTextLength);
      }

      if (!text.trim()) {
        this.uploadError.set('File appears to be empty or contains no extractable text');
        this.uploadStep.set('error');
        return;
      }

      this.extractedText.set(text);
      this.uploadStep.set('preview');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not read file';
      this.uploadError.set(message);
      this.uploadStep.set('error');
    }
  }

  /** Emits the extracted text via `textLoaded` and closes the modal. */
  confirmUpload(): void {
    const text = this.extractedText();
    if (text) {
      this.textLoaded.emit(text);
      this.toastService.success('Document content loaded');
      this.close();
    }
  }

  /**
   * Returns a truncated preview of the extracted text (max 500 chars).
   *
   * @returns Truncated text string for preview display
   */
  getTextPreview(): string {
    return truncateText(this.extractedText(), 500);
  }

  /** Wrapper for template usage */
  getFileExtension(filename: string): string {
    return getFileExtension(filename);
  }

  /** Wrapper for template usage */
  formatFileSize(bytes: number): string {
    return formatFileSize(bytes);
  }
}
