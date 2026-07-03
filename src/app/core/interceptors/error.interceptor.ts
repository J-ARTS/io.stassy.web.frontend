import { HttpErrorResponse, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ToastService } from '../../shared/toast/toast.service';
import { ApiError } from '../models/api.models';
import { environment } from '../../../environments/environment';

/**
 * Functional HTTP interceptor for global error handling.
 *
 * Displays user-friendly toast notifications based on HTTP status codes.
 * The 401 status is intentionally skipped because it is handled by
 * the auth interceptor's refresh flow.
 *
 * Only shows toasts for requests to our own backend APIs.
 * External API calls (LLM providers, third-party services) handle errors locally.
 *
 * All errors are re-thrown so that callers can still handle them locally.
 */
export const errorInterceptor: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn) => {
    const toast = inject(ToastService);

    return next(req).pipe(
        catchError((error: HttpErrorResponse) => {
            // Only show toasts for our own backend APIs — external services handle errors locally
            const isOwnBackend = req.url.startsWith(environment.apiUrl) || req.url.startsWith(environment.authUrl);
            // LLM endpoints handle errors locally with fallback — don't show global toast
            const isLlmEndpoint = req.url.includes('/llm/');
            // Error reporting endpoint — failures must be silent, never show toast
            const isErrorReporting = req.url.includes('/client-errors');
            if (!isOwnBackend || isLlmEndpoint || isErrorReporting) {
                return throwError(() => error);
            }

            switch (error.status) {
                case 0:
                    // Network error (no connection, CORS, DNS failure, etc.)
                    toast.error('Connection lost. Check your internet.');
                    break;

                case 401:
                    // Handled by the auth interceptor — do nothing here.
                    break;

                case 403: {
                    const msg403 = extractErrorMessage(error);
                    // Skip XSRF errors — handled by authInterceptor's refresh/auto-login flow
                    if (msg403?.toLowerCase().includes('xsrf')) break;
                    toast.error(msg403 || 'Access denied');
                    break;
                }

                case 404:
                    toast.error('Resource not found');
                    break;

                case 409: {
                    const message409 = extractErrorMessage(error);
                    toast.error(message409 || 'Conflict: the resource was modified by someone else.');
                    break;
                }

                case 422: {
                    const validationMsg = extractFirstValidationError(error);
                    toast.error(validationMsg || 'Validation error. Please check your input.');
                    break;
                }

                case 429:
                    toast.error('Too many requests, please try again later');
                    break;

                case 500:
                case 502:
                case 503:
                    toast.error('Server error. Please try again.');
                    break;

                default:
                    if (error.status >= 400) {
                        toast.error(extractErrorMessage(error) || 'An unexpected error occurred.');
                    }
                    break;
            }

            return throwError(() => error);
        }),
    );
};

/**
 * Attempt to read a human-readable message from the response body.
 * The backend may return `{ message }` or `{ error: { message } }`.
 */
function extractErrorMessage(error: HttpErrorResponse): string | null {
    const body = error.error as ApiError | Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
        return null;
    }

    if ('message' in body && typeof body.message === 'string') {
        return body.message;
    }
    return null;
}

/**
 * For 422 validation errors, extract the first field-level message.
 * Expected shape: `{ details: { field: ['error message', ...] } }`
 */
function extractFirstValidationError(error: HttpErrorResponse): string | null {
    const body = error.error as ApiError | null;
    if (!body || typeof body !== 'object' || !body.details) {
        return extractErrorMessage(error);
    }

    const fields = Object.keys(body.details);
    if (fields.length === 0) {
        return extractErrorMessage(error);
    }

    const firstField = fields[0];
    const messages = body.details[firstField];
    if (Array.isArray(messages) && messages.length > 0) {
        return messages[0];
    }

    return extractErrorMessage(error);
}
