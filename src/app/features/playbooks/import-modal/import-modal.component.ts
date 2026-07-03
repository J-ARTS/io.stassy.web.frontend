/**
 * ImportModalComponent -- Drag-and-drop file upload dialog for document-based playbook generation.
 *
 * Opens as a centered modal with blur backdrop (same aesthetic as SuggestionWizard).
 * The user drops a document (e.g., brand guidelines PDF) and the autogen orchestrator
 * extracts content and populates the playbook form automatically.
 *
 * Auto-close effect:
 * When the autogen pipeline completes (state transitions to 'success'), the modal
 * auto-closes after a 2-second delay so the user can see the success indicator.
 * `ApplicationRef.tick()` is called after the emit to ensure zoneless change
 * detection picks up the modal removal.
 *
 * File handling is fully delegated to PlaybookAutogenOrchestratorService.
 */
import { Component, output, inject, effect, ApplicationRef } from '@angular/core';
import { PlaybookAutogenOrchestratorService } from '../playbook-autogen-orchestrator.service';
import { PlaybookFormStateService } from '../playbook-form-state.service';

@Component({
    selector: 'app-import-modal',
    standalone: true,
    templateUrl: './import-modal.component.html',
    styleUrl: './import-modal.component.css',
})
export class ImportModalComponent {

    // ============================================================
    // Injected Services
    // ============================================================

    /** Autogen orchestrator handling file upload and content extraction */
    readonly autogen = inject(PlaybookAutogenOrchestratorService);

    /** Form state service providing the autogenState signal */
    readonly state = inject(PlaybookFormStateService);

    /** ApplicationRef for manual tick in zoneless mode after async emit */
    private readonly appRef = inject(ApplicationRef);

    // ============================================================
    // Outputs
    // ============================================================

    /** Emitted when the modal should close (backdrop click or auto-close on success) */
    readonly closed = output<void>();

    // ============================================================
    // Constructor -- Auto-Close Effect
    // ============================================================

    constructor() {
        /**
         * Auto-close effect: watches the autogen pipeline state signal.
         * When it transitions to 'success', waits 2 seconds (so the user sees
         * the success indicator), then emits `closed` and manually ticks
         * `ApplicationRef` to ensure the zoneless change detector removes the modal.
         */
        effect(() => {
            if (this.state.autogenState() === 'success') {
                setTimeout(() => {
                    this.closed.emit();
                    this.appRef.tick();
                }, 2000);
            }
        });
    }

    // ============================================================
    // Methods
    // ============================================================

    /** Close the modal when clicking the backdrop (not the dialog content area) */
    onBackdropClick(event: MouseEvent): void {
        if (event.target === event.currentTarget) {
            this.closed.emit();
        }
    }

    /** Return uppercase file extension for the preview badge. */
    fileExtension(filename: string): string {
        const match = filename.match(/\.([^.]+)$/);
        return match ? match[1].toUpperCase() : 'FILE';
    }

    /** Format file size with one decimal place, matching the document upload modal. */
    formatSize(bytes: number): string {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
}
