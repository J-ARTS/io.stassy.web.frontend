import { Injectable, signal, computed } from '@angular/core';
import {
    TOAST_DURATION_DEFAULT,
    TOAST_DURATION_SUCCESS,
    TOAST_DURATION_ERROR,
    TOAST_DURATION_WARNING
} from '../utils/timing.constants';

export interface Toast {
    id: string;
    message: string;
    type: 'success' | 'error' | 'info' | 'warning';
    duration: number;
}

@Injectable({
    providedIn: 'root'
})
export class ToastService {
    private toastsState = signal<Toast[]>([]);
    private idCounter = 0;

    readonly toasts = this.toastsState.asReadonly();
    readonly hasToasts = computed(() => this.toastsState().length > 0);

    /**
     * Show a success toast
     */
    success(message: string, duration = TOAST_DURATION_SUCCESS): void {
        this.addToast(message, 'success', duration);
    }

    /**
     * Show an error toast
     */
    error(message: string, duration = TOAST_DURATION_ERROR): void {
        this.addToast(message, 'error', duration);
    }

    /**
     * Show an info toast
     */
    info(message: string, duration = TOAST_DURATION_DEFAULT): void {
        this.addToast(message, 'info', duration);
    }

    /**
     * Show a warning toast
     */
    warning(message: string, duration = TOAST_DURATION_WARNING): void {
        this.addToast(message, 'warning', duration);
    }

    /**
     * Remove a specific toast
     */
    dismiss(id: string): void {
        this.toastsState.update(toasts => toasts.filter(t => t.id !== id));
    }

    /**
     * Clear all toasts
     */
    clearAll(): void {
        this.toastsState.set([]);
    }

    private addToast(message: string, type: Toast['type'], duration: number): void {
        const id = `toast-${++this.idCounter}-${Date.now()}`;
        const toast: Toast = { id, message, type, duration };

        this.toastsState.update(toasts => [...toasts, toast]);

        // Auto-dismiss after duration
        if (duration > 0) {
            setTimeout(() => this.dismiss(id), duration);
        }
    }
}
