/**
 * playbookFormCanDeactivateGuard -- Unsaved-changes protection for the playbook wizard.
 *
 * B1: Prevents accidental data loss by intercepting route deactivation when the
 * playbook form has unsaved changes. The guard checks
 * `PlaybookFormValidationService.hasUnsavedChanges()` and, if true, shows a native
 * browser `window.confirm()` dialog forcing the user to explicitly acknowledge
 * that their progress will be lost.
 *
 * Coverage:
 * - Browser back/forward buttons (Angular Router deactivation)
 * - Sidebar link clicks and direct URL entry (Angular Router deactivation)
 * - Tab close / refresh is separately handled by the component's `beforeunload` listener
 *
 * SSR pattern:
 * The guard returns `true` during server-side rendering because `window.confirm`
 * is not available server-side. Without the `isPlatformBrowser` check, calling
 * `window.confirm()` would throw during SSR. The guard is only meaningful in
 * the browser where the user has an active editing session.
 */
import { CanDeactivateFn } from '@angular/router';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PlaybookFormComponent } from './playbook-form.component';

export const playbookFormCanDeactivateGuard: CanDeactivateFn<PlaybookFormComponent> = (component) => {
    const platformId = inject(PLATFORM_ID);
    if (!isPlatformBrowser(platformId)) {
        return true;
    }

    if (!component.validation.hasUnsavedChanges()) {
        return true;
    }
    return window.confirm('You have unsaved changes. Are you sure you want to leave?');
};
