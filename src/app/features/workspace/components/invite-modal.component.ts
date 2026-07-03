import { Component, computed, ElementRef, input, output, signal, ViewChild, TemplateRef } from '@angular/core';
import { InvitableRole, AVAILABLE_LANGUAGES } from '../workspace.models';
import { isValidEmail } from '../../../shared/utils/formatting.utils';

@Component({
    selector: 'app-invite-modal',
    standalone: true,
    template: `
      <ng-template #headerStepsTpl>
        @if (inviteAsReviewer()) {
          <div class="header-steps">
            <button class="hstep" [class.active]="inviteStep() === 1" [class.done]="inviteStep() === 2" (click)="inviteStep.set(1)">
              <span class="hstep-num">1</span>
            </button>
            <span class="hstep-line" [class.active]="inviteStep() === 2"></span>
            <button class="hstep" [class.active]="inviteStep() === 2" [class.locked]="!canProceedToStep2()" (click)="tryGoToStep2()">
              <span class="hstep-num">2</span>
            </button>
          </div>
        }
      </ng-template>

      <div class="invite-modal-content" (click)="onInviteModalClick($event)">

        <!-- Mode Toggle: Single vs CSV (hidden when in single mode step 2) -->
        @if (inviteMode() === 'csv' || inviteStep() === 1) {
          <div class="invite-mode-toggle">
            <button
              class="mode-tab"
              [class.active]="inviteMode() === 'single'"
              (click)="inviteMode.set('single')"
            >
              Direct Invite
            </button>
            <button
              class="mode-tab"
              [class.active]="inviteMode() === 'csv'"
              (click)="inviteMode.set('csv')"
            >
              CSV Upload
            </button>
          </div>
        }

        <!-- SINGLE MODE -->
        @if (inviteMode() === 'single') {

        <!-- STEP 1: Basic Info + Role -->
        @if (inviteStep() === 1) {
          <div class="invite-step-content" (keydown.enter)="onInviteStep1Enter($event)">
            <!-- No-email notice — persistent at top -->
            <div class="invite-notice">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>
              </svg>
              <span>Email delivery is not yet available. Please share the workspace link with invited members directly.</span>
            </div>
            <div class="invite-two-column">
              <!-- Left Column: Email + Reviewer Checkbox -->
              <div class="invite-column">
                <label class="form-label-upper">Email Addresses</label>
                <div class="email-chips-input" (click)="focusEmailInput($event)">
                  @for (email of inviteEmails(); track email) {
                    <span class="email-chip">
                      {{ email }}
                      <button type="button" class="chip-remove" (click)="removeInviteEmail(email); $event.stopPropagation()" [attr.aria-label]="'Remove ' + email">×</button>
                    </span>
                  }
                  <input
                    #emailInput
                    type="email"
                    class="email-input-inline"
                    [placeholder]="inviteEmails().length ? '' : 'colleague@company.com'"
                    [value]="inviteEmailInput()"
                    (input)="inviteEmailInput.set(getInputValue($event))"
                    (keydown)="onEmailKeydown($event)"
                    (blur)="commitEmailInput()"
                    (paste)="onEmailPaste($event)"
                  />
                </div>
                @if (inviteEmails().length > 1) {
                  <span class="email-count-hint">{{ inviteEmails().length }} people will be invited</span>
                }

                <!-- Reviewer Checkbox (below email) -->
                <label class="reviewer-toggle-compact">
                  <div class="toggle-checkbox-sm" [class.checked]="inviteAsReviewer()">
                    <input
                      type="checkbox"
                      [checked]="inviteAsReviewer()"
                      (change)="inviteAsReviewer.set(getCheckboxChecked($event))"
                    />
                    <svg class="toggle-check" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  </div>
                  <span class="toggle-text">Assign as Reviewer</span>
                </label>
              </div>

              <!-- Right Column: Role -->
              <div class="invite-column">
                <label class="form-label-upper">Workspace Role</label>
                <div class="role-cards-vertical">
                  <button
                    type="button"
                    class="role-card-v"
                    [class.selected]="inviteRole() === 'editor'"
                    (click)="inviteRole.set('editor')"
                  >
                    <div class="role-card-radio">
                      <div class="radio-dot"></div>
                    </div>
                    <div class="role-card-content">
                      <span class="role-card-name">Editor</span>
                      <span class="role-card-desc">Work on playbooks</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    class="role-card-v"
                    [class.selected]="inviteRole() === 'admin'"
                    (click)="inviteRole.set('admin')"
                  >
                    <div class="role-card-radio">
                      <div class="radio-dot"></div>
                    </div>
                    <div class="role-card-content">
                      <span class="role-card-name">Admin</span>
                      <span class="role-card-desc">Full management</span>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Step 1 Footer -->
          <div class="invite-modal-footer">
            <button class="btn-secondary" (click)="close.emit()">Cancel</button>
            @if (inviteAsReviewer()) {
              <button class="btn-primary" (click)="inviteNextStep()" [disabled]="!canProceedToStep2()">
                Next
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M5 12h14M12 5l7 7-7 7"/>
                </svg>
              </button>
            } @else {
              <button class="btn-primary" (click)="onSendInvite()" [disabled]="!canProceedToStep2()">
                {{ inviteEmails().length <= 1 ? 'Send Invitation' : 'Send ' + inviteEmails().length + ' Invitations' }}
              </button>
            }
          </div>
        }

        <!-- STEP 2: Reviewer Scope -->
        @if (inviteStep() === 2) {
          <div class="invite-step-content">
            <div class="invite-two-column invite-assignments">

              <!-- Left: Select Playbooks -->
              <div class="invite-column assignment-col">
                <label class="form-label-upper">Select Playbooks</label>

                <div class="playbook-search compact-search">
                  <svg class="search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="11" cy="11" r="8"/>
                    <path d="M21 21l-4.35-4.35"/>
                  </svg>
                  <input
                    type="text"
                    class="playbook-search-input"
                    placeholder="Search..."
                    [value]="invitePlaybookSearchQuery()"
                    (input)="invitePlaybookSearchQuery.set(getInputValue($event))"
                  />
                </div>

                <div class="playbook-list compact-list">
                  <div class="playbook-list-items scrollable">
                    @for (playbook of inviteFilteredPlaybooks(); track playbook.playbookKey) {
                      <div
                        class="pb-item"
                        [class.selected]="inviteSelectedPlaybooks().includes(playbook.playbookKey)"
                        (click)="toggleInvitePlaybook(playbook.playbookKey)"
                      >
                        <div class="pb-check">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                            <polyline points="20 6 9 17 4 12"/>
                          </svg>
                        </div>
                        <span class="pb-name">{{ playbook.name }}</span>
                      </div>
                    } @empty {
                      <div class="pb-empty">
                        {{ invitePlaybookSearchQuery() ? 'No matches' : 'No playbooks yet' }}
                      </div>
                    }
                  </div>
                </div>

                <span class="col-count">{{ inviteSelectedPlaybooks().length }} selected</span>
              </div>

              <!-- Right: Language Pairs -->
              <div class="invite-column assignment-col">
                <label class="form-label-upper">Add Language Pairs</label>

                <!-- Source / Target row -->
                <div class="lang-pair-row">
                  <div class="lang-dropdown-container lang-dd-flex">
                    <button
                      class="lang-pill"
                      [class.active]="showInviteSourceDropdown()"
                      (click)="toggleInviteSourceDropdown($event)"
                    >
                      @if (inviteNewPairSource()) {
                        <span class="lang-code">{{ inviteNewPairSource().toUpperCase() }}</span>
                        <span class="lang-name">{{ getLanguageNameShort(inviteNewPairSource()) }}</span>
                      } @else {
                        <span class="lang-placeholder">Source</span>
                      }
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M6 9l6 6 6-6"/>
                      </svg>
                    </button>
                    @if (showInviteSourceDropdown()) {
                      <div class="lang-dropdown">
                        <div class="lang-dropdown-search">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="11" cy="11" r="8"/>
                            <path d="M21 21l-4.35-4.35"/>
                          </svg>
                          <input
                            type="text"
                            placeholder="Search..."
                            [value]="inviteSourceSearchQuery()"
                            (input)="inviteSourceSearchQuery.set(getInputValue($event))"
                            (click)="$event.stopPropagation()"
                          />
                        </div>
                        <div class="lang-dropdown-items">
                          @for (lang of filteredInviteSourceLanguages(); track lang.code; let i = $index) {
                            <button
                              class="lang-dropdown-item"
                              [class.active]="inviteNewPairSource() === lang.code"
                              (click)="selectInviteSourceLanguage(lang.code, $event)"
                            >
                              <span class="item-code">{{ lang.code.toUpperCase() }}</span>
                              <span class="item-name">{{ lang.name }}</span>
                            </button>
                          } @empty {
                            <div class="lang-dropdown-empty">No languages found</div>
                          }
                        </div>
                      </div>
                    }
                  </div>

                  <span class="pair-arrow">\u2192</span>

                  <div class="lang-dropdown-container lang-dd-flex">
                    <button
                      class="lang-pill lang-pill-target"
                      [class.active]="showInviteTargetDropdown()"
                      [class.has-selection]="inviteSelectedTargets().length > 0"
                      (click)="toggleInviteTargetDropdown($event)"
                    >
                      @if (inviteSelectedTargets().length > 0) {
                        <span class="lang-count">{{ inviteSelectedTargets().length }} selected</span>
                      } @else {
                        <span class="lang-placeholder">Target(s)</span>
                      }
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M6 9l6 6 6-6"/>
                      </svg>
                    </button>
                    @if (showInviteTargetDropdown()) {
                      <div class="lang-dropdown lang-dropdown-multi">
                        <div class="lang-dropdown-search">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="11" cy="11" r="8"/>
                            <path d="M21 21l-4.35-4.35"/>
                          </svg>
                          <input
                            type="text"
                            placeholder="Search..."
                            [value]="inviteTargetSearchQuery()"
                            (input)="inviteTargetSearchQuery.set(getInputValue($event))"
                            (click)="$event.stopPropagation()"
                          />
                        </div>
                        <div class="lang-dropdown-items">
                          @for (lang of filteredInviteTargetLanguages(); track lang.code) {
                            <button
                              class="lang-dropdown-item lang-multi-item"
                              [class.selected]="inviteSelectedTargets().includes(lang.code)"
                              (click)="toggleInviteTargetLanguage(lang.code, $event)"
                            >
                              <span class="multi-check">
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                                  <polyline points="20 6 9 17 4 12"/>
                                </svg>
                              </span>
                              <span class="item-code">{{ lang.code.toUpperCase() }}</span>
                              <span class="item-name">{{ lang.name }}</span>
                            </button>
                          } @empty {
                            <div class="lang-dropdown-empty">No languages found</div>
                          }
                        </div>
                      </div>
                    }
                  </div>
                </div>

                <!-- Selected targets as chips -->
                @if (inviteSelectedTargets().length > 0) {
                  <div class="selected-targets-row">
                    @for (code of inviteSelectedTargets(); track code) {
                      <span class="target-chip">
                        {{ code.toUpperCase() }}
                        <button class="chip-x" (click)="removeInviteTarget(code)">\u00d7</button>
                      </span>
                    }
                  </div>
                }

                <!-- Add button below the row -->
                <button
                  class="add-pair-btn-full"
                  [disabled]="!canAddInviteLanguagePair()"
                  (click)="addInviteLanguagePair()"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 5v14M5 12h14"/>
                  </svg>
                  Add {{ inviteSelectedTargets().length || '' }} Pair{{ inviteSelectedTargets().length !== 1 ? 's' : '' }}
                </button>

                <!-- Added pairs as inline tags -->
                @if (inviteLanguagePairs().length > 0) {
                  <div class="pair-tags">
                    @for (pair of inviteLanguagePairs(); track pair.source + pair.target) {
                      <span class="pair-tag">
                        {{ pair.source.toUpperCase() }} \u2192 {{ pair.target.toUpperCase() }}
                        <button class="tag-x" (click)="removeInviteLanguagePair(pair)">
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                            <path d="M18 6L6 18M6 6l12 12"/>
                          </svg>
                        </button>
                      </span>
                    }
                  </div>
                } @else {
                  <span class="col-hint">No pairs added yet</span>
                }
              </div>

            </div>
          </div>

          <!-- Step 2 Footer -->
          <div class="invite-modal-footer">
            <button class="btn-secondary" (click)="invitePrevStep()">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M19 12H5M12 19l-7-7 7-7"/>
              </svg>
              Back
            </button>
            <button class="btn-primary" (click)="onSendInvite()" [disabled]="!canSendInvite()">
              {{ inviteEmails().length <= 1 ? 'Send Invite' : 'Send ' + inviteEmails().length + ' Invites' }}
            </button>
          </div>
        }

        } <!-- end inviteMode() === 'single' -->

        <!-- CSV BATCH MODE - Side by Side Layout -->
        @if (inviteMode() === 'csv') {
          <div class="csv-upload-layout">
            <!-- LEFT: Format Example -->
            <div class="csv-example-panel">
              <h3 class="panel-title">CSV Format</h3>
              <div class="csv-format-hint">
                <div class="hint-header">
                  <strong>Required Columns:</strong>
                  <button class="btn-download-example" (click)="downloadExampleCsv()">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                      <polyline points="7 10 12 15 17 10"/>
                      <line x1="12" y1="15" x2="12" y2="3"/>
                    </svg>
                    Download Template
                  </button>
                </div>
                <code>FirstName, LastName, Email, Role, Reviewer, Playbooks, LangPair1, ...</code>
                <div class="format-details">
                  <span><strong>Role:</strong> member or admin</span>
                  <span><strong>Reviewer:</strong> yes or no</span>
                  <span><strong>Playbooks:</strong> names in quotes</span>
                  <span><strong>LangPairs:</strong> EN-DE format</span>
                </div>
              </div>
            </div>

            <!-- RIGHT: Drop Zone / Preview -->
            <div class="csv-drop-panel">
              @if (!csvFile()) {
                <div
                  class="csv-upload-zone"
                  [class.dragging]="csvDragging()"
                  (dragover)="onCsvDragOver($event)"
                  (dragleave)="onCsvDragLeave($event)"
                  (drop)="onCsvFileDrop($event)"
                  (click)="csvFileInput.click()"
                >
                  <input
                    type="file"
                    #csvFileInput
                    accept=".csv"
                    (change)="onCsvFileSelect($event)"
                    style="display: none"
                  />
                  <div class="upload-content">
                    <svg class="upload-icon" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                      <polyline points="17 8 12 3 7 8"/>
                      <line x1="12" y1="3" x2="12" y2="15"/>
                    </svg>
                    <p class="upload-title">Drop CSV here</p>
                    <p class="upload-hint">or click to browse</p>
                  </div>
                </div>
              } @else {
                <!-- Preview -->
                <div class="csv-preview">
                  <div class="csv-file-header">
                    <div class="file-info">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                        <polyline points="14 2 14 8 20 8"/>
                      </svg>
                      <span class="file-name">{{ csvFile()?.name }}</span>
                      <span class="row-count">{{ csvParsedRows().length }} member(s)</span>
                    </div>
                    <button class="btn-clear-file" (click)="clearCsvFile()">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M18 6L6 18M6 6l12 12"/>
                      </svg>
                      Remove
                    </button>
                  </div>

                  @if (csvParseError()) {
                    <div class="csv-error">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"/>
                        <line x1="12" y1="8" x2="12" y2="12"/>
                        <line x1="12" y1="16" x2="12.01" y2="16"/>
                      </svg>
                      {{ csvParseError() }}
                    </div>
                  } @else if (csvParsedRows().length > 0) {
                    <div class="csv-table-container">
                      <table class="csv-preview-table">
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Email</th>
                            <th>Role</th>
                            <th>Reviewer</th>
                            <th>Playbooks</th>
                            <th>Languages</th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (row of csvParsedRows().slice(0, 5); track row.email) {
                            <tr>
                              <td>{{ row.firstName }} {{ row.lastName }}</td>
                              <td>{{ row.email }}</td>
                              <td>{{ row.role }}</td>
                              <td>{{ row.isReviewer ? 'Yes' : 'No' }}</td>
                              <td>{{ row.playbooks.join(', ') || '\u2014' }}</td>
                              <td>{{ formatLanguagePairs(row.languagePairs) }}</td>
                            </tr>
                          }
                          @if (csvParsedRows().length > 5) {
                            <tr class="more-rows">
                              <td colspan="6">... and {{ csvParsedRows().length - 5 }} more</td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                </div>
              }
            </div>
          </div>

          <!-- CSV Footer -->
          <div class="invite-modal-footer">
            <button class="btn-secondary" (click)="close.emit()">Cancel</button>
            <button
              class="btn-primary"
              (click)="onSendCsvInvites()"
              [disabled]="!csvFile() || csvParseError() || csvParsedRows().length === 0"
            >
              Send {{ csvParsedRows().length }} Invite{{ csvParsedRows().length !== 1 ? 's' : '' }}
            </button>
          </div>
        }

      </div>
    `,
    styleUrl: './invite-modal.component.css'
})
export class InviteModalComponent {
    // --- Inputs ---
    allPlaybooks = input.required<Array<{ playbookKey: string; name: string; headline?: string }>>();

    // --- Outputs ---
    close = output<void>();
    inviteSent = output<{
        emails: string[];
        role: InvitableRole;
        canReview: boolean;
        playbooks: string[];
        languages: Array<{ source: string; target: string }>;
    }>();
    csvInvitesSent = output<Array<{
        firstName: string;
        lastName: string;
        email: string;
        role: InvitableRole;
        isReviewer: boolean;
        playbooks: string[];
        languagePairs: Array<{ source: string; target: string }>;
    }>>();

    // --- ViewChild ---
    @ViewChild('headerStepsTpl') headerStepsTpl!: TemplateRef<any>;
    @ViewChild('emailInput') emailInputRef?: ElementRef<HTMLInputElement>;

    // --- Invite State (Single Mode) ---
    inviteStep = signal<1 | 2>(1);
    inviteEmails = signal<string[]>([]);
    inviteEmailInput = signal('');
    inviteRole = signal<InvitableRole>('editor');
    inviteAsReviewer = signal(false);

    // Step 2: Reviewer Assignments
    inviteSelectedPlaybooks = signal<string[]>([]);
    inviteLanguagePairs = signal<Array<{ source: string; target: string }>>([]);
    inviteNewPairSource = signal('');
    inviteSelectedTargets = signal<string[]>([]);
    invitePlaybookSearchQuery = signal('');

    // Language Dropdown State
    showInviteSourceDropdown = signal(false);
    showInviteTargetDropdown = signal(false);
    inviteSourceSearchQuery = signal('');
    inviteTargetSearchQuery = signal('');

    // --- CSV Batch Upload Mode ---
    inviteMode = signal<'single' | 'csv'>('single');
    csvFile = signal<File | null>(null);
    csvDragging = signal(false);
    csvParsedRows = signal<Array<{
        firstName: string;
        lastName: string;
        email: string;
        role: InvitableRole;
        isReviewer: boolean;
        playbooks: string[];
        languagePairs: Array<{ source: string; target: string }>;
    }>>([]);
    csvParseError = signal('');

    allLanguages = AVAILABLE_LANGUAGES;

    // --- Computed ---
    inviteFilteredPlaybooks = computed(() => {
        const query = this.invitePlaybookSearchQuery().toLowerCase().trim();
        const playbooks = this.allPlaybooks();
        if (!query) return playbooks;
        return playbooks.filter(p =>
            p.name.toLowerCase().includes(query) ||
            (p.headline && p.headline.toLowerCase().includes(query))
        );
    });

    filteredInviteSourceLanguages = computed(() => {
        const query = this.inviteSourceSearchQuery().toLowerCase().trim();
        if (!query) return this.allLanguages;
        return this.allLanguages.filter(l =>
            l.name.toLowerCase().includes(query) ||
            l.code.toLowerCase().includes(query)
        );
    });

    filteredInviteTargetLanguages = computed(() => {
        const query = this.inviteTargetSearchQuery().toLowerCase().trim();
        const sourceCode = this.inviteNewPairSource();
        let langs: Array<{ code: string; name: string }> = [...this.allLanguages];

        if (sourceCode) {
            langs = langs.filter(l => l.code.toLowerCase() !== sourceCode.toLowerCase());
        }

        if (query) {
            langs = langs.filter(l =>
                l.name.toLowerCase().includes(query) ||
                l.code.toLowerCase().includes(query)
            );
        }

        return langs;
    });

    canProceedToStep2 = computed(() => {
        const emails = this.inviteEmails();
        const pendingInput = this.inviteEmailInput().trim();
        const hasPendingValidEmail = pendingInput && isValidEmail(pendingInput);
        return emails.length > 0 || hasPendingValidEmail;
    });

    canSendInvite = computed(() => {
        const emails = this.inviteEmails();
        const pendingInput = this.inviteEmailInput().trim();
        const hasPendingValidEmail = pendingInput && isValidEmail(pendingInput);

        const totalEmails = emails.length + (hasPendingValidEmail ? 1 : 0);
        if (totalEmails === 0) return false;

        if (this.inviteAsReviewer() && this.inviteStep() === 2) {
            return this.inviteSelectedPlaybooks().length > 0 && this.inviteLanguagePairs().length > 0;
        }

        return true;
    });

    // --- Public Methods ---

    reset(): void {
        this.inviteMode.set('single');
        this.inviteStep.set(1);
        this.inviteEmails.set([]);
        this.inviteEmailInput.set('');
        this.inviteRole.set('editor');
        this.inviteAsReviewer.set(false);
        this.inviteSelectedPlaybooks.set([]);
        this.inviteLanguagePairs.set([]);
        this.inviteNewPairSource.set('EN');
        this.inviteSelectedTargets.set([]);
        this.invitePlaybookSearchQuery.set('');
        this.showInviteSourceDropdown.set(false);
        this.showInviteTargetDropdown.set(false);
        this.inviteSourceSearchQuery.set('');
        this.inviteTargetSearchQuery.set('');
        this.csvFile.set(null);
        this.csvDragging.set(false);
        this.csvParsedRows.set([]);
        this.csvParseError.set('');
    }

    // Step Navigation
    inviteNextStep(): void {
        this.commitPendingEmail();
        if (this.inviteStep() === 1 && this.inviteAsReviewer()) {
            this.inviteStep.set(2);
        }
    }

    invitePrevStep(): void {
        if (this.inviteStep() === 2) {
            this.inviteStep.set(1);
        }
    }

    tryGoToStep2(): void {
        this.commitPendingEmail();
        if (this.canProceedToStep2()) {
            this.inviteStep.set(2);
        }
    }

    onInviteStep1Enter(event: Event): void {
        const target = event.target as HTMLElement;
        if (target.classList.contains('email-input-inline')) {
            return;
        }

        if (!this.canProceedToStep2()) return;

        event.preventDefault();
        if (this.inviteAsReviewer()) {
            this.inviteNextStep();
        } else {
            this.onSendInvite();
        }
    }

    // Email chip handling
    focusEmailInput(event: MouseEvent): void {
        this.emailInputRef?.nativeElement?.focus();
    }

    addInviteEmail(email: string): void {
        const trimmed = email.trim().toLowerCase();
        if (!isValidEmail(trimmed)) return;
        if (this.inviteEmails().includes(trimmed)) return;
        this.inviteEmails.set([...this.inviteEmails(), trimmed]);
        this.inviteEmailInput.set('');
    }

    removeInviteEmail(email: string): void {
        this.inviteEmails.set(this.inviteEmails().filter(e => e !== email));
    }

    onEmailKeydown(event: KeyboardEvent): void {
        const input = this.inviteEmailInput().trim();

        if (event.key === 'Enter') {
            event.preventDefault();
            if (input) {
                this.addInviteEmail(input);
            }
            return;
        }

        if ((event.key === ',' || event.key === 'Tab') && input) {
            event.preventDefault();
            this.addInviteEmail(input);
            return;
        }

        if (event.key === 'Backspace' && !input && this.inviteEmails().length) {
            this.inviteEmails.set(this.inviteEmails().slice(0, -1));
        }
    }

    commitEmailInput(): void {
        const input = this.inviteEmailInput().trim();
        if (input) {
            this.addInviteEmail(input);
        }
    }

    onEmailPaste(event: ClipboardEvent): void {
        event.preventDefault();
        const pasted = event.clipboardData?.getData('text') || '';
        const emails = pasted.split(/[,;\s\n]+/).filter(e => e.trim());
        emails.forEach(email => this.addInviteEmail(email));
    }

    // Language dropdown toggles
    toggleInviteSourceDropdown(event: MouseEvent): void {
        event.stopPropagation();
        this.showInviteTargetDropdown.set(false);
        const willShow = !this.showInviteSourceDropdown();
        this.showInviteSourceDropdown.set(willShow);
        if (willShow) {
            this.inviteSourceSearchQuery.set('');
        }
    }

    toggleInviteTargetDropdown(event: MouseEvent): void {
        event.stopPropagation();
        this.showInviteSourceDropdown.set(false);
        const willShow = !this.showInviteTargetDropdown();
        this.showInviteTargetDropdown.set(willShow);
        if (willShow) {
            this.inviteTargetSearchQuery.set('');
        }
    }

    selectInviteSourceLanguage(code: string, event: MouseEvent): void {
        event.stopPropagation();
        this.inviteNewPairSource.set(code);
        this.showInviteSourceDropdown.set(false);
        const targets = this.inviteSelectedTargets();
        if (targets.includes(code)) {
            this.inviteSelectedTargets.set(targets.filter(t => t !== code));
        }
    }

    toggleInviteTargetLanguage(code: string, event: MouseEvent): void {
        event.stopPropagation();
        const current = this.inviteSelectedTargets();
        if (current.includes(code)) {
            this.inviteSelectedTargets.set(current.filter(c => c !== code));
        } else {
            this.inviteSelectedTargets.set([...current, code]);
        }
    }

    removeInviteTarget(code: string): void {
        this.inviteSelectedTargets.set(this.inviteSelectedTargets().filter(c => c !== code));
    }

    toggleInvitePlaybook(playbookKey: string): void {
        const current = this.inviteSelectedPlaybooks();
        if (current.includes(playbookKey)) {
            this.inviteSelectedPlaybooks.set(current.filter(k => k !== playbookKey));
        } else {
            this.inviteSelectedPlaybooks.set([...current, playbookKey]);
        }
    }

    getLanguageNameShort(code: string): string {
        const lang = AVAILABLE_LANGUAGES.find(l => l.code === code);
        return lang?.name || code;
    }

    canAddInviteLanguagePair(): boolean {
        const source = this.inviteNewPairSource();
        const targets = this.inviteSelectedTargets();
        if (!source || targets.length === 0) return false;
        const existing = this.inviteLanguagePairs();
        return targets.some(t => !existing.some(p => p.source === source && p.target === t));
    }

    addInviteLanguagePair(): void {
        if (!this.canAddInviteLanguagePair()) return;

        const source = this.inviteNewPairSource();
        const targets = this.inviteSelectedTargets();
        const existing = this.inviteLanguagePairs();

        const newPairs = targets
            .filter(t => !existing.some(p => p.source === source && p.target === t))
            .map(t => ({ source, target: t }));

        this.inviteLanguagePairs.set([...existing, ...newPairs]);
        this.inviteSelectedTargets.set([]);
        this.inviteTargetSearchQuery.set('');
        this.showInviteSourceDropdown.set(false);
        this.showInviteTargetDropdown.set(false);
    }

    removeInviteLanguagePair(pair: { source: string; target: string }): void {
        this.inviteLanguagePairs.set(
            this.inviteLanguagePairs().filter(p => !(p.source === pair.source && p.target === pair.target))
        );
    }

    onInviteModalClick(event: MouseEvent): void {
        if (this.showInviteSourceDropdown() || this.showInviteTargetDropdown()) {
            this.showInviteSourceDropdown.set(false);
            this.showInviteTargetDropdown.set(false);
        }
    }

    commitPendingEmail(): void {
        const input = this.inviteEmailInput().trim();
        if (input && isValidEmail(input)) {
            this.addInviteEmail(input);
        }
    }

    onSendInvite(): void {
        this.commitPendingEmail();
        if (!this.canSendInvite()) return;

        this.inviteSent.emit({
            emails: this.inviteEmails(),
            role: this.inviteRole(),
            canReview: this.inviteAsReviewer(),
            playbooks: this.inviteSelectedPlaybooks(),
            languages: this.inviteLanguagePairs()
        });
    }

    // --- CSV Methods ---

    onCsvDragOver(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.csvDragging.set(true);
    }

    onCsvDragLeave(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.csvDragging.set(false);
    }

    onCsvFileDrop(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.csvDragging.set(false);

        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
            this.handleCsvFile(files[0]);
        }
    }

    onCsvFileSelect(event: Event): void {
        const input = event.target as HTMLInputElement;
        if (input.files && input.files.length > 0) {
            this.handleCsvFile(input.files[0]);
        }
    }

    private handleCsvFile(file: File): void {
        const MAX_CSV_SIZE = 5 * 1024 * 1024; // 5 MB
        if (file.size > MAX_CSV_SIZE) {
            this.csvParseError.set('File too large. Maximum size is 5 MB.');
            return;
        }
        if (!file.name.endsWith('.csv')) {
            this.csvParseError.set('Please upload a CSV file');
            return;
        }

        this.csvFile.set(file);
        this.csvParseError.set('');

        const reader = new FileReader();
        reader.onload = (e) => {
            const text = e.target?.result as string;
            this.parseCsvContent(text);
        };
        reader.onerror = () => {
            this.csvParseError.set('Error reading file');
        };
        reader.readAsText(file);
    }

    private parseCsvContent(content: string): void {
        const lines = content.split('\n').filter(line => line.trim());
        if (lines.length < 2) {
            this.csvParseError.set('CSV must have a header row and at least one data row');
            return;
        }

        const dataLines = lines.slice(1);
        const parsed: Array<{
            firstName: string;
            lastName: string;
            email: string;
            role: InvitableRole;
            isReviewer: boolean;
            playbooks: string[];
            languagePairs: Array<{ source: string; target: string }>;
        }> = [];

        for (let i = 0; i < dataLines.length; i++) {
            const line = dataLines[i];
            const cols = this.parseCsvLine(line);

            if (cols.length < 5) {
                this.csvParseError.set(`Row ${i + 2}: Not enough columns (need at least 5)`);
                return;
            }

            const [firstName, lastName, email, roleStr, reviewerStr, playbookName, ...langCols] = cols;

            if (!isValidEmail(email.trim())) {
                this.csvParseError.set(`Row ${i + 2}: Invalid email "${email}"`);
                return;
            }

            const role: InvitableRole = roleStr.trim().toLowerCase() === 'admin' ? 'admin' : roleStr.trim().toLowerCase() === 'viewer' ? 'viewer' : 'editor';
            const isReviewer = ['yes', 'true', '1', 'y'].includes(reviewerStr.trim().toLowerCase());

            const playbooks = playbookName
                ? playbookName.split(',').map(p => p.trim()).filter(p => p)
                : [];

            const languagePairs: Array<{ source: string; target: string }> = [];
            for (const langCol of langCols) {
                if (!langCol.trim()) continue;
                const match = langCol.trim().match(/^(\w+)[\-\u2192>](\w+)$/);
                if (match) {
                    languagePairs.push({
                        source: match[1].toUpperCase(),
                        target: match[2].toUpperCase()
                    });
                }
            }

            // Validate language codes
            const validCodes: Set<string> = new Set(AVAILABLE_LANGUAGES.map(l => l.code));
            for (const pair of languagePairs) {
                if (!validCodes.has(pair.source)) {
                    this.csvParseError.set(`Row ${i + 2}: Unknown source language "${pair.source}"`);
                    return;
                }
                if (!validCodes.has(pair.target)) {
                    this.csvParseError.set(`Row ${i + 2}: Unknown target language "${pair.target}"`);
                    return;
                }
                if (pair.source === pair.target) {
                    this.csvParseError.set(`Row ${i + 2}: Source and target language cannot be the same ("${pair.source}")`);
                    return;
                }
            }

            parsed.push({
                firstName: firstName.trim(),
                lastName: lastName.trim(),
                email: email.trim(),
                role,
                isReviewer,
                playbooks,
                languagePairs
            });
        }

        // Check for duplicate emails within CSV
        const seenEmails = new Set<string>();
        for (const row of parsed) {
            const normalizedEmail = row.email.toLowerCase();
            if (seenEmails.has(normalizedEmail)) {
                this.csvParseError.set(`Duplicate email in CSV: ${row.email}`);
                return;
            }
            seenEmails.add(normalizedEmail);
        }

        this.csvParsedRows.set(parsed);
    }

    private parseCsvLine(line: string): string[] {
        const result: string[] = [];
        let current = '';
        let inQuotes = false;

        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                result.push(current);
                current = '';
            } else {
                current += char;
            }
        }
        result.push(current);
        return result;
    }

    clearCsvFile(): void {
        this.csvFile.set(null);
        this.csvParsedRows.set([]);
        this.csvParseError.set('');
    }

    onSendCsvInvites(): void {
        const rows = this.csvParsedRows();
        if (rows.length === 0) return;
        this.csvInvitesSent.emit(rows);
    }

    formatLanguagePairs(pairs: Array<{ source: string; target: string }>): string {
        if (!pairs || pairs.length === 0) return '\u2014';
        return pairs.map(p => p.source + '\u2192' + p.target).join(', ');
    }

    downloadExampleCsv(): void {
        const csvContent = `FirstName,LastName,Email,Role,Reviewer,Playbooks,LangPair1,LangPair2,LangPair3
John,Doe,john.doe@company.com,member,yes,"Marketing Guidelines,Technical Docs",EN-DE,EN-FR,
Jane,Smith,jane.smith@company.com,admin,no,,,
Mike,Johnson,mike.j@company.com,member,yes,Legal Contracts,EN-ES,,`;

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', 'team_invite_template.csv');
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    // --- Helpers ---
    getInputValue(event: Event): string {
        return (event.target as HTMLInputElement).value;
    }

    getCheckboxChecked(event: Event): boolean {
        return (event.target as HTMLInputElement).checked;
    }
}
