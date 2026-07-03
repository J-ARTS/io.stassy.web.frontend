import { Component, input, output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NotificationService } from '../../core/notifications/notification.service';
import { AppNotification } from '../../core/notifications/notification.model';

@Component({
    selector: 'app-notification-panel',
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (open()) {
            <div class="notif-panel" role="dialog" aria-label="Notifications">
                <div class="notif-header">
                    <span class="notif-title">Notifications</span>
                    @if (svc.unreadCount() > 0) {
                        <button class="notif-mark-read" (click)="svc.markAllRead()">
                            Mark all read
                        </button>
                    }
                </div>

                <div class="notif-body">
                    @if (svc.notifications().length === 0) {
                        <div class="notif-empty">
                            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">
                                <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/>
                            </svg>
                            <p>No notifications</p>
                        </div>
                    } @else {
                        @for (n of svc.notifications(); track n.id) {
                            <div class="notif-item" [class.notif-unread]="!n.read">
                                <div class="notif-icon" [class.notif-icon--rejection]="n.type === 'rejection'">
                                    @if (n.type === 'rejection') {
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                            <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
                                        </svg>
                                    } @else {
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                                        </svg>
                                    }
                                </div>
                                <div class="notif-content">
                                    <p class="notif-item-title">{{ n.title }}</p>
                                    @if (n.body) {
                                        <p class="notif-item-body">{{ n.body }}</p>
                                    }
                                    @if (n.data?.sourceText) {
                                        <p class="notif-item-source">"{{ n.data!.sourceText | slice:0:60 }}{{ (n.data!.sourceText?.length ?? 0) > 60 ? '…' : '' }}"</p>
                                    }
                                    <p class="notif-item-time">{{ formatTime(n.createdAt) }}</p>
                                </div>
                                <button class="notif-dismiss" (click)="svc.dismiss(n.id)" aria-label="Dismiss notification">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                                    </svg>
                                </button>
                            </div>
                        }
                    }
                </div>
            </div>
        }
    `,
    styles: [`
        .notif-panel {
            position: absolute;
            top: calc(100% + 8px);
            right: 0;
            width: 320px;
            background: var(--glass-floating);
            backdrop-filter: blur(var(--glass-blur-lg));
            -webkit-backdrop-filter: blur(var(--glass-blur-lg));
            border: 1px solid var(--border-light);
            border-radius: 16px;
            box-shadow: var(--shadow-md);
            z-index: 200;
            overflow: hidden;
        }

        .notif-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: var(--space-3) var(--space-4);
            border-bottom: 1px solid var(--border-subtle);
        }

        .notif-title {
            font-family: var(--font-ui);
            font-size: var(--text-sm);
            font-weight: 600;
            color: var(--charcoal);
        }

        .notif-mark-read {
            font-family: var(--font-ui);
            font-size: var(--text-xs);
            color: var(--copper);
            background: none;
            border: none;
            cursor: pointer;
            padding: 0;
            transition: color var(--duration-fast);
        }

        .notif-mark-read:hover {
            color: var(--copper-dark);
        }

        .notif-body {
            max-height: 400px;
            overflow-y: auto;
        }

        .notif-empty {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: var(--space-2);
            padding: var(--space-6) var(--space-4);
            color: var(--muted);
        }

        .notif-empty p {
            font-family: var(--font-ui);
            font-size: var(--text-sm);
            margin: 0;
        }

        .notif-item {
            display: flex;
            align-items: flex-start;
            gap: var(--space-3);
            padding: var(--space-3) var(--space-4);
            border-bottom: 1px solid var(--border-subtle);
            transition: background var(--duration-fast);
        }

        .notif-item:last-child {
            border-bottom: none;
        }

        .notif-item:hover {
            background: var(--warm-100);
        }

        .notif-unread {
            background: rgba(184, 115, 51, 0.04);
        }

        .notif-icon {
            flex-shrink: 0;
            width: 28px;
            height: 28px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 50%;
            background: var(--warm-100);
            color: var(--muted);
            margin-top: 1px;
        }

        .notif-icon--rejection {
            background: rgba(196, 91, 71, 0.1);
            color: var(--status-error);
        }

        .notif-content {
            flex: 1;
            min-width: 0;
        }

        .notif-item-title {
            font-family: var(--font-ui);
            font-size: var(--text-sm);
            font-weight: 600;
            color: var(--charcoal);
            margin: 0 0 2px;
        }

        .notif-item-body {
            font-family: var(--font-ui);
            font-size: var(--text-xs);
            color: var(--stone);
            margin: 0 0 2px;
            line-height: 1.5;
        }

        .notif-item-source {
            font-family: var(--font-ui);
            font-size: var(--text-xs);
            color: var(--muted);
            font-style: italic;
            margin: 0 0 2px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .notif-item-time {
            font-family: var(--font-ui);
            font-size: var(--text-xs);
            color: var(--muted);
            margin: 0;
        }

        .notif-dismiss {
            flex-shrink: 0;
            width: 20px;
            height: 20px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: none;
            border: none;
            color: var(--muted);
            cursor: pointer;
            border-radius: 4px;
            opacity: 0;
            transition: opacity var(--duration-fast), background var(--duration-fast), color var(--duration-fast);
            margin-top: 2px;
        }

        .notif-item:hover .notif-dismiss {
            opacity: 1;
        }

        .notif-dismiss:hover {
            background: var(--warm-200);
            color: var(--charcoal);
        }
    `]
})
export class NotificationPanelComponent {
    readonly open = input<boolean>(false);
    readonly close = output<void>();

    readonly svc = inject(NotificationService);

    formatTime(iso: string): string {
        try {
            const d = new Date(iso);
            const now = new Date();
            const diffMs = now.getTime() - d.getTime();
            const diffMin = Math.floor(diffMs / 60_000);
            if (diffMin < 1) return 'Just now';
            if (diffMin < 60) return `${diffMin}m ago`;
            const diffH = Math.floor(diffMin / 60);
            if (diffH < 24) return `${diffH}h ago`;
            return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        } catch {
            return '';
        }
    }
}
