// ============================================
// JSON Diff Utility for Playbook Versioning
// ============================================

import { PlaybookDiffItem } from '../models';

/** Maximum recursion depth to prevent stack overflow on deeply nested objects */
const MAX_DIFF_DEPTH = 50;

/**
 * Compute a diff between two JSON objects.
 * Returns an array of changes with paths, operations, and before/after values.
 * Recursion is limited to MAX_DIFF_DEPTH to prevent stack overflow.
 */
export function computeJsonDiff(
    before: unknown,
    after: unknown,
    path = '',
    depth = 0
): PlaybookDiffItem[] {
    const diffs: PlaybookDiffItem[] = [];

    // Depth limit reached - treat as opaque replacement
    if (depth >= MAX_DIFF_DEPTH) {
        if (before !== after) {
            diffs.push({
                path: path || 'root',
                op: 'replace',
                before,
                after,
                section: getSectionFromPath(path)
            });
        }
        return diffs;
    }

    // Both null/undefined
    if (before == null && after == null) {
        return diffs;
    }

    // Added (before was null/undefined)
    if (before == null && after != null) {
        diffs.push({
            path: path || 'root',
            op: 'add',
            after,
            section: getSectionFromPath(path)
        });
        return diffs;
    }

    // Removed (after is null/undefined)
    if (before != null && after == null) {
        diffs.push({
            path: path || 'root',
            op: 'remove',
            before,
            section: getSectionFromPath(path)
        });
        return diffs;
    }

    // Different types
    if (typeof before !== typeof after) {
        diffs.push({
            path: path || 'root',
            op: 'replace',
            before,
            after,
            section: getSectionFromPath(path)
        });
        return diffs;
    }

    // Arrays
    if (Array.isArray(before) && Array.isArray(after)) {
        return diffArrays(before, after, path, depth);
    }

    // Objects
    if (typeof before === 'object' && typeof after === 'object') {
        return diffObjects(before as Record<string, unknown>, after as Record<string, unknown>, path, depth);
    }

    // Primitives
    if (before !== after) {
        diffs.push({
            path: path || 'root',
            op: 'replace',
            before,
            after,
            section: getSectionFromPath(path)
        });
    }

    return diffs;
}

/**
 * Diff two objects, recursively comparing their keys.
 */
function diffObjects(
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    path: string,
    depth: number
): PlaybookDiffItem[] {
    const diffs: PlaybookDiffItem[] = [];
    const allKeys = new Set([...Object.keys(before), ...Object.keys(after)]);

    for (const key of allKeys) {
        const newPath = path ? `${path}.${key}` : key;
        const hasBefore = key in before;
        const hasAfter = key in after;

        if (hasBefore && hasAfter) {
            // Key exists in both - recurse
            diffs.push(...computeJsonDiff(before[key], after[key], newPath, depth + 1));
        } else if (hasBefore && !hasAfter) {
            // Key removed
            diffs.push({
                path: newPath,
                op: 'remove',
                before: before[key],
                section: getSectionFromPath(newPath)
            });
        } else if (!hasBefore && hasAfter) {
            // Key added
            diffs.push({
                path: newPath,
                op: 'add',
                after: after[key],
                section: getSectionFromPath(newPath)
            });
        }
    }

    return diffs;
}

/**
 * Diff two arrays, using index-based comparison.
 * For more sophisticated array diffing (e.g., by ID), this could be extended.
 */
function diffArrays(
    before: unknown[],
    after: unknown[],
    path: string,
    depth: number
): PlaybookDiffItem[] {
    const diffs: PlaybookDiffItem[] = [];
    const maxLength = Math.max(before.length, after.length);

    for (let i = 0; i < maxLength; i++) {
        const newPath = `${path}[${i}]`;
        const hasBefore = i < before.length;
        const hasAfter = i < after.length;

        if (hasBefore && hasAfter) {
            // Index exists in both - recurse
            diffs.push(...computeJsonDiff(before[i], after[i], newPath, depth + 1));
        } else if (hasBefore && !hasAfter) {
            // Index removed (array shrunk)
            diffs.push({
                path: newPath,
                op: 'remove',
                before: before[i],
                section: getSectionFromPath(newPath)
            });
        } else if (!hasBefore && hasAfter) {
            // Index added (array grew)
            diffs.push({
                path: newPath,
                op: 'add',
                after: after[i],
                section: getSectionFromPath(newPath)
            });
        }
    }

    return diffs;
}

/**
 * Extract human-readable section name from a path.
 * Maps playbook paths to friendly section names.
 */
export function getSectionFromPath(path: string): string {
    // Extract the top-level key
    const topLevel = path.split('.')[0].split('[')[0];

    const sectionMap: Record<string, string> = {
        'name': 'General',
        'playbookKey': 'General',
        'headline': 'General',
        'manifesto': 'General',
        'description': 'General',
        'status': 'General',
        'bgTint': 'General',
        'content': 'Content',
        'tone': 'Tone',
        'rules': 'Rules',
        'messaging': 'Messaging',
        'examples': 'Examples',
        'vocabulary': 'Vocabulary',
        'constraints': 'Vocabulary',          // backwards-compatible mapping
        'terminology': 'Terminology',
        'pronounPolicies': 'Vocabulary',
        'preferredTerminology': 'Vocabulary',
        'translationIntent': 'Translation',
        'references': 'References',
        'governance': 'Governance',
        'team': 'Team',
        'sourceLanguages': 'Languages',
        'targetLanguages': 'Languages',
        'targetAudiences': 'Audience',
        'channels': 'Channels'
    };

    return sectionMap[topLevel] || 'Other';
}

/**
 * Format a path for human-readable display.
 * e.g., "tone.pillars[2].description" -> "Tone > Pillars > Item 3 > Description"
 */
export function formatDiffPath(path: string): string {
    return path
        .split('.')
        .map(segment => {
            // Handle array indices
            const arrayMatch = segment.match(/^(\w+)\[(\d+)\]$/);
            if (arrayMatch) {
                const [, key, index] = arrayMatch;
                return `${formatKey(key)} > Item ${parseInt(index) + 1}`;
            }
            // Handle just array index (like [0] at the end)
            const indexMatch = segment.match(/^\[(\d+)\]$/);
            if (indexMatch) {
                return `Item ${parseInt(indexMatch[1]) + 1}`;
            }
            return formatKey(segment);
        })
        .join(' > ');
}

/**
 * Format a key to be human-readable.
 * e.g., "targetAudiences" -> "Target Audiences"
 */
function formatKey(key: string): string {
    return key
        // Insert space before uppercase letters
        .replace(/([A-Z])/g, ' $1')
        // Capitalize first letter
        .replace(/^./, str => str.toUpperCase())
        // Trim extra spaces
        .trim();
}

/**
 * Summarize a diff into a human-readable string.
 * e.g., "3 changes in Rules, 1 in Tone"
 */
export function summarizeDiff(diff: PlaybookDiffItem[]): string {
    if (diff.length === 0) {
        return 'No changes';
    }

    // Group by section
    const sectionCounts = new Map<string, number>();
    for (const item of diff) {
        const section = item.section || 'Other';
        sectionCounts.set(section, (sectionCounts.get(section) || 0) + 1);
    }

    // Format summary
    const parts: string[] = [];
    for (const [section, count] of sectionCounts.entries()) {
        parts.push(`${count} in ${section}`);
    }

    return parts.join(', ');
}

/**
 * Get a concise description of a single diff item.
 */
export function describeDiffItem(item: PlaybookDiffItem): string {
    const formattedPath = formatDiffPath(item.path);

    switch (item.op) {
        case 'add':
            return `Added ${formattedPath}`;
        case 'remove':
            return `Removed ${formattedPath}`;
        case 'replace':
            return `Changed ${formattedPath}`;
        default:
            return `Modified ${formattedPath}`;
    }
}

/**
 * Filter diff items by section.
 */
export function getDiffBySection(diff: PlaybookDiffItem[], section: string): PlaybookDiffItem[] {
    return diff.filter(item => item.section === section);
}

/**
 * Get unique sections from a diff.
 */
export function getUniqueSections(diff: PlaybookDiffItem[]): string[] {
    const sections = new Set<string>();
    for (const item of diff) {
        if (item.section) {
            sections.add(item.section);
        }
    }
    return Array.from(sections).sort();
}
