// ============================================================================
// SUGGESTION WIZARD — Data model for edit-cascade review flow
// ============================================================================
// When a user edits a playbook's brand identity, the LLM generates suggestions
// for updating Voice DNA and Vocabulary. Instead of auto-merging, these
// suggestions are presented in a guided wizard for user review.
//
// Phase B: Wizard shows new LLM suggestions (add) + marks old LLM items (remove)
// Phase C: Wizard also shows user-item update suggestions with reasoning

/** Actions the LLM can suggest for an existing or new item */
export type SuggestionAction = 'add' | 'update' | 'remove' | 'keep';

/** Categories that map to playbook sections */
export type SuggestionCategory =
    | 'voice-statement'
    | 'voice-characteristic'
    | 'pillar'
    | 'rule'
    | 'recommended-phrase'
    | 'forbidden-term'
    | 'do-not-translate';

/**
 * Single suggestion that the user reviews in the wizard.
 *
 * - `add`: New item suggested by LLM → user can accept/skip
 * - `update`: Existing item with a suggested modification → user can accept/skip
 * - `remove`: Existing LLM item that will be replaced → informational
 * - `keep`: Existing user item that still fits → informational (Phase C: with reasoning)
 */
export interface EditSuggestion {
    /** Unique ID for tracking (e.g., 'pillar-0', 'rule-2') */
    readonly id: string;

    /** What the LLM suggests doing with this item */
    readonly action: SuggestionAction;

    /** Display name (e.g., pillar name, term, category) */
    readonly label: string;

    /** Short description of the suggested item */
    readonly description?: string;

    /** LLM reasoning for this suggestion */
    readonly reason: string;

    /** The existing item being reviewed (for 'update', 'remove', 'keep') */
    readonly existingItem?: unknown;

    /** The new/updated item (for 'add', 'update') */
    readonly suggestedItem?: unknown;

    /** Whether this is a user-created item (origin:'user') */
    readonly isUserItem: boolean;

    /** User's decision — true = accept, false = skip (default: true for 'add') */
    accepted: boolean;
}

/**
 * Grouped suggestions for one category in the wizard.
 * Each group becomes one "step" in the guided wizard.
 */
export interface SuggestionGroup {
    /** Which playbook section this group affects */
    readonly category: SuggestionCategory;

    /** Human-readable title (e.g., "Tone Pillars", "Communication Rules") */
    readonly title: string;

    /** Icon/emoji for the category header */
    readonly icon: string;

    /** All suggestions for this category */
    readonly suggestions: EditSuggestion[];

    /**
     * Whether this group was built from a full Edit Review response (Phase C).
     * Phase C groups use granular update/remove per item.
     * Phase B groups (reviewMode=false) use bulk replace: remove all LLM items + add new.
     * Vocabulary groups (recommended-phrase, forbidden-term, do-not-translate) are always add-only.
     */
    readonly reviewMode?: boolean;
}
