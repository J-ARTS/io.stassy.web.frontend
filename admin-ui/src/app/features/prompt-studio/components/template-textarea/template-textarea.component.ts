// ============================================================================
// TEMPLATE TEXTAREA — Textarea with live {{variable}} highlighting
// ============================================================================
// Overlays a hidden <div> behind a transparent <textarea> to highlight
// {{variable}} placeholders with a copper background. Both scroll in sync.

import {
    Component,
    input,
    output,
    signal,
    computed,
    viewChild,
    ElementRef,
    AfterViewInit,
    OnDestroy,
    PLATFORM_ID,
    inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';

@Component({
    selector: 'app-template-textarea',
    standalone: true,
    template: `
        <div class="tt-wrapper">
            <div class="tt-label-row">
                <span class="tt-label">{{ label() }}</span>
                @if (readonly()) {
                    <span class="tt-readonly-badge">read-only</span>
                }
            </div>
            <div class="tt-editor">
                <!-- Highlight overlay (behind textarea) -->
                <div
                    #highlightDiv
                    class="tt-highlight"
                    [innerHTML]="highlightedHtml()"
                    aria-hidden="true"
                ></div>
                <!-- Actual textarea (transparent background) -->
                <textarea
                    #textareaEl
                    class="tt-textarea"
                    [value]="value()"
                    (input)="onInput($event)"
                    (scroll)="syncScroll()"
                    [rows]="rows()"
                    [readOnly]="readonly()"
                    spellcheck="false"
                    autocomplete="off"
                ></textarea>
            </div>
            <div class="tt-stats">
                {{ value().length }} chars · ~{{ estimatedTokens() }} tokens
            </div>
        </div>
    `,
    styles: [`
        .tt-wrapper {
            display: flex;
            flex-direction: column;
            gap: 0.375rem;
        }

        .tt-label-row {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding-left: 0.25rem;
        }

        .tt-label {
            font-size: 0.6875rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--muted);
        }

        .tt-readonly-badge {
            font-size: 0.5625rem;
            font-weight: 500;
            color: var(--warm-400);
            background: var(--warm-100);
            padding: 0.0625rem 0.375rem;
            border-radius: 4px;
        }

        /* ── Editor container ───────────────────────── */

        .tt-editor {
            position: relative;
            border: 1px solid var(--border-subtle);
            border-radius: 10px;
            overflow: hidden;
            transition: border-color 0.15s;
        }

        .tt-editor:focus-within {
            border-color: var(--copper);
        }

        /* ── Shared base styles (highlight + textarea) ── */

        .tt-highlight,
        .tt-textarea {
            font-family: var(--font-mono, 'SF Mono', 'Fira Code', monospace);
            font-size: 0.8125rem;
            line-height: 1.6;
            padding: 1rem;
            margin: 0;
            border: none;
            white-space: pre-wrap;
            word-wrap: break-word;
            overflow-wrap: break-word;
        }

        /* ── Highlight overlay ──────────────────────── */

        .tt-highlight {
            position: absolute;
            inset: 0;
            background: var(--warm-50);
            color: transparent;
            pointer-events: none;
            overflow: hidden;
            z-index: 0;
        }

        /* ── Textarea (on top) ──────────────────────── */

        .tt-textarea {
            position: relative;
            z-index: 1;
            width: 100%;
            background: transparent;
            color: var(--charcoal);
            resize: vertical;
            outline: none;
            caret-color: var(--charcoal);
        }

        .tt-textarea[readonly] {
            cursor: default;
            opacity: 0.85;
        }

        /* ── Stats ──────────────────────────────────── */

        .tt-stats {
            font-size: 0.6875rem;
            color: var(--warm-400);
            padding-left: 0.25rem;
        }
    `],
})
export class TemplateTextareaComponent implements AfterViewInit, OnDestroy {
    private platformId = inject(PLATFORM_ID);
    private sanitizer = inject(DomSanitizer);

    // ── Inputs / Outputs ──────────────────────────────────────────────────

    value = input.required<string>();
    label = input<string>('template');
    readonly = input(false);
    rows = input(10);

    valueChange = output<string>();

    // ── Template refs ─────────────────────────────────────────────────────

    private textareaRef = viewChild<ElementRef<HTMLTextAreaElement>>('textareaEl');
    private highlightRef = viewChild<ElementRef<HTMLDivElement>>('highlightDiv');

    // ── Computed ───────────────────────────────────────────────────────────

    /** Estimate tokens (~4 chars per token). */
    estimatedTokens = computed(() => Math.ceil(this.value().length / 4));

    /**
     * HTML with {{vars}} wrapped in <mark> tags.
     * SECURITY: Safe to bypass sanitizer because:
     * 1. Content is admin-only (prompt template text from DB)
     * 2. HTML entities are escaped BEFORE regex replacement
     * 3. Regex only matches \w+ (alphanumeric + underscore) — no injection vector
     */
    highlightedHtml = computed<SafeHtml>(() => {
        const text = this.value();
        // Escape HTML entities first — prevents any HTML injection
        const escaped = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        // Wrap {{variable}} in <mark> — copper-tinted highlight
        const html = escaped.replace(
            /\{\{(\w+)\}\}/g,
            '<mark style="background:rgba(184,115,51,0.15);color:transparent;border-radius:3px;padding:0 2px">{{$1}}</mark>',
        );
        return this.sanitizer.bypassSecurityTrustHtml(html);
    });

    // ── Scroll sync ───────────────────────────────────────────────────────

    private scrollRAF: number | null = null;

    ngAfterViewInit(): void {
        this.syncScroll();
    }

    ngOnDestroy(): void {
        if (this.scrollRAF !== null && isPlatformBrowser(this.platformId)) {
            cancelAnimationFrame(this.scrollRAF);
        }
    }

    syncScroll(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        if (this.scrollRAF !== null) {
            cancelAnimationFrame(this.scrollRAF);
        }

        this.scrollRAF = requestAnimationFrame(() => {
            const textarea = this.textareaRef()?.nativeElement;
            const highlight = this.highlightRef()?.nativeElement;
            if (textarea && highlight) {
                highlight.scrollTop = textarea.scrollTop;
                highlight.scrollLeft = textarea.scrollLeft;
            }
        });
    }

    onInput(event: Event): void {
        const value = (event.target as HTMLTextAreaElement).value;
        this.valueChange.emit(value);
        this.syncScroll();
    }
}
