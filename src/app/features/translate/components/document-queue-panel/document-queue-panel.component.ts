// ============================================================================
// DOCUMENT QUEUE PANEL COMPONENT — Batch document translation queue
// ============================================================================

import { Component, Input, Output, EventEmitter, ViewEncapsulation, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DocumentQueueService } from '../../document-queue.service';
import { DocumentQueueItem } from '../../document-queue.models';
import { ToastService } from '../../../../shared/toast/toast.service';
import { formatFileSize, getFileExtension } from '../../../../shared/utils/formatting.utils';
import { FileIconComponent } from '../../../../shared/components/file-icon/file-icon.component';

@Component({
  selector: 'app-document-queue-panel',
  standalone: true,
  imports: [CommonModule, FileIconComponent],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './document-queue-panel.component.html',
  styleUrl: './document-queue-panel.component.scss'
})

/**
 * DocumentQueuePanelComponent — Displays and manages a batch queue of uploaded documents.
 *
 * - Shows per-document progress (pending / processing / complete / error)
 * - Supports drag-and-drop and file-picker multi-file upload
 * - Delegates queue state management to DocumentQueueService
 */
export class DocumentQueuePanelComponent {
  /** Toast service for user feedback on queue actions. */
  private toastService = inject(ToastService);

  // ---- Inputs ----

  /** Injected queue service instance that owns document state. */
  @Input() queueService!: DocumentQueueService;

  /** Whether a file is currently being dragged over the drop zone. */
  @Input() isDraggingFile = false;

  // ---- Outputs ----

  /** Emits `true` on drag-enter and `false` on drag-leave for visual feedback. */
  @Output() dragStateChanged = new EventEmitter<boolean>();

  /** Emits when the user clicks the "add files" button to open the native file picker. */
  @Output() fileInputClicked = new EventEmitter<void>();

  // ---- Drag & Drop Handlers ----

  /** Prevents default browser handling and signals drag-over to the parent. */
  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragStateChanged.emit(true);
  }

  /** Signals drag-leave to the parent to remove the visual highlight. */
  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragStateChanged.emit(false);
  }

  /** Processes all dropped files and adds each to the queue. */
  async onFileDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    this.dragStateChanged.emit(false);

    const files = event.dataTransfer?.files;
    if (files) {
      for (let i = 0; i < files.length; i++) {
        const error = await this.queueService.addFileToQueue(files[i]);
        if (error) this.toastService.error(error);
      }
    }
  }

  /** Handles file selection from the native file-picker input. */
  async onFileSelect(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    if (input.files) {
      for (let i = 0; i < input.files.length; i++) {
        const error = await this.queueService.addFileToQueue(input.files[i]);
        if (error) this.toastService.error(error);
      }
      input.value = '';
    }
  }

  // ---- Queue Actions ----

  /**
   * Retries translation for a failed document.
   *
   * @param item — The queue item to retry
   */
  retryDocument(item: DocumentQueueItem): void {
    const error = this.queueService.retryDocument(item);
    if (error) {
      this.toastService.error(error);
    }
  }

  /**
   * Removes a document from the queue by its ID.
   *
   * @param item — The queue item to remove
   */
  removeDocument(item: DocumentQueueItem): void {
    this.queueService.removeFromQueue(item.id);
  }

  /**
   * Triggers a browser download for a completed document translation.
   *
   * @param item — The completed queue item to download
   */
  downloadDocument(item: DocumentQueueItem): void {
    this.queueService.downloadDocument(item);
  }

  /**
   * Submits a completed document translation for review.
   *
   * @param item — The completed queue item to submit
   */
  async submitForReview(item: DocumentQueueItem): Promise<void> {
    const message = await this.queueService.submitDocForReview(item);
    if (message.startsWith('Failed')) {
      this.toastService.error(message);
    } else {
      this.toastService.success(message);
    }
  }

  // ---- Utility Methods ----

  /** Wrapper for template - formats file size */
  formatFileSize(bytes: number): string {
    return formatFileSize(bytes);
  }

  /** Wrapper for template - extracts file extension */
  getFileExtension(filename: string): string {
    return getFileExtension(filename);
  }

  /**
   * Calculates the SVG stroke-dashoffset for a circular progress indicator.
   *
   * @param progress — Percentage complete (0-100)
   * @returns Dash-offset value for a circle with radius 10
   */
  getProgressDashoffset(progress: number): number {
    const circumference = 2 * Math.PI * 10;
    return circumference * (1 - progress / 100);
  }
}
