import { Component, computed, input, output, signal } from '@angular/core';
import { WorkspaceMember, MemberRole, ROLE_DISPLAY_NAMES } from '../workspace.models';
import { getAvatarGradient } from '../../../shared/utils/formatting.utils';

@Component({
    selector: 'app-transfer-ownership-modal',
    standalone: true,
    template: `
      <p class="transfer-intro">
        Search for the new owner of <strong>"{{ workspaceName() }}"</strong>:
      </p>

      <div class="transfer-search-container">
        <svg class="transfer-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8"/>
          <path d="M21 21l-4.35-4.35"/>
        </svg>
        <input
          type="text"
          class="transfer-search-input"
          placeholder="Search by name or email..."
          [value]="searchQuery()"
          (input)="searchQuery.set(getInputValue($event))"
        />
      </div>

      @if (selectedMember()) {
        <div class="selected-transfer-member">
          <div class="member-avatar-sm" [style.background]="getGradient(selectedMember()!)">
            {{ selectedMember()!.initials }}
          </div>
          <div class="transfer-member-info">
            <span class="transfer-member-name">{{ selectedMember()!.name }}</span>
            <span class="transfer-member-email">{{ selectedMember()!.email }}</span>
          </div>
          <button class="clear-selection-btn" (click)="selectedMember.set(null)" aria-label="Clear selection">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>
      }

      @if (searchQuery() && !selectedMember()) {
        <div class="transfer-member-list">
          @for (member of filteredMembers(); track member.id) {
            <button class="transfer-member-option" (click)="selectedMember.set(member)">
              <div class="member-avatar-sm" [style.background]="getGradient(member)">
                {{ member.initials }}
              </div>
              <div class="transfer-member-info">
                <span class="transfer-member-name">{{ member.name }}</span>
                <span class="transfer-member-email">{{ member.email }}</span>
              </div>
              <span class="transfer-member-role">{{ getRoleDisplay(member.role) }}</span>
            </button>
          }
          @if (filteredMembers().length === 0) {
            <div class="no-results-message">No members found matching "{{ searchQuery() }}"</div>
          }
        </div>
      }

      @if (!searchQuery() && !selectedMember()) {
        <div class="transfer-hint">
          <p>Start typing to search from {{ transferableMembers().length }} eligible members.</p>
        </div>
      }

      <div class="transfer-warning">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
        </svg>
        <span>You will become a Member after transfer.</span>
      </div>

      <div class="modal-footer-inline">
        <button class="btn-secondary" (click)="cancel.emit()">Cancel</button>
        <button
          class="btn-danger-confirm"
          [disabled]="!selectedMember() || isTransferring()"
          (click)="confirmTransfer.emit(selectedMember()!)"
        >
          @if (isTransferring()) {
            <svg class="spinner" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 2v4m0 12v4m-7-7H2m20 0h-3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1m0-12.8l-2.1 2.1m-8.6 8.6l-2.1 2.1"/>
            </svg>
            Transferring...
          } @else {
            Transfer Ownership
          }
        </button>
      </div>
    `,
    styleUrl: './transfer-ownership-modal.component.css'
})
export class TransferOwnershipModalComponent {
    workspaceName = input.required<string>();
    transferableMembers = input.required<WorkspaceMember[]>();
    isTransferring = input.required<boolean>();

    cancel = output<void>();
    confirmTransfer = output<WorkspaceMember>();

    searchQuery = signal('');
    selectedMember = signal<WorkspaceMember | null>(null);

    filteredMembers = computed(() => {
        const query = this.searchQuery().toLowerCase().trim();
        if (!query) return [];
        return this.transferableMembers()
            .filter(m =>
                m.name.toLowerCase().includes(query) ||
                m.email.toLowerCase().includes(query)
            )
            .slice(0, 10);
    });

    getInputValue(event: Event): string {
        return (event.target as HTMLInputElement).value;
    }

    getGradient(member: WorkspaceMember): string {
        return getAvatarGradient(member.name);
    }

    getRoleDisplay(role: MemberRole): string {
        return ROLE_DISPLAY_NAMES[role];
    }

    reset(): void {
        this.searchQuery.set('');
        this.selectedMember.set(null);
    }
}
