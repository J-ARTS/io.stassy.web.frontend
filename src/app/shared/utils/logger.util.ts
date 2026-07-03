/**
 * Environment-aware logger utility.
 *
 * Suppresses debug and warn output in production builds
 * to avoid leaking sensitive data (LLM responses, form content, etc.)
 * through the browser console (S9).
 */
import { environment } from '../../../environments/environment';

export const logger = {
    /** Logs a warning message in non-production environments. */
    warn: (...args: unknown[]): void => {
        if (!environment.production) console.warn(...args);
    },
    /** Logs a debug message in non-production environments. */
    debug: (...args: unknown[]): void => {
        if (!environment.production) console.debug(...args);
    },
    /** Always logs errors (errors need visibility even in production). */
    error: (...args: unknown[]): void => {
        console.error(...args);
    },
};
