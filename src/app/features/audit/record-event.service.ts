// ============================================================================
// RECORD EVENT SERVICE — Backend-Connected Audit Event Access
// ============================================================================
// Provides reactive signals for record audit events loaded from the backend
// API. Replaces the previous mock-data implementation with real HTTP calls.
//
// Data source: GET /workspaces/:wsId/records/events (paginated, filterable)

import { Injectable, signal, computed, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RecordEvent, RecordEventType } from '../../shared/models/audit.models';
import { RecordApiService } from '../records/record-api.service';
import { firstValueFrom } from 'rxjs';

@Injectable({
    providedIn: 'root'
})
export class RecordEventService {
    private platformId = inject(PLATFORM_ID);
    private recordApi = inject(RecordApiService);

    // ============================================
    // State
    // ============================================

    private eventsState = signal<RecordEvent[]>([]);
    private totalState = signal(0);
    private loadingState = signal(false);
    private loadedState = signal(false);

    // ============================================
    // Public Signals
    // ============================================

    readonly events = this.eventsState.asReadonly();
    readonly total = this.totalState.asReadonly();
    readonly loading = this.loadingState.asReadonly();

    readonly eventCount = computed(() => this.totalState());

    readonly recentEvents = computed(() =>
        [...this.eventsState()]
            .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
            .slice(0, 50)
    );

    readonly eventsByRecord = computed(() => {
        const map = new Map<string, RecordEvent[]>();
        for (const event of this.eventsState()) {
            const existing = map.get(event.recordId) || [];
            existing.push(event);
            map.set(event.recordId, existing);
        }
        for (const [recordId, events] of map) {
            map.set(recordId, events.sort((a, b) =>
                new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
            ));
        }
        return map;
    });

    // ============================================
    // Load from Backend
    // ============================================

    /**
     * Load record events from backend with optional filters.
     * Replaces the old mock data seeding.
     */
    async loadEvents(
        filters?: {
            recordId?: string;
            eventType?: string;
            actorUserId?: string;
            dateFrom?: string;
            dateTo?: string;
            search?: string;
        },
        page = 1,
        limit = 50,
    ): Promise<void> {
        if (!isPlatformBrowser(this.platformId)) return;

        this.loadingState.set(true);
        try {
            const result = await firstValueFrom(
                this.recordApi.getRecordEvents(filters, page, limit)
            );
            this.eventsState.set(result.data);
            this.totalState.set(result.total);
            this.loadedState.set(true);
        } catch {
            // Error already handled by RecordApiService.error signal
        } finally {
            this.loadingState.set(false);
        }
    }

    /**
     * Load event history for a specific record.
     */
    async loadEventsForRecord(recordId: string): Promise<RecordEvent[]> {
        if (!isPlatformBrowser(this.platformId)) return [];

        try {
            const events = await firstValueFrom(
                this.recordApi.getRecordHistory(recordId)
            );
            return events;
        } catch {
            return [];
        }
    }

    /**
     * Ensure events are loaded at least once (lazy init).
     */
    async ensureLoaded(): Promise<void> {
        if (!this.loadedState()) {
            await this.loadEvents();
        }
    }

    // ============================================
    // Query Methods (from loaded state)
    // ============================================

    getEventsForRecord(recordId: string): RecordEvent[] {
        return this.eventsByRecord().get(recordId) || [];
    }

    getRecentEvents(limit = 50): RecordEvent[] {
        return [...this.eventsState()]
            .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
            .slice(0, limit);
    }

    getEventsByType(type: RecordEventType): RecordEvent[] {
        return this.eventsState().filter(e => e.type === type);
    }

    getEventsByActor(userId: string): RecordEvent[] {
        return this.eventsState().filter(e => e.actorUserId === userId);
    }

    getEventsInDateRange(from: Date, to: Date): RecordEvent[] {
        return this.eventsState().filter(e => {
            const eventDate = new Date(e.occurredAt);
            return eventDate >= from && eventDate <= to;
        });
    }

    hasEvents(recordId: string): boolean {
        return this.eventsState().some(e => e.recordId === recordId);
    }

    getEventCountForRecord(recordId: string): number {
        return this.eventsState().filter(e => e.recordId === recordId).length;
    }

    // ============================================
    // Legacy Log Methods (no-ops — audit is now atomic on the backend)
    // These stubs prevent breaking callers that still invoke them.
    // ============================================

    /** @deprecated Backend handles audit atomically. No-op. */
    logCreated(_record: unknown, _translationId?: string, _batchId?: string): void { /* no-op */ }
    /** @deprecated Backend handles audit atomically. No-op. */
    logUpdated(_recordId: string, _before: unknown, _after: unknown): void { /* no-op */ }
    /** @deprecated Backend handles audit atomically. No-op. */
    logDisabled(_recordId: string, _before: unknown): void { /* no-op */ }
    /** @deprecated Backend handles audit atomically. No-op. */
    logScopeChanged(_recordId: string, _before: unknown, _after: unknown): void { /* no-op */ }

    // ============================================
    // Format Helpers
    // ============================================

    formatRelativeTime(timestamp: string): string {
        const now = new Date();
        const then = new Date(timestamp);
        const diffMs = now.getTime() - then.getTime();
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins}m ago`;
        if (diffHours < 24) return `${diffHours}h ago`;
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays}d ago`;
        if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
        return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
}
