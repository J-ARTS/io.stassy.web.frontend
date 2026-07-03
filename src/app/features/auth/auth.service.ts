import { Injectable, signal, computed, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError, firstValueFrom, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { User } from './auth.models';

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

/**
 * AuthService — httpOnly cookie-based authentication
 *
 * - POST /auth/login → backend sets httpOnly cookies, returns user info
 * - POST /auth/refresh → backend refreshes cookies
 * - POST /auth/logout → backend clears cookies
 * - GET /auth/me → validates session via cookie
 *
 * No tokens are stored client-side. The browser sends cookies automatically.
 */
@Injectable({
    providedIn: 'root'
})
export class AuthService {

    private http = inject(HttpClient);
    private platformId = inject(PLATFORM_ID);
    private isBrowser = isPlatformBrowser(this.platformId);

    // ============================================
    // State — only user info, no tokens
    // ============================================

    private currentUserState = signal<User | null>(null);
    private isLoadingState = signal(false);

    /** S7: Shared refresh promise — concurrent callers share one in-flight request */
    private refreshPromise: Promise<boolean> | null = null;

    // ============================================
    // Public Signals
    // ============================================

    readonly currentUser = this.currentUserState.asReadonly();
    readonly isLoading = this.isLoadingState.asReadonly();

    /** All available demo users for the user-switcher */
    readonly availableUsers = signal<User[]>([]);

    readonly isAuthenticated = computed(() => this.currentUserState() !== null);

    readonly currentUserId = computed(() => this.currentUserState()?.id ?? '');

    readonly currentUserInitials = computed(() => this.currentUserState()?.initials ?? '??');

    readonly currentUserName = computed(() => this.currentUserState()?.name ?? 'Unknown User');

    readonly currentUserEmail = computed(() => this.currentUserState()?.email ?? '');

    constructor() {
        // Clean up old localStorage tokens from pre-cookie migration
        this.cleanupLegacyStorage();
    }

    // ============================================
    // Auth Methods
    // ============================================

    /**
     * Login — POST /auth/login
     * Backend sets httpOnly cookies. We just store the user object.
     */
    async login(email: string, password: string): Promise<boolean> {
        this.isLoadingState.set(true);

        try {
            const response = await firstValueFrom(
                this.http.post<{ data: LoginResponse }>(`${environment.authUrl}/auth/login`, {
                    email,
                    password,
                }, { withCredentials: true })
            );

            this.currentUserState.set(mapBackendUser(response.data.user));
            this.isLoadingState.set(false);

            return true;
        } catch {
            this.isLoadingState.set(false);
            return false;
        }
    }

    /**
     * Auto-login on app startup.
     * Calls GET /auth/me — if the cookie is valid, we get the user back.
     * If 401, tries refresh. If refresh fails, user must log in.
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
            // Fetch available users for user-switcher (fire-and-forget)
            this.fetchAvailableUsers();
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
                    // Fetch available users for user-switcher (fire-and-forget)
                    this.fetchAvailableUsers();
                    return true;
                }
            } catch {
                // Refresh failed — fall through to MVP auto-login
            }

            // MVP: No valid session — auto-login with default credentials
            const loggedIn = await this.login('sarah@voltex.com', 'demo123');
            this.isLoadingState.set(false);
            // Fetch available users for user-switcher (fire-and-forget)
            if (loggedIn) this.fetchAvailableUsers();
            return loggedIn;
        }
    }

    /**
     * Refresh the session — POST /auth/refresh
     * The refresh cookie is sent automatically by the browser.
     * S7: Uses a queue to prevent concurrent refresh calls — all callers
     * share the same in-flight Promise and receive the same result.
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
                {},  // empty body — refresh cookie sent automatically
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
     * Logout — POST /auth/logout to clear cookies, then clear local state.
     * Fire-and-forget: callers don't need to await this.
     */
    logout(): void {
        // Clear local state immediately (UI updates instantly)
        this.currentUserState.set(null);

        // Ask backend to clear cookies (fire-and-forget)
        if (this.isBrowser) {
            firstValueFrom(
                this.http.post(`${environment.authUrl}/auth/logout`, {}, {
                    withCredentials: true,
                }).pipe(catchError(() => []))
            ).catch(() => { /* ignore errors — user is already logged out locally */ });
        }
    }

    /**
     * Re-authenticate with MVP fallback credentials.
     * Used by authInterceptor as last resort when both access AND refresh
     * tokens have expired (e.g., user was away for > 7 days).
     * Returns an Observable so the interceptor can chain it with switchMap/catchError.
     */
    reAuthenticate(): Observable<boolean> {
        return new Observable(subscriber => {
            this.login('sarah@voltex.com', 'demo123')
                .then(ok => {
                    if (ok) {
                        this.fetchAvailableUsers();
                        subscriber.next(true);
                        subscriber.complete();
                    } else {
                        subscriber.error(new Error('Auto-login failed'));
                    }
                })
                .catch(err => subscriber.error(err));
        });
    }

    /**
     * Check if current user matches a given ID
     */
    isCurrentUser(userId: string): boolean {
        return this.currentUserId() === userId;
    }

    // ============================================
    // User Switcher (MVP)
    // ============================================

    /**
     * Fetch all available demo users from the backend.
     * Called once after login to populate the user-switcher dropdown.
     */
    async fetchAvailableUsers(): Promise<void> {
        if (!this.isBrowser) return;
        try {
            const response = await firstValueFrom(
                this.http.get<{ data: BackendUser[] }>(`${environment.authUrl}/auth/users`, {
                    withCredentials: true,
                })
            );
            this.availableUsers.set(response.data.map(mapBackendUser));
        } catch {
            // Silently fail — user-switcher just won't show users
        }
    }

    /**
     * Switch to a different demo user.
     * Logs in as the new user (backend sets new cookies), then reloads the page
     * so all services re-initialize with the new user context.
     */
    async switchUser(email: string): Promise<void> {
        if (!this.isBrowser) return;
        try {
            await firstValueFrom(
                this.http.post<{ data: LoginResponse }>(`${environment.authUrl}/auth/login`, {
                    email,
                }, { withCredentials: true })
            );
            // Full page reload to re-initialize all services with new user
            window.location.reload();
        } catch {
            console.error('[Auth] Failed to switch user');
        }
    }

    /**
     * Get initials from a name
     */
    static getInitials(name: string): string {
        if (!name || name.trim().length === 0) {
            return '??';
        }

        const parts = name.trim().split(/\s+/);
        if (parts.length >= 2 && parts[0].length > 0 && parts[1].length > 0) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }

        return name.substring(0, Math.min(2, name.length)).toUpperCase();
    }

    // ============================================
    // Private Helpers
    // ============================================

    /** Internal helper for autoLogin flow */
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

    /**
     * Remove old localStorage tokens from the pre-cookie era.
     * This runs once in the constructor and cleans up legacy data.
     */
    private cleanupLegacyStorage(): void {
        if (!this.isBrowser) return;
        try {
            localStorage.removeItem('stassy_auth_tokens');
        } catch {
            // ignore — localStorage may not be available
        }
    }
}
