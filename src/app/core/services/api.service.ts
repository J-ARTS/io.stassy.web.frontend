import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, Injector, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { WorkspaceService } from '../../features/workspace/workspace.service';

/** Optional config passed through to HttpClient. */
export interface ApiRequestOptions {
    headers?: HttpHeaders | Record<string, string | string[]>;
    params?: HttpParams | Record<string, string | number | boolean | readonly (string | number | boolean)[]>;
}

/**
 * Centralized API service for all HTTP communication.
 *
 * - CRUD helpers automatically prepend the workspace-scoped API base URL.
 * - `authGet` / `authPost` use the separate auth URL (no workspace prefix).
 * - All responses are piped through an unwrapper that extracts `response.data`
 *   when the backend uses an envelope, or returns the raw response otherwise.
 */
@Injectable({
    providedIn: 'root'
})
export class ApiService {
    private http = inject(HttpClient);
    private injector = inject(Injector);

    /**
     * Lazily resolved WorkspaceService.
     * Uses Injector to avoid a circular dependency with WorkspaceService,
     * which may itself depend on core services.
     */
    private _workspaceService: WorkspaceService | null = null;
    private get workspaceService(): WorkspaceService {
        if (!this._workspaceService) {
            this._workspaceService = this.injector.get(WorkspaceService);
        }
        return this._workspaceService;
    }

    /** Build the workspace-scoped base URL: `{apiUrl}/workspaces/{id}` */
    private get baseUrl(): string {
        const wsId = this.workspaceService.workspace().id;
        return `${environment.apiUrl}/workspaces/${wsId}`;
    }

    // ============================================
    // Workspace-scoped CRUD
    // ============================================

    get<T>(path: string, options?: ApiRequestOptions): Observable<T> {
        return this.http
            .get<unknown>(`${this.baseUrl}${path}`, options)
            .pipe(map(res => unwrap<T>(res)));
    }

    post<T>(path: string, body: unknown, options?: ApiRequestOptions): Observable<T> {
        return this.http
            .post<unknown>(`${this.baseUrl}${path}`, body, options)
            .pipe(map(res => unwrap<T>(res)));
    }

    put<T>(path: string, body: unknown, options?: ApiRequestOptions): Observable<T> {
        return this.http
            .put<unknown>(`${this.baseUrl}${path}`, body, options)
            .pipe(map(res => unwrap<T>(res)));
    }

    patch<T>(path: string, body: unknown, options?: ApiRequestOptions): Observable<T> {
        return this.http
            .patch<unknown>(`${this.baseUrl}${path}`, body, options)
            .pipe(map(res => unwrap<T>(res)));
    }

    delete<T>(path: string, options?: ApiRequestOptions): Observable<T> {
        return this.http
            .delete<unknown>(`${this.baseUrl}${path}`, options)
            .pipe(map(res => unwrap<T>(res)));
    }

    /** Download a file as Blob (e.g. CSV export). */
    getBlob(path: string): Observable<Blob> {
        return this.http.get(`${this.baseUrl}${path}`, { responseType: 'blob' });
    }

    // ============================================
    // Auth-scoped endpoints (no workspace prefix)
    // ============================================

    authGet<T>(path: string): Observable<T> {
        return this.http
            .get<unknown>(`${environment.authUrl}${path}`)
            .pipe(map(res => unwrap<T>(res)));
    }

    authPost<T>(path: string, body: unknown): Observable<T> {
        return this.http
            .post<unknown>(`${environment.authUrl}${path}`, body)
            .pipe(map(res => unwrap<T>(res)));
    }
}

/**
 * Unwrap a potential API envelope.
 *
 * If the response has a top-level `data` property (i.e. it looks like
 * `{ data: T, meta?: ... }`), return `response.data`.
 * Paginated responses (`{ data, total, page, ... }`) are returned as-is
 * because the consumer needs the full pagination metadata.
 * Otherwise return the response as-is.
 */
function unwrap<T>(response: unknown): T {
    if (
        response !== null &&
        typeof response === 'object' &&
        'data' in response
    ) {
        const obj = response as Record<string, unknown>;
        // Paginated responses have both 'data' and 'total' — don't unwrap
        if ('total' in obj && 'page' in obj) {
            return response as T;
        }
        return obj['data'] as T;
    }
    return response as T;
}
