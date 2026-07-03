import { Component, input, output } from '@angular/core';
import { WorkspaceMember } from '../workspace.models';

@Component({
    selector: 'app-remove-member-modal',
    standalone: true,
    template: `
      <p class="modal-description">
        Are you sure you want to remove <strong>{{ member().name }}</strong> from this workspace?
      </p>
      <p class="modal-warning">They will lose access to all translations and playbooks.</p>
      <div class="modal-footer-inline">
        <button class="btn-secondary" (click)="cancel.emit()">Cancel</button>
        <button class="btn-danger" (click)="confirm.emit()">Remove Member</button>
      </div>
    `,
    styleUrl: './remove-member-modal.component.css'
})
export class RemoveMemberModalComponent {
    member = input.required<WorkspaceMember>();
    cancel = output<void>();
    confirm = output<void>();
}
