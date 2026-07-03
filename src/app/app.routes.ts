import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { reviewerGuard } from './core/guards/reviewer.guard';
import { auditGuard } from './features/audit/guards/audit.guard';
import { playbookFormCanDeactivateGuard } from './features/playbooks/playbook-form-can-deactivate.guard';
import { playbookEditGuard } from './features/playbooks/playbook-edit.guard';

export const routes: Routes = [
    {
        path: '',
        redirectTo: 'translate',
        pathMatch: 'full'
    },
    {
        path: 'translate',
        loadComponent: () => import('./features/translate/translate.component').then(m => m.TranslateComponent),
        canActivate: [authGuard]
    },
    {
        path: 'doc-translate',
        loadComponent: () => import('./features/translate/doc-translate.component').then(m => m.DocTranslateComponent),
        canActivate: [authGuard]
    },
    {
        path: 'workspace',
        loadChildren: () => import('./features/workspace/workspace.routes').then(m => m.workspaceRoutes),
        canActivate: [authGuard]
    },
    {
        path: 'playbooks',
        loadComponent: () => import('./features/playbooks/playbooks.component').then(m => m.PlaybooksComponent),
        canActivate: [authGuard]
    },
    {
        path: 'playbooks/new',
        loadComponent: () => import('./features/playbooks/playbook-form.component').then(m => m.PlaybookFormComponent),
        canActivate: [authGuard],
        canDeactivate: [playbookFormCanDeactivateGuard]
    },
    {
        path: 'playbooks/:id/edit',
        loadComponent: () => import('./features/playbooks/playbook-form.component').then(m => m.PlaybookFormComponent),
        canActivate: [authGuard, playbookEditGuard],
        canDeactivate: [playbookFormCanDeactivateGuard]
    },
    {
        path: 'playbooks/:id',
        loadComponent: () => import('./features/playbooks/playbook-detail.component').then(m => m.PlaybookDetailComponent),
        canActivate: [authGuard]
    },
    {
        path: 'records',
        loadComponent: () => import('./features/records/records.component').then(m => m.RecordsComponent),
        canActivate: [authGuard]
    },
    {
        path: 'documents',
        loadComponent: () => import('./features/documents/document-list.component').then(m => m.DocumentListComponent),
        canActivate: [authGuard]
    },
    {
        path: 'review',
        loadComponent: () => import('./features/review/review.component').then(m => m.ReviewComponent),
        canActivate: [authGuard, reviewerGuard]
    },
    {
        path: 'settings',
        loadComponent: () => import('./features/settings/settings.component').then(m => m.SettingsComponent),
        canActivate: [authGuard]
    },
    {
        path: 'analytics',
        loadComponent: () => import('./features/analytics/analytics.component').then(m => m.AnalyticsComponent),
        canActivate: [authGuard]
    },
    {
        path: 'audit',
        loadComponent: () => import('./features/audit/audit.component').then(m => m.AuditComponent),
        canActivate: [authGuard, auditGuard]
    },
    {
        path: '**',
        redirectTo: 'translate'
    },
];
