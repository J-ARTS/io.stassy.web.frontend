// ============================================================================
// AUTH INTERCEPTOR — Cookie-based auth for Admin UI (no SSR)
// ============================================================================
// Simplified version without isPlatformBrowser checks (admin app has no SSR).

import { HttpErrorResponse, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../services/auth.service';

const AUTH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

/** Read the XSRF-TOKEN cookie value from document.cookie. */
function getXsrfToken(): string | null {
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : null;
}

/** Check if a 403 error is specifically an XSRF validation failure */
function isXsrfError(error: HttpErrorResponse): boolean {
    const body = error.error;
    if (body && typeof body === 'object' && 'message' in body) {
        return String((body as { message: string }).message).toLowerCase().includes('xsrf');
    }
    return false;
}

export const authInterceptor: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn) => {
    const authService = inject(AuthService);
    const router = inject(Router);

    // Only modify requests to our own backend
    const isApiRequest = req.url.startsWith(environment.apiUrl) || req.url.startsWith(environment.authUrl);
    if (!isApiRequest) {
        return next(req);
    }

    // Build headers: add XSRF token for non-GET methods
    const headers: Record<string, string> = {};
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        const xsrfToken = getXsrfToken();
        if (xsrfToken) {
            headers['X-XSRF-TOKEN'] = xsrfToken;
        }
    }

    // Clone request with credentials + XSRF header
    const credReq = req.clone({
        withCredentials: true,
        setHeaders: headers,
    });

    // Don't retry auth endpoints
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

    /** Clone with fresh XSRF header for retry */
    const cloneWithFreshXsrf = () => {
        const retryHeaders: Record<string, string> = {};
        if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
            const freshToken = getXsrfToken();
            if (freshToken) {
                retryHeaders['X-XSRF-TOKEN'] = freshToken;
            }
        }
        return req.clone({ withCredentials: true, setHeaders: retryHeaders });
    };

    return next(credReq).pipe(
        catchError((error: HttpErrorResponse) => {
            const isExpiredSession = error.status === 401
                || (error.status === 403 && isXsrfError(error));

            if (isExpiredSession) {
                return authService.refreshAccessToken().pipe(
                    switchMap(() => next(cloneWithFreshXsrf())),
                    catchError(() => {
                        return authService.reAuthenticate().pipe(
                            switchMap(() => next(cloneWithFreshXsrf())),
                            catchError(() => {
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
