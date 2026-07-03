/**
 * SuggestionWizardComponent -- Modal wizard for reviewing LLM edit-cascade suggestions.
 *
 * When a user edits a playbook's Brand Identity or Voice DNA, the LLM generates
 * suggested changes for downstream sections. Instead of auto-merging, these
 * suggestions are presented in this guided wizard for explicit user review.
 *
 * Wizard flow:
 * 1. Groups: The wizard receives an array of SuggestionGroups, one per category
 *    (e.g., "Tone Profile", "Writing Guidelines", "Key Vocabulary").
 * 2. Categories: Each group is shown one at a time as a "step" in the wizard.
 *    Within each step, suggestions are organized into zones:
 *    - Keep: Items that still fit (informational, no action needed)
 *    - Update: Existing items with suggested rewording (checkbox to accept)
 *    - Add: Brand-new items suggested by the LLM (checkbox to accept)
 *    - Remove: Items that no longer fit (user-items need explicit confirmation)
 * 3. Accept/Skip: The user toggles individual checkboxes or uses "Select all"
 *    per zone. They can also "Skip all" to reject everything in the current group.
 * 4. Navigation: Back/Next buttons move between groups. On the last group,
 *    "Apply" emits the final decisions to the parent component.
 *
 * Zoneless change detection note:
 * Mutating `item.accepted` on an EditSuggestion does not trigger Angular's
 * signal-based change detection. A `toggleRevision` signal is bumped on every
 * checkbox toggle to force computed signals to recalculate.
 *
 * Design: DM Sans Display titles, copper uppercase zone labels, warm-toned
 * article cards with left-border accents, staggered fade-in animations.
 */
import { Component, input, output, signal, computed } from '@angular/core';
import { SuggestionGroup, EditSuggestion, SuggestionCategory } from '../playbook-suggestion.models';

/** User-facing names — must match playbook form section headers + step names */
const CATEGORY_META: Record<SuggestionCategory, {
    title: string; subtitle: string; plural: string;
    stepName: string; sectionNumber: string;
}> = {
    'voice-statement':      { title: 'Your Voice',              subtitle: 'The soul of your playbook — in your own words',                          plural: 'voice statements',      stepName: 'Voice & Tone',  sectionNumber: '01' },
    'voice-characteristic': { title: 'Voice Characteristics',   subtitle: 'Your "We sound like…" statements',                                       plural: 'voice characteristics', stepName: 'Voice & Tone',  sectionNumber: '02' },
    'pillar':               { title: 'Tone Profile',            subtitle: 'Traits like "Friendly" or "Professional" — with intensity & examples',    plural: 'tone traits',           stepName: 'Voice & Tone',  sectionNumber: '03' },
    'rule':                 { title: 'Writing Guidelines',      subtitle: 'Rules like "Use simple language" with priority levels',                   plural: 'guidelines',            stepName: 'Voice & Tone',  sectionNumber: '04' },
    'recommended-phrase':   { title: 'Key Vocabulary',          subtitle: 'Words and phrases to use in your content',                                plural: 'phrases',               stepName: 'Words & Terms', sectionNumber: '01' },
    'forbidden-term':       { title: 'Forbidden Terms',         subtitle: 'Words and expressions to never use',                                     plural: 'terms',                 stepName: 'Words & Terms', sectionNumber: '02' },
    'do-not-translate':     { title: 'Keep in Original',        subtitle: 'Names and terms to keep in their original language',                      plural: 'terms',                 stepName: 'Words & Terms', sectionNumber: '03' },
};

@Component({
    selector: 'app-suggestion-wizard',
    standalone: true,
    templateUrl: './suggestion-wizard.component.html',
    styleUrl: './suggestion-wizard.component.css',
})
export class SuggestionWizardComponent {
    /** All suggestion groups to display */
    readonly groups = input.required<SuggestionGroup[]>();

    /** Emitted when user finishes reviewing and clicks "Apply" */
    readonly applied = output<SuggestionGroup[]>();

    /** Emitted when user dismisses the wizard */
    readonly cancelled = output<void>();

    // ============================================================
    // Signals -- Wizard State
    // ============================================================

    /** Zero-based index of the currently displayed suggestion group */
    readonly currentGroupIndex = signal(0);

    /** Whether the "Keep" zone is collapsed (default: expanded so user sees retained items) */
    readonly keepCollapsed = signal(false);

    /** Content fade state for smooth CSS transitions between category steps */
    readonly contentFading = signal(false);

    /**
     * Revision counter — incremented on every checkbox toggle to force
     * Angular signal consumers to recalculate. Necessary in zoneless mode
     * because mutating `item.accepted` doesn't change any signal value.
     */
    private readonly toggleRevision = signal(0);

    readonly currentGroup = computed(() => this.groups()[this.currentGroupIndex()] ?? null);
    readonly totalGroups = computed(() => this.groups().length);
    readonly isLastGroup = computed(() => this.currentGroupIndex() >= this.totalGroups() - 1);

    /** Filtered views of the current group */
    readonly keepItems = computed(() => {
        this.toggleRevision();
        return this.currentGroup()?.suggestions.filter(s => s.action === 'keep') ?? [];
    });
    readonly updateItems = computed(() => {
        this.toggleRevision();
        return this.currentGroup()?.suggestions.filter(s => s.action === 'update') ?? [];
    });
    readonly addItems = computed(() => {
        this.toggleRevision();
        return this.currentGroup()?.suggestions.filter(s => s.action === 'add') ?? [];
    });
    readonly removeItems = computed(() => {
        this.toggleRevision();
        return this.currentGroup()?.suggestions.filter(s => s.action === 'remove') ?? [];
    });

    /** Whether any remove items are user-created (need explicit confirmation) */
    readonly hasUserRemoves = computed(() =>
        this.removeItems().some(s => s.isUserItem));

    /** User-facing category title and subtitle — matches playbook form section headers */
    readonly categoryMeta = computed(() => {
        const cat = this.currentGroup()?.category;
        return cat ? CATEGORY_META[cat] : { title: 'Suggestions', subtitle: '', plural: 'items', stepName: 'Review', sectionNumber: '' };
    });

    /** Contextual zone labels and hints derived from currentGroup().category */
    readonly zoneLabels = computed(() => {
        const p = this.categoryMeta().plural;

        return {
            keep:       { label: 'Keep as is',     hint: `These ${p} still match your identity. No changes.` },
            update:     { label: 'Reword these',   hint: `You already have these ${p}. We suggest updating the wording.` },
            add:        { label: 'Add these',      hint: `Brand new ${p} we suggest adding to your profile.` },
            removeUser: { label: 'Remove these',   hint: `These ${p} no longer fit. Check the box to confirm removal.` },
            removeLlm:  { label: 'Remove these',   hint: `These ${p} no longer fit your identity and will be replaced.` },
        };
    });

    /** Select-all state per section */
    readonly allUpdatesSelected = computed(() => {
        this.toggleRevision();
        const items = this.updateItems();
        return items.length > 0 && items.every(s => s.accepted);
    });
    readonly allAddsSelected = computed(() => {
        this.toggleRevision();
        const items = this.addItems();
        return items.length > 0 && items.every(s => s.accepted);
    });
    readonly allRemovesSelected = computed(() => {
        this.toggleRevision();
        const items = this.removeItems().filter(s => s.isUserItem);
        return items.length > 0 && items.every(s => s.accepted);
    });

    /** Total accepted suggestions (add + update + remove) across ALL groups */
    readonly acceptedCount = computed(() => {
        this.toggleRevision();
        return this.groups().reduce((sum, g) =>
            sum + g.suggestions.filter(s =>
                (s.action === 'add' || s.action === 'update' || s.action === 'remove') && s.accepted
            ).length, 0);
    });

    // ============================================================
    // Methods -- User Actions
    // ============================================================

    /**
     * Toggle the accepted/skipped state of a single suggestion.
     * Bumps the revision counter to trigger computed signal recalculation.
     * @param item - The suggestion to toggle
     */
    toggleSuggestion(item: EditSuggestion): void {
        item.accepted = !item.accepted;
        this.toggleRevision.update(r => r + 1);
    }

    /** Voice statement uses radio-style choice (Keep current / Use suggestion) */
    setVoiceStatementChoice(item: EditSuggestion, accept: boolean): void {
        item.accepted = accept;
        this.toggleRevision.update(r => r + 1);
    }

    /**
     * Toggle the "Select all" state for an entire action zone.
     * If all items are currently selected, deselects all; otherwise selects all.
     * @param action - Which zone to toggle ('update', 'add', or 'remove')
     */
    toggleAllInSection(action: 'update' | 'add' | 'remove'): void {
        let items: EditSuggestion[];
        let allSelected: boolean;

        switch (action) {
            case 'update':
                items = this.updateItems();
                allSelected = this.allUpdatesSelected();
                break;
            case 'add':
                items = this.addItems();
                allSelected = this.allAddsSelected();
                break;
            case 'remove':
                items = this.removeItems().filter(s => s.isUserItem);
                allSelected = this.allRemovesSelected();
                break;
        }

        const newState = !allSelected;
        items.forEach(s => s.accepted = newState);
        this.toggleRevision.update(r => r + 1);
    }

    /** Navigate to the previous suggestion group with a fade transition */
    onGoBack(): void {
        this.transitionToNext(() => this.currentGroupIndex.update(i => i - 1));
    }

    /**
     * Accept the current group's selections and advance.
     * On the last group, emits all groups with their final accept/skip decisions.
     */
    onAcceptSelected(): void {
        if (this.isLastGroup()) {
            this.applied.emit(this.groups());
        } else {
            this.transitionToNext(() => this.currentGroupIndex.update(i => i + 1));
        }
    }

    /**
     * Skip all suggestions in the current group (set accepted=false) and advance.
     * On the last group, emits all groups with their final decisions.
     */
    onSkipAll(): void {
        const group = this.currentGroup();
        if (group) {
            group.suggestions.forEach(s => {
                if (s.action === 'add' || s.action === 'update' || s.action === 'remove') {
                    s.accepted = false;
                }
            });
        }

        if (this.isLastGroup()) {
            this.applied.emit(this.groups());
        } else {
            this.toggleRevision.update(r => r + 1);
            this.transitionToNext(() => this.currentGroupIndex.update(i => i + 1));
        }
    }

    /** Close the wizard when clicking the backdrop — with confirmation if user has made selections */
    onBackdropClick(event: MouseEvent): void {
        if (event.target === event.currentTarget) {
            this.confirmCancel();
        }
    }

    /** Confirm before discarding selections */
    confirmCancel(): void {
        if (this.currentGroupIndex() > 0) {
            // User has progressed past first step — confirm before discarding
            if (confirm('You have unsaved suggestions. Close without applying?')) {
                this.cancelled.emit();
            }
        } else {
            this.cancelled.emit();
        }
    }

    /** Fade out → change content → fade in */
    private transitionToNext(changeFn: () => void): void {
        this.contentFading.set(true);
        setTimeout(() => {
            changeFn();
            this.contentFading.set(false);
        }, 200);
    }
}
