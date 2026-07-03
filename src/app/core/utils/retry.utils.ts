import { MonoTypeOperatorFunction } from 'rxjs';
import { retry, timer } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';

/** HTTP status codes that are safe to retry (transient failures). */
const RETRYABLE_STATUS_CODES = new Set([408, 429, 502, 503, 504]);

/**
 * RxJS operator that retries failed HTTP requests with exponential backoff.
 *
 * Only retries on transient server errors (408, 429, 502, 503, 504).
 * Client errors (4xx except 408/429) are never retried.
 *
 * Backoff schedule: 1s, 2s, 4s (doubles each attempt).
 *
 * @param maxRetries Maximum number of retry attempts (default: 3)
 */
export function retryWithBackoff<T>(maxRetries = 3): MonoTypeOperatorFunction<T> {
    return retry<T>({
        count: maxRetries,
        delay: (error, retryCount) => {
            if (error instanceof HttpErrorResponse && !RETRYABLE_STATUS_CODES.has(error.status)) {
                throw error;
            }

            const delayMs = Math.pow(2, retryCount - 1) * 1000;
            return timer(delayMs);
        },
    });
}
