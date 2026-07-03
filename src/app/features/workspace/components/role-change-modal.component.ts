import { Component, input, output, signal } from '@angular/core';
import { WorkspaceMember, MemberRole, ROLE_DISPLAY_NAMES } from '../workspace.models';

@Component({
    selector: 'app-role-change-modal',
    standalone: true,
    template: `
      <p class="modal-description">Change role for <strong>{{ member().name }}</strong></p>
      <div class="role-options">
        @for (role of changeableRoles; track role) {
          <button
            class="role-option"
            [class.selected]="newRole() === role"
            (click)="newRole.set(role)"
          >
            <span class="role-option-name">{{ getRoleDisplay(role) }}</span>
            <span class="role-option-desc">{{ getRoleDescription(role) }}</span>
          </button>
        }
      </div>
      <div class="modal-footer-inline">
        <button class="btn-secondary" (click)="cancel.emit()">Cancel</button>
        <button class="btn-primary" (click)="confirm.emit(newRole())" [disabled]="newRole() === member().role">
          Update Role
        </button>
      </div>
    `,
    styleUrl: './role-change-modal.component.css'
})
export class RoleChangeModalComponent {
    member = input.required<WorkspaceMember>();

    cancel = output<void>();
    confirm = output<MemberRole>();

    newRole = signal<MemberRole>('editor');

    changeableRoles: MemberRole[] = ['admin', 'editor', 'viewer'];

    getRoleDisplay(role: MemberRole): string {
        return ROLE_DISPLAY_NAMES[role];
    }

    getRoleDescription(role: MemberRole): string {
        switch (role) {
            case 'admin': return 'Can manage team members, playbooks, and workspace settings';
            case 'member': return 'Can translate and contribute to the workspace';
            default: return '';
        }
    }

    /** Called by parent when opening to sync current role */
    initWithMember(): void {
        this.newRole.set(this.member().role);
    }
}
