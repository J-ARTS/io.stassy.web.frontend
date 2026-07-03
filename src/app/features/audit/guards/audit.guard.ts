import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, CanActivateFn } from '@angular/router';
import { AuditService } from '../audit.service';

/**
 * Route guard for the audit dashboard.
 * Allows access for all authenticated workspace members.
 * Members see scoped data (own activity); admins see everything.
 *
 * During SSR, the guard passes through — permissions are enforced client-side after hydration.
 */
export const auditGuard: CanActivateFn = () => {
    const platformId = inject(PLATFORM_ID);
    if (!isPlatformBrowser(platformId)) {
        return true;
    }

    const auditService = inject(AuditService);
    const router = inject(Router);

    if (auditService.canAccessAudit()) {
        return true;
    }

    // Redirect to workspace if not authenticated
    router.navigate(['/workspace']);
    return false;
};
