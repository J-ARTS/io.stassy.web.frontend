/**
 * PlaybookDetailComponent -- Read-only detail view for a single playbook.
 *
 * Displays all playbook sections (identity, voice, vocabulary, team, governance)
 * in an editorial layout. Provides:
 * - Version history drawer (PlaybookVersionHistoryComponent) for restore/compare
 * - Inline translation-mode selector for quick mode changes
 * - Edit button gated by ownership/role permissions (canEdit computed)
 *
 * Route: /playbooks/:id
 * Resolves the playbook from PlaybookService using the route param.
 */
import { Component, ChangeDetectionStrategy, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Playbook, PlaybookLifecycleStatus, TranslationIntent } from './playbook.models';
import { PlaybookService } from './playbook.service';
import { PlaybookVersionHistoryComponent } from './playbook-version-history.component';
import { WorkspaceService } from '../workspace/workspace.service';
import { AuthService } from '../auth/auth.service';
import { formatShortDate, getTranslationModeLabel } from '../../shared/utils/formatting.utils';
import { ToastService } from '../../shared/toast/toast.service';
import { environment } from '../../../environments/environment';
import { ClickOutsideDirective } from '../../shared/directives/click-outside.directive';

@Component({
  selector: 'app-playbook-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, RouterLink, FormsModule, ClickOutsideDirective, PlaybookVersionHistoryComponent],
  templateUrl: './playbook-detail.component.html',
  styleUrl: './playbook-detail.component.css',
})
export class PlaybookDetailComponent {

  // ============================================================
  // Injected Services
  // ============================================================

  private route = inject(ActivatedRoute);
  private playbookService = inject(PlaybookService);
  private workspaceService = inject(WorkspaceService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  /** Reactive route params converted from Observable to Signal */
  private routeParams = toSignal(this.route.paramMap);

  // ============================================================
  // Signals -- UI State
  // ============================================================

  /** Whether the version history slide-over panel is open */
  showVersionHistory = signal(false);

  /** Whether the delete confirmation panel is open */
  showDeleteConfirm = signal(false);

  /** Typed playbook name for delete confirmation */
  deleteConfirmName = signal('');

  /** Whether a delete operation is in progress */
  deleting = signal(false);

  /** Number of records that will be orphaned if this playbook is deleted (0 = no warning) */
  orphanedRecordCount = signal(0);

  /** Whether the user has acknowledged the orphaned records warning and confirmed force delete */
  forceDeleteConfirmed = signal(false);

  /** Quick navigation tabs for the read-only detail sections. */
  readonly detailTabs = [
    { id: 'detail-voice-tone', label: 'Voice & Tone' },
    { id: 'detail-translation-examples', label: 'Translation Examples' },
    { id: 'detail-words-terms', label: 'Words & Terms' },
    { id: 'detail-writing-guides', label: 'Writing Guides' },
    { id: 'detail-references', label: 'References' },
  ] as const;

  /** Current active detail tab in the read-only detail view. */
  activeDetailTab = signal('detail-voice-tone');

  /** User-facing playbook lifecycle states. */
  readonly statusOptions: readonly PlaybookLifecycleStatus[] = ['Active', 'Draft', 'Locked'];

  /** Whether the status selector menu is open. */
  showStatusMenu = signal(false);

  /** Prevent duplicate status updates. */
  updatingStatus = signal(false);

  /** SVG geometry for the playbook health progress ring. */
  readonly playbookHealthRingRadius = 66;
  readonly playbookHealthRingCircumference = 2 * Math.PI * this.playbookHealthRingRadius;

  // ============================================================
  // Computed Signals -- Derived Data
  // ============================================================

  /** The playbook resolved from the :id route parameter, or undefined if not found */
  playbook = computed(() => {
    const params = this.routeParams();
    const id = params?.get('id');
    return id ? this.playbookService.getPlaybook(id) : undefined;
  });

  /** User-facing playbook status. Locked is derived from governance.locked. */
  playbookStatus = computed<PlaybookLifecycleStatus>(() => this.resolvePlaybookStatus(this.playbook()));

  // M1(R5): translationModes field removed -- use shared getTranslationModeLabel()

  /**
   * Whether the current user has permission to edit this playbook.
   * Checks team membership (primary_owner or co_owner role).
   */
  canEdit = computed(() => {
      const p = this.playbook();
      if (!p) return false;
      const memberId = this.workspaceService.currentMember()?.userId
          || this.authService.currentUserId();
      return this.playbookService.canEditPlaybook(p.playbookKey, memberId);
  });

  /** Whether the current user can delete this playbook (primary owner only) */
  canDelete = computed(() => {
      const p = this.playbook();
      if (!p) return false;
      return this.playbookService.canDeletePlaybook(p.playbookKey);
  });

  /** Completion-style health score for the detail header indicator. */
  playbookHealthScore = computed(() => {
    const p = this.playbook();
    if (!p) return 0;

    const hasReferences =
      Boolean(p.references?.sourceLanguage || p.references?.targetLanguage) ||
      Boolean(p.references?.sourceDocs?.length || p.references?.targetDocs?.length || p.references?.packs?.length);

    const checks = [
      Boolean(p.name && p.headline && p.manifesto),
      Boolean(p.content?.surface && p.content?.audience && p.content?.type),
      Boolean(p.tone?.voiceStatement || p.tone?.voiceCharacteristics?.length || p.tone?.pillars?.length),
      Boolean(p.rules?.length),
      Boolean(
        p.vocabulary?.doNotTranslate?.length ||
        p.vocabulary?.alwaysPreserve?.length ||
        p.vocabulary?.preferredTerminology?.length ||
        p.vocabulary?.forbiddenTerms?.length ||
        p.vocabulary?.recommendedPhrases?.length ||
        p.vocabulary?.pronounPolicies?.length
      ),
      Boolean(p.examples?.some(group => group.examples?.length)),
      hasReferences,
      Boolean(p.team?.members?.length || p.reviewConfig?.requiredApprovals),
    ];

    const completed = checks.filter(Boolean).length;
    return Math.round((completed / checks.length) * 100);
  });

  playbookHealthLabel = computed(() => {
    const score = this.playbookHealthScore();
    if (score >= 85) return 'Healthy';
    if (score >= 65) return 'Needs Review';
    return 'At Risk';
  });

  playbookHealthRingOffset = computed(() => {
    return this.playbookHealthRingCircumference * (1 - this.playbookHealthScore() / 100);
  });

  // ============================================================
  // Methods
  // ============================================================

  /**
   * M1(R5): Format a translation mode key into a human-readable label.
   * @param mode - Raw mode key (e.g., "balanced")
   * @returns Display label (e.g., "Balanced")
   */
  getTranslationModeLabel(mode: string): string {
    return getTranslationModeLabel(mode);
  }

  private resolvePlaybookStatus(playbook?: Playbook): PlaybookLifecycleStatus {
    if (!playbook) return 'Draft';
    if (playbook.governance.locked) return 'Locked';
    return playbook.governance.status === 'Active' ? 'Active' : 'Draft';
  }

  /**
   * Update the playbook's translation mode and persist with a version entry.
   * @param mode - New translation mode key to set
   */
  setMode(mode: string) {
    const p = this.playbook();
    if (!p) return;
    this.playbookService.updatePlaybook(p.playbookKey, {
        translationIntent: { ...p.translationIntent, mode: mode as TranslationIntent['mode'] }
    }, `Changed translation mode to ${mode}`);
  }

  /** Toggle the lifecycle status dropdown. */
  toggleStatusMenu(): void {
    if (!this.canEdit() || this.updatingStatus()) return;
    this.showStatusMenu.update(open => !open);
  }

  /** Close the lifecycle status dropdown. */
  closeStatusMenu(): void {
    this.showStatusMenu.set(false);
  }

  /** CSS class suffix for status-specific visual treatment. */
  statusClass(status: PlaybookLifecycleStatus = this.playbookStatus()): string {
    return status.toLowerCase();
  }

  /** Persist a playbook lifecycle status change. */
  async setPlaybookStatus(status: PlaybookLifecycleStatus): Promise<void> {
    const p = this.playbook();
    if (!p || this.updatingStatus()) return;
    if (status === this.playbookStatus()) {
      this.closeStatusMenu();
      return;
    }

    this.updatingStatus.set(true);
    try {
      await this.playbookService.updatePlaybookStatus(p.playbookKey, status);
    } finally {
      this.updatingStatus.set(false);
      this.closeStatusMenu();
    }
  }

  /** Open the destructive confirmation dialog with fresh state. */
  openDeleteDialog(): void {
    this.deleteConfirmName.set('');
    this.orphanedRecordCount.set(0);
    this.forceDeleteConfirmed.set(false);
    this.showDeleteConfirm.set(true);
  }

  /** Close the delete confirmation dialog unless a delete request is active. */
  closeDeleteDialog(): void {
    if (this.deleting()) return;
    this.showDeleteConfirm.set(false);
  }

  /** Select the visible detail tab panel. */
  selectDetailTab(sectionId: string): void {
    this.activeDetailTab.set(sectionId);
  }

  /**
   * Handle version restore events from the version history panel.
   * Updates the playbook with restored content, skipping version creation
   * since the version service already created a restore-version entry.
   * @param restoredContent - Full playbook content from the restored version
   */
  onPlaybookRestored(restoredContent: Playbook): void {
    const p = this.playbook();
    if (!p) return;
    // Update the playbook with restored content, skip versioning since
    // the version was already created by the version service's restoreVersion()
    this.playbookService.updatePlaybook(p.playbookKey, restoredContent, undefined, true);
  }

  /**
   * M6: Format an ISO date string into a short human-readable format (SSR-safe).
   * @param isoString - ISO 8601 date string
   * @returns Formatted date string
   */
  formatDate(isoString: string): string {
    return formatShortDate(isoString);
  }

  /**
   * Export the playbook as a JSON file via the backend export endpoint.
   * Uses fetch+blob+download pattern (same as TMX export in Records).
   */
  exportPlaybook(): void {
    const key = this.playbook()?.playbookKey;
    const name = this.playbook()?.name || key || 'playbook';
    if (!key) return;

    const datePart = new Date().toISOString().split('T')[0];
    const safeName = name.replace(/[^a-zA-Z0-9-_]/g, '_');

    const wsId = this.workspaceService.workspace().id;
    fetch(`${environment.apiUrl}/workspaces/${wsId}/playbooks/${encodeURIComponent(key)}/export`, {
      method: 'POST',
      credentials: 'include',
    })
      .then(r => {
        if (!r.ok) throw new Error(`Export failed: ${r.status}`);
        return r.blob();
      })
      .then(blob => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `playbook-${safeName}-${datePart}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      })
      .catch(err => {
        console.error('[Playbook Export]', err);
        this.toast.error('Export failed. Please try again.');
      });
  }

  /**
   * Delete the playbook after name confirmation and navigate back to library.
   *
   * Two-step flow for playbooks with orphaned records:
   * 1. First attempt: backend returns 409 with orphaned count → show inline warning
   * 2. Second attempt: user checks force-delete checkbox → retry with ?force=true
   */
  async confirmDelete(): Promise<void> {
    const p = this.playbook();
    if (!p || this.deleting()) return;
    if (this.deleteConfirmName().toLowerCase() !== p.name.toLowerCase()) return;

    // If orphaned records were detected and user hasn't confirmed force delete, block
    if (this.orphanedRecordCount() > 0 && !this.forceDeleteConfirmed()) return;

    this.deleting.set(true);
    try {
      await this.playbookService.deletePlaybook(p.playbookKey, this.forceDeleteConfirmed());
      this.router.navigate(['/playbooks']);
    } catch (err: unknown) {
      const httpErr = err as { status?: number; error?: { orphanedCount?: number } };
      if (httpErr.status === 409) {
        // D-13A: Use structured orphanedCount from backend instead of fragile regex parsing
        const count = httpErr.error?.orphanedCount ?? 1;
        this.orphanedRecordCount.set(count);
        this.forceDeleteConfirmed.set(false);
        // No toast — inline warning is shown in the template
      } else {
        this.toast.error('Failed to delete playbook. Please try again.');
      }
    } finally {
      this.deleting.set(false);
    }
  }
}
