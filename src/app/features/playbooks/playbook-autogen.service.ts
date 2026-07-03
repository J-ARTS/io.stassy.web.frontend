/**
 * PlaybookAutogenService — Auto-generates playbook content from uploaded documents.
 *
 * Uploads the document to the backend API for extraction + LLM analysis,
 * then maps the response to the form-friendly AutoGenResult shape.
 * When the backend is unavailable, the error propagates to the orchestrator
 * which shows a user-friendly message.
 *
 * Singleton service (providedIn: 'root') — shared across all playbook form instances.
 */

import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { timeout } from 'rxjs/operators';
import { ApiService } from '../../core/services/api.service';
import { AutoGenResult } from './playbook.models';
import { logger } from '../../shared/utils/logger.util';

/** Backend POST /playbooks/auto-generate response (after envelope unwrap by ApiService) */
interface BackendAutogenResponse {
    identity: {
        name?: string;
        headline?: string;
        manifesto?: string;
        contentType?: string;
        audience?: string;
        surface?: string;
        detectedLanguage?: string;
        recommendedApproach?: 'native' | 'faithful' | 'balanced' | 'strict' | 'transcreation';
        approachReason?: string;
    };
    voice: {
        voiceStatement?: string;
        voiceCharacteristics?: { statement: string }[];
        traits?: {
            name: string;
            description: string;
            intensity?: 'subtle' | 'moderate' | 'strong';
            examplePhrases?: string[];
        }[];
        guidelines?: {
            category: string;
            guideline: string;
            priority?: 'must' | 'should' | 'nice-to-have';
        }[];
    };
    vocabulary: {
        wordsToUse?: { category: string; terms: string[] }[];
        wordsToAvoid?: { term: string; reason: string }[];
        keepInOriginal?: string[];
        translationExamples?: { category: string; examples: { source: string; translated: string; note: string }[] }[];
        keyPhrases?: { category: string; pairs: { source: string; translated: string }[] }[];
    };
    confidence: number;
    documentChars?: number;
    warnings?: string[];
}

/**
 * Service for auto-generating playbook content from uploaded documents.
 *
 * Uploads file to backend API for extraction + LLM analysis.
 * Errors propagate to the orchestrator for user-friendly display.
 */
@Injectable({ providedIn: 'root' })
export class PlaybookAutogenService {
    private api = inject(ApiService);

    /**
     * Upload a file to the backend for extraction + LLM analysis,
     * then map the result to AutoGenResult for form filling.
     *
     * @throws Error when the backend is unavailable or returns an error
     */
    async parseAndGenerate(file: File): Promise<AutoGenResult> {
        const formData = new FormData();
        formData.append('file', file, file.name);

        const result = await firstValueFrom(
            this.api.post<BackendAutogenResponse>('/playbooks/auto-generate', formData).pipe(
                timeout(120_000), // 120s — backend has 90s LLM timeout + extraction time
            ),
        );

        if (result && result.identity && result.voice) {
            return { ...this.mapBackendResponseToAutoGen(result), source: 'api' as const };
        }

        throw new Error('Backend returned an incomplete response');
    }

    /**
     * Map the backend auto-generate response → AutoGenResult for the form.
     * Backend uses { identity, voice, vocabulary } structure;
     * AutoGenResult uses { identity, tone, rules, vocabulary, messaging, examples }.
     */
    private mapBackendResponseToAutoGen(r: BackendAutogenResponse): AutoGenResult {
        return {
            identity: {
                name: r.identity?.name || undefined,
                headline: r.identity?.headline || undefined,
                manifesto: r.identity?.manifesto || undefined,
                contentType: r.identity?.contentType || undefined,
                audience: r.identity?.audience || undefined,
                surface: r.identity?.surface || undefined,
                detectedLanguage: r.identity?.detectedLanguage || undefined,
                recommendedApproach: r.identity?.recommendedApproach || undefined,
                approachReason: r.identity?.approachReason || undefined,
            },
            tone: {
                voiceStatement: r.voice?.voiceStatement || undefined,
                voiceCharacteristics: r.voice?.voiceCharacteristics || undefined,
                pillars: r.voice?.traits?.map(t => ({
                    name: t.name,
                    description: t.description,
                    intensity: t.intensity || 'moderate',
                    examplePhrases: t.examplePhrases || [],
                })),
            },
            rules: r.voice?.guidelines?.map(g => ({
                category: g.category,
                guideline: g.guideline,
                priority: g.priority || 'should',
            })),
            vocabulary: {
                doNotTranslate: r.vocabulary?.keepInOriginal,
                forbiddenTerms: r.vocabulary?.wordsToAvoid,
                recommendedPhrases: r.vocabulary?.wordsToUse?.map(w => ({
                    category: w.category,
                    terms: w.terms,
                })),
                pronounPolicies: undefined,
            },
            messaging: r.vocabulary?.keyPhrases?.map(kp => ({
                type: kp.category,
                examples: kp.pairs.map(p => ({ source: p.source, translated: p.translated })),
            })),
            examples: r.vocabulary?.translationExamples?.map(te => ({
                category: te.category,
                examples: te.examples.map(e => ({
                    source: e.source,
                    translated: e.translated,
                    note: e.note || '',
                })),
            })),
            confidence: r.confidence ?? 0.5,
        };
    }
}
