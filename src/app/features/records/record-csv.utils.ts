// ============================================================================
// RECORD CSV UTILS — Pure CSV parsing functions for import/export
// ============================================================================
// Extracted from records.component.ts for reusability and testability.

import type { ParsedImportRow } from './record.models';

/**
 * Parse a single CSV line, handling quoted fields and escaped quotes.
 * Supports RFC 4180 style: fields may be enclosed in double-quotes,
 * and doubled quotes ("") within a field represent a literal quote.
 */
export function parseCSVLine(line: string): string[] {
    const values: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];

        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            values.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }

    values.push(current.trim());
    return values;
}

/**
 * Parse CSV content into structured import rows.
 * Auto-detects and skips header rows. Expects at least 2 columns
 * (sourceText, targetText) with an optional 3rd column (reason).
 */
export function parseCSV(content: string): ParsedImportRow[] {
    const lines = content.split(/\r?\n/).filter(line => line.trim());
    const rows: ParsedImportRow[] = [];

    // Skip header if present - check for common header patterns
    let startIndex = 0;
    if (lines.length > 0) {
        const firstLine = lines[0].toLowerCase();
        // More specific header detection: look for column header patterns
        // Must start with typical header names or contain both "source" and "target" at start of columns
        const isLikelyHeader =
            firstLine.startsWith('sourcetext') ||
            firstLine.startsWith('"sourcetext') ||
            firstLine.startsWith('source,') ||
            firstLine.startsWith('"source",') ||
            (firstLine.includes('sourcetext') && firstLine.includes('targettext'));
        if (isLikelyHeader) {
            startIndex = 1;
        }
    }

    for (let i = startIndex; i < lines.length; i++) {
        const line = lines[i];
        const values = parseCSVLine(line);

        if (values.length >= 2 && values[0] && values[1]) {
            rows.push({
                sourceText: values[0],
                targetText: values[1],
                reason: values[2] || undefined
            });
        }
    }

    return rows;
}
