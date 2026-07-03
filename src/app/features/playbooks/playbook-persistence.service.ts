import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
    Playbook,
    PlaybookTeam,
    PlaybookTeamMember,
    ReviewConfiguration,
    ReviewStage,
    WorkflowColumn,
    PLAYBOOK_CONTENT_TYPES,
} from './playbook.models';
import { PlaybookService } from './playbook.service';
import { PlaybookFormStateService } from './playbook-form-state.service';
import { PlaybookFormValidationService } from './playbook-form-validation.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { AuthService } from '../auth/auth.service';
import { ToastService } from '../../shared/toast/toast.service';

/**
 * PlaybookPersistenceService — Handles loading/saving playbooks and team building.
 *
 * Component-scoped: provided alongside PlaybookFormStateService in PlaybookFormComponent.
 * Extracted from PlaybookFormComponent to improve single-responsibility.
 */
@Injectable()
export class PlaybookPersistenceService {
    private router = inject(Router);
    private playbookService = inject(PlaybookService);
    private workspaceService = inject(WorkspaceService);
    private authService = inject(AuthService);
    private state = inject(PlaybookFormStateService);
    private validation = inject(PlaybookFormValidationService);
    private toast = inject(ToastService);

    /** Tracks whether a save operation is in progress */
    readonly saving = signal(false);

    /** The playbook key being edited (null for create mode) */
    editingPlaybookKey: string | null = null;

    /** The original primary owner (preserved during edit) */
    originalPrimaryOwner: PlaybookTeamMember | null = null;

    // ========================================================================
    // Load Playbook (Edit Mode)
    // ========================================================================

    /**
     * Load an existing playbook into the form for editing.
     * Deep-clones all nested structures so form mutations don't affect the service state.
     * Performs permission checks and redirects on failure.
     *
     * @param playbookKey — Unique key of the playbook to edit
     * @returns True if the playbook was successfully loaded; false if not found, locked, or no permission
     */
    loadPlaybook(playbookKey: string): boolean {
        const playbook = this.playbookService.getPlaybook(playbookKey);

        if (!playbook) {
            this.router.navigate(['/playbooks']);
            return false;
        }

        // Block editing of system default / locked playbooks
        if (playbook.isSystemDefault || playbook.governance.locked) {
            this.router.navigate(['/playbooks', playbookKey]);
            return false;
        }

        // Permission check: only primary_owner and co_owner
        // TODO [SECURITY]: S10 — This client-side permission check is easily bypassed.
        // The server must enforce edit permissions on every save/update API call.
        const currentMemberId = this.workspaceService.currentMember()?.userId
            || this.authService.currentUserId();
        if (!this.playbookService.canEditPlaybook(playbookKey, currentMemberId)) {
            this.router.navigate(['/playbooks', playbookKey]);
            return false;
        }

        this.editingPlaybookKey = playbookKey;

        // Deep clone to avoid mutating service state
        const clone = structuredClone(playbook);

        // Populate form signal (ensure backward compat: recommendedPhrases may be missing)
        this.state.form.set({
            name: clone.name,
            headline: clone.headline,
            manifesto: clone.manifesto,
            bgTint: clone.bgTint || '',
            language: clone.language,
            content: clone.content,
            translationIntent: clone.translationIntent,
            tone: (() => {
                // Migrate old voiceDosAndDonts → voiceCharacteristics
                // Legacy migration: items without origin → 'llm' (pre-origin items were AI-generated;
                // defaulting to 'llm' allows the edit cascade to review/update them).
                // NOTE: This differs from getContentOrigin() which defaults to 'user' — intentional:
                //   - getContentOrigin() is conservative at runtime (never auto-delete unknown items)
                //   - This migration is for loading legacy data (treat as LLM-generated for cascade)
                let voiceCharacteristics: { statement: string; origin: 'llm' | 'user' }[] = clone.tone.voiceCharacteristics?.map((c: { statement: string; origin?: string }) => ({
                    statement: c.statement,
                    origin: c.origin ? (c.origin as 'llm' | 'user') : 'llm' as const,
                })) || [];
                if (voiceCharacteristics.length === 0 && clone.tone.voiceDosAndDonts?.length) {
                    voiceCharacteristics = clone.tone.voiceDosAndDonts.map((d: { do: string; dont: string }) => ({ statement: d.do, origin: 'user' as const }));
                }
                return {
                    voiceStatement: clone.tone.voiceStatement || '',
                    voiceCharacteristics,
                    pillars: clone.tone.pillars || [],
                };
            })(),
            rules: clone.rules,
            messaging: clone.messaging,
            examples: clone.examples,
            vocabulary: {
                ...clone.vocabulary,
                recommendedPhrases: clone.vocabulary.recommendedPhrases || [],
            },
            references: clone.references,
        });

        // Handle custom content type — keep custom value as the type, pre-fill the input
        const knownTypes = PLAYBOOK_CONTENT_TYPES.map(t => t.value as string);
        if (!knownTypes.includes(clone.content.type)) {
            this.state.customContentType.set(clone.content.type);
        }

        // Load team members (exclude primary owner — shown separately)
        // Backward compat: migrate legacy 'reviewer' role to canReview flag
        if (clone.team) {
            clone.team.members = clone.team.members.map((m: PlaybookTeamMember) => ({
                ...m,
                canReview: m.canReview ?? (m.role === 'reviewer'),
                role: m.role === 'reviewer' ? 'user' as const : m.role,
            }));
            this.originalPrimaryOwner = clone.team.members.find(m => m.role === 'primary_owner') ?? null;
            const nonOwnerMembers = clone.team.members.filter(m => m.role !== 'primary_owner');
            this.state.teamMembers.set(nonOwnerMembers);
        }

        // Load review workflow — prefer column-based format, fall back to legacy flat stages
        if (clone.reviewConfig?.columns?.length) {
            // v2 format: structured columns (each column can have 1+ parallel stages)
            const columns = structuredClone(clone.reviewConfig.columns) as WorkflowColumn[];
            // Ensure every stage has a type (default 'review' for legacy data)
            const migratedColumns = columns.map(col => ({
                ...col,
                stages: col.stages.map(s => ({ ...s, type: s.type || 'review' as const })),
            }));
            this.state.workflowColumns.set(migratedColumns);
            // Also populate legacy flat list for backward compat
            const flatStages = migratedColumns.flatMap(col => col.stages);
            this.state.reviewStages.set(flatStages as ReviewStage[]);
        } else if (clone.reviewConfig?.stages?.length) {
            // Legacy format: flat stage list → wrap each stage in its own single-stage column
            const stages = structuredClone(clone.reviewConfig.stages) as ReviewStage[];
            const migratedStages = stages.map(s => ({ ...s, type: s.type || 'review' as const }));
            this.state.reviewStages.set(migratedStages);
            // Migrate to column structure: each stage becomes a sequential column
            const columns: WorkflowColumn[] = migratedStages.map(stage => ({
                id: `col-${stage.id}`,
                stages: [stage],
            }));
            this.state.workflowColumns.set(columns);
        }

        this.state.originalFormSnapshot.set(this.state.dirtySnapshot());

        // User must provide new change note
        this.state.changeNote.set('');

        return true;
    }

    // ========================================================================
    // Team Building
    // ========================================================================

    /**
     * Build a PlaybookTeam for create mode.
     * The current user is assigned as primary_owner, followed by any
     * additional team members selected in the form.
     *
     * @returns A PlaybookTeam with the current user as primary owner
     * @throws Error if the current user ID cannot be resolved
     */
    buildTeam(): PlaybookTeam {
        const currentMember = this.workspaceService.currentMember();
        const currentUserId = this.authService.currentUserId();

        // B13: Strict null check — memberId must be non-empty
        // Use userId (auth user ID) — must match backend JWT userId for permission checks
        const memberId = currentMember?.userId || currentUserId;
        if (!memberId) {
            throw new Error('Cannot build team: current user ID is not available');
        }

        const primaryOwnerMember: PlaybookTeamMember = {
            memberId,
            memberName: currentMember?.name || this.authService.currentUserName(),
            memberInitials: currentMember?.initials || this.authService.currentUserInitials(),
            role: 'primary_owner',
            canReview: false,
            addedAt: new Date().toISOString(),
            addedByUserId: currentUserId
        };

        return {
            primaryOwnerId: primaryOwnerMember.memberId,
            members: [primaryOwnerMember, ...this.state.teamMembers()]
        };
    }

    /**
     * Build a PlaybookTeam for edit mode.
     * Preserves the existing primary owner and appends the form's team members.
     * B1(R4): Falls back to current user as owner if the primary owner record is missing.
     *
     * @param existingPlaybook — The original playbook being edited (source of existing team)
     * @returns A PlaybookTeam preserving the original primary owner plus form-managed members
     */
    private buildTeamForEdit(existingPlaybook: Playbook): PlaybookTeam {
        const existingTeam = existingPlaybook.team;

        if (!existingTeam) {
            return this.buildTeam();
        }

        // B1(R4): Guard against missing primary owner — fall back to current user as owner
        const primaryOwner = existingTeam.members.find(m => m.role === 'primary_owner');
        if (!primaryOwner) {
            console.warn('Primary owner not found in team — falling back to current user');
            return this.buildTeam();
        }

        return {
            primaryOwnerId: existingTeam.primaryOwnerId,
            members: [primaryOwner, ...this.state.teamMembers()]
        };
    }

    // ========================================================================
    // Review Configuration
    // ========================================================================

    /**
     * Build a ReviewConfiguration from the current form state.
     * Writes BOTH formats for backward compatibility:
     *   - `columns` — preferred v2 format (column-based with parallel branch support)
     *   - `stages`  — legacy flat list (for consumers that only read the flat array)
     *
     * The top-level requiredApprovals reflects the first stage's value.
     */
    private buildReviewConfig(): ReviewConfiguration | undefined {
        const columns = this.state.workflowColumns();

        // Flatten columns → stages for the legacy format
        const flatStages = columns.flatMap(col => col.stages);
        if (flatStages.length === 0) return undefined;

        return {
            requiredApprovals: flatStages[0]?.requiredApprovals ?? 1,
            // Legacy flat list (backward compat)
            stages: flatStages.map(s => ({
                id: s.id,
                name: s.name,
                type: s.type || 'review' as const,
                reviewerIds: [...s.reviewerIds],
                groupIds: [...(s.groupIds ?? [])],
                requiredApprovals: s.requiredApprovals,
            })),
            // v2 structured columns
            columns: columns.map(col => ({
                id: col.id,
                stages: col.stages.map(s => ({
                    id: s.id,
                    name: s.name,
                    type: s.type || 'review' as const,
                    reviewerIds: [...s.reviewerIds],
                    groupIds: [...(s.groupIds ?? [])],
                    requiredApprovals: s.requiredApprovals,
                })),
            })),
        };
    }

    // ========================================================================
    // Save
    // ========================================================================

    /**
     * Persist the form data — handles both create and edit modes.
     * Validates the current step, builds the team, resolves custom content type,
     * then calls the appropriate PlaybookService method.
     * Resets dirty state and navigates to /playbooks on success.
     */
    async save(): Promise<void> {
        if (this.saving()) return;
        this.validation.markStepTouched();
        if (!this.validation.isStepValid()) return;

        this.saving.set(true);
        try {
            const f = this.state.form();
            const note = this.state.changeNote();
            const custom = this.state.customContentType();

            // Apply custom content type if selected
            const contentType = f.content.type === 'custom' && custom.trim()
                ? custom.trim()
                : f.content.type;

            if (this.state.isEditing() && this.editingPlaybookKey) {
                // === EDIT MODE ===
                const existingPlaybook = this.playbookService.getPlaybook(this.editingPlaybookKey);
                if (!existingPlaybook) {
                    this.toast.error('This playbook no longer exists. It may have been deleted by another user.');
                    this.router.navigate(['/playbooks']);
                    return;
                }

                const updatedPartial: Partial<Playbook> = {
                    name: f.name,
                    headline: f.headline,
                    manifesto: f.manifesto,
                    bgTint: f.bgTint,
                    language: f.language,
                    content: { ...f.content, type: contentType },
                    translationIntent: f.translationIntent,
                    tone: f.tone,
                    rules: f.rules,
                    messaging: f.messaging,
                    examples: f.examples,
                    vocabulary: f.vocabulary,
                    references: f.references,
                    team: this.buildTeamForEdit(existingPlaybook),
                    reviewConfig: this.buildReviewConfig(),
                };

                const success = await this.playbookService.updatePlaybook(
                    this.editingPlaybookKey,
                    updatedPartial,
                    note || 'Updated playbook'
                );

                // On conflict (409) or other failure: stay on the form, preserve edits.
                // The service already showed a toast and reloaded the latest server version.
                // The user can re-apply their changes and save again with the fresh version.
                if (!success) return;

                // Reset dirty state so canDeactivate guard won't show "unsaved changes" dialog
                this.state.resetDirtyState();
                this.router.navigate(['/playbooks']);
            } else {
                // === CREATE MODE ===
                const newId = `playbook-${crypto.randomUUID()}`;

                const fullPlaybook: Playbook = {
                    ...f,
                    content: { ...f.content, type: contentType },
                    playbookKey: newId,
                    team: this.buildTeam(),
                    reviewConfig: this.buildReviewConfig(),
                    governance: {
                        versionId: `${newId}-1.0.0`,
                        version: '1.0.0',
                        locked: false,
                        createdByUserId: this.authService.currentUserId(),
                        createdAt: new Date().toISOString(),
                        changeNote: note || 'Initial version',
                        status: 'Active'
                    }
                };

                // savePlaybook returns the server-generated key (backend reassigns playbookKey — S8)
                const serverKey = await this.playbookService.savePlaybook(fullPlaybook);

                // Reset dirty state so canDeactivate guard won't show "unsaved changes" dialog
                this.state.resetDirtyState();
                this.router.navigate(['/playbooks']);
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'An unexpected error occurred while saving.';
            console.error('[PlaybookForm] Save failed:', message);
            this.toast.error('Failed to save playbook. Please try again.');
        } finally {
            this.saving.set(false);
        }
    }
}
