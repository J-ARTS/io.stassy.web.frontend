// ============================================================================
// SSE SERVICE — EventSource wrapper for BullMQ job streaming
// ============================================================================
// Wraps the native EventSource API with:
//   - NgZone.run() for Angular change detection
//   - Auto-reconnect with exponential backoff (1s, 2s, 4s, max 8s)
//   - Typed event callbacks
//   - Cleanup on close
//
// EventSource sends cookies automatically → auth works out of the box.
// No custom headers needed (auth is httpOnly cookie, XSRF not required on GET).

import { Injectable, inject, NgZone } from '@angular/core';

export interface SSEHandlers {
    onProgress?: (data: { stage: string; percent: number; message: string }) => void;
    onComplete?: (data: unknown) => void;
    onFailed?: (data: { error: string }) => void;
    onTimeout?: () => void;
}

export interface SSEConnection {
    close(): void;
}

@Injectable({ providedIn: 'root' })
export class SseService {
    private zone = inject(NgZone);

    /**
     * Open an SSE connection to a BullMQ job stream endpoint.
     *
     * @param url — Full URL to the SSE endpoint (e.g., /v1/workspaces/ws-1/translate/stream/job-123)
     * @param handlers — Callbacks for progress, complete, failed, timeout events
     * @returns SSEConnection with close() method
     */
    connect(url: string, handlers: SSEHandlers): SSEConnection {
        let reconnectAttempts = 0;
        let eventSource: EventSource | null = null;
        let closed = false;

        const connect = () => {
            if (closed) return;

            eventSource = new EventSource(url, { withCredentials: true });

            eventSource.addEventListener('progress', (e: MessageEvent) => {
                if (closed) return;
                reconnectAttempts = 0; // Reset on successful event
                this.zone.run(() => {
                    try {
                        handlers.onProgress?.(JSON.parse(e.data));
                    } catch { /* ignore parse errors */ }
                });
            });

            eventSource.addEventListener('complete', (e: MessageEvent) => {
                if (closed) return;
                this.zone.run(() => {
                    try {
                        handlers.onComplete?.(JSON.parse(e.data));
                    } catch { /* ignore parse errors */ }
                });
                cleanup();
            });

            eventSource.addEventListener('failed', (e: MessageEvent) => {
                if (closed) return;
                this.zone.run(() => {
                    try {
                        handlers.onFailed?.(JSON.parse(e.data));
                    } catch {
                        handlers.onFailed?.({ error: 'Translation failed.' });
                    }
                });
                cleanup();
            });

            eventSource.addEventListener('timeout', () => {
                if (closed) return;
                this.zone.run(() => handlers.onTimeout?.());
                cleanup();
            });

            eventSource.onerror = () => {
                if (closed) return;
                eventSource?.close();
                eventSource = null;

                // Auto-reconnect with exponential backoff (max 3 attempts)
                if (reconnectAttempts < 3) {
                    const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 8000);
                    reconnectAttempts++;
                    setTimeout(connect, delay);
                } else {
                    // Give up after 3 reconnect attempts
                    this.zone.run(() => {
                        handlers.onFailed?.({ error: 'Connection lost. Please check your translation status.' });
                    });
                }
            };
        };

        const cleanup = () => {
            closed = true;
            eventSource?.close();
            eventSource = null;
        };

        connect();

        return { close: cleanup };
    }
}
