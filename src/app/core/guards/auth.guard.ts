import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../features/auth/auth.service';

/**
 * Route guard to protect authenticated routes.
 *
 * Since the app auto-logs in on startup (MVP), this guard waits for
 * bootstrap to complete. The AppComponent.bootstrap() calls autoLogin()
 * which will authenticate the user (including MVP auto-login fallback).
 *
 * During SSR, the guard passes through — auth is enforced client-side after hydration.
 */
export const authGuard: CanActivateFn = async () => {
    const platformId = inject(PLATFORM_ID);
    if (!isPlatformBrowser(platformId)) {
        return true;
    }

    const authService = inject(AuthService);

    // If already authenticated, allow immediately
    if (authService.isAuthenticated()) {
        return true;
    }

    // Wait for auth bootstrap to complete (max 10 seconds)
    // autoLogin() in AppComponent sets isLoading while running
    for (let i = 0; i < 100; i++) {
        await new Promise(resolve => setTimeout(resolve, 100));
        if (authService.isAuthenticated()) return true;
        if (!authService.isLoading()) break;
    }

    // After bootstrap completes, check one final time
    // MVP: autoLogin always succeeds (auto-login fallback), so this should be true
    return authService.isAuthenticated();
};
