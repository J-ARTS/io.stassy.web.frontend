// ============================================================================
// PROMPT STUDIO ADMIN — Top-level routes
// ============================================================================

import type { Routes } from '@angular/router';

export const routes: Routes = [
    {
        path: '',
        loadChildren: () => import('./features/prompt-studio/prompt-studio.routes'),
    },
    {
        path: '**',
        redirectTo: '',
    },
];
