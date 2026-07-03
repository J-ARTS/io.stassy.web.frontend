// ============================================================================
// PROMPT STUDIO — Lazy-loaded feature routes
// ============================================================================

import { Routes } from '@angular/router';

export default [
    {
        path: '',
        loadComponent: () => import('./prompt-studio.component').then(m => m.PromptStudioComponent),
        children: [
            {
                path: '',
                loadComponent: () => import('./components/prompt-library/prompt-library.component').then(m => m.PromptLibraryComponent),
            },
            {
                path: 'pipelines',
                loadComponent: () => import('./components/prompt-pipeline/prompt-pipeline.component').then(m => m.PromptPipelineComponent),
            },
            {
                path: 'sandbox',
                loadComponent: () => import('./components/translation-sandbox/translation-sandbox.component').then(m => m.TranslationSandboxComponent),
            },
            {
                path: 'lab',
                loadComponent: () => import('./components/playbook-lab/playbook-lab.component').then(m => m.PlaybookLabComponent),
            },
            {
                path: 'records',
                loadComponent: () => import('./components/record-explorer/record-explorer.component').then(m => m.RecordExplorerComponent),
            },
            {
                path: 'records-lab',
                loadComponent: () => import('./components/records-lab/records-lab.component').then(m => m.RecordsLabComponent),
            },
            {
                path: 'providers',
                loadComponent: () => import('./components/llm-provider-settings/llm-provider-settings.component').then(m => m.LlmProviderSettingsComponent),
            },
            {
                path: 'quality-gate',
                loadComponent: () => import('./components/quality-gate-dashboard/quality-gate-dashboard.component').then(m => m.QualityGateDashboardComponent),
            },
            {
                path: 'health',
                loadComponent: () => import('./components/playbook-health/playbook-health.component').then(m => m.PlaybookHealthComponent),
            },
            {
                path: ':slug',
                loadComponent: () => import('./components/prompt-editor/prompt-editor.component').then(m => m.PromptEditorComponent),
            },
        ],
    },
] as Routes;
