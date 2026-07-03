// ============================================================================
// DOCUMENT SERVICE — HTTP + Signal state management for document translation
// ============================================================================

import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import type {
    Document,
    DocumentSegment,
    DocumentAuditEvent,
    DocumentStatus,
    OverflowDecision,
} from './document.models';

const DEFAULT_WORKSPACE_ID = 'ws-default';

@Injectable({ providedIn: 'root' })
export class DocumentService {
    private http = inject(HttpClient);

    private baseUrl(wsId?: string): string {
        return `/v1/workspaces/${wsId || DEFAULT_WORKSPACE_ID}/documents`;
    }

    // ── State ───────────────────────────────────────────────────────────

    readonly documents = signal<Document[]>([]);
    readonly selectedDocument = signal<Document | null>(null);
    readonly segments = signal<DocumentSegment[]>([]);
    readonly auditEvents = signal<DocumentAuditEvent[]>([]);
    readonly isLoading = signal(false);
    readonly error = signal<string | null>(null);

    /** Filter documents by status */
    readonly statusFilter = signal<DocumentStatus | null>(null);

    readonly filteredDocuments = computed(() => {
        const filter = this.statusFilter();
        if (!filter) return this.documents();
        return this.documents().filter(d => d.status === filter);
    });

    readonly documentCount = computed(() => this.documents().length);

    readonly approvedCount = computed(() =>
        this.segments().filter(s => s.status === 'approved').length
    );

    readonly totalSegments = computed(() => this.segments().length);

    // ── Document CRUD ───────────────────────────────────────────────────

    async loadDocuments(status?: DocumentStatus): Promise<void> {
        this.isLoading.set(true);
        this.error.set(null);
        try {
            const params = status ? `?status=${status}` : '';
            const response = await firstValueFrom(
                this.http.get<{ data: Document[]; total: number }>(
                    `${this.baseUrl()}${params}`,
                ),
            );
            this.documents.set(response.data);
        } catch (err) {
            this.error.set('Failed to load documents');
            console.error('[DocumentService] Load failed:', err);
        } finally {
            this.isLoading.set(false);
        }
    }

    async loadDocument(docId: string): Promise<void> {
        this.isLoading.set(true);
        try {
            const response = await firstValueFrom(
                this.http.get<{ data: Document }>(`${this.baseUrl()}/${docId}`),
            );
            this.selectedDocument.set(response.data);
        } catch (err) {
            this.error.set('Document not found');
        } finally {
            this.isLoading.set(false);
        }
    }

    async deleteDocument(docId: string): Promise<void> {
        await firstValueFrom(
            this.http.delete<{ data: { deleted: boolean } }>(`${this.baseUrl()}/${docId}`),
        );

        this.documents.update(docs => docs.filter(doc => doc.id !== docId));
        if (this.selectedDocument()?.id === docId) {
            this.selectedDocument.set(null);
            this.segments.set([]);
            this.auditEvents.set([]);
        }
    }

    async deleteDocuments(docIds: string[]): Promise<void> {
        if (docIds.length === 0) return;

        await Promise.all(
            docIds.map(docId =>
                firstValueFrom(
                    this.http.delete<{ data: { deleted: boolean } }>(`${this.baseUrl()}/${docId}`),
                ),
            ),
        );

        const ids = new Set(docIds);
        this.documents.update(docs => docs.filter(doc => !ids.has(doc.id)));
        if (this.selectedDocument() && ids.has(this.selectedDocument()!.id)) {
            this.selectedDocument.set(null);
            this.segments.set([]);
            this.auditEvents.set([]);
        }
    }

    async uploadDocument(
        file: File,
        sourceLanguage: string,
        targetLanguage: string,
        playbookKey?: string,
        translationType?: string,
    ): Promise<string> {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('sourceLanguage', sourceLanguage);
        formData.append('targetLanguage', targetLanguage);
        if (playbookKey) formData.append('playbookKey', playbookKey);
        if (translationType) formData.append('contentType', translationType);

        const response = await firstValueFrom(
            this.http.post<{ data: { id: string } }>(this.baseUrl(), formData),
        );

        // Reload document list
        await this.loadDocuments();
        return response.data.id;
    }

    async uploadBatch(
        files: File[],
        sourceLanguage: string,
        targetLanguage: string,
        playbookKey?: string,
        translationType?: string,
    ): Promise<string[]> {
        const formData = new FormData();
        for (const file of files) {
            formData.append('files', file);
        }
        formData.append('sourceLanguage', sourceLanguage);
        formData.append('targetLanguage', targetLanguage);
        if (playbookKey) formData.append('playbookKey', playbookKey);
        if (translationType) formData.append('contentType', translationType);

        const response = await firstValueFrom(
            this.http.post<{ data: { documents: { id: string }[] } }>(
                `${this.baseUrl()}/batch`,
                formData,
            ),
        );

        await this.loadDocuments();
        return response.data.documents.map(d => d.id);
    }

    // ── Translation ─────────────────────────────────────────────────────

    async startTranslation(docId: string): Promise<void> {
        await firstValueFrom(
            this.http.post(`${this.baseUrl()}/${docId}/translate`, {}),
        );
        // Reload to get updated status
        await this.loadDocument(docId);
    }

    async retranslateDocuments(docIds: string[]): Promise<void> {
        if (docIds.length === 0) return;

        await Promise.all(
            docIds.map(docId =>
                firstValueFrom(
                    this.http.post(`${this.baseUrl()}/${docId}/translate`, {}),
                ),
            ),
        );

        await this.loadDocuments();
    }

    // ── Segments ────────────────────────────────────────────────────────

    async loadSegments(docId: string): Promise<void> {
        const response = await firstValueFrom(
            this.http.get<{ data: DocumentSegment[] }>(
                `${this.baseUrl()}/${docId}/segments`,
            ),
        );
        this.segments.set(response.data);
    }

    async editSegment(
        docId: string,
        nodeId: number,
        targetText: string,
    ): Promise<{ inconsistencies?: { nodeId: number; sourceText: string; targetText: string }[] }> {
        const response = await firstValueFrom(
            this.http.put<{ data: { inconsistencies?: { nodeId: number; sourceText: string; targetText: string }[] } }>(
                `${this.baseUrl()}/${docId}/segments/${nodeId}`,
                { targetText },
            ),
        );

        // Update local state
        this.segments.update(segs =>
            segs.map(s => s.nodeId === nodeId
                ? { ...s, targetText, status: 'edited' as const }
                : s
            )
        );

        return response.data;
    }

    async approveAllSegments(docId: string): Promise<void> {
        await firstValueFrom(
            this.http.post(`${this.baseUrl()}/${docId}/segments/approve-all`, {}),
        );
        this.segments.update(segs =>
            segs.map(s => ({ ...s, status: 'approved' as const }))
        );
    }

    // ── Review ──────────────────────────────────────────────────────────

    async sendToReview(docId: string, reviewerUserId?: string, reviewerName?: string): Promise<void> {
        await firstValueFrom(
            this.http.post(`${this.baseUrl()}/${docId}/review`, {
                reviewerUserId,
                reviewerName,
            }),
        );
        await this.loadDocument(docId);
    }

    async approveDocument(docId: string, overflowDecisions: OverflowDecision[] = []): Promise<void> {
        await firstValueFrom(
            this.http.post(`${this.baseUrl()}/${docId}/approve`, { overflowDecisions }),
        );
        await this.loadDocument(docId);
    }

    // ── Download ────────────────────────────────────────────────────────

    async downloadTranslated(docId: string, filename: string): Promise<void> {
        const blob = await firstValueFrom(
            this.http.get(`${this.baseUrl()}/${docId}/download`, { responseType: 'blob' }),
        );

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    async downloadOriginal(docId: string, filename: string): Promise<void> {
        const blob = await firstValueFrom(
            this.http.get(`${this.baseUrl()}/${docId}/download/original`, { responseType: 'blob' }),
        );

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    // ── Audit ───────────────────────────────────────────────────────────

    async loadAuditEvents(docId: string): Promise<void> {
        const response = await firstValueFrom(
            this.http.get<{ data: DocumentAuditEvent[] }>(
                `${this.baseUrl()}/${docId}/audit`,
            ),
        );
        this.auditEvents.set(response.data);
    }

    // ── Polling ─────────────────────────────────────────────────────────

    private pollTimer: ReturnType<typeof setInterval> | null = null;

    startPolling(docId: string, intervalMs: number = 2000): void {
        this.stopPolling();
        this.pollTimer = setInterval(async () => {
            await this.loadDocument(docId);
            const doc = this.selectedDocument();
            if (doc && doc.status !== 'translating') {
                this.stopPolling();
            }
        }, intervalMs);
    }

    stopPolling(): void {
        if (this.pollTimer) {
            clearInterval(this.pollTimer);
            this.pollTimer = null;
        }
    }
}
