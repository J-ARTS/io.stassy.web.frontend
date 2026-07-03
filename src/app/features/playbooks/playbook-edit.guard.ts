/**
 * playbookEditGuard -- Route-level authorization gate for the playbook edit form.
 *
 * S4: Prevents unauthorized users from loading the edit wizard by checking:
 * 1. Route param `:id` exists and resolves to a known playbook
 * 2. Playbook is not a system default and not governance-locked
 * 3. Current user holds primary_owner or co_owner role on the playbook team
 *
 * Redirect behavior on failure:
 * - Missing/unknown playbook -> /playbooks (library listing)
 * - System default or locked -> /playbooks/:id (read-only detail view)
 * - Insufficient permissions -> /playbooks/:id (read-only detail view)
 * - S6: Undefined memberId on cold start -> /playbooks/:id (detail view)
 *
 * SSR pattern:
 * The guard returns `true` during server-side rendering because no user
 * session exists on the server. Without this `isPlatformBrowser` check,
 * the guard would always redirect during SSR, creating an infinite loop.
 * Permissions are enforced client-side after hydration.
 */
import { CanActivateFn, Router } from '@angular/router';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PlaybookService } from './playbook.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { AuthService } from '../auth/auth.service';

export const playbookEditGuard: CanActivateFn = (route) => {
    const platformId = inject(PLATFORM_ID);
    if (!isPlatformBrowser(platformId)) {
        return true;
    }

    const playbookService = inject(PlaybookService);
    const workspaceService = inject(WorkspaceService);
    const authService = inject(AuthService);
    const router = inject(Router);

    const id = route.paramMap.get('id');
    if (!id) {
        return router.createUrlTree(['/playbooks']);
    }

    const playbook = playbookService.getPlaybook(id);
    if (!playbook) {
        return router.createUrlTree(['/playbooks']);
    }

    // Block editing system default or locked playbooks at the route level
    if (playbook.isSystemDefault || playbook.governance.locked) {
        return router.createUrlTree(['/playbooks', id]);
    }

    const currentMemberId = workspaceService.currentMember()?.userId
        || authService.currentUserId();

    // S6: Guard against undefined memberId (both sources can be empty on cold start)
    if (!currentMemberId) {
        return router.createUrlTree(['/playbooks', id]);
    }

    if (!playbookService.canEditPlaybook(id, currentMemberId)) {
        return router.createUrlTree(['/playbooks', id]);
    }

    return true;
};
