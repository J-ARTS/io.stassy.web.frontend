import { Injectable, signal, computed, effect, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AppNotification } from './notification.model';

const STORAGE_KEY = 'stassy:notifications';
const MAX_STORED = 50;

@Injectable({ providedIn: 'root' })
export class NotificationService {
    private platformId = inject(PLATFORM_ID);

    readonly notifications = signal<AppNotification[]>(this.loadFromStorage());

    readonly unreadCount = computed(() => this.notifications().filter(n => !n.read).length);

    constructor() {
        // Persist on every change
        effect(() => {
            const items = this.notifications();
            if (!isPlatformBrowser(this.platformId)) return;
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_STORED)));
            } catch { /* quota exceeded — ignore */ }
        });
    }

    /**
     * Add rejection notifications from the API response, deduplicating by translationId.
     * Only adds notifications for translations not already tracked.
     */
    addRejections(translations: Array<{
        id: string;
        sourceText?: string;
        rejectionReason?: string;
        targetLang?: string;
        createdAt?: string;
    }>): void {
        const existing = this.notifications();
        const existingIds = new Set(existing.map(n => n.data?.translationId));

        const newItems: AppNotification[] = translations
            .filter(t => !existingIds.has(t.id))
            .map(t => ({
                id: `notif-${t.id}`,
                type: 'rejection' as const,
                title: 'Translation rejected',
                body: t.rejectionReason || 'Your translation was rejected by a reviewer.',
                createdAt: t.createdAt || new Date().toISOString(),
                read: false,
                data: {
                    translationId: t.id,
                    sourceText: t.sourceText,
                    rejectionReason: t.rejectionReason,
                    targetLang: t.targetLang,
                },
            }));

        if (newItems.length > 0) {
            // Prepend new items (newest first)
            this.notifications.update(prev => [...newItems, ...prev].slice(0, MAX_STORED));
        }
    }

    markAllRead(): void {
        this.notifications.update(items => items.map(n => ({ ...n, read: true })));
    }

    dismiss(id: string): void {
        this.notifications.update(items => items.filter(n => n.id !== id));
    }

    private loadFromStorage(): AppNotification[] {
        if (typeof localStorage === 'undefined') return [];
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return raw ? (JSON.parse(raw) as AppNotification[]) : [];
        } catch {
            return [];
        }
    }
}
