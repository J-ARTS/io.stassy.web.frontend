import { HttpErrorResponse, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../features/auth/auth.service';

/**
 * Auth endpoint path suffixes excluded from the 401/403 retry logic.
 * These endpoints are part of the authentication flow itself, so retrying
 * them on failure would create infinite loops.
 */
const AUTH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

/**
 * Read the XSRF-TOKEN cookie value from document.cookie.
 * Angular's built-in withXsrfConfiguration only works for same-origin requests.
 * In development (localhost:4200 → localhost:3000), we need to manually attach the header.
 */
function getXsrfToken(isBrowser: boolean): string | null {
    if (!isBrowser) return null;
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : null;
}

/** Check if a 403 error is specifically an XSRF validation failure (not a permission error) */
function isXsrfError(error: HttpErrorResponse): boolean {
    const body = error.error;
    if (body && typeof body === 'object' && 'message' in body) {
        return String((body as { message: string }).message).toLowerCase().includes('xsrf');
    }
    return false;
}

/**
 * Functional HTTP interceptor for cookie-based authentication.
 *
 * - Sets `withCredentials: true` on API requests (browser sends cookies automatically)
 * - Manually attaches X-XSRF-TOKEN header for cross-origin requests
 * - On 401: attempts a single token refresh, retries the original request,
 *   and logs out if the retry also fails.
 */
export const authInterceptor: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn) => {
    const authService = inject(AuthService);
    const router = inject(Router);
    const platformId = inject(PLATFORM_ID);
    const isBrowser = isPlatformBrowser(platformId);

    // Only modify requests to our own backend URLs
    const isApiRequest = req.url.startsWith(environment.apiUrl) || req.url.startsWith(environment.authUrl);
    if (!isApiRequest) {
        return next(req);
    }

    // Build headers: add XSRF token for non-GET methods (cross-origin support)
    const headers: Record<string, string> = {};
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        const xsrfToken = getXsrfToken(isBrowser);
        if (xsrfToken) {
            headers['X-XSRF-TOKEN'] = xsrfToken;
        }
    }

    // Clone request with credentials + XSRF header
    const credReq = req.clone({
        withCredentials: true,
        setHeaders: headers,
    });

    // Check if this is an auth endpoint (don't retry auth endpoints)
    const isAuthEndpoint = AUTH_PATHS.some(path => {
        try {
            return new URL(req.url).pathname.endsWith(path);
        } catch {
            return req.url.includes(path);
        }
    });

    if (isAuthEndpoint) {
        return next(credReq);
    }

    /** Clone the original request with fresh XSRF header for retry */
    const cloneWithFreshXsrf = () => {
        const retryHeaders: Record<string, string> = {};
        if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
            const freshToken = getXsrfToken(isBrowser);
            if (freshToken) {
                retryHeaders['X-XSRF-TOKEN'] = freshToken;
            }
        }
        return req.clone({ withCredentials: true, setHeaders: retryHeaders });
    };

    return next(credReq).pipe(
        catchError((error: HttpErrorResponse) => {
            // Handle 401 (expired access token) OR 403 XSRF validation failure.
            // XSRF middleware runs before auth middleware in the backend, so when
            // both the access token and XSRF cookie expire, the response is 403
            // instead of 401. We treat XSRF failures as expired sessions too.
            const isExpiredSession = error.status === 401
                || (error.status === 403 && isXsrfError(error));

            if (isExpiredSession) {
                // Step 1: Try to refresh the session (renews access token + XSRF cookie)
                return authService.refreshAccessToken().pipe(
                    switchMap(() => next(cloneWithFreshXsrf())),
                    catchError(() => {
                        // Step 2: Refresh failed — try MVP auto-login as last resort
                        return authService.reAuthenticate().pipe(
                            switchMap(() => next(cloneWithFreshXsrf())),
                            catchError(() => {
                                // Step 3: Auto-login also failed — force logout
                                authService.logout();
                                router.navigateByUrl('/');
                                return throwError(() => error);
                            }),
                        );
                    }),
                );
            }
            return throwError(() => error);
        }),
    );
};
