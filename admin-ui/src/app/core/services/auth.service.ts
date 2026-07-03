// ============================================================================
// AUTH SERVICE — Cookie-based authentication for the Admin UI
// ============================================================================
// Simplified version of STASSY's AuthService. No login form — relies on
// existing cookie session from STASSY login. Auto-login with MVP fallback.

import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom, catchError, EMPTY } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { User } from '../models/user.model';

/** Backend user shape — uses 'userId' instead of 'id' */
interface BackendUser {
    userId: string;
    name: string;
    email: string;
    initials: string;
}

/** Shape returned by POST /auth/login (cookie-based: no tokens in body) */
interface LoginResponse {
    user: BackendUser;
}

/** Shape returned by POST /auth/refresh (cookie-based) */
interface RefreshResponse {
    refreshed: boolean;
}

/** Map backend user shape → frontend User model */
function mapBackendUser(bu: BackendUser): User {
    return {
        id: bu.userId,
        name: bu.name,
        email: bu.email,
        initials: bu.initials,
        createdAt: new Date().toISOString(),
    };
}

@Injectable({ providedIn: 'root' })
export class AuthService {
    private http = inject(HttpClient);

    // ── State ────────────────────────────────────────────────────────────────

    private currentUserState = signal<User | null>(null);
    private isLoadingState = signal(false);

    /** Shared refresh promise — concurrent callers share one in-flight request */
    private refreshPromise: Promise<boolean> | null = null;

    // ── Public Signals ───────────────────────────────────────────────────────

    readonly currentUser = this.currentUserState.asReadonly();
    readonly isLoading = this.isLoadingState.asReadonly();
    readonly isAuthenticated = computed(() => this.currentUserState() !== null);
    readonly currentUserInitials = computed(() => this.currentUserState()?.initials ?? '??');
    readonly currentUserName = computed(() => this.currentUserState()?.name ?? '');

    // ── Auth Methods ─────────────────────────────────────────────────────────

    /**
     * Auto-login on app startup.
     * 1. Try GET /auth/me (existing cookie session)
     * 2. If 401 → try refresh
     * 3. If refresh fails → MVP auto-login with demo credentials
     */
    async autoLogin(): Promise<boolean> {
        this.isLoadingState.set(true);
        try {
            const response = await firstValueFrom(
                this.http.get<{ data: BackendUser }>(`${environment.authUrl}/auth/me`, {
                    withCredentials: true,
                })
            );
            this.currentUserState.set(mapBackendUser(response.data));
            this.isLoadingState.set(false);
            return true;
        } catch {
            // Access token expired or missing — try refresh
            try {
                const refreshed = await this.refreshSession();
                if (refreshed) {
                    const meResponse = await firstValueFrom(
                        this.http.get<{ data: BackendUser }>(`${environment.authUrl}/auth/me`, {
                            withCredentials: true,
                        })
                    );
                    this.currentUserState.set(mapBackendUser(meResponse.data));
                    this.isLoadingState.set(false);
                    return true;
                }
            } catch {
                // Refresh failed — fall through to MVP auto-login
            }

            // MVP only: auto-login with demo credentials (disabled in production)
            if (environment.production) {
                this.isLoadingState.set(false);
                return false;
            }
            const loggedIn = await this.login('sarah@voltex.com', 'demo123');
            this.isLoadingState.set(false);
            return loggedIn;
        }
    }

    /**
     * Login with email/password.
     * Backend sets httpOnly cookies. We just store the user object.
     */
    async login(email: string, password: string): Promise<boolean> {
        try {
            const response = await firstValueFrom(
                this.http.post<{ data: LoginResponse }>(`${environment.authUrl}/auth/login`, {
                    email,
                    password,
                }, { withCredentials: true })
            );
            this.currentUserState.set(mapBackendUser(response.data.user));
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Refresh the session — POST /auth/refresh
     * Uses a queue to prevent concurrent refresh calls.
     */
    refreshAccessToken(): Observable<boolean> {
        if (this.refreshPromise) {
            return new Observable(subscriber => {
                this.refreshPromise!
                    .then(ok => { subscriber.next(ok); subscriber.complete(); })
                    .catch(err => subscriber.error(err));
            });
        }

        this.refreshPromise = firstValueFrom(
            this.http.post<{ data: RefreshResponse }>(
                `${environment.authUrl}/auth/refresh`,
                {},
                { withCredentials: true }
            )
        ).then(response => {
            this.refreshPromise = null;
            return response.data.refreshed;
        }).catch(err => {
            this.refreshPromise = null;
            throw err;
        });

        return new Observable(subscriber => {
            this.refreshPromise!
                .then(ok => { subscriber.next(ok); subscriber.complete(); })
                .catch(err => subscriber.error(err));
        });
    }

    /**
     * Re-authenticate with MVP fallback credentials.
     * Used by authInterceptor as last resort.
     */
    reAuthenticate(): Observable<boolean> {
        // MVP only: auto re-auth disabled in production
        if (environment.production) {
            return EMPTY;
        }
        return new Observable(subscriber => {
            this.login('sarah@voltex.com', 'demo123')
                .then(ok => {
                    if (ok) {
                        subscriber.next(true);
                        subscriber.complete();
                    } else {
                        subscriber.error(new Error('Auto-login failed'));
                    }
                })
                .catch(err => subscriber.error(err));
        });
    }

    /** Logout — clear cookies and local state. */
    logout(): void {
        this.currentUserState.set(null);
        firstValueFrom(
            this.http.post(`${environment.authUrl}/auth/logout`, {}, {
                withCredentials: true,
            }).pipe(catchError(() => []))
        ).catch(() => {});
    }

    // ── Private ──────────────────────────────────────────────────────────────

    private async refreshSession(): Promise<boolean> {
        try {
            await firstValueFrom(
                this.http.post<{ data: RefreshResponse }>(
                    `${environment.authUrl}/auth/refresh`,
                    {},
                    { withCredentials: true }
                )
            );
            return true;
        } catch {
            return false;
        }
    }
}
