// ============================================================================
// AVATAR UTILITIES — Deterministic gradient assignment for user avatars
// ============================================================================

/** Predefined CSS gradient palette for user avatar backgrounds. */
const AVATAR_GRADIENTS = [
    'linear-gradient(135deg, var(--copper-dark), var(--copper-light))',
    'linear-gradient(135deg, #6366f1, #818cf8)',
    'linear-gradient(135deg, #10b981, #34d399)',
    'linear-gradient(135deg, #f59e0b, #fbbf24)',
    'linear-gradient(135deg, #ec4899, #f472b6)',
];

/**
 * Return a deterministic CSS gradient for a user's avatar based on their name.
 * Uses the first character's char code modulo the palette size so the same
 * name always produces the same gradient.
 *
 * @param name — User display name (at least one character)
 * @returns CSS linear-gradient string for use as a background style
 */
export function getAvatarGradient(name: string): string {
    return AVATAR_GRADIENTS[name.charCodeAt(0) % AVATAR_GRADIENTS.length];
}
