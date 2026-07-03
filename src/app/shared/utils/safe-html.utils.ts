/**
 * Safe HTML utilities for controlled SVG rendering.
 * Provides XSS-safe rendering of predefined SVG icons.
 */

/**
 * Allowed SVG elements and attributes for sanitization.
 * Only these elements and attributes will be preserved.
 */
const ALLOWED_SVG_ELEMENTS = new Set([
    'svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon',
    'ellipse', 'g', 'defs', 'clipPath', 'mask', 'use'
]);

const ALLOWED_SVG_ATTRIBUTES = new Set([
    'width', 'height', 'viewbox', 'fill', 'stroke', 'stroke-width',
    'stroke-linecap', 'stroke-linejoin', 'd', 'cx', 'cy', 'r', 'rx', 'ry',
    'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'transform', 'opacity',
    'clip-path', 'mask', 'id', 'class'
]);

/**
 * Dangerous patterns that indicate potential XSS attacks
 */
const DANGEROUS_PATTERNS = [
    /javascript:/i,
    /on\w+\s*=/i,  // Event handlers like onclick=, onerror=, onload=
    /<script/i,
    /data:/i,
    /expression\s*\(/i,
    /url\s*\(/i,
];

/**
 * Validates that an SVG string contains only safe elements and attributes.
 * Returns true if the SVG is safe to render, false otherwise.
 */
export function isSafeSvg(svgString: string): boolean {
    if (!svgString || typeof svgString !== 'string') {
        return false;
    }

    // Check for dangerous patterns
    for (const pattern of DANGEROUS_PATTERNS) {
        if (pattern.test(svgString)) {
            console.warn('Potentially dangerous SVG content detected');
            return false;
        }
    }

    // Parse and validate SVG structure
    try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(svgString, 'image/svg+xml');

        // Check for parse errors
        const parseError = doc.querySelector('parsererror');
        if (parseError) {
            return false;
        }

        // Validate all elements
        const allElements = doc.querySelectorAll('*');
        for (const element of allElements) {
            const tagName = element.tagName.toLowerCase();

            // Check if element is allowed
            if (!ALLOWED_SVG_ELEMENTS.has(tagName)) {
                console.warn(`Disallowed SVG element: ${tagName}`);
                return false;
            }

            // Check all attributes
            for (const attr of element.attributes) {
                const attrName = attr.name.toLowerCase();

                // Event handlers are never allowed
                if (attrName.startsWith('on')) {
                    console.warn(`Event handler attribute blocked: ${attrName}`);
                    return false;
                }

                // Check if attribute is allowed
                if (!ALLOWED_SVG_ATTRIBUTES.has(attrName)) {
                    // Allow data attributes but check their values
                    if (!attrName.startsWith('data-')) {
                        console.warn(`Disallowed SVG attribute: ${attrName}`);
                        return false;
                    }
                }

                // Check attribute values for dangerous content
                const value = attr.value.toLowerCase();
                if (value.includes('javascript:') || value.includes('data:')) {
                    console.warn(`Dangerous attribute value detected`);
                    return false;
                }
            }
        }

        return true;
    } catch {
        return false;
    }
}

/**
 * Type guard to check if a value is a valid ActivityType icon key
 */
export function isValidIconKey(key: string): boolean {
    const validKeys = new Set([
        'translation_completed', 'translation_approved', 'translation_rejected',
        'memory_created', 'memory_learned', 'memory_updated',
        'playbook_created', 'playbook_version_created',
        'import_batch_completed',
        'member_invited', 'member_joined', 'member_removed',
        'member_role_changed', 'member_reviewer_changed'
    ]);
    return validKeys.has(key);
}
