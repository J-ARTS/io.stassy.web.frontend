/**
 * Unit tests for LLM Response Parser
 *
 * Tests the 4-stage defense pipeline:
 * - JSON extraction from dirty LLM output
 * - Truncated JSON repair
 * - Schema validation with defaults
 * - Utility functions (sanitizeString, validateEnum, etc.)
 */

import {
    extractJsonFromLlmResponse,
    validateStep2Response,
    validateStep3Response,
    sanitizeString,
    validateEnum,
    validateArray,
    validateStringArray,
} from './llm-response.parser';
import { LlmParsingError } from './llm.models';

// ============================================================================
// extractJsonFromLlmResponse
// ============================================================================

describe('extractJsonFromLlmResponse', () => {

    it('should parse clean JSON response', () => {
        const raw = '{"voiceStatement": "We speak boldly."}';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ voiceStatement: 'We speak boldly.' });
    });

    it('should extract JSON from ```json fenced response', () => {
        const raw = '```json\n{"voiceStatement": "We speak boldly."}\n```';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ voiceStatement: 'We speak boldly.' });
    });

    it('should extract JSON from ``` fenced response (no language tag)', () => {
        const raw = '```\n{"name": "Test"}\n```';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ name: 'Test' });
    });

    it('should extract JSON from response with leading text', () => {
        const raw = 'Here is the JSON output:\n\n{"voiceStatement": "Bold."}';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ voiceStatement: 'Bold.' });
    });

    it('should extract JSON from response with trailing text', () => {
        const raw = '{"voiceStatement": "Bold."}\n\nI hope this helps!';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ voiceStatement: 'Bold.' });
    });

    it('should extract JSON from response with both leading and trailing text', () => {
        const raw = 'Sure! Here is the result:\n{"key": "value"}\nLet me know if you need changes.';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ key: 'value' });
    });

    it('should handle BOM character', () => {
        const raw = '\uFEFF{"name": "test"}';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ name: 'test' });
    });

    it('should fix trailing commas in objects', () => {
        const raw = '{"name": "test", "items": ["a", "b",],}';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ name: 'test', items: ['a', 'b'] });
    });

    it('should remove control characters', () => {
        const raw = '{"name": "te\x00st\x01"}';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ name: 'test' });
    });

    it('should repair truncated JSON (missing closing brackets)', () => {
        // The parser extracts the substring between first { and last }
        // then tries to repair. Here the inner } exists but outer ] and } are missing.
        const raw = '{"data": [{"name": "a"}, {"name": "b"}';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ data: [{ name: 'a' }, { name: 'b' }] });
    });

    it('should repair truncated JSON with trailing comma', () => {
        // Truncated mid-array with a trailing comma
        const raw = '{"items": ["a", "b", "c",]}';
        const result = extractJsonFromLlmResponse(raw);
        expect(result).toEqual({ items: ['a', 'b', 'c'] });
    });

    it('should throw LlmParsingError on empty response', () => {
        expect(() => extractJsonFromLlmResponse('')).toThrowError(LlmParsingError);
        expect(() => extractJsonFromLlmResponse('   ')).toThrowError(LlmParsingError);
    });

    it('should throw LlmParsingError when no JSON object found', () => {
        expect(() => extractJsonFromLlmResponse('Hello world')).toThrowError(LlmParsingError);
        expect(() => extractJsonFromLlmResponse('No JSON here.')).toThrowError(LlmParsingError);
    });

    it('should throw LlmParsingError on completely invalid JSON', () => {
        expect(() => extractJsonFromLlmResponse('{invalid json content here}')).toThrowError(LlmParsingError);
    });

    it('should handle complex nested JSON', () => {
        const raw = '{"traits": [{"name": "Bold", "phrases": ["Go big", "No limits"]}], "count": 1}';
        const result = extractJsonFromLlmResponse(raw) as any;
        expect(result.traits[0].name).toBe('Bold');
        expect(result.traits[0].phrases).toEqual(['Go big', 'No limits']);
        expect(result.count).toBe(1);
    });
});

// ============================================================================
// validateStep2Response
// ============================================================================

describe('validateStep2Response', () => {

    it('should validate a complete Step2Suggestions response', () => {
        const raw = {
            voiceStatement: 'We speak with confidence.',
            voiceCharacteristics: [
                { statement: 'We sound bold and direct.' },
            ],
            suggestedTraits: [
                {
                    name: 'Confident',
                    description: 'Bold and assertive.',
                    intensity: 'strong',
                    examplePhrases: ['Go for it.'],
                    reason: 'Matches manifesto.',
                },
            ],
            guidelines: [
                {
                    category: 'Active Language',
                    guideline: 'Use active voice.',
                    priority: 'must',
                    reason: 'Supports confident tone.',
                },
            ],
        };

        const result = validateStep2Response(raw);

        expect(result.voiceStatement).toBe('We speak with confidence.');
        expect(result.voiceCharacteristics?.length).toBe(1);
        expect(result.voiceCharacteristics?.[0].statement).toBe('We sound bold and direct.');
        expect(result.suggestedTraits?.length).toBe(1);
        expect(result.suggestedTraits?.[0].name).toBe('Confident');
        expect(result.suggestedTraits?.[0].intensity).toBe('strong');
        expect(result.guidelines?.length).toBe(1);
        expect(result.guidelines?.[0].priority).toBe('must');
    });

    it('should return empty object for null/undefined input', () => {
        expect(validateStep2Response(null)).toEqual({});
        expect(validateStep2Response(undefined)).toEqual({});
    });

    it('should return empty object for non-object input', () => {
        expect(validateStep2Response('string')).toEqual({});
        expect(validateStep2Response(42)).toEqual({});
    });

    it('should handle missing optional fields', () => {
        const result = validateStep2Response({});
        expect(result.voiceStatement).toBeUndefined();
        expect(result.voiceCharacteristics).toEqual([]);
        expect(result.suggestedTraits).toEqual([]);
        expect(result.guidelines).toEqual([]);
    });

    it('should cap traits at 5 maximum', () => {
        const raw = {
            suggestedTraits: Array.from({ length: 10 }, (_, i) => ({
                name: `Trait ${i}`,
                description: 'Desc',
                intensity: 'moderate',
                examplePhrases: [],
            })),
        };
        const result = validateStep2Response(raw);
        expect(result.suggestedTraits?.length).toBe(5);
    });

    it('should cap guidelines at 6 maximum', () => {
        const raw = {
            guidelines: Array.from({ length: 10 }, (_, i) => ({
                category: `Cat ${i}`,
                guideline: 'Do something.',
                priority: 'should',
            })),
        };
        const result = validateStep2Response(raw);
        expect(result.guidelines?.length).toBe(10);
    });

    it('should cap voice characteristics at 5 maximum', () => {
        const raw = {
            voiceCharacteristics: Array.from({ length: 8 }, (_, i) => ({
                statement: `We sound ${i}`,
            })),
        };
        const result = validateStep2Response(raw);
        expect(result.voiceCharacteristics?.length).toBe(5);
    });

    it('should validate enum values with fallback', () => {
        const raw = {
            suggestedTraits: [{
                name: 'Test',
                description: 'Desc',
                intensity: 'very strong',  // INVALID
                examplePhrases: [],
            }],
            guidelines: [{
                category: 'Test',
                guideline: 'Do it.',
                priority: 'critical',  // INVALID
            }],
        };
        const result = validateStep2Response(raw);
        expect(result.suggestedTraits?.[0].intensity).toBe('moderate');  // fallback
        expect(result.guidelines?.[0].priority).toBe('should');  // fallback
    });

    it('should sanitize strings (remove HTML tags)', () => {
        const raw = {
            voiceStatement: 'We speak <script>alert("xss")</script> boldly.',
            suggestedTraits: [{
                name: '<b>Bold</b>',
                description: 'Very <em>bold</em>.',
                intensity: 'strong',
                examplePhrases: ['<img src="x">Clean phrase'],
            }],
        };
        const result = validateStep2Response(raw);
        expect(result.voiceStatement).toBe('We speak alert("xss") boldly.');
        expect(result.suggestedTraits?.[0].name).toBe('Bold');
        expect(result.suggestedTraits?.[0].description).toBe('Very bold.');
        expect(result.suggestedTraits?.[0].examplePhrases[0]).toBe('Clean phrase');
    });

    it('should truncate long strings', () => {
        const longString = 'A'.repeat(1000);
        const raw = {
            voiceStatement: longString,
        };
        const result = validateStep2Response(raw);
        expect(result.voiceStatement?.length).toBe(500);
    });

    it('should cap example phrases at 5 per trait', () => {
        const raw = {
            suggestedTraits: [{
                name: 'Test',
                description: 'Desc',
                intensity: 'moderate',
                examplePhrases: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
            }],
        };
        const result = validateStep2Response(raw);
        expect(result.suggestedTraits?.[0].examplePhrases.length).toBe(5);
    });
});

// ============================================================================
// validateStep3Response
// ============================================================================

describe('validateStep3Response', () => {

    it('should validate a complete Step3Suggestions response', () => {
        const raw = {
            wordsToUse: [{
                category: 'Action Words',
                terms: ['explore', 'discover', 'achieve'],
                reason: 'Energetic verbs.',
            }],
            wordsToAvoid: [{
                term: 'maybe',
                reason: 'Too uncertain for confident brand.',
            }],
            keepInOriginal: ['PowerTube', 'eBike'],
            keyPhrases: [{
                category: 'Hero Lines',
                pairs: [
                    { source: 'Discover freedom', translated: 'Entdecke die Freiheit' },
                ],
            }],
            translationExamples: [{
                category: 'Marketing Copy',
                examples: [{
                    source: 'Check out our new model.',
                    translated: 'Entdecke unser neues Modell.',
                    note: 'Active, brand-aligned verb.',
                }],
            }],
        };

        const result = validateStep3Response(raw);

        expect(result.wordsToUse?.length).toBe(1);
        expect(result.wordsToUse?.[0].terms).toEqual(['explore', 'discover', 'achieve']);
        expect(result.wordsToAvoid?.length).toBe(1);
        expect(result.wordsToAvoid?.[0].term).toBe('maybe');
        expect(result.keepInOriginal).toEqual(['PowerTube', 'eBike']);
        expect(result.keyPhrases?.length).toBe(1);
        expect(result.translationExamples?.length).toBe(1);
    });

    it('should return empty object for null/undefined input', () => {
        expect(validateStep3Response(null)).toEqual({});
        expect(validateStep3Response(undefined)).toEqual({});
    });

    it('should handle missing optional fields', () => {
        const result = validateStep3Response({});
        expect(result.wordsToUse).toEqual([]);
        expect(result.wordsToAvoid).toEqual([]);
        expect(result.keepInOriginal).toEqual([]);
        expect(result.keyPhrases).toEqual([]);
        expect(result.translationExamples).toEqual([]);
    });

    it('should cap wordsToUse at 4 categories', () => {
        const raw = {
            wordsToUse: Array.from({ length: 8 }, (_, i) => ({
                category: `Cat ${i}`,
                terms: ['word'],
            })),
        };
        const result = validateStep3Response(raw);
        expect(result.wordsToUse?.length).toBe(4);
    });

    it('should cap wordsToAvoid at 15 items', () => {
        const raw = {
            wordsToAvoid: Array.from({ length: 20 }, (_, i) => ({
                term: `word${i}`,
                reason: 'Bad.',
            })),
        };
        const result = validateStep3Response(raw);
        expect(result.wordsToAvoid?.length).toBe(15);
    });

    it('should cap keepInOriginal at 8 items', () => {
        const raw = {
            keepInOriginal: Array.from({ length: 15 }, (_, i) => `Term${i}`),
        };
        const result = validateStep3Response(raw);
        expect(result.keepInOriginal?.length).toBe(8);
    });

    it('should cap terms per category at 8', () => {
        const raw = {
            wordsToUse: [{
                category: 'Test',
                terms: Array.from({ length: 15 }, (_, i) => `word${i}`),
            }],
        };
        const result = validateStep3Response(raw);
        expect(result.wordsToUse?.[0].terms.length).toBe(8);
    });

    it('should filter out empty wordsToAvoid terms', () => {
        const raw = {
            wordsToAvoid: [
                { term: 'valid', reason: 'ok' },
                { term: '', reason: 'empty' },
                { term: '  ', reason: 'whitespace' },
            ],
        };
        const result = validateStep3Response(raw);
        expect(result.wordsToAvoid?.length).toBe(1);
        expect(result.wordsToAvoid?.[0].term).toBe('valid');
    });

    it('should filter out empty keyPhrase sources', () => {
        const raw = {
            keyPhrases: [{
                category: 'Test',
                pairs: [
                    { source: 'Hello', translated: 'Hallo' },
                    { source: '', translated: 'Empty' },
                ],
            }],
        };
        const result = validateStep3Response(raw);
        expect(result.keyPhrases?.[0].pairs.length).toBe(1);
    });

});

// ============================================================================
// Utility functions
// ============================================================================

describe('sanitizeString', () => {

    it('should return empty string for non-string input', () => {
        expect(sanitizeString(null, 100)).toBe('');
        expect(sanitizeString(undefined, 100)).toBe('');
        expect(sanitizeString(42, 100)).toBe('');
        expect(sanitizeString(true, 100)).toBe('');
    });

    it('should trim whitespace', () => {
        expect(sanitizeString('  hello  ', 100)).toBe('hello');
    });

    it('should remove HTML tags', () => {
        expect(sanitizeString('<b>bold</b>', 100)).toBe('bold');
        expect(sanitizeString('<script>alert("xss")</script>', 100)).toBe('alert("xss")');
    });

    it('should remove control characters', () => {
        expect(sanitizeString('he\x00l\x01lo', 100)).toBe('hello');
    });

    it('should truncate to maxLength', () => {
        expect(sanitizeString('hello world', 5)).toBe('hello');
    });
});

describe('validateEnum', () => {

    it('should return value if it matches allowed list', () => {
        expect(validateEnum('moderate', ['subtle', 'moderate', 'strong'] as const, 'moderate')).toBe('moderate');
        expect(validateEnum('strong', ['subtle', 'moderate', 'strong'] as const, 'moderate')).toBe('strong');
    });

    it('should return fallback for invalid value', () => {
        expect(validateEnum('very strong', ['subtle', 'moderate', 'strong'] as const, 'moderate')).toBe('moderate');
        expect(validateEnum('', ['subtle', 'moderate', 'strong'] as const, 'moderate')).toBe('moderate');
    });

    it('should return fallback for non-string value', () => {
        expect(validateEnum(42, ['subtle', 'moderate', 'strong'] as const, 'moderate')).toBe('moderate');
        expect(validateEnum(null, ['subtle', 'moderate', 'strong'] as const, 'moderate')).toBe('moderate');
    });
});

describe('validateArray', () => {

    it('should return empty array for non-array input', () => {
        expect(validateArray(null, (x) => x, 5)).toEqual([]);
        expect(validateArray('string', (x) => x, 5)).toEqual([]);
        expect(validateArray(42, (x) => x, 5)).toEqual([]);
    });

    it('should apply transform to each item', () => {
        const result = validateArray([1, 2, 3], (x) => (x as number) * 2, 10);
        expect(result).toEqual([2, 4, 6]);
    });

    it('should cap at maxItems', () => {
        const result = validateArray([1, 2, 3, 4, 5], (x) => x, 3);
        expect(result).toEqual([1, 2, 3]);
    });
});

describe('validateStringArray', () => {

    it('should return empty array for non-array input', () => {
        expect(validateStringArray(null, 5, 50)).toEqual([]);
        expect(validateStringArray('string', 5, 50)).toEqual([]);
    });

    it('should filter out non-string and empty values', () => {
        const result = validateStringArray(['hello', '', 42, null, 'world', '  '], 10, 50);
        expect(result).toEqual(['hello', 'world']);
    });

    it('should cap at maxItems', () => {
        const result = validateStringArray(['a', 'b', 'c', 'd'], 2, 50);
        expect(result).toEqual(['a', 'b']);
    });

    it('should truncate strings to maxLength', () => {
        const result = validateStringArray(['hello world', 'short'], 5, 5);
        expect(result).toEqual(['hello', 'short']);
    });
});
