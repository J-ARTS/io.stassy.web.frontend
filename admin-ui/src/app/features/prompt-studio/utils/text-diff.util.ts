// ============================================================================
// TEXT DIFF UTILITY — Simple line-based diff for version comparison
// ============================================================================
// Minimal implementation of a line-by-line diff algorithm (no external deps).
// Produces DiffLine arrays for display in the diff viewer component.

import type { DiffLine } from '../prompt-studio.models';

/**
 * Compute a line-based diff between two texts.
 * Uses a simple LCS (Longest Common Subsequence) approach.
 */
export function computeDiff(oldText: string, newText: string): DiffLine[] {
    const oldLines = oldText.split('\n');
    const newLines = newText.split('\n');
    const result: DiffLine[] = [];

    // Simple LCS-based diff
    const lcs = lcsMatrix(oldLines, newLines);
    let i = oldLines.length;
    let j = newLines.length;
    const reversed: DiffLine[] = [];

    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && oldLines[i - 1] === newLines[j - 1]) {
            reversed.push({
                type: 'unchanged',
                content: oldLines[i - 1],
                lineNumber: { old: i, new: j },
            });
            i--;
            j--;
        } else if (j > 0 && (i === 0 || lcs[i][j - 1] >= lcs[i - 1][j])) {
            reversed.push({
                type: 'added',
                content: newLines[j - 1],
                lineNumber: { new: j },
            });
            j--;
        } else if (i > 0) {
            reversed.push({
                type: 'removed',
                content: oldLines[i - 1],
                lineNumber: { old: i },
            });
            i--;
        }
    }

    // Reverse to get correct order
    for (let k = reversed.length - 1; k >= 0; k--) {
        result.push(reversed[k]);
    }

    return result;
}

/**
 * Build the LCS length matrix for two line arrays.
 */
function lcsMatrix(a: string[], b: string[]): number[][] {
    const m = a.length;
    const n = b.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            if (a[i - 1] === b[j - 1]) {
                dp[i][j] = dp[i - 1][j - 1] + 1;
            } else {
                dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
            }
        }
    }

    return dp;
}
