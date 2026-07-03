import { Component, computed, effect, input, output, signal, OnDestroy } from '@angular/core';
import { WorkspaceMember, Workspace, MemberRole, ROLE_DISPLAY_NAMES, PLAN_DISPLAY_NAMES, PLAN_LIMITS } from '../workspace.models';

@Component({
    selector: 'app-settings-panel',
    standalone: true,
    template: `
    <section class="settings-section-wrapper">
      <button class="settings-toggle" [class.open]="showSettings()" [attr.aria-expanded]="showSettings()" aria-controls="workspace-settings-content" (click)="toggleSettings()">
        <div class="settings-toggle-content">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
          <span>Workspace Settings</span>
        </div>
        <svg class="chevron-icon" [class.open]="showSettings()" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>

      @if (showSettings()) {
        <div class="settings-content" id="workspace-settings-content">
          <!-- General Section -->
          <div class="settings-card">
            <div class="settings-card-header">
              <span class="label-editorial">General</span>
            </div>
            <div class="settings-card-body">
              <div class="setting-group">
                <label class="setting-label">Workspace Name</label>
                <div class="setting-input-row">
                  <input
                    type="text"
                    class="setting-input"
                    [value]="workspaceName()"
                    (input)="workspaceName.set(getInputValue($event))"
                    [disabled]="isSaving()"
                  />
                  <button
                    class="btn-save"
                    [class.saving]="isSaving()"
                    [class.saved]="saveSuccess()"
                    [disabled]="workspaceName() === workspace().name || isSaving()"
                    (click)="saveWorkspaceName()"
                  >
                    @if (isSaving()) {
                      <svg class="spinner" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 2v4m0 12v4m-7-7H2m20 0h-3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1m0-12.8l-2.1 2.1m-8.6 8.6l-2.1 2.1"/>
                      </svg>
                      Saving...
                    } @else if (saveSuccess()) {
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M5 13l4 4L19 7"/>
                      </svg>
                      Saved
                    } @else {
                      Save
                    }
                  </button>
                </div>
              </div>

              <div class="setting-group">
                <label class="setting-label">Workspace URL</label>
                <div class="setting-readonly">
                  <span class="url-prefix">stassy.io/</span>
                  <span class="url-slug">{{ workspace().slug }}</span>
                </div>
                <p class="setting-hint">Contact support to change your workspace URL.</p>
              </div>
            </div>
          </div>

          <!-- Plan & Billing Section -->
          <div class="settings-card">
            <div class="settings-card-header">
              <span class="label-editorial">Plan & Billing</span>
            </div>
            <div class="settings-card-body">
              <div class="plan-card">
                <div class="plan-info">
                  <div class="plan-name">{{ planName() }}</div>
                  <div class="plan-details">
                    @if (planLimits().words === -1) {
                      <span class="plan-limit">Unlimited words</span>
                    } @else {
                      <span class="plan-limit">{{ formatNumber(planLimits().words) }} words/month</span>
                    }
                    <span class="plan-dot"></span>
                    @if (planLimits().members === -1) {
                      <span class="plan-limit">Unlimited members</span>
                    } @else {
                      <span class="plan-limit">{{ planLimits().members }} members</span>
                    }
                  </div>
                </div>
                <button class="btn-upgrade" (click)="planUpgradeRequested.emit()">
                  @if (workspace().plan === 'enterprise') {
                    Manage Plan
                  } @else {
                    Upgrade Plan
                  }
                </button>
              </div>

              <div class="usage-summary-grid">
                <div class="usage-item">
                  <span class="usage-label">Words this month</span>
                  <span class="usage-value">
                    {{ formatNumber(workspace().wordsUsedThisMonth) }}
                    @if (planLimits().words !== -1) {
                      <span class="usage-limit">/ {{ formatNumber(planLimits().words) }}</span>
                    }
                  </span>
                </div>
                <div class="usage-item">
                  <span class="usage-label">Team members</span>
                  <span class="usage-value">
                    {{ totalMemberCount() }}
                    @if (planLimits().members !== -1) {
                      <span class="usage-limit">/ {{ planLimits().members }}</span>
                    }
                  </span>
                </div>
                <div class="usage-item">
                  <span class="usage-label">Billing cycle resets</span>
                  <span class="usage-value">{{ settingsNextBillingDate() }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Team Permissions Section -->
          <div class="settings-card">
            <div class="settings-card-header">
              <span class="label-editorial">Team Permissions</span>
            </div>
            <div class="settings-card-body">
              <div class="permissions-grid">
                <div class="permission-row header">
                  <span class="permission-label">Permission</span>
                  @for (role of displayRoles; track role) {
                    <span class="permission-role">{{ getRoleDisplay(role) }}</span>
                  }
                </div>
                @for (perm of permissions; track perm.key) {
                  <div class="permission-row">
                    <span class="permission-label">{{ perm.label }}</span>
                    @for (role of displayRoles; track role) {
                      <span class="permission-check">
                        @if (perm.roles.includes(role)) {
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                            <path d="M5 13l4 4L19 7"/>
                          </svg>
                        } @else {
                          <span class="no-permission">&#8212;</span>
                        }
                      </span>
                    }
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- API Access Section -->
          <div class="settings-card">
            <div class="settings-card-header">
              <span class="label-editorial">API Access</span>
              <span class="badge-coming-soon">Coming Soon</span>
            </div>
            <div class="settings-card-body">
              <div class="api-placeholder">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                  <path d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/>
                </svg>
                <p>API access will be available in a future update.</p>
                <p class="api-hint">Integrate Stassy with your existing workflows and tools.</p>
              </div>
            </div>
          </div>

          <!-- Danger Zone -->
          <div class="settings-card danger-card">
            <div class="settings-card-header">
              <span class="label-editorial danger">Danger Zone</span>
            </div>
            <div class="settings-card-body">
              <div class="danger-actions">
                <div class="danger-item">
                  <div class="danger-info">
                    <div class="danger-title">Transfer Ownership</div>
                    <div class="danger-desc">Transfer this workspace to another team member.</div>
                  </div>
                  <button
                    class="btn-danger-outline"
                    (click)="transferRequested.emit()"
                    [disabled]="transferableMembers().length === 0"
                  >
                    Transfer
                  </button>
                </div>

                <div class="danger-item">
                  <div class="danger-info">
                    <div class="danger-title">Delete Workspace</div>
                    <div class="danger-desc">Permanently delete this workspace and all its data. This cannot be undone.</div>
                  </div>
                  <button class="btn-danger-solid" (click)="deleteRequested.emit()">Delete Workspace</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      }
    </section>
    `,
    styleUrl: './settings-panel.component.css'
})
export class SettingsPanelComponent implements OnDestroy {
    // Inputs from parent
    workspace = input.required<Workspace>();
    totalMemberCount = input.required<number>();
    transferableMembers = input.required<WorkspaceMember[]>();

    // Outputs to parent
    transferRequested = output<void>();
    deleteRequested = output<void>();
    nameUpdated = output<string>();
    planUpgradeRequested = output<void>();

    // Internal state
    showSettings = signal(false);
    workspaceName = signal('');
    isSaving = signal(false);
    saveSuccess = signal(false);

    // Sync workspace name with external changes
    private nameSyncEffect = effect(() => {
        const externalName = this.workspace().name;
        if (this.workspaceName() !== externalName) {
            this.workspaceName.set(externalName);
        }
    }, { allowSignalWrites: true });

    planName = computed(() => PLAN_DISPLAY_NAMES[this.workspace().plan]);
    planLimits = computed(() => PLAN_LIMITS[this.workspace().plan]);

    settingsNextBillingDate = computed(() => {
        const now = new Date();
        const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        return nextMonth.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
    });

    displayRoles: MemberRole[] = ['owner', 'admin', 'member'];

    permissions = [
        { key: 'translate', label: 'Create translations', roles: ['owner', 'admin', 'member'] as MemberRole[] },
        { key: 'playbooks', label: 'Manage playbooks', roles: ['owner', 'admin'] as MemberRole[] },
        { key: 'decisions', label: 'Create decisions', roles: ['owner', 'admin', 'member'] as MemberRole[] },
        { key: 'approve', label: 'Approve translations', roles: ['owner', 'admin'] as MemberRole[] },
        { key: 'invite', label: 'Invite members', roles: ['owner', 'admin'] as MemberRole[] },
        { key: 'settings', label: 'Manage settings', roles: ['owner', 'admin'] as MemberRole[] },
        { key: 'billing', label: 'Manage billing', roles: ['owner'] as MemberRole[] },
        { key: 'delete', label: 'Delete workspace', roles: ['owner'] as MemberRole[] },
    ];

    private saveTimeout: ReturnType<typeof setTimeout> | null = null;
    private saveSuccessTimeout: ReturnType<typeof setTimeout> | null = null;

    ngOnDestroy(): void {
        if (this.saveTimeout) clearTimeout(this.saveTimeout);
        if (this.saveSuccessTimeout) clearTimeout(this.saveSuccessTimeout);
    }

    toggleSettings(): void {
        this.showSettings.update(v => !v);
    }

    saveWorkspaceName(): void {
        const name = this.workspaceName().trim();
        if (!name) return;
        if (this.saveTimeout) clearTimeout(this.saveTimeout);
        if (this.saveSuccessTimeout) clearTimeout(this.saveSuccessTimeout);

        this.isSaving.set(true);
        this.saveSuccess.set(false);

        this.saveTimeout = setTimeout(() => {
            this.nameUpdated.emit(name);
            this.isSaving.set(false);
            this.saveSuccess.set(true);
            this.saveSuccessTimeout = setTimeout(() => {
                this.saveSuccess.set(false);
            }, 2000);
        }, 500);
    }

    formatNumber(num: number): string {
        return num.toLocaleString();
    }

    getRoleDisplay(role: MemberRole): string {
        return ROLE_DISPLAY_NAMES[role];
    }

    getInputValue(event: Event): string {
        return (event.target as HTMLInputElement).value;
    }
}
