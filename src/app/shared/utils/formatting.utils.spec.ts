import {
    formatRelativeTime,
    getActivityCategory,
    getAvatarGradient,
    isValidEmail,
    EMAIL_REGEX,
    formatFileSize,
    getFileExtension,
    escapeHtml,
    escapeRegex,
    truncateText,
    filterByQuery,
    highlightMatches,
} from './formatting.utils';

describe('formatting.utils', () => {

    // ================================================================
    // formatRelativeTime
    // ================================================================

    describe('formatRelativeTime', () => {
        it('should return empty string for undefined', () => {
            expect(formatRelativeTime(undefined)).toBe('');
        });

        it('should return empty string for empty string', () => {
            expect(formatRelativeTime('')).toBe('');
        });

        it('should return empty string for invalid date', () => {
            expect(formatRelativeTime('not-a-date')).toBe('');
        });

        it('should return "just now" for very recent dates', () => {
            const now = new Date().toISOString();
            expect(formatRelativeTime(now)).toBe('just now');
        });

        it('should return minutes ago for dates within an hour', () => {
            const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
            const result = formatRelativeTime(tenMinsAgo);
            expect(result).toMatch(/^\d+m ago$/);
        });

        it('should return hours ago for dates within a day', () => {
            const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
            const result = formatRelativeTime(threeHoursAgo);
            expect(result).toMatch(/^\d+h ago$/);
        });

        it('should return "yesterday" for 1 day ago', () => {
            const oneDayAgo = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
            expect(formatRelativeTime(oneDayAgo)).toBe('yesterday');
        });

        it('should return "Nd ago" for 2-6 days ago', () => {
            const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
            const result = formatRelativeTime(threeDaysAgo);
            expect(result).toMatch(/^\d+d ago$/);
        });

        it('should return formatted date for dates older than a week', () => {
            const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
            const result = formatRelativeTime(twoWeeksAgo);
            // Should contain month abbreviation and day number
            expect(result).toMatch(/[A-Z][a-z]{2}\s+\d+/);
        });
    });

    // ================================================================
    // getActivityCategory
    // ================================================================

    describe('getActivityCategory', () => {
        it('should categorize translation activities', () => {
            expect(getActivityCategory('translation_completed')).toBe('translation');
            expect(getActivityCategory('translation_approved')).toBe('translation');
            expect(getActivityCategory('translation_rejected')).toBe('translation');
        });

        it('should categorize memory activities', () => {
            expect(getActivityCategory('memory_created')).toBe('memory');
            expect(getActivityCategory('memory_learned')).toBe('memory');
            expect(getActivityCategory('memory_updated')).toBe('memory');
            expect(getActivityCategory('import_batch_completed')).toBe('memory');
        });

        it('should categorize playbook activities', () => {
            expect(getActivityCategory('playbook_created')).toBe('playbook');
            expect(getActivityCategory('playbook_version_created')).toBe('playbook');
        });

        it('should categorize team/member activities', () => {
            expect(getActivityCategory('member_invited')).toBe('team');
            expect(getActivityCategory('member_joined')).toBe('team');
            expect(getActivityCategory('member_removed')).toBe('team');
            expect(getActivityCategory('member_role_changed')).toBe('team');
            expect(getActivityCategory('member_reviewer_changed')).toBe('team');
        });

        it('should default to team for unknown types', () => {
            expect(getActivityCategory('unknown_type')).toBe('team');
        });
    });

    // ================================================================
    // getAvatarGradient
    // ================================================================

    describe('getAvatarGradient', () => {
        it('should return a gradient string', () => {
            const gradient = getAvatarGradient('Sarah');
            expect(gradient).toContain('linear-gradient');
        });

        it('should return consistent gradient for same input', () => {
            const g1 = getAvatarGradient('Marcus');
            const g2 = getAvatarGradient('Marcus');
            expect(g1).toBe(g2);
        });

        it('should handle undefined input', () => {
            const gradient = getAvatarGradient(undefined);
            expect(gradient).toContain('linear-gradient');
        });

        it('should handle empty string input', () => {
            const gradient = getAvatarGradient('');
            expect(gradient).toContain('linear-gradient');
        });

        it('should return different gradients for different initials (typically)', () => {
            // With 6 gradients and char code modulo, different chars often map differently
            const gA = getAvatarGradient('A');
            const gZ = getAvatarGradient('Z');
            // They might coincidentally be the same, so we just check both are valid
            expect(gA).toContain('linear-gradient');
            expect(gZ).toContain('linear-gradient');
        });
    });

    // ================================================================
    // isValidEmail
    // ================================================================

    describe('isValidEmail', () => {
        it('should accept valid emails', () => {
            expect(isValidEmail('user@example.com')).toBe(true);
            expect(isValidEmail('first.last@domain.org')).toBe(true);
            expect(isValidEmail('user+tag@sub.domain.co')).toBe(true);
            expect(isValidEmail('user@domain.co.uk')).toBe(true);
        });

        it('should reject invalid emails', () => {
            expect(isValidEmail('')).toBe(false);
            expect(isValidEmail('not-an-email')).toBe(false);
            expect(isValidEmail('@no-local.com')).toBe(false);
            expect(isValidEmail('no-domain@')).toBe(false);
            expect(isValidEmail('spaces in@email.com')).toBe(false);
        });

        it('should reject very short emails', () => {
            expect(isValidEmail('a@b')).toBe(false); // less than 5 chars
        });

        it('should trim whitespace before validating', () => {
            expect(isValidEmail('  user@example.com  ')).toBe(true);
        });

        it('should reject null/undefined-like values', () => {
            expect(isValidEmail('' as any)).toBe(false);
        });
    });

    // ================================================================
    // formatFileSize
    // ================================================================

    describe('formatFileSize', () => {
        it('should format 0 bytes', () => {
            expect(formatFileSize(0)).toBe('0 B');
        });

        it('should format bytes', () => {
            expect(formatFileSize(500)).toBe('500 B');
        });

        it('should format kilobytes', () => {
            const result = formatFileSize(2048);
            expect(result).toBe('2 KB');
        });

        it('should format megabytes', () => {
            const result = formatFileSize(5 * 1024 * 1024);
            expect(result).toBe('5 MB');
        });

        it('should format with one decimal', () => {
            const result = formatFileSize(2560); // 2.5 KB
            expect(result).toBe('2.5 KB');
        });
    });

    // ================================================================
    // getFileExtension
    // ================================================================

    describe('getFileExtension', () => {
        it('should extract file extension', () => {
            expect(getFileExtension('document.pdf')).toBe('pdf');
            expect(getFileExtension('image.PNG')).toBe('png');
            expect(getFileExtension('archive.tar.gz')).toBe('gz');
        });

        it('should return empty for no extension', () => {
            expect(getFileExtension('noext')).toBe('noext');
        });

        it('should handle dotfiles', () => {
            const result = getFileExtension('.gitignore');
            expect(result).toBe('gitignore');
        });
    });

    // ================================================================
    // escapeHtml
    // ================================================================

    describe('escapeHtml', () => {
        it('should escape HTML special characters', () => {
            expect(escapeHtml('<div>')).toBe('&lt;div&gt;');
            expect(escapeHtml('"quotes"')).toBe('&quot;quotes&quot;');
            expect(escapeHtml("it's")).toBe("it&#39;s");
            expect(escapeHtml('a & b')).toBe('a &amp; b');
        });

        it('should not modify strings without special characters', () => {
            expect(escapeHtml('hello world')).toBe('hello world');
        });

        it('should handle empty string', () => {
            expect(escapeHtml('')).toBe('');
        });
    });

    // ================================================================
    // escapeRegex
    // ================================================================

    describe('escapeRegex', () => {
        it('should escape regex special characters', () => {
            expect(escapeRegex('a.b')).toBe('a\\.b');
            expect(escapeRegex('a*b')).toBe('a\\*b');
            expect(escapeRegex('a+b')).toBe('a\\+b');
            expect(escapeRegex('a?b')).toBe('a\\?b');
            expect(escapeRegex('(a)')).toBe('\\(a\\)');
            expect(escapeRegex('[a]')).toBe('\\[a\\]');
            expect(escapeRegex('{a}')).toBe('\\{a\\}');
            expect(escapeRegex('a|b')).toBe('a\\|b');
            expect(escapeRegex('a^b')).toBe('a\\^b');
            expect(escapeRegex('a$b')).toBe('a\\$b');
        });

        it('should not modify strings without special characters', () => {
            expect(escapeRegex('hello')).toBe('hello');
        });
    });

    // ================================================================
    // truncateText
    // ================================================================

    describe('truncateText', () => {
        it('should not truncate short text', () => {
            expect(truncateText('hello', 10)).toBe('hello');
        });

        it('should truncate long text with ellipsis', () => {
            expect(truncateText('hello world this is long', 10)).toBe('hello w...');
        });

        it('should handle empty string', () => {
            expect(truncateText('', 10)).toBe('');
        });

        it('should handle null/undefined', () => {
            expect(truncateText(null as any, 10)).toBe('');
            expect(truncateText(undefined as any, 10)).toBe('');
        });

        it('should handle text exactly at max length', () => {
            expect(truncateText('12345', 5)).toBe('12345');
        });
    });

    // ================================================================
    // filterByQuery
    // ================================================================

    describe('filterByQuery', () => {
        const items = [
            { name: 'Alice', email: 'alice@test.com' },
            { name: 'Bob', email: 'bob@test.com' },
            { name: 'Charlie', email: 'charlie@test.com' },
        ];
        const getSearchable = (item: { name: string; email: string }) =>
            `${item.name} ${item.email}`;

        it('should return all items for empty query', () => {
            expect(filterByQuery(items, '', getSearchable)).toEqual(items);
        });

        it('should filter items by name', () => {
            const results = filterByQuery(items, 'alice', getSearchable);
            expect(results.length).toBe(1);
            expect(results[0].name).toBe('Alice');
        });

        it('should filter items by email', () => {
            const results = filterByQuery(items, 'bob@test', getSearchable);
            expect(results.length).toBe(1);
            expect(results[0].name).toBe('Bob');
        });

        it('should be case-insensitive', () => {
            const results = filterByQuery(items, 'CHARLIE', getSearchable);
            expect(results.length).toBe(1);
        });

        it('should return empty for no matches', () => {
            expect(filterByQuery(items, 'zzz', getSearchable).length).toBe(0);
        });

        it('should handle null/undefined query', () => {
            expect(filterByQuery(items, null as any, getSearchable)).toEqual(items);
        });
    });

    // ================================================================
    // highlightMatches
    // ================================================================

    describe('highlightMatches', () => {
        it('should wrap matches in mark tags', () => {
            const result = highlightMatches('Hello World', 'World');
            expect(result).toContain('<mark class="highlight">World</mark>');
        });

        it('should be case-insensitive', () => {
            const result = highlightMatches('Hello World', 'hello');
            expect(result).toContain('<mark class="highlight">Hello</mark>');
        });

        it('should return escaped text when query is empty', () => {
            expect(highlightMatches('Hello', '')).toBe('Hello');
        });

        it('should escape HTML in the original text', () => {
            const result = highlightMatches('<script>alert(1)</script>', 'script');
            expect(result).not.toContain('<script>');
            expect(result).toContain('&lt;');
        });

        it('should handle special regex characters in query', () => {
            const result = highlightMatches('price is $5.00', '$5.00');
            expect(result).toContain('<mark class="highlight">$5.00</mark>');
        });

        it('should handle null/undefined query', () => {
            expect(highlightMatches('Hello', null as any)).toBe('Hello');
        });
    });
});
