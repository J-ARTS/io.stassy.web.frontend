// ============================================================================
// AUDIT API SERVICE — Backend integration for unified audit endpoints
// ============================================================================

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { WorkspaceService } from '../workspace/workspace.service';

/** Normalized audit event from the unified endpoint. */
export interface UnifiedAuditEvent {
    id: string;
    source: 'record' | 'workflow' | 'document' | 'approval' | 'playbook_version' | 'playbook_team' | 'auth' | 'import' | 'member';
    event_type: string;
    actor_user_id: string;
    actor_name: string;
    occurred_at: string;
    entity_id: string;
    entity_type: 'record' | 'translation' | 'document' | 'playbook';
    summary: string;
    details_json: string;
}

/** Stats for the audit page header. */
export interface AuditStats {
    records: number;
    workflow: number;
    documents: number;
    approvals: number;
    playbookVersions: number;
    total: number;
}

/** Filters for the unified audit query. */
export interface UnifiedAuditFilters {
    source?: string;
    eventType?: string;
    actorUserId?: string;
    entityId?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
}

function auditUrl(wsId: string, path = ''): string {
    return `/v1/workspaces/${encodeURIComponent(wsId)}/audit${path}`;
}

@Injectable({ providedIn: 'root' })
export class AuditApiService {
    private http = inject(HttpClient);
    private workspaceService = inject(WorkspaceService);

    private get wsId(): string {
        return this.workspaceService.workspace().id || 'default';
    }

    /**
     * Fetch unified audit timeline.
     */
    getUnifiedTimeline(
        filters?: UnifiedAuditFilters,
        page = 1,
        limit = 50,
    ): Observable<{ data: UnifiedAuditEvent[]; total: number; page: number; limit: number }> {
        let params = new HttpParams()
            .set('page', String(page))
            .set('limit', String(limit));

        if (filters?.source) params = params.set('source', filters.source);
        if (filters?.eventType) params = params.set('eventType', filters.eventType);
        if (filters?.actorUserId) params = params.set('actorUserId', filters.actorUserId);
        if (filters?.entityId) params = params.set('entityId', filters.entityId);
        if (filters?.dateFrom) params = params.set('dateFrom', filters.dateFrom);
        if (filters?.dateTo) params = params.set('dateTo', filters.dateTo);
        if (filters?.search) params = params.set('search', filters.search);

        return this.http.get<{ data: UnifiedAuditEvent[]; total: number; page: number; limit: number }>(
            auditUrl(this.wsId, '/unified'),
            { params },
        );
    }

    /**
     * Fetch audit stats for the page header.
     */
    getStats(): Observable<{ data: AuditStats }> {
        return this.http.get<{ data: AuditStats }>(
            auditUrl(this.wsId, '/stats'),
        );
    }
}
