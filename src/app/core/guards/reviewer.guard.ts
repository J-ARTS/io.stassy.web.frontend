import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn, Router } from '@angular/router';
import { WorkspaceService } from '../../features/workspace/workspace.service';

/**
 * Route guard to protect reviewer-only routes.
 * Only allows access for members with the canReview flag.
 * Redirects non-reviewers to /workspace.
 *
 * During SSR, the guard passes through — permissions are enforced client-side after hydration.
 */
export const reviewerGuard: CanActivateFn = () => {
    const platformId = inject(PLATFORM_ID);
    if (!isPlatformBrowser(platformId)) {
        return true;
    }

    const workspaceService = inject(WorkspaceService);
    const router = inject(Router);

    if (workspaceService.currentMember()?.canReview) {
        return true;
    }

    return router.createUrlTree(['/workspace']);
};
