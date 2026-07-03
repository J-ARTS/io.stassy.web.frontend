/**
 * File Icon Component
 *
 * Displays appropriate icon based on file extension.
 * Supports: txt, docx, pdf, pptx
 *
 * @example
 * <app-file-icon extension="pdf" [size]="32"></app-file-icon>
 */
import { Component, input, computed, ChangeDetectionStrategy } from '@angular/core';

@Component({
    selector: 'app-file-icon',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        'role': 'img',
        '[attr.aria-label]': 'ariaLabel()'
    },
    template: `
        @switch (extension().toLowerCase()) {
            @case ('txt') {
                <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <line x1="16" y1="13" x2="8" y2="13"/>
                    <line x1="16" y1="17" x2="8" y2="17"/>
                </svg>
            }
            @case ('docx') {
                <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <path d="M9 13h6M9 17h6M9 9h1"/>
                </svg>
            }
            @case ('pdf') {
                <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <path d="M10 12h4m-4 4h4"/>
                </svg>
            }
            @case ('pptx') {
                <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
                    <line x1="8" y1="21" x2="16" y2="21"/>
                    <line x1="12" y1="17" x2="12" y2="21"/>
                </svg>
            }
            @default {
                <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                </svg>
            }
        }
    `,
    styles: [`
        :host {
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        svg {
            color: var(--copper, #B87333);
        }
    `]
})
export class FileIconComponent {
    readonly extension = input('');
    readonly size = input(24);

    /** Dynamic ARIA label based on file extension */
    readonly ariaLabel = computed(() => {
        const ext = this.extension();
        return ext ? `${ext.toUpperCase()} file icon` : 'File icon';
    });
}
