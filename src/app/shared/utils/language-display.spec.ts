import { parseLanguagePair, formatLanguageName, formatLanguagePair } from './language-display';

describe('Language Display Utils', () => {
    describe('parseLanguagePair', () => {
        it('should parse simple language pairs', () => {
            expect(parseLanguagePair('EN-DE')).toEqual({ source: 'EN', target: 'DE' });
            expect(parseLanguagePair('FR-ES')).toEqual({ source: 'FR', target: 'ES' });
        });

        it('should handle lowercase input', () => {
            expect(parseLanguagePair('en-de')).toEqual({ source: 'EN', target: 'DE' });
        });

        it('should parse regional variant pairs (4 parts)', () => {
            expect(parseLanguagePair('zh-CN-de-DE')).toEqual({ source: 'ZH-CN', target: 'DE-DE' });
            expect(parseLanguagePair('en-US-fr-CA')).toEqual({ source: 'EN-US', target: 'FR-CA' });
        });

        it('should parse mixed format (3 parts: regional + simple)', () => {
            expect(parseLanguagePair('zh-CN-DE')).toEqual({ source: 'ZH-CN', target: 'DE' });
        });

        it('should return null for empty input', () => {
            expect(parseLanguagePair('')).toBeNull();
        });

        it('should return null for single code without separator', () => {
            expect(parseLanguagePair('EN')).toBeNull();
        });
    });

    describe('formatLanguageName', () => {
        it('should format known language codes', () => {
            expect(formatLanguageName('EN')).toBe('English');
            expect(formatLanguageName('DE')).toBe('German');
            expect(formatLanguageName('JA')).toBe('Japanese');
            expect(formatLanguageName('ZH')).toBe('Chinese');
        });

        it('should handle lowercase input', () => {
            expect(formatLanguageName('en')).toBe('English');
            expect(formatLanguageName('de')).toBe('German');
        });

        it('should return code for unknown languages', () => {
            expect(formatLanguageName('XX')).toBe('XX');
        });

        it('should handle empty input', () => {
            expect(formatLanguageName('')).toBe('');
        });
    });

    describe('formatLanguagePair', () => {
        it('should format language pair with arrow', () => {
            expect(formatLanguagePair('EN', 'DE')).toBe('English → German');
        });

        it('should handle unknown codes', () => {
            expect(formatLanguagePair('XX', 'YY')).toBe('XX → YY');
        });
    });
});
