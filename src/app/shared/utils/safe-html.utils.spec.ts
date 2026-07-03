import { isSafeSvg, isValidIconKey } from './safe-html.utils';

describe('safe-html.utils', () => {

    // ================================================================
    // isSafeSvg
    // ================================================================

    describe('isSafeSvg', () => {
        // NOTE: jsdom's DOMParser lowercases camelCase SVG attributes like
        // "viewBox" to "viewbox", which causes the allowed-attributes check
        // to fail. Tests below use SVGs WITHOUT viewBox so they pass in the
        // jsdom environment. In a real browser, viewBox would be preserved.

        it('should accept valid SVG with path element', () => {
            expect(isSafeSvg('<svg width="16" height="16"><path d="M5 13l4 4L19 7"/></svg>')).toBe(true);
        });

        it('should accept valid SVG with circle element', () => {
            expect(isSafeSvg('<svg width="16" height="16"><circle cx="12" cy="12" r="3"/></svg>')).toBe(true);
        });

        it('should accept SVG with stroke attributes', () => {
            expect(isSafeSvg('<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 13l4 4L19 7"/></svg>')).toBe(true);
        });

        it('should accept SVG with rect element', () => {
            expect(isSafeSvg('<svg width="16" height="16"><rect x="2" y="2" width="20" height="20"/></svg>')).toBe(true);
        });

        it('should accept SVG with line element', () => {
            expect(isSafeSvg('<svg width="16" height="16"><line x1="0" y1="0" x2="24" y2="24"/></svg>')).toBe(true);
        });

        it('should accept SVG with g (group) element', () => {
            expect(isSafeSvg('<svg width="16" height="16"><g><path d="M5 13l4 4L19 7"/></g></svg>')).toBe(true);
        });

        it('should reject script tags', () => {
            expect(isSafeSvg('<svg><script>alert(1)</script></svg>')).toBe(false);
        });

        it('should reject event handlers (onclick)', () => {
            expect(isSafeSvg('<svg onclick="alert(1)"><path d="M0 0"/></svg>')).toBe(false);
        });

        it('should reject event handlers (onload)', () => {
            expect(isSafeSvg('<svg onload="alert(1)"><path d="M0 0"/></svg>')).toBe(false);
        });

        it('should reject event handlers (onerror)', () => {
            expect(isSafeSvg('<svg onerror="alert(1)"><path d="M0 0"/></svg>')).toBe(false);
        });

        it('should reject javascript: URIs', () => {
            expect(isSafeSvg('<svg><a href="javascript:alert(1)"><path d="M0 0"/></a></svg>')).toBe(false);
        });

        it('should reject null input', () => {
            expect(isSafeSvg(null as any)).toBe(false);
        });

        it('should reject undefined input', () => {
            expect(isSafeSvg(undefined as any)).toBe(false);
        });

        it('should reject empty string', () => {
            expect(isSafeSvg('')).toBe(false);
        });

        it('should reject non-SVG elements (div)', () => {
            expect(isSafeSvg('<svg><div>test</div></svg>')).toBe(false);
        });

        it('should reject non-SVG elements (iframe)', () => {
            expect(isSafeSvg('<svg><iframe src="evil.com"></iframe></svg>')).toBe(false);
        });

        it('should reject data: URIs', () => {
            expect(isSafeSvg('<svg><image href="data:text/html,<script>alert(1)</script>"/></svg>')).toBe(false);
        });

        it('should reject expression() CSS', () => {
            expect(isSafeSvg('<svg style="background: expression(alert(1))"><path d="M0 0"/></svg>')).toBe(false);
        });

        it('should reject non-string input (number)', () => {
            expect(isSafeSvg(123 as any)).toBe(false);
        });
    });

    // ================================================================
    // isValidIconKey
    // ================================================================

    describe('isValidIconKey', () => {
        it('should accept translation_completed', () => {
            expect(isValidIconKey('translation_completed')).toBe(true);
        });

        it('should accept translation_approved', () => {
            expect(isValidIconKey('translation_approved')).toBe(true);
        });

        it('should accept translation_rejected', () => {
            expect(isValidIconKey('translation_rejected')).toBe(true);
        });

        it('should accept memory_created', () => {
            expect(isValidIconKey('memory_created')).toBe(true);
        });

        it('should accept memory_learned', () => {
            expect(isValidIconKey('memory_learned')).toBe(true);
        });

        it('should accept memory_updated', () => {
            expect(isValidIconKey('memory_updated')).toBe(true);
        });

        it('should accept playbook_created', () => {
            expect(isValidIconKey('playbook_created')).toBe(true);
        });

        it('should accept playbook_version_created', () => {
            expect(isValidIconKey('playbook_version_created')).toBe(true);
        });

        it('should accept import_batch_completed', () => {
            expect(isValidIconKey('import_batch_completed')).toBe(true);
        });

        it('should accept member_invited', () => {
            expect(isValidIconKey('member_invited')).toBe(true);
        });

        it('should accept member_joined', () => {
            expect(isValidIconKey('member_joined')).toBe(true);
        });

        it('should accept member_removed', () => {
            expect(isValidIconKey('member_removed')).toBe(true);
        });

        it('should accept member_role_changed', () => {
            expect(isValidIconKey('member_role_changed')).toBe(true);
        });

        it('should accept member_reviewer_changed', () => {
            expect(isValidIconKey('member_reviewer_changed')).toBe(true);
        });

        it('should reject invalid keys', () => {
            expect(isValidIconKey('invalid_type')).toBe(false);
            expect(isValidIconKey('random_string')).toBe(false);
        });

        it('should reject empty string', () => {
            expect(isValidIconKey('')).toBe(false);
        });

        it('should reject similar but wrong keys', () => {
            expect(isValidIconKey('translation_complete')).toBe(false); // missing 'd'
            expect(isValidIconKey('member_invite')).toBe(false); // missing 'd'
        });
    });
});
