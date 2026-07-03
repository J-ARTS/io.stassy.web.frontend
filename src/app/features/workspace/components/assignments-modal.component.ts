import { Component, computed, inject, input, output, signal } from '@angular/core';
import { WorkspaceMember, LanguagePair, AVAILABLE_LANGUAGES } from '../workspace.models';
import { WorkspaceService } from '../workspace.service';
import { PlaybookService } from '../../playbooks/playbook.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { getAvatarGradient } from '../../../shared/utils/formatting.utils';

@Component({
    selector: 'app-assignments-modal',
    standalone: true,
    template: `
      <div class="assignment-member-info">
        <div class="member-avatar lg" [style.background]="getGradient(member())">
          {{ member().initials }}
        </div>
        <div class="assignment-member-details">
          <div class="assignment-member-name">{{ member().name }}</div>
          <div class="assignment-member-email">{{ member().email }}</div>
        </div>
        @if (member().canReview) {
          <span class="reviewer-badge lg">Reviewer</span>
        }
      </div>

      <div class="assignment-section">
        <h3 class="assignment-section-title">Assigned Playbooks</h3>
        <p class="assignment-section-desc">Select which playbooks this reviewer is responsible for.</p>

        <div class="assigned-playbooks-list">
          @for (playbookKey of currentMember().reviewerPlaybooks; track playbookKey) {
            <div class="assigned-playbook-tag">
              <span class="playbook-tag-name">{{ getPlaybookName(playbookKey) }}</span>
              @if (isSystemPlaybook(playbookKey)) {
                <span class="system-badge">System</span>
              }
              <button class="remove-playbook-btn" (click)="togglePlaybookAssignment(playbookKey)" aria-label="Remove playbook assignment">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            </div>
          }
          @if (currentMember().reviewerPlaybooks.length === 0) {
            <p class="no-items-hint">No playbooks assigned yet.</p>
          }
        </div>

        <div class="playbook-dropdown-container">
          <button class="playbook-dropdown-trigger" (click)="togglePlaybookDropdown()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 5v14m-7-7h14"/>
            </svg>
            Add Playbook
            <svg class="chevron" [class.open]="showPlaybookDropdown()" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </button>

          @if (showPlaybookDropdown()) {
            <div class="playbook-dropdown">
              <div class="playbook-search">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="11" cy="11" r="8"/>
                  <path d="M21 21l-4.35-4.35"/>
                </svg>
                <input
                  type="text"
                  class="playbook-search-input"
                  placeholder="Search playbooks..."
                  [value]="playbookSearchQuery()"
                  (input)="playbookSearchQuery.set(getInputValue($event))"
                />
              </div>
              <div class="playbook-options">
                @for (playbook of filteredPlaybooks(); track playbook.playbookKey) {
                  <button
                    class="playbook-option"
                    [class.selected]="isPlaybookAssigned(playbook.playbookKey)"
                    (click)="togglePlaybookAssignment(playbook.playbookKey)"
                  >
                    <div class="playbook-option-info">
                      <span class="playbook-option-name">{{ playbook.name }}</span>
                      @if (playbook.isSystemDefault) {
                        <span class="system-badge sm">System</span>
                      }
                    </div>
                    @if (isPlaybookAssigned(playbook.playbookKey)) {
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M5 13l4 4L19 7"/>
                      </svg>
                    }
                  </button>
                }
                @if (filteredPlaybooks().length === 0) {
                  <div class="no-playbooks-found">
                    @if (playbookSearchQuery()) {
                      No playbooks matching "{{ playbookSearchQuery() }}"
                    } @else {
                      No playbooks available
                    }
                  </div>
                }
              </div>
            </div>
          }
        </div>
      </div>

      <div class="assignment-section">
        <h3 class="assignment-section-title">Assigned Language Pairs</h3>
        <p class="assignment-section-desc">Select which language combinations this reviewer handles.</p>

        <div class="language-pairs-list">
          @for (pair of currentMember().reviewerLanguagePairs; track pair.source + pair.target) {
            <div class="language-pair-tag">
              <span class="lang-pair-text">{{ formatLanguagePairFull(pair) }}</span>
              <button class="remove-pair-btn" (click)="removeLanguagePair(pair)" aria-label="Remove language pair">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            </div>
          }
          @if (currentMember().reviewerLanguagePairs.length === 0) {
            <p class="no-pairs-hint">No language pairs assigned yet.</p>
          }
        </div>

        <div class="add-language-pair">
          <select class="lang-select" [value]="newPairSource()" (change)="newPairSource.set(getInputValue($event))">
            <option value="">Source language...</option>
            @for (lang of availableLanguages; track lang.code) {
              <option [value]="lang.code">{{ lang.name }}</option>
            }
          </select>
          <span class="lang-arrow">→</span>
          <select class="lang-select" [value]="newPairTarget()" (change)="newPairTarget.set(getInputValue($event))">
            <option value="">Target language...</option>
            @for (lang of availableLanguages; track lang.code) {
              <option [value]="lang.code">{{ lang.name }}</option>
            }
          </select>
          <button
            class="btn-add-pair"
            [disabled]="!newPairSource() || !newPairTarget() || newPairSource() === newPairTarget()"
            (click)="addLanguagePair()"
          >
            Add
          </button>
        </div>
      </div>

      <div class="modal-footer-inline">
        <button class="btn-primary" (click)="done.emit()">Save Changes</button>
      </div>
    `,
    styleUrl: './assignments-modal.component.css'
})
export class AssignmentsModalComponent {
    private workspaceService = inject(WorkspaceService);
    private playbookService = inject(PlaybookService);
    private toastService = inject(ToastService);

    member = input.required<WorkspaceMember>();
    done = output<void>();

    // Internal state — memberId tracks which member we're editing;
    // currentMember reads the latest data from the service to stay in sync.
    private memberId = signal<string>('');
    currentMember = computed(() => {
        const id = this.memberId();
        return id ? (this.workspaceService.getMemberById(id) ?? this.member()) : this.member();
    });
    newPairSource = signal('');
    newPairTarget = signal('');
    showPlaybookDropdown = signal(false);
    playbookSearchQuery = signal('');

    availableLanguages = AVAILABLE_LANGUAGES;
    allPlaybooks = this.playbookService.playbooks;

    filteredPlaybooks = computed(() => {
        const query = this.playbookSearchQuery().toLowerCase().trim();
        const playbooks = this.allPlaybooks();
        if (!query) return playbooks;
        return playbooks.filter(p =>
            p.name.toLowerCase().includes(query) ||
            (p.headline && p.headline.toLowerCase().includes(query))
        );
    });

    /** Called by parent to initialize with the target member */
    init(member: WorkspaceMember): void {
        this.memberId.set(member.id);
        this.newPairSource.set('');
        this.newPairTarget.set('');
        this.showPlaybookDropdown.set(false);
        this.playbookSearchQuery.set('');
    }

    getGradient(member: WorkspaceMember): string {
        return getAvatarGradient(member.name);
    }

    getInputValue(event: Event): string {
        return (event.target as HTMLInputElement).value;
    }

    formatLanguagePairFull(pair: LanguagePair): string {
        const sourceName = AVAILABLE_LANGUAGES.find(l => l.code === pair.source)?.name ?? pair.source;
        const targetName = AVAILABLE_LANGUAGES.find(l => l.code === pair.target)?.name ?? pair.target;
        return `${sourceName} → ${targetName}`;
    }

    togglePlaybookDropdown(): void {
        this.showPlaybookDropdown.update(v => !v);
        if (this.showPlaybookDropdown()) {
            this.playbookSearchQuery.set('');
        }
    }

    isPlaybookAssigned(playbookKey: string): boolean {
        return this.currentMember().reviewerPlaybooks.includes(playbookKey);
    }

    getPlaybookName(playbookKey: string): string {
        const playbook = this.allPlaybooks().find(p => p.playbookKey === playbookKey);
        return playbook?.name ?? playbookKey;
    }

    isSystemPlaybook(playbookKey: string): boolean {
        const playbook = this.allPlaybooks().find(p => p.playbookKey === playbookKey);
        return playbook?.isSystemDefault ?? false;
    }

    togglePlaybookAssignment(playbookKey: string): void {
        const member = this.currentMember();
        if (!member) return;

        if (this.isPlaybookAssigned(playbookKey)) {
            this.workspaceService.removePlaybookAssignment(member.id, playbookKey);
        } else {
            this.workspaceService.addPlaybookAssignment(member.id, playbookKey);
        }
        // currentMember auto-updates via computed signal reading from service
    }

    addLanguagePair(): void {
        const member = this.currentMember();
        const source = this.newPairSource();
        const target = this.newPairTarget();

        if (!member || !source || !target || source === target) return;

        const exists = member.reviewerLanguagePairs.some(
            p => p.source === source && p.target === target
        );
        if (exists) {
            this.toastService.warning(`${source} → ${target} is already assigned`);
            return;
        }

        const pair: LanguagePair = { source, target };
        this.workspaceService.addLanguageAssignment(member.id, pair);

        this.newPairSource.set('');
        this.newPairTarget.set('');
        // currentMember auto-updates via computed signal reading from service
    }

    removeLanguagePair(pair: LanguagePair): void {
        const member = this.currentMember();
        if (!member) return;

        this.workspaceService.removeLanguageAssignment(member.id, pair);
        // currentMember auto-updates via computed signal reading from service
    }
}
