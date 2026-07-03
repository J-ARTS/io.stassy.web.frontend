import { Component, inject, ChangeDetectionStrategy, DestroyRef, afterNextRender, effect, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ModalService } from './modal.service';
import { trapFocus, focusFirstElement } from '../utils/focus-trap';

/**
 * Global modal container component.
 * This component is rendered at the app root level (outside the main layout)
 * to ensure the backdrop blur covers the entire screen including sidebar and header.
 */
@Component({
    selector: 'app-modal-container',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule],
    template: `
        @if (modalService.isOpen()) {
            <div
                class="modal-backdrop"
                [class.closing]="modalService.isClosing()"
                (click)="onBackdropClick($event)"
            >
                <div class="backdrop-overlay" [class.visible]="!modalService.isClosing()"></div>
                <div
                    class="modal"
                    role="dialog"
                    aria-modal="true"
                    [attr.aria-label]="modalService.config()?.title || 'Modal'"
                    [class.modal-sm]="modalService.config()?.size === 'sm'"
                    [class.modal-lg]="modalService.config()?.size === 'lg'"
                    [class.modal-xl]="modalService.config()?.size === 'xl'"
                    [class.modal-wide]="modalService.config()?.size === 'wide'"
                    [class.closing]="modalService.isClosing()"
                    [class.success-mode]="modalService.showSuccess() && !modalService.isClosing()"
                    (click)="$event.stopPropagation()"
                >
                    @if (modalService.showSuccess()) {
                        <!-- Success State -->
                        <div class="success-content">
                            <div class="success-icon-wrapper">
                                <svg class="success-icon" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M22 11.08V12a10 10 0 11-5.93-9.14"/>
                                    <polyline points="22 4 12 14.01 9 11.01"/>
                                </svg>
                            </div>
                            <h2 class="success-title">{{ modalService.successConfig()?.title }}</h2>
                            <p class="success-message">{{ modalService.successConfig()?.message }}</p>
                            @if (modalService.successConfig()?.subMessage) {
                                <p class="success-sub-message">{{ modalService.successConfig()?.subMessage }}</p>
                            }
                            <button class="success-button" (click)="close()" (keydown.enter)="close()" autofocus>
                                {{ modalService.successConfig()?.buttonText || 'Done' }}
                            </button>
                        </div>
                    } @else {
                        <!-- Regular Modal Content -->
                        <div class="modal-header">
                            <h2 class="modal-title">{{ modalService.config()?.title }}</h2>
                            <ng-container
                                *ngIf="modalService.config()?.headerExtra"
                                [ngTemplateOutlet]="modalService.config()!.headerExtra!"
                            ></ng-container>
                            <button class="modal-close" (click)="close()" aria-label="Close modal">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                    <path d="M18 6L6 18M6 6l12 12"/>
                                </svg>
                            </button>
                        </div>
                        <div class="modal-body">
                            <ng-container
                                *ngIf="modalService.config()?.template"
                                [ngTemplateOutlet]="modalService.config()!.template!"
                                [ngTemplateOutletContext]="{ $implicit: modalService.config()?.context }"
                            ></ng-container>
                        </div>
                    }
                </div>
            </div>
        }
    `,
    styles: [`
        /* Premium easing curves */
        :host {
            --ease-premium: cubic-bezier(0.16, 1, 0.3, 1);
            --ease-premium-out: cubic-bezier(0.33, 1, 0.68, 1);
            --ease-bounce: cubic-bezier(0.34, 1.56, 0.64, 1);
        }

        .modal-backdrop {
            position: fixed;
            inset: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 9999;
            padding: var(--space-6);
        }

        /* Simple warm dimmer overlay — blur is handled by filter on .app-layout */
        .backdrop-overlay {
            position: absolute;
            inset: 0;
            background: rgba(26, 21, 18, 0.08);
            opacity: 0;
            transition: opacity 0.4s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .backdrop-overlay.visible {
            opacity: 1;
        }

        .modal-backdrop.closing .backdrop-overlay {
            opacity: 0;
            transition: opacity 0.5s cubic-bezier(0.4, 0, 0.2, 1);
        }

        .modal {
            position: relative;
            background: var(--glass-floating);
            backdrop-filter: blur(var(--glass-blur-lg));
            -webkit-backdrop-filter: blur(var(--glass-blur-lg));
            border-radius: 1rem;
            width: 100%;
            max-width: 480px;
            box-shadow:
                0 0 0 1px rgba(255, 255, 255, 0.2),
                var(--shadow-lg);
            border: 1px solid var(--glass-floating-border);
            max-height: calc(90vh - var(--space-6) * 2);
            display: flex;
            flex-direction: column;
            transform-origin: center center;
            will-change: transform, opacity;
            animation: modalIn 0.5s var(--ease-premium) both;
        }

        .modal.closing {
            animation: modalOut 0.4s cubic-bezier(0.4, 0, 0.2, 1) forwards !important;
        }

        @keyframes modalIn {
            0% {
                opacity: 0;
                transform: translateY(20px) scale(0.97);
            }
            100% {
                opacity: 1;
                transform: translateY(0) scale(1);
            }
        }

        @keyframes modalOut {
            0% {
                opacity: 1;
                transform: translateY(0) scale(1);
            }
            100% {
                opacity: 0;
                transform: translateY(10px) scale(0.98);
            }
        }

        /* Success mode transition - subtle pulse */
        .modal.success-mode {
            animation: modalToSuccess 0.35s var(--ease-premium);
        }

        @keyframes modalToSuccess {
            0% {
                transform: scale(1);
            }
            35% {
                transform: scale(0.98);
            }
            100% {
                transform: scale(1);
            }
        }

        /* Modal Size Variants
           ==========================================
           Default (md): 480px - Standard forms
           sm: 400px - Small dialogs, confirmations
           lg: 600px - Larger forms
           xl: 800px - Complex layouts
           wide: 900px - Side-by-side layouts (e.g., CSV upload)
           ========================================== */

        .modal-sm {
            max-width: 400px;
        }

        .modal-lg {
            max-width: 600px;
        }

        .modal-xl {
            max-width: 800px;
            width: 90vw;
        }

        /* Wide: For side-by-side content like CSV upload with preview */
        .modal-wide {
            max-width: 900px;
            width: 90vw;
        }

        .modal-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: var(--space-5) var(--space-6);
            border-bottom: 1px solid var(--border-subtle);
            flex-shrink: 0;
        }

        .modal-title {
            font-family: var(--font-display);
            font-size: var(--text-xl);
            font-weight: 400;
            color: var(--charcoal);
            margin: 0;
        }

        .modal-close {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 48px;
            height: 48px;
            flex: 0 0 48px;
            border: 1px solid rgba(26, 21, 18, 0.09);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.72);
            color: #1f232b;
            cursor: pointer;
            box-shadow: 0 8px 22px rgba(31, 26, 20, 0.06);
            transition: background-color var(--duration-fast, 150ms) ease, border-color var(--duration-fast, 150ms) ease, transform var(--duration-fast, 150ms) ease;
        }

        .modal-close svg {
            width: 22px;
            height: 22px;
        }

        .modal-close:hover {
            background: var(--white, #fff);
            border-color: rgba(26, 21, 18, 0.16);
            transform: translateY(-1px);
        }

        .modal-body {
            padding: var(--space-5) var(--space-6);
            overflow: visible;
            flex: 1;
        }

        /* Success State Styles */
        .success-content {
            padding: var(--space-8) var(--space-6);
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            animation: successContentIn 0.45s var(--ease-premium);
        }

        @keyframes successContentIn {
            0% {
                opacity: 0;
                transform: scale(0.92);
            }
            100% {
                opacity: 1;
                transform: scale(1);
            }
        }

        .success-icon-wrapper {
            width: 80px;
            height: 80px;
            border-radius: 50%;
            background: linear-gradient(135deg, rgba(34, 197, 94, 0.1), rgba(34, 197, 94, 0.18));
            display: flex;
            align-items: center;
            justify-content: center;
            margin-bottom: var(--space-5);
            animation: successIconIn 0.5s var(--ease-bounce);
        }

        @keyframes successIconIn {
            0% {
                opacity: 0;
                transform: scale(0.6);
            }
            70% {
                transform: scale(1.08);
            }
            100% {
                opacity: 1;
                transform: scale(1);
            }
        }

        .success-icon {
            color: #22c55e;
            animation: successCheckIn 0.35s var(--ease-premium) 0.15s both;
        }

        @keyframes successCheckIn {
            0% {
                opacity: 0;
                transform: scale(0.8);
            }
            100% {
                opacity: 1;
                transform: scale(1);
            }
        }

        .success-title {
            font-family: var(--font-display);
            font-size: var(--text-xl);
            font-weight: 400;
            color: var(--charcoal);
            margin: 0 0 var(--space-2) 0;
            animation: successTextIn 0.35s var(--ease-premium) 0.1s both;
        }

        .success-message {
            font-size: var(--text-base);
            color: var(--muted);
            margin: 0 0 var(--space-2) 0;
            line-height: 1.5;
            animation: successTextIn 0.35s var(--ease-premium) 0.15s both;
        }

        .success-sub-message {
            font-size: var(--text-sm);
            color: var(--muted);
            margin: 0;
            opacity: 0.8;
            animation: successTextIn 0.35s var(--ease-premium) 0.2s both;
        }

        @keyframes successTextIn {
            0% {
                opacity: 0;
                transform: translateY(6px);
            }
            100% {
                opacity: 1;
                transform: translateY(0);
            }
        }

        .success-button {
            margin-top: var(--space-6);
            padding: var(--space-3) var(--space-8);
            background: var(--copper);
            color: var(--white);
            border: none;
            border-radius: 0.5rem;
            font-size: var(--text-base);
            font-weight: 500;
            cursor: pointer;
            transition:
                background 0.15s ease,
                transform 0.15s var(--ease-premium),
                box-shadow 0.15s ease;
            animation: successButtonIn 0.35s var(--ease-premium) 0.25s both;
        }

        @keyframes successButtonIn {
            0% {
                opacity: 0;
                transform: translateY(10px);
            }
            100% {
                opacity: 1;
                transform: translateY(0);
            }
        }

        .success-button:hover {
            background: var(--copper-dark);
            transform: translateY(-1px);
            box-shadow: 0 4px 12px rgba(184, 115, 51, 0.3);
        }

        .success-button:active {
            transform: translateY(0) scale(0.98);
        }

        /* Reduced motion support */
        @media (prefers-reduced-motion: reduce) {
            .backdrop-overlay,
            .modal,
            .modal.success-mode,
            .modal.closing,
            .success-content,
            .success-icon-wrapper,
            .success-icon,
            .success-title,
            .success-message,
            .success-sub-message,
            .success-button {
                animation-duration: 0.01ms !important;
                animation-delay: 0ms !important;
            }
        }
    `]
})
export class ModalContainerComponent {
    readonly modalService = inject(ModalService);
    private readonly el = inject(ElementRef);
    private focusTrapCleanup: (() => void) | null = null;

    constructor() {
        const destroyRef = inject(DestroyRef);

        // Register escape key listener only in the browser (SSR-safe)
        afterNextRender(() => {
            const onKeydown = (event: KeyboardEvent) => {
                if (event.key === 'Escape' && this.modalService.isOpen() && !this.modalService.isClosing()) {
                    this.close();
                }
            };

            document.addEventListener('keydown', onKeydown);
            destroyRef.onDestroy(() => document.removeEventListener('keydown', onKeydown));
        });

        // Focus trap: activate when modal opens, deactivate when it closes
        effect(() => {
            const isOpen = this.modalService.isOpen();
            const isClosing = this.modalService.isClosing();

            if (isOpen && !isClosing) {
                // Modal just opened — set up focus trap after DOM renders
                setTimeout(() => {
                    const modalEl = this.el.nativeElement.querySelector('.modal') as HTMLElement | null;
                    if (modalEl) {
                        focusFirstElement(modalEl);
                        this.focusTrapCleanup = trapFocus(modalEl);
                    }
                }, 0);
            } else {
                // Modal closing or closed — clean up focus trap
                if (this.focusTrapCleanup) {
                    this.focusTrapCleanup();
                    this.focusTrapCleanup = null;
                }
            }
        });
    }

    onBackdropClick(event: MouseEvent): void {
        // Only close if clicking directly on backdrop (not the blur layer or modal)
        if (event.target === event.currentTarget) {
            this.close();
        }
    }

    close(): void {
        this.modalService.close();
    }
}
