import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../features/auth/auth.service';

/**
 * Route guard to protect workspace-scoped routes.
 * Ensures the user is authenticated before allowing access.
 *
 * TODO: When backend integration is added, validate that the
 * authenticated user has access to the current workspace
 * (e.g., check workspace membership via an API call).
 */
export const workspaceGuard: CanActivateFn = () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    if (authService.isAuthenticated()) {
        return true;
    }

    return router.createUrlTree(['/login']);
};
