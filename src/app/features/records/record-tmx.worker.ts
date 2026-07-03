// ============================================================================
// IMPORT PARSE WORKER — Web Worker for parsing TMX/XLIFF off the main thread
// ============================================================================
// Keeps the UI responsive while parsing files up to ~50MB in the browser.
// For larger files (>50MB), the backend streaming endpoint is used instead.

/// <reference lib="webworker" />

import { parseTMX } from './record-tmx.utils';
import { parseXLIFF } from './record-xliff.utils';
import { detectGranularity } from './record-granularity.utils';
import type { RecordGranularity } from './record-granularity.utils';

export interface TmxWorkerRequest {
    content: string;
    format: 'tmx' | 'xliff';
    sourceLang?: string;
    targetLang?: string;
}

export interface ClassifiedRow {
    sourceText: string;
    targetText: string;
    reason?: string;
    detectedGranularity: RecordGranularity;
}

export interface TmxWorkerResponse {
    type: 'result';
    rows: ClassifiedRow[];
    detectedSourceLang?: string;
    detectedTargetLang?: string;
    warnings: string[];
    skippedCount: number;
    stats: {
        totalRows: number;
        byGranularity: Record<string, number>;
    };
}

export interface TmxWorkerError {
    type: 'error';
    message: string;
}

addEventListener('message', (event: MessageEvent<TmxWorkerRequest>) => {
    try {
        const { content, format, sourceLang, targetLang } = event.data;

        // Parse based on format
        let rawRows: { sourceText: string; targetText: string; reason?: string }[];
        let detectedSourceLang: string | undefined;
        let detectedTargetLang: string | undefined;
        let warnings: string[];
        let skippedCount: number;

        if (format === 'xliff') {
            const result = parseXLIFF(content);
            rawRows = result.rows;
            detectedSourceLang = result.detectedSourceLang;
            detectedTargetLang = result.detectedTargetLang;
            warnings = result.warnings;
            skippedCount = result.skippedCount;
        } else {
            const result = parseTMX(content, sourceLang, targetLang);
            rawRows = result.rows;
            detectedSourceLang = result.detectedSourceLang;
            detectedTargetLang = result.detectedTargetLang;
            warnings = result.warnings;
            skippedCount = result.skippedCount;
        }

        // Classify each row
        const byGranularity: Record<string, number> = {
            TERM: 0, PHRASE: 0, SENTENCE: 0,
        };

        const classifiedRows: ClassifiedRow[] = rawRows.map(row => {
            const granularity = detectGranularity(row.sourceText);
            byGranularity[granularity]++;
            return {
                sourceText: row.sourceText,
                targetText: row.targetText,
                reason: row.reason,
                detectedGranularity: granularity,
            };
        });

        const response: TmxWorkerResponse = {
            type: 'result',
            rows: classifiedRows,
            detectedSourceLang,
            detectedTargetLang,
            warnings,
            skippedCount,
            stats: {
                totalRows: classifiedRows.length,
                byGranularity,
            },
        };

        postMessage(response);
    } catch (err) {
        const errorResponse: TmxWorkerError = {
            type: 'error',
            message: err instanceof Error ? err.message : 'Unknown parsing error',
        };
        postMessage(errorResponse);
    }
});
