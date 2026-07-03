import { Component, input, output, signal } from '@angular/core';
import { Workspace } from '../workspace.models';

@Component({
    selector: 'app-delete-workspace-modal',
    standalone: true,
    template: `
      <div class="delete-warning-box">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
        </svg>
        <span>This will permanently delete:</span>
      </div>

      <ul class="delete-list">
        <li>{{ formatNumber(workspace().wordsUsedThisMonth) }} words of translation history</li>
        <li>All playbooks and their configurations</li>
        <li>All translation decisions</li>
        <li>{{ memberCount() }} team member associations</li>
      </ul>

      <p class="delete-notice">This action cannot be undone.</p>

      <div class="delete-confirm-input">
        <label class="delete-confirm-label">
          Type <strong>{{ workspace().name }}</strong> to confirm:
        </label>
        <input
          type="text"
          class="delete-input"
          [value]="confirmText()"
          (input)="confirmText.set(getInputValue($event))"
          placeholder="Type workspace name..."
        />
      </div>

      <div class="modal-footer-inline">
        <button class="btn-secondary" (click)="cancel.emit()">Cancel</button>
        <button
          class="btn-delete-forever"
          [disabled]="confirmText() !== workspace().name || isDeleting()"
          (click)="confirmDelete.emit()"
        >
          @if (isDeleting()) {
            <svg class="spinner" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 2v4m0 12v4m-7-7H2m20 0h-3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1m0-12.8l-2.1 2.1m-8.6 8.6l-2.1 2.1"/>
            </svg>
            Deleting...
          } @else {
            Delete Forever
          }
        </button>
      </div>
    `,
    styleUrl: './delete-workspace-modal.component.css'
})
export class DeleteWorkspaceModalComponent {
    workspace = input.required<Workspace>();
    memberCount = input.required<number>();
    isDeleting = input.required<boolean>();

    cancel = output<void>();
    confirmDelete = output<void>();

    confirmText = signal('');

    getInputValue(event: Event): string {
        return (event.target as HTMLInputElement).value;
    }

    formatNumber(num: number): string {
        return num.toLocaleString();
    }

    reset(): void {
        this.confirmText.set('');
    }
}
