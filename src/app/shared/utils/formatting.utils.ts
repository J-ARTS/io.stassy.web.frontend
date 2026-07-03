/**
 * Shared formatting utilities used across workspace components.
 * Centralizes common formatting logic to ensure consistency and reduce duplication.
 */

/**
 * Format a date string as a relative time (e.g., "5m ago", "yesterday")
 * Returns empty string for invalid or missing dates
 */
export function formatRelativeTime(dateStr: string | undefined): string {
    if (!dateStr) return '';

    const date = new Date(dateStr);
    // Validate that the date is valid (Invalid Date returns NaN for getTime())
    if (isNaN(date.getTime())) return '';

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return 'yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * M6: Format an ISO date string as a short absolute date (e.g., "Feb 26, 2026").
 * Safe for SSR — uses absolute format to avoid hydration mismatches.
 * Returns em-dash for invalid or missing dates.
 */
export function formatShortDate(isoString: string | undefined): string {
    if (!isoString) return '\u2014';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '\u2014';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * M6: Format an ISO date string as a short date with time (e.g., "Feb 26, 2026, 3:45 PM").
 * Used in review and audit contexts where time matters.
 * Returns em-dash for invalid or missing dates.
 */
export function formatShortDateTime(isoString: string | undefined): string {
    if (!isoString) return '\u2014';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '\u2014';
    return d.toLocaleString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric',
        hour: 'numeric', minute: '2-digit',
    });
}

/**
 * Get activity category from activity type
 */
export function getActivityCategory(type: string): 'translation' | 'memory' | 'playbook' | 'team' {
    if (type === 'translation_completed' || type === 'translation_approved' || type === 'translation_rejected') {
        return 'translation';
    }
    if (type === 'memory_created' || type === 'memory_learned' || type === 'memory_updated' || type === 'import_batch_completed') {
        return 'memory';
    }
    if (type === 'playbook_created' || type === 'playbook_version_created') {
        return 'playbook';
    }
    return 'team';
}

/**
 * Avatar gradient presets for consistent styling
 */
const AVATAR_GRADIENTS = [
    'linear-gradient(135deg, var(--copper-dark), var(--copper-light))',
    'linear-gradient(135deg, var(--slate-600), var(--slate-400))',
    'linear-gradient(135deg, var(--status-success), var(--activity-teal))',
    'linear-gradient(135deg, var(--status-info), var(--activity-blue))',
    'linear-gradient(135deg, #7C3AED, var(--activity-purple))',
    'linear-gradient(135deg, var(--status-error), var(--activity-rose))',
];

/**
 * Get avatar gradient based on identifier string (name or initials)
 * Returns consistent gradient for the same input
 */
export function getAvatarGradient(identifier: string | undefined): string {
    const safeIdentifier = identifier || 'U';
    const index = safeIdentifier.charCodeAt(0) % AVATAR_GRADIENTS.length;
    return AVATAR_GRADIENTS[index];
}

/**
 * M1(R5): Get a human-readable label for a translation mode value.
 * Consolidates 3 duplicate implementations (playbooks.component, playbook-detail, playbook-form-state).
 * Case-insensitive lookup with fallback to the raw mode string.
 */
const TRANSLATION_MODE_LABELS: Record<string, string> = {
    'strict': 'Word-for-Word',
    'faithful': 'Close',
    'balanced': 'Balanced',
    'native': 'Natural',
    'transcreation': 'Creative',
};

export function getTranslationModeLabel(mode: string): string {
    return TRANSLATION_MODE_LABELS[mode.toLowerCase()] || mode;
}

/**
 * Email validation regex pattern
 * More robust validation that checks:
 * - Local part: alphanumeric, dots, hyphens, underscores, plus signs
 * - Domain: at least 2 characters
 * - TLD: at least 2 letters
 */
export const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

/**
 * Validate email address format
 */
export function isValidEmail(email: string): boolean {
    if (!email) return false;
    const trimmed = email.trim();
    // Additional length check - emails should be reasonable length
    if (trimmed.length < 5 || trimmed.length > 254) return false;
    return EMAIL_REGEX.test(trimmed);
}

/**
 * Format file size to human-readable string (e.g., "2.1 KB", "5.3 MB")
 */
export function formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

/**
 * Get file extension from filename (lowercase)
 */
export function getFileExtension(filename: string): string {
    return filename.split('.').pop()?.toLowerCase() || '';
}

/**
 * Escape HTML special characters to prevent XSS
 */
export function escapeHtml(str: string): string {
    const map: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    };
    return str.replace(/[&<>"']/g, c => map[c] || c);
}

/**
 * Escape special regex characters in a string
 */
export function escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Truncate text to a maximum length with ellipsis
 * @param text - The text to truncate
 * @param maxLength - Maximum length including ellipsis
 * @returns Truncated text with '...' if exceeded
 */
export function truncateText(text: string, maxLength: number): string {
    if (!text || text.length <= maxLength) return text || '';
    return text.substring(0, maxLength - 3) + '...';
}

/**
 * Filter items by a search query across multiple fields
 * @param items - Array of items to filter
 * @param query - Search query string
 * @param getSearchableText - Function to extract searchable text from an item
 * @returns Filtered array
 */
export function filterByQuery<T>(
    items: T[],
    query: string,
    getSearchableText: (item: T) => string
): T[] {
    const normalizedQuery = query?.toLowerCase().trim();
    if (!normalizedQuery) return items;

    return items.filter(item =>
        getSearchableText(item).toLowerCase().includes(normalizedQuery)
    );
}

/**
 * Highlight search query matches in text with <mark> tags.
 * Returns HTML string - must be sanitized before rendering.
 *
 * SECURITY: Uses multi-layer XSS prevention:
 * 1. escapeHtml() sanitizes the base text first
 * 2. escapeRegex() prevents regex injection in query
 * 3. Only <mark> tag is injected (no user input in attributes)
 *
 * @param text - Text to highlight matches in
 * @param query - Search query to highlight
 * @returns HTML string with <mark> tags around matches
 */
export function highlightMatches(text: string, query: string): string {
    const escaped = escapeHtml(text);

    if (!query?.trim()) {
        return escaped;
    }

    const safeQuery = escapeRegex(query);
    const regex = new RegExp(`(${safeQuery})`, 'gi');

    return escaped.replace(regex, '<mark class="highlight">$1</mark>');
}
