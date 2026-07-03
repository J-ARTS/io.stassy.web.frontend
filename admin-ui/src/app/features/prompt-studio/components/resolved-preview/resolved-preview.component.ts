// ============================================================================
// RESOLVED PREVIEW — Live preview of template with variables replaced
// ============================================================================
// Shows the fully resolved prompt text with unresolved {{variables}}
// highlighted in red so the user can spot missing values at a glance.

import { Component, input, computed, inject } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';

@Component({
    selector: 'app-resolved-preview',
    standalone: true,
    template: `
        <div class="rp-container">
            <div class="rp-label">
                {{ label() }}
            </div>
            <div class="rp-text" [innerHTML]="highlightedHtml()"></div>
            <div class="rp-stats">
                {{ resolvedText().length }} chars · ~{{ estimatedTokens() }} tokens
                @if (unresolvedCount() > 0) {
                    · <span class="rp-unresolved">{{ unresolvedCount() }} unresolved</span>
                }
            </div>
        </div>
    `,
    styles: [`
        .rp-container {
            display: flex;
            flex-direction: column;
            gap: 0.375rem;
        }

        .rp-label {
            font-size: 0.6875rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--muted);
        }

        .rp-text {
            font-family: var(--font-mono, 'SF Mono', 'Fira Code', monospace);
            font-size: 0.75rem;
            line-height: 1.5;
            color: var(--stone);
            background: var(--warm-50);
            padding: 0.75rem;
            border-radius: 8px;
            white-space: pre-wrap;
            word-break: break-word;
            max-height: 240px;
            overflow-y: auto;
            border: 1px solid var(--border-subtle);
        }

        .rp-stats {
            font-size: 0.625rem;
            color: var(--warm-400);
        }

        .rp-unresolved {
            color: #EF4444;
            font-weight: 500;
        }
    `],
})
export class ResolvedPreviewComponent {
    private sanitizer = inject(DomSanitizer);

    template = input.required<string>();
    variables = input<Record<string, string>>({});
    label = input('Resolved Preview');

    /** Fully resolved text (variables substituted). */
    resolvedText = computed(() => {
        let text = this.template();
        const vars = this.variables();
        for (const [key, value] of Object.entries(vars)) {
            if (value) {
                text = text.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
            }
        }
        return text;
    });

    /** Count remaining unresolved {{vars}}. */
    unresolvedCount = computed(() => {
        const matches = this.resolvedText().match(/\{\{\w+\}\}/g);
        return matches ? matches.length : 0;
    });

    /** Estimated tokens (~4 chars per token). */
    estimatedTokens = computed(() => Math.ceil(this.resolvedText().length / 4));

    /**
     * HTML with unresolved {{vars}} highlighted in red.
     * SECURITY: Safe to bypass sanitizer — entities escaped first, regex limited to \w+.
     */
    highlightedHtml = computed<SafeHtml>(() => {
        const text = this.resolvedText();
        const escaped = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        const html = escaped.replace(
            /\{\{(\w+)\}\}/g,
            '<mark style="background:rgba(239,68,68,0.12);color:#EF4444;border-radius:3px;padding:0 2px;font-weight:500">{{$1}}</mark>',
        );
        return this.sanitizer.bypassSecurityTrustHtml(html);
    });
}
