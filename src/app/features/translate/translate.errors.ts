// ============================================================================
// TRANSLATE ERRORS — Structured error handling for the translation feature
// ============================================================================
// Converts HTTP errors into user-friendly ApiError objects.
// Used across all translate-related services for consistent error handling.

/**
 * API Error Codes — categorizes errors for programmatic handling.
 * Each code maps to a user-friendly message in ERROR_MESSAGES.
 */
export type ApiErrorCode =
    | 'NETWORK_ERROR'
    | 'TIMEOUT_ERROR'
    | 'VALIDATION_ERROR'
    | 'AUTH_ERROR'
    | 'RATE_LIMIT_ERROR'
    | 'SERVER_ERROR'
    | 'NOT_FOUND_ERROR'
    | 'UNKNOWN_ERROR';

/** Structured API error with user-friendly message and retry guidance. */
export interface ApiError {
    /** Error category for programmatic handling */
    code: ApiErrorCode;

    /** User-friendly message (displayed directly to user) */
    message: string;

    /** Technical details for developers (NOT shown to user) */
    details?: string;

    /** HTTP status code if available (e.g. 404, 500) */
    statusCode?: number;

    /** Can the user retry this action? */
    retryable: boolean;

    /** Recommended wait time before retry (in milliseconds) */
    retryAfterMs?: number;
}

/** User-friendly error messages keyed by error code. */
export const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
    NETWORK_ERROR: 'No internet connection. Please check your network.',
    TIMEOUT_ERROR: 'Request timed out. Please try again.',
    VALIDATION_ERROR: 'Invalid input. Please check your text and try again.',
    AUTH_ERROR: 'Session expired. Please log in again.',
    RATE_LIMIT_ERROR: 'Too many requests. Please wait a moment.',
    SERVER_ERROR: 'Server error. Our team has been notified.',
    NOT_FOUND_ERROR: 'Resource not found.',
    UNKNOWN_ERROR: 'An unexpected error occurred. Please try again.',
};

/**
 * Convert an HTTP error into a structured ApiError.
 *
 * Analyzes the error type and HTTP status code to return an appropriate
 * user-facing message and retry recommendation.
 */
export function parseHttpError(error: unknown): ApiError {
    // Network error (no internet, server unreachable)
    if (error instanceof TypeError && error.message.includes('fetch')) {
        return {
            code: 'NETWORK_ERROR',
            message: ERROR_MESSAGES.NETWORK_ERROR,
            retryable: true,
            retryAfterMs: 3000,
        };
    }

    // HTTP error with status code
    if (typeof error === 'object' && error !== null && 'status' in error) {
        const httpError = error as { status: number; message?: string; error?: { message?: string } | string };
        const statusCode = httpError.status;

        // Angular HttpErrorResponse wraps the backend body in .error — extract the real message.
        const backendMessage = typeof httpError.error === 'object'
            ? httpError.error?.message
            : typeof httpError.error === 'string'
                ? httpError.error
                : httpError.message;

        if (statusCode === 408 || statusCode === 504) {
            return {
                code: 'TIMEOUT_ERROR',
                message: ERROR_MESSAGES.TIMEOUT_ERROR,
                statusCode,
                retryable: true,
                retryAfterMs: 5000,
            };
        }

        if (statusCode === 400) {
            return {
                code: 'VALIDATION_ERROR',
                message: backendMessage || ERROR_MESSAGES.VALIDATION_ERROR,
                statusCode,
                retryable: false,
            };
        }

        if (statusCode === 401 || statusCode === 403) {
            return {
                code: 'AUTH_ERROR',
                message: ERROR_MESSAGES.AUTH_ERROR,
                statusCode,
                retryable: false,
            };
        }

        if (statusCode === 429) {
            return {
                code: 'RATE_LIMIT_ERROR',
                message: ERROR_MESSAGES.RATE_LIMIT_ERROR,
                statusCode,
                retryable: true,
                retryAfterMs: 10000,
            };
        }

        if (statusCode === 404) {
            return {
                code: 'NOT_FOUND_ERROR',
                message: ERROR_MESSAGES.NOT_FOUND_ERROR,
                statusCode,
                retryable: false,
            };
        }

        if (statusCode >= 500) {
            return {
                code: 'SERVER_ERROR',
                message: ERROR_MESSAGES.SERVER_ERROR,
                statusCode,
                retryable: true,
                retryAfterMs: 5000,
            };
        }
    }

    // Unknown error (fallback)
    const message = error instanceof Error ? error.message : 'Unknown error';
    return {
        code: 'UNKNOWN_ERROR',
        message: ERROR_MESSAGES.UNKNOWN_ERROR,
        details: message,
        retryable: true,
        retryAfterMs: 3000,
    };
}
