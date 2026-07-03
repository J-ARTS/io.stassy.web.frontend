import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // All routes use server-side rendering
  // (Auth guards redirect during prerender, so we use Server mode)
  {
    path: '**',
    renderMode: RenderMode.Server
  }
];
