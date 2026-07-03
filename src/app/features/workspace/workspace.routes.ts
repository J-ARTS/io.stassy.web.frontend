import { Routes } from '@angular/router';

export const workspaceRoutes: Routes = [
    {
        path: '',
        loadComponent: () => import('./workspace.component').then(m => m.WorkspaceComponent)
    },
    {
        path: 'activity',
        loadComponent: () => import('./activity.component').then(m => m.ActivityComponent)
    },
    {
        path: 'team',
        loadComponent: () => import('./team.component').then(m => m.TeamComponent)
    },
    {
        path: 'groups',
        loadComponent: () => import('./groups.component').then(m => m.GroupsComponent)
    },
];
