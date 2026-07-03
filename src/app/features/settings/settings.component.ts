// ============================================================================
// SETTINGS COMPONENT — Workspace Administration Page
// ============================================================================
// The settings page allows workspace owners/admins to:
//   - Rename the workspace
//   - View the current plan and billing info
//   - See the role-based permission matrix
//   - Transfer workspace ownership to another member
//   - Delete the workspace (danger zone)

import { Component, computed, inject, signal, effect } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { WorkspaceService } from '../workspace/workspace.service';
import { WorkspaceContextService } from '../../core/services/workspace-context.service';
import { ToastService } from '../../shared/toast/toast.service';
import {
    PLAN_DISPLAY_NAMES,
    PLAN_LIMITS,
    MemberRole,
    WorkspaceMember,
    ROLE_DISPLAY_NAMES
} from '../workspace/workspace.models';
import { AiProvidersComponent } from './ai-admin/ai-providers.component';
import { AiFeatureRoutingComponent } from './ai-admin/ai-feature-routing.component';
import { AiCostsComponent } from './ai-admin/ai-costs.component';
import { AiWorkspacePnlComponent } from './ai-admin/ai-workspace-pnl.component';
import { AiUsageDashboardComponent } from './ai-admin/ai-usage-dashboard.component';
import { AiFeatureFlagsComponent } from './ai-admin/ai-feature-flags.component';
import { AiAuditLogComponent } from './ai-admin/ai-audit-log.component';
import { AiWorkspaceSettingsComponent } from './ai-admin/ai-workspace-settings.component';
import { ApiKeysComponent } from './api-keys.component';

/**
 * SettingsComponent — Workspace administration UI.
 *
 * - Workspace name editing (with optimistic save + toast)
 * - Plan & billing overview (read-only for now)
 * - Role-based permission matrix display
 * - Ownership transfer dialog (search + confirmation)
 * - Workspace deletion dialog (type-to-confirm)
 */
@Component({
    selector: 'app-settings',
    standalone: true,
    imports: [RouterLink, AiProvidersComponent, AiFeatureRoutingComponent, AiCostsComponent, AiWorkspacePnlComponent, AiUsageDashboardComponent, AiFeatureFlagsComponent, AiAuditLogComponent, AiWorkspaceSettingsComponent, ApiKeysComponent],
    templateUrl: './settings.component.html',
    styleUrl: './settings.component.css',
})
export class SettingsComponent {
    private workspaceContext = inject(WorkspaceContextService);
    private workspaceService = inject(WorkspaceService);
    private toastService = inject(ToastService);
    private router = inject(Router);

    /** Active settings tab. */
    activeTab = signal<'general' | 'usage' | 'features' | 'ai-providers' | 'ai-routing' | 'ai-costs' | 'pnl' | 'audit' | 'ws-settings' | 'api-keys'>('general');

    /** Current workspace — sourced from the workspace context resolver. */
    workspace = this.workspaceContext.workspace;
    /** All workspace members (active + invited). */
    members = this.workspaceService.members;

    /** Editable workspace name — initialised from current workspace. */
    workspaceName = signal(this.workspace().name);

    // ── Save State ─────────────────────────────────────────────────────────

    /** Whether a save operation is in progress. */
    isSaving = signal(false);
    /** Briefly true after a successful save (triggers success indicator). */
    saveSuccess = signal(false);

    // ── Confirmation Dialog State ──────────────────────────────────────────

    /** Whether the ownership-transfer confirmation dialog is open. */
    showTransferDialog = signal(false);
    /** Whether the workspace-deletion confirmation dialog is open. */
    showDeleteDialog = signal(false);

    // ── Transfer Dialog State ──────────────────────────────────────────────

    /** The member selected to receive ownership. */
    selectedTransferMember = signal<WorkspaceMember | null>(null);
    /** Whether the transfer API call is in flight. */
    isTransferring = signal(false);
    /** Search query for filtering transferable members. */
    transferSearchQuery = signal('');

    /** Members matching the transfer search query (max 10 results). */
    filteredTransferMembers = computed(() => {
        const query = this.transferSearchQuery().toLowerCase().trim();
        if (!query) return [];

        return this.transferableMembers()
            .filter(m =>
                m.name.toLowerCase().includes(query) ||
                m.email.toLowerCase().includes(query)
            )
            .slice(0, 10);  // Limit results for performance
    });

    // ── Delete Dialog State ────────────────────────────────────────────────

    /** Text the user must type to confirm deletion (must match workspace name). */
    deleteConfirmText = signal('');
    /** Whether the delete API call is in flight. */
    isDeleting = signal(false);

    /** Keeps the local `workspaceName` in sync when the workspace name changes externally. */
    private nameSyncEffect = effect(() => {
        const externalName = this.workspace().name;
        if (this.workspaceName() !== externalName) {
            this.workspaceName.set(externalName);
        }
    }, { allowSignalWrites: true });

    // ── Computed Properties ────────────────────────────────────────────────

    /** Number of currently active (non-invited) workspace members. */
    memberCount = computed(() =>
        this.members().filter(m => m.status === 'active').length
    );

    /** Active non-owner members eligible to receive ownership. */
    transferableMembers = computed(() =>
        this.members().filter(m => m.status === 'active' && m.role !== 'owner')
    );

    /** Human-readable plan name (e.g. 'Professional', 'Enterprise'). */
    planName = computed(() => PLAN_DISPLAY_NAMES[this.workspace().plan]);
    /** Feature limits for the current plan (members, playbooks, etc.). */
    planLimits = computed(() => PLAN_LIMITS[this.workspace().plan]);

    /** Formatted next billing date (first of next month). */
    nextBillingDate = computed(() => {
        const now = new Date();
        const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        return nextMonth.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
    });

    /** Ordered list of roles displayed in the permission matrix columns. */
    displayRoles: MemberRole[] = ['owner', 'admin', 'member'];

    /** Permission matrix — maps capabilities to the roles that have them. */
    permissions = [
        { key: 'translate', label: 'Create translations', roles: ['owner', 'admin', 'member'] as MemberRole[] },
        { key: 'playbooks', label: 'Manage playbooks', roles: ['owner', 'admin'] as MemberRole[] },
        { key: 'decisions', label: 'Create decisions', roles: ['owner', 'admin', 'member'] as MemberRole[] },
        { key: 'approve', label: 'Approve translations', roles: ['owner', 'admin'] as MemberRole[], note: 'Requires Reviewer status' },
        { key: 'invite', label: 'Invite members', roles: ['owner', 'admin'] as MemberRole[] },
        { key: 'settings', label: 'Manage settings', roles: ['owner', 'admin'] as MemberRole[] },
        { key: 'billing', label: 'Manage billing', roles: ['owner'] as MemberRole[] },
        { key: 'delete', label: 'Delete workspace', roles: ['owner'] as MemberRole[] },
    ];

    // ── Formatting Helpers ─────────────────────────────────────────────────

    /** Returns the display label for a workspace role (e.g. 'Admin'). */
    getRoleDisplay(role: MemberRole): string {
        return ROLE_DISPLAY_NAMES[role];
    }

    /** Formats a number with locale-specific thousands separators. */
    formatNumber(num: number): string {
        return num.toLocaleString();
    }

    // ── Workspace Name ─────────────────────────────────────────────────────

    /** Persists the edited workspace name to the backend. */
    saveWorkspaceName(): void {
        const name = this.workspaceName().trim();
        if (!name) return;

        this.isSaving.set(true);
        this.saveSuccess.set(false);

        // Simulate network delay for demo purposes
        setTimeout(() => {
            this.workspaceService.updateWorkspace({ name });
            this.isSaving.set(false);
            this.saveSuccess.set(true);
            this.toastService.success('Workspace name updated');

            // Reset success state after 2 seconds
            setTimeout(() => {
                this.saveSuccess.set(false);
            }, 2000);
        }, 500);
    }

    // ── Danger Zone — Transfer Ownership ───────────────────────────────────

    /** Opens the ownership-transfer dialog and resets its state. */
    openTransferDialog(): void {
        this.selectedTransferMember.set(null);
        this.transferSearchQuery.set('');
        this.showTransferDialog.set(true);
    }

    /** Closes the ownership-transfer dialog and resets its state. */
    closeTransferDialog(): void {
        this.showTransferDialog.set(false);
        this.selectedTransferMember.set(null);
        this.transferSearchQuery.set('');
        this.isTransferring.set(false);
    }

    /** Transfers workspace ownership to the selected member. */
    transferOwnership(): void {
        const newOwner = this.selectedTransferMember();
        if (!newOwner) return;

        this.isTransferring.set(true);

        // Simulate network delay
        setTimeout(() => {
            this.toastService.success(`Ownership transferred to ${newOwner.name}`);
            this.closeTransferDialog();
        }, 800);
    }

    // ── Danger Zone — Delete Workspace ─────────────────────────────────────

    /** Opens the workspace-deletion dialog and resets its state. */
    openDeleteDialog(): void {
        this.deleteConfirmText.set('');
        this.showDeleteDialog.set(true);
    }

    /** Closes the workspace-deletion dialog and resets its state. */
    closeDeleteDialog(): void {
        this.showDeleteDialog.set(false);
        this.deleteConfirmText.set('');
        this.isDeleting.set(false);
    }

    /**
     * Deletes the workspace after confirming the user typed the workspace name.
     * Navigates to the home page on success.
     */
    deleteWorkspace(): void {
        if (this.deleteConfirmText() !== this.workspace().name) return;

        this.isDeleting.set(true);

        // Simulate network delay
        setTimeout(() => {
            this.toastService.success('Workspace deleted');
            this.closeDeleteDialog();
            this.router.navigate(['/']);
        }, 1000);
    }

    // ── Billing ────────────────────────────────────────────────────────────

    /** Shows a placeholder toast — billing integration is not yet implemented. */
    upgradePlan(): void {
        this.toastService.info('Plan upgrades coming soon. Contact support for enterprise pricing.');
    }
}
