import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { ToastService } from './toast.service';

@Component({
    selector: 'app-toast',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    @if (toastService.hasToasts()) {
      <div class="toast-container" role="status" aria-live="polite">
        @for (toast of toastService.toasts(); track toast.id) {
          <div class="toast" [class]="'toast-' + toast.type" (click)="toastService.dismiss(toast.id)">
            <div class="toast-icon">
              @switch (toast.type) {
                @case ('success') {
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                    <path d="M5 13l4 4L19 7"/>
                  </svg>
                }
                @case ('error') {
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/>
                    <path d="M15 9l-6 6m0-6l6 6"/>
                  </svg>
                }
                @case ('warning') {
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                  </svg>
                }
                @case ('info') {
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/>
                    <path d="M12 16v-4m0-4h.01"/>
                  </svg>
                }
              }
            </div>
            <span class="toast-message">{{ toast.message }}</span>
            <button class="toast-close" (click)="toastService.dismiss(toast.id); $event.stopPropagation()" aria-label="Dismiss notification">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M18 6L6 18M6 6l12 12"/>
              </svg>
            </button>
          </div>
        }
      </div>
    }
  `,
    styles: [`
    .toast-container {
      position: fixed;
      bottom: var(--space-6);
      right: var(--space-6);
      z-index: 9999;
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      pointer-events: none;
    }

    .toast {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-4) var(--space-5);
      min-width: 320px;
      max-width: 480px;
      background: var(--glass-floating);
      backdrop-filter: blur(var(--glass-blur-lg));
      -webkit-backdrop-filter: blur(var(--glass-blur-lg));
      border-radius: 12px;
      box-shadow: var(--shadow-lg);
      border: 1px solid var(--glass-floating-border);
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--charcoal);
      cursor: pointer;
      pointer-events: auto;
      animation: slideIn 0.3s var(--ease-out);
    }

    @keyframes slideIn {
      from {
        opacity: 0;
        transform: translateX(20px);
      }
      to {
        opacity: 1;
        transform: translateX(0);
      }
    }

    .toast:hover {
      box-shadow: 0 12px 50px rgba(0, 0, 0, 0.18), 0 4px 15px rgba(0, 0, 0, 0.12);
    }

    .toast-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      flex-shrink: 0;
    }

    /* Success toast */
    .toast-success {
      border-left: 4px solid #059669;
    }

    .toast-success .toast-icon {
      background: rgba(5, 150, 105, 0.1);
      color: #059669;
    }

    /* Error toast */
    .toast-error {
      border-left: 4px solid #dc2626;
    }

    .toast-error .toast-icon {
      background: rgba(220, 38, 38, 0.1);
      color: #dc2626;
    }

    /* Warning toast */
    .toast-warning {
      border-left: 4px solid #d97706;
    }

    .toast-warning .toast-icon {
      background: rgba(217, 119, 6, 0.1);
      color: #d97706;
    }

    /* Info toast */
    .toast-info {
      border-left: 4px solid var(--copper);
    }

    .toast-info .toast-icon {
      background: rgba(184, 115, 51, 0.1);
      color: var(--copper);
    }

    .toast-message {
      flex: 1;
      line-height: 1.4;
    }

    .toast-close {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      background: transparent;
      border: none;
      border-radius: 6px;
      color: var(--muted);
      cursor: pointer;
      transition: all var(--duration-fast);
      flex-shrink: 0;
    }

    .toast-close:hover {
      background: var(--warm-100);
      color: var(--charcoal);
    }

    /* Mobile */
    @media (max-width: 768px) {
      .toast-container {
        left: var(--space-4);
        right: var(--space-4);
        bottom: var(--space-4);
      }

      .toast {
        min-width: unset;
        width: 100%;
      }
    }
  `]
})
export class ToastComponent {
    protected toastService = inject(ToastService);
}
