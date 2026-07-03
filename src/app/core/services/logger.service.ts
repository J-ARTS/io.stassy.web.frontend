import { Injectable, inject, Injector } from '@angular/core';
import { environment } from '../../../environments/environment';
import { ErrorReportingService } from './error-reporting.service';

/**
 * Centralized logging service.
 * In production mode, only errors are logged to console.
 * Errors and warnings are always reported to the backend via ErrorReportingService.
 */
@Injectable({
    providedIn: 'root'
})
export class LoggerService {
    private injector = inject(Injector);
    private _errorReporting: ErrorReportingService | null = null;

    private reporting$ = false;

    private get errorReporting(): ErrorReportingService {
        if (!this._errorReporting) {
            this._errorReporting = this.injector.get(ErrorReportingService);
        }
        return this._errorReporting;
    }

    warn(message: string, ...args: unknown[]): void {
        if (!environment.production) {
            console.warn(`[STASSY WARN] ${message}`, ...args);
        }
        if (!this.reporting$) {
            this.reporting$ = true;
            try {
                this.errorReporting.reportWarn(message, {
                    component: 'LoggerService',
                    context: args.length ? JSON.stringify(args).slice(0, 500) : undefined,
                });
            } finally { this.reporting$ = false; }
        }
    }

    error(message: string, ...args: unknown[]): void {
        console.error(`[STASSY ERROR] ${message}`, ...args);
        if (!this.reporting$) {
            this.reporting$ = true;
            try {
                this.errorReporting.reportError(message, {
                    component: 'LoggerService',
                    context: args.length ? JSON.stringify(args).slice(0, 500) : undefined,
                });
            } finally { this.reporting$ = false; }
        }
    }

    info(message: string, ...args: unknown[]): void {
        if (!environment.production) {
            console.info(`[STASSY INFO] ${message}`, ...args);
        }
    }
}
