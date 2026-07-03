// ============================================================================
// PLAYBOOK STATIC DATA — Constants, Lookup Maps
//
// Extracted from playbook.models.ts (M5) to keep that file focused on
// interfaces and types. Re-exported from playbook.models.ts for backward
// compatibility.
// ============================================================================

// ============================================================================
// CONTENT TYPE & LANGUAGE OPTIONS
// ============================================================================

/** Available content types for the playbook wizard Step 1 dropdown. 'custom' triggers free-text input. */
export const PLAYBOOK_CONTENT_TYPES = [
    { value: 'marketing', label: 'Marketing' },
    { value: 'support', label: 'Support' },
    { value: 'manual', label: 'Manual / Documentation' },
    { value: 'legal', label: 'Legal' },
    { value: 'app-ui', label: 'App UI' },
    { value: 'display-hmi', label: 'Display / HMI' },
    { value: 'custom', label: 'Custom...' }
] as const;

/** Translation fidelity modes from literal (strict) to creative (transcreation). Shown in Step 1. */
export const TRANSLATION_MODES = [
    { value: 'strict', label: 'Word-for-Word', description: 'Translate as literally as possible' },
    { value: 'faithful', label: 'Close', description: 'Stay close to the original, but sound natural' },
    { value: 'balanced', label: 'Balanced', description: 'Mix of accuracy and natural expression' },
    { value: 'native', label: 'Natural', description: 'Should read as if written in the target language' },
    { value: 'transcreation', label: 'Creative', description: 'Freely adapted for maximum impact' }
] as const;

/** Available languages for the Playbook Language selector (output language for LLM-generated content). */
export const PLAYBOOK_LANGUAGES = [
    { code: 'EN', name: 'English' },
    { code: 'DE', name: 'German' },
    { code: 'FR', name: 'French' },
    { code: 'ES', name: 'Spanish' },
    { code: 'IT', name: 'Italian' },
    { code: 'PT', name: 'Portuguese' },
    { code: 'NL', name: 'Dutch' },
    { code: 'PL', name: 'Polish' },
    { code: 'SV', name: 'Swedish' },
    { code: 'DA', name: 'Danish' },
    { code: 'NO', name: 'Norwegian' },
    { code: 'FI', name: 'Finnish' },
    { code: 'RU', name: 'Russian' },
    { code: 'JA', name: 'Japanese' },
    { code: 'ZH', name: 'Chinese' },
    { code: 'KO', name: 'Korean' },
    { code: 'AR', name: 'Arabic' },
    { code: 'TR', name: 'Turkish' },
    { code: 'CS', name: 'Czech' },
    { code: 'RO', name: 'Romanian' },
    { code: 'HU', name: 'Hungarian' },
    { code: 'EL', name: 'Greek' },
    { code: 'TH', name: 'Thai' },
    { code: 'VI', name: 'Vietnamese' },
    { code: 'UK', name: 'Ukrainian' },
    { code: 'HI', name: 'Hindi' },
] as const;

/** Common patterns that should always be preserved during translation (not user-editable) */
export const COMMON_PRESERVE_PATTERNS = ['numbers', 'units', 'placeholders', 'urls', 'emails', 'dates'] as const;

/** Predefined category names for communication rules / writing guidelines in Step 2 */
export const COMMUNICATION_RULE_CATEGORIES = [
    'Active Language',
    'Sentence Style',
    'Pronouns & Address',
    'Tone Priority',
    'Numbers & Formatting',
    'Reader Engagement',
    'Voice & Style',
    'Words & Phrases',
    'Formatting'
] as const;

// ============================================================================
// COUNTRY → LANGUAGE MAPPING
// ============================================================================

/** Maps lowercase country names to their primary language — used for language auto-detection */
export const COUNTRY_NAME_TO_LANGUAGE: Record<string, string> = {
    'germany': 'German', 'austria': 'German', 'switzerland': 'German',
    'france': 'French', 'spain': 'Spanish', 'italy': 'Italian',
    'portugal': 'Portuguese', 'brazil': 'Portuguese',
    'netherlands': 'Dutch', 'poland': 'Polish', 'sweden': 'Swedish',
    'japan': 'Japanese', 'china': 'Chinese', 'korea': 'Korean',
};

// ============================================================================
// USER GUIDANCE — Suggestions, Placeholders
// ============================================================================

/** Pre-defined guideline categories for Writing Guidelines suggestions */
export const SUGGESTED_GUIDELINES = [
    { category: 'Active Language', guideline: 'Use active voice and dynamic verbs' },
    { category: 'Sentence Style', guideline: 'Keep sentences short and focused on one key message' },
    { category: 'Reader Engagement', guideline: '' },
    { category: 'Pronouns & Address', guideline: '' },
    { category: 'Numbers & Formatting', guideline: '' },
    { category: 'Voice & Style', guideline: '' },
    { category: 'Words & Phrases', guideline: '' },
    { category: 'Tone Priority', guideline: '' },
] as const;

/** Placeholder/inspiration for the Voice Statement textarea */
export const VOICE_STATEMENT_PLACEHOLDER = `Describe your unique voice in your own words. What makes YOUR content sound different?

Example: "We speak like a trusted training partner — direct and encouraging, never preachy. Our words have rhythm: short, punchy, action-first. We celebrate effort over perfection and make every athlete feel like they belong, whether they're running their first 5K or their tenth marathon."`;
