import { Injectable, computed, inject } from '@angular/core';
import { PlaybookFormStateService } from './playbook-form-state.service';
import { validateShortField } from './playbook-validation.utils';
import { GroupsService } from '../workspace/groups.service';

/**
 * PlaybookFormValidationService — Step-level validation and dirty-checking.
 *
 * Component-scoped: provided alongside PlaybookFormStateService in PlaybookFormComponent.
 * Extracted from PlaybookFormStateService to isolate validation logic.
 *
 * Contains:
 * - `formErrors` — per-field validation error messages
 * - `isStepValid` — whether the active step passes validation
 * - `hasUnsavedChanges` — dirty-check against the original snapshot
 * - `markTouched` / `markStepTouched` — mark fields to trigger error display
 */

@Injectable()
export class PlaybookFormValidationService {

    private readonly state = inject(PlaybookFormStateService);
    private readonly groupsService = inject(GroupsService);

    // ========================================================================
    // Validation Computeds
    // ========================================================================

    /** Per-field validation errors for the current form state. */
    readonly formErrors = computed(() => {
        const errors: Record<string, string> = {};
        const t = this.state.touched();
        const f = this.state.form();
        if (t['name'] && !f.name.trim()) errors['name'] = 'Playbook name is required';
        if (t['manifesto'] && !f.manifesto.trim()) errors['manifesto'] = 'Manifesto is required';
        if (t['surface']) {
            const surfaceError = this.staticFieldCheck(f.content.surface, 'Surface');
            if (surfaceError) errors['surface'] = surfaceError;
        }
        if (t['audience']) {
            const audienceError = this.staticFieldCheck(f.content.audience, 'Audience');
            if (audienceError) errors['audience'] = audienceError;
        }
        // Workflow validation errors
        if (t['workflow']) {
            const columns = this.state.workflowColumns();
            const emptyReviewStages = columns.flatMap(c => c.stages).filter(s => (s.type === 'review' || s.type === 'gate') && s.reviewerIds.length === 0 && (s.groupIds ?? []).length === 0);
            const emptyInsightsStages = columns.flatMap(c => c.stages).filter(s => s.type === 'insights' && (!s.insightsConfig?.checkTypes?.length));
            const workflowErrors: string[] = [];
            if (emptyReviewStages.length > 0) workflowErrors.push(`${emptyReviewStages.length} review/gate stage(s) have no reviewers or groups assigned`);
            if (emptyInsightsStages.length > 0) workflowErrors.push(`${emptyInsightsStages.length} insights stage(s) have no check types selected`);
            // Warn about groups with zero members assigned to stages
            const allGroupIds = columns.flatMap(c => c.stages).flatMap(s => s.groupIds ?? []);
            const emptyGroups = allGroupIds.filter(gid => {
                const g = this.groupsService.getGroupById(gid);
                return g && g.memberCount === 0;
            });
            if (emptyGroups.length > 0) workflowErrors.push(`${emptyGroups.length} group(s) assigned to stages have no members`);
            if (workflowErrors.length > 0) errors['workflow'] = workflowErrors.join('. ') + '.';
        }
        return errors;
    });

    /** Whether the current step is valid (all required fields filled + static checks pass). */
    readonly isStepValid = computed(() => {
        const step = this.state.currentStep();
        const f = this.state.form();
        switch (step) {
            case 'brand-identity':
                const hasRequiredFields = f.name.trim() !== '' && f.manifesto.trim() !== '' &&
                       f.content.surface.trim() !== '' && f.content.audience.trim() !== '';
                // B7: Prevent saving with literal 'custom' content type and no custom name
                const hasValidContentType = f.content.type !== 'custom' || this.state.customContentType().trim() !== '';
                // Static checks must also pass (min length, no garbage values)
                const surfaceValid = !this.staticFieldCheck(f.content.surface, 'Surface');
                const audienceValid = !this.staticFieldCheck(f.content.audience, 'Audience');
                return hasRequiredFields && hasValidContentType && surfaceValid && audienceValid;
            case 'team': {
                // Validate workflow: review stages need ≥1 reviewer, insights stages need ≥1 check type
                const columns = this.state.workflowColumns();
                for (const col of columns) {
                    for (const stage of col.stages) {
                        if ((stage.type === 'review' || stage.type === 'gate') && stage.reviewerIds.length === 0 && (stage.groupIds ?? []).length === 0) {
                            return false;
                        }
                        if (stage.type === 'insights' && (!stage.insightsConfig?.checkTypes?.length)) {
                            return false;
                        }
                    }
                }
                return true;
            }
            case 'review':
                return true;
            default:
                return true;
        }
    });

    /** Whether the form has been modified compared to its original snapshot. */
    readonly hasUnsavedChanges = computed(() => {
        const isEditing = this.state.isEditing();
        const current = this.state.dirtySnapshot();
        if (isEditing) {
            const snapshot = this.state.originalFormSnapshot();
            return snapshot ? current !== snapshot : false;
        }
        // B5: In create mode, compare full form state against initial empty snapshot.
        // Catches ALL field changes (vocabulary, examples, messaging, etc.)
        // instead of only checking a hardcoded subset of top-level fields.
        return current !== this.state.createModeSnapshot();
    });

    // ========================================================================
    // Touch Helpers
    // ========================================================================

    /**
     * Mark a single field as touched so its error (if any) is displayed.
     *
     * @param field — The field key to mark (e.g. 'name', 'manifesto', 'surface')
     */
    markTouched(field: string): void {
        this.state.touched.update(t => ({ ...t, [field]: true }));
    }

    /**
     * Static field check — delegates to shared utility.
     * Returns error message or null if valid.
     */
    private staticFieldCheck(value: string, fieldName: string): string | null {
        return validateShortField(value, fieldName);
    }

    /** Mark all required fields of the current step as touched (triggers validation display). */
    markStepTouched(): void {
        const step = this.state.currentStep();
        switch (step) {
            case 'brand-identity':
                this.state.touched.update(t => ({ ...t, name: true, manifesto: true, surface: true, audience: true }));
                break;
            case 'team':
                this.state.touched.update(t => ({ ...t, workflow: true }));
                break;
            case 'review':
                this.state.touched.update(t => ({ ...t, changeNote: true }));
                break;
        }
    }
}
