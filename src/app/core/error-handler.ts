import { ErrorHandler, Injectable, inject } from '@angular/core';
import { ErrorReportingService } from './services/error-reporting.service';

@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
    private reporting = inject(ErrorReportingService);

    private reporting$ = false;

    handleError(error: unknown): void {
        const err = error instanceof Error ? error : new Error(String(error));

        if (this.shouldSkip(err)) return;

        console.error(err);

        if (this.reporting$) return;
        this.reporting$ = true;
        try {
            this.reporting.reportError(err.message, {
                component: 'GlobalErrorHandler',
                stack: err.stack,
            });
        } finally {
            this.reporting$ = false;
        }
    }

    private shouldSkip(err: Error): boolean {
        const msg = err.message ?? '';
        if (msg.includes('ChunkLoadError') || msg.includes('Loading chunk')) return true;
        if (err.name === 'AbortError') return true;
        if (msg.includes('NG0100')) return true; // ExpressionChangedAfterItHasBeenChecked
        return false;
    }
}
