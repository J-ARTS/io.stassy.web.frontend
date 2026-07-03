import {
    computeJsonDiff,
    getSectionFromPath,
    formatDiffPath,
    summarizeDiff,
    describeDiffItem,
    getDiffBySection,
    getUniqueSections
} from './json-diff';
import { PlaybookDiffItem } from '../models';

describe('json-diff', () => {

    // ================================================================
    // computeJsonDiff - Primitives
    // ================================================================

    describe('computeJsonDiff - primitives', () => {
        it('should detect no changes for identical primitives', () => {
            expect(computeJsonDiff('hello', 'hello')).toEqual([]);
            expect(computeJsonDiff(42, 42)).toEqual([]);
            expect(computeJsonDiff(true, true)).toEqual([]);
        });

        it('should detect primitive value change', () => {
            const diff = computeJsonDiff('old', 'new', 'name');
            expect(diff).toEqual([{
                path: 'name',
                op: 'replace',
                before: 'old',
                after: 'new',
                section: 'General'
            }]);
        });

        it('should detect type change', () => {
            const diff = computeJsonDiff('42', 42, 'value');
            expect(diff.length).toBe(1);
            expect(diff[0].op).toBe('replace');
        });

        it('should handle both null', () => {
            expect(computeJsonDiff(null, null)).toEqual([]);
        });

        it('should handle both undefined', () => {
            expect(computeJsonDiff(undefined, undefined)).toEqual([]);
        });

        it('should detect addition (null to value)', () => {
            const diff = computeJsonDiff(null, 'hello', 'field');
            expect(diff.length).toBe(1);
            expect(diff[0].op).toBe('add');
            expect(diff[0].after).toBe('hello');
        });

        it('should detect removal (value to null)', () => {
            const diff = computeJsonDiff('hello', null, 'field');
            expect(diff.length).toBe(1);
            expect(diff[0].op).toBe('remove');
            expect(diff[0].before).toBe('hello');
        });

        it('should use root as path when path is empty', () => {
            const diff = computeJsonDiff(null, 'hello');
            expect(diff[0].path).toBe('root');
        });
    });

    // ================================================================
    // computeJsonDiff - Objects
    // ================================================================

    describe('computeJsonDiff - objects', () => {
        it('should detect no changes for identical objects', () => {
            const obj = { name: 'Test', value: 42 };
            expect(computeJsonDiff(obj, { ...obj })).toEqual([]);
        });

        it('should detect changed property', () => {
            const diff = computeJsonDiff(
                { name: 'Old' },
                { name: 'New' }
            );
            expect(diff.length).toBe(1);
            expect(diff[0].path).toBe('name');
            expect(diff[0].op).toBe('replace');
        });

        it('should detect added property', () => {
            const diff = computeJsonDiff(
                { name: 'Test' },
                { name: 'Test', description: 'Added' }
            );
            expect(diff.length).toBe(1);
            expect(diff[0].path).toBe('description');
            expect(diff[0].op).toBe('add');
        });

        it('should detect removed property', () => {
            const diff = computeJsonDiff(
                { name: 'Test', description: 'Will remove' },
                { name: 'Test' }
            );
            expect(diff.length).toBe(1);
            expect(diff[0].path).toBe('description');
            expect(diff[0].op).toBe('remove');
        });

        it('should handle nested objects recursively', () => {
            const diff = computeJsonDiff(
                { tone: { formality: 'formal' } },
                { tone: { formality: 'casual' } }
            );
            expect(diff.length).toBe(1);
            expect(diff[0].path).toBe('tone.formality');
            expect(diff[0].op).toBe('replace');
        });

        it('should detect multiple changes', () => {
            const diff = computeJsonDiff(
                { name: 'Old', status: 'draft' },
                { name: 'New', status: 'active' }
            );
            expect(diff.length).toBe(2);
        });
    });

    // ================================================================
    // computeJsonDiff - Arrays
    // ================================================================

    describe('computeJsonDiff - arrays', () => {
        it('should detect no changes for identical arrays', () => {
            expect(computeJsonDiff(['a', 'b'], ['a', 'b'], 'rules')).toEqual([]);
        });

        it('should detect changed array element', () => {
            const diff = computeJsonDiff(['a', 'b'], ['a', 'c'], 'rules');
            expect(diff.length).toBe(1);
            expect(diff[0].path).toBe('rules[1]');
            expect(diff[0].op).toBe('replace');
        });

        it('should detect added array element', () => {
            const diff = computeJsonDiff(['a'], ['a', 'b'], 'rules');
            expect(diff.length).toBe(1);
            expect(diff[0].path).toBe('rules[1]');
            expect(diff[0].op).toBe('add');
        });

        it('should detect removed array element', () => {
            const diff = computeJsonDiff(['a', 'b'], ['a'], 'rules');
            expect(diff.length).toBe(1);
            expect(diff[0].path).toBe('rules[1]');
            expect(diff[0].op).toBe('remove');
        });

        it('should handle arrays of objects', () => {
            const diff = computeJsonDiff(
                [{ name: 'Rule 1' }],
                [{ name: 'Rule 1 Updated' }],
                'rules'
            );
            expect(diff.length).toBe(1);
            expect(diff[0].path).toBe('rules[0].name');
        });

        it('should handle empty arrays', () => {
            expect(computeJsonDiff([], [], 'items')).toEqual([]);
        });
    });

    // ================================================================
    // computeJsonDiff - Max Depth
    // ================================================================

    describe('computeJsonDiff - max depth', () => {
        it('should stop recursion at max depth and treat as replace', () => {
            // Build a deeply nested object
            let before: any = { value: 'old' };
            let after: any = { value: 'new' };
            for (let i = 0; i < 55; i++) {
                before = { nested: before };
                after = { nested: after };
            }
            const diff = computeJsonDiff(before, after);
            // Should produce a result without stack overflow
            expect(diff.length).toBeGreaterThan(0);
        });

        it('should produce no diff at max depth for identical values', () => {
            // Identical deeply nested objects should produce no diff
            let obj: any = { value: 'same' };
            for (let i = 0; i < 55; i++) {
                obj = { nested: obj };
            }
            const diff = computeJsonDiff(obj, obj);
            expect(diff.length).toBe(0);
        });
    });

    // ================================================================
    // getSectionFromPath
    // ================================================================

    describe('getSectionFromPath', () => {
        it('should map name to General', () => {
            expect(getSectionFromPath('name')).toBe('General');
        });

        it('should map tone to Tone', () => {
            expect(getSectionFromPath('tone.formality')).toBe('Tone');
        });

        it('should map rules to Rules', () => {
            expect(getSectionFromPath('rules[0].text')).toBe('Rules');
        });

        it('should map terminology to Terminology', () => {
            expect(getSectionFromPath('terminology')).toBe('Terminology');
        });

        it('should map sourceLanguages to Languages', () => {
            expect(getSectionFromPath('sourceLanguages[0]')).toBe('Languages');
        });

        it('should return Other for unknown paths', () => {
            expect(getSectionFromPath('unknownField')).toBe('Other');
        });
    });

    // ================================================================
    // formatDiffPath
    // ================================================================

    describe('formatDiffPath', () => {
        it('should format simple path', () => {
            expect(formatDiffPath('name')).toBe('Name');
        });

        it('should format nested path', () => {
            expect(formatDiffPath('tone.formality')).toBe('Tone > Formality');
        });

        it('should format array index', () => {
            expect(formatDiffPath('rules[2]')).toBe('Rules > Item 3');
        });

        it('should format nested array path', () => {
            expect(formatDiffPath('tone.pillars[2].description')).toBe('Tone > Pillars > Item 3 > Description');
        });

        it('should format camelCase keys', () => {
            expect(formatDiffPath('targetAudiences')).toBe('Target Audiences');
        });
    });

    // ================================================================
    // summarizeDiff
    // ================================================================

    describe('summarizeDiff', () => {
        it('should return No changes for empty diff', () => {
            expect(summarizeDiff([])).toBe('No changes');
        });

        it('should summarize single section', () => {
            const diff: PlaybookDiffItem[] = [
                { path: 'name', op: 'replace', section: 'General' },
                { path: 'description', op: 'replace', section: 'General' }
            ];
            expect(summarizeDiff(diff)).toBe('2 in General');
        });

        it('should summarize multiple sections', () => {
            const diff: PlaybookDiffItem[] = [
                { path: 'name', op: 'replace', section: 'General' },
                { path: 'tone.formality', op: 'replace', section: 'Tone' },
                { path: 'rules[0]', op: 'add', section: 'Rules' }
            ];
            const result = summarizeDiff(diff);
            expect(result).toContain('1 in General');
            expect(result).toContain('1 in Tone');
            expect(result).toContain('1 in Rules');
        });
    });

    // ================================================================
    // describeDiffItem
    // ================================================================

    describe('describeDiffItem', () => {
        it('should describe added item', () => {
            expect(describeDiffItem({ path: 'name', op: 'add' })).toBe('Added Name');
        });

        it('should describe removed item', () => {
            expect(describeDiffItem({ path: 'rules[0]', op: 'remove' })).toBe('Removed Rules > Item 1');
        });

        it('should describe replaced item', () => {
            expect(describeDiffItem({ path: 'tone.formality', op: 'replace' })).toBe('Changed Tone > Formality');
        });
    });

    // ================================================================
    // getDiffBySection
    // ================================================================

    describe('getDiffBySection', () => {
        it('should filter by section', () => {
            const diff: PlaybookDiffItem[] = [
                { path: 'name', op: 'replace', section: 'General' },
                { path: 'tone.formality', op: 'replace', section: 'Tone' },
                { path: 'description', op: 'add', section: 'General' }
            ];
            const general = getDiffBySection(diff, 'General');
            expect(general.length).toBe(2);
            expect(general.every(d => d.section === 'General')).toBe(true);
        });

        it('should return empty for non-existent section', () => {
            expect(getDiffBySection([], 'Nonexistent')).toEqual([]);
        });
    });

    // ================================================================
    // getUniqueSections
    // ================================================================

    describe('getUniqueSections', () => {
        it('should return sorted unique sections', () => {
            const diff: PlaybookDiffItem[] = [
                { path: 'tone', op: 'replace', section: 'Tone' },
                { path: 'name', op: 'replace', section: 'General' },
                { path: 'rules[0]', op: 'add', section: 'Rules' },
                { path: 'rules[1]', op: 'add', section: 'Rules' }
            ];
            expect(getUniqueSections(diff)).toEqual(['General', 'Rules', 'Tone']);
        });

        it('should return empty for empty diff', () => {
            expect(getUniqueSections([])).toEqual([]);
        });
    });
});
