import { Injectable, signal, TemplateRef, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { DURATION_MODAL_CLOSE } from '../utils/timing.constants';

/**
 * Configuration for opening a modal.
 */
export interface ModalConfig {
    /** Modal title displayed in the header */
    title: string;

    /**
     * Modal size preset:
     * - 'sm': 400px - Small dialogs, confirmations
     * - 'md': 480px (default) - Standard forms
     * - 'lg': 600px - Larger forms with more fields
     * - 'xl': 800px - Complex multi-column layouts
     * - 'wide': 900px - Side-by-side layouts (e.g., CSV upload with preview)
     */
    size?: 'sm' | 'md' | 'lg' | 'xl' | 'wide';

    /** Template reference for modal body content */
    template?: TemplateRef<any>;

    /** Optional template for extra header content (e.g., step indicators) */
    headerExtra?: TemplateRef<any>;

    /** Context data passed to the template */
    context?: any;

    /** Callback fired when modal closes */
    onClose?: () => void;
}

export interface ModalSuccessConfig {
    title: string;
    message: string;
    subMessage?: string;
    buttonText?: string;
    onDismiss?: () => void;
}

/**
 * Global modal service that manages modal state.
 * Modals are rendered at the app root level to ensure proper backdrop blur
 * across the entire application (including sidebar and header).
 */
@Injectable({ providedIn: 'root' })
export class ModalService {
    private platformId = inject(PLATFORM_ID);

    // Current modal state
    readonly isOpen = signal(false);
    readonly isClosing = signal(false);
    readonly config = signal<ModalConfig | null>(null);

    // Success state (for transforming modal to success view)
    readonly showSuccess = signal(false);
    readonly successConfig = signal<ModalSuccessConfig | null>(null);

    // Store the element that had focus before the modal opened
    private previouslyFocusedElement: HTMLElement | null = null;

    /**
     * Open a modal with the given configuration.
     * The modal will be rendered at the app root level.
     */
    open(config: ModalConfig): void {
        // Remember what was focused so we can restore it on close
        if (isPlatformBrowser(this.platformId)) {
            this.previouslyFocusedElement = document.activeElement as HTMLElement | null;
        }
        this.config.set(config);
        this.showSuccess.set(false);
        this.successConfig.set(null);
        this.isClosing.set(false);
        this.isOpen.set(true);
        // Prevent body scroll + blur app content
        if (isPlatformBrowser(this.platformId)) {
            document.body.style.overflow = 'hidden';
            const layout = document.querySelector('.app-layout');
            layout?.classList.remove('modal-closing');
            layout?.classList.add('modal-open');
        }
    }

    /**
     * Transform the current modal into a success state.
     * The modal smoothly transitions to show a success message.
     */
    transformToSuccess(config: ModalSuccessConfig): void {
        this.successConfig.set(config);
        this.showSuccess.set(true);
    }

    /**
     * Close the current modal with animation.
     */
    close(): void {
        const currentConfig = this.config();
        const successConfig = this.successConfig();

        // Start closing animation + start blur-out on app content
        this.isClosing.set(true);
        if (isPlatformBrowser(this.platformId)) {
            const layout = document.querySelector('.app-layout');
            layout?.classList.remove('modal-open');
            layout?.classList.add('modal-closing');
        }

        // Wait for animation to complete before fully closing
        setTimeout(() => {
            if (currentConfig?.onClose) {
                currentConfig.onClose();
            }
            if (successConfig?.onDismiss) {
                successConfig.onDismiss();
            }
            this.isOpen.set(false);
            this.isClosing.set(false);
            this.config.set(null);
            this.showSuccess.set(false);
            this.successConfig.set(null);
            // Restore body scroll, clean up blur, return focus
            if (isPlatformBrowser(this.platformId)) {
                document.body.style.overflow = '';
                document.querySelector('.app-layout')?.classList.remove('modal-closing');
                this.previouslyFocusedElement?.focus();
                this.previouslyFocusedElement = null;
            }
        }, DURATION_MODAL_CLOSE); // Match the CSS backdropBlurOut animation
    }
}
