import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class ErrorReportingService {
    private api = inject(ApiService);
    private platformId = inject(PLATFORM_ID);
    private recentHashes = new Map<string, number>();

    reportError(message: string, opts?: { component?: string; context?: string; stack?: string }): void {
        if (!isPlatformBrowser(this.platformId)) return;
        this.pruneStaleHashes();

        const hash = this.hashMessage(message);
        const now = Date.now();
        const last = this.recentHashes.get(hash);
        if (last && now - last < 60_000) return;
        this.recentHashes.set(hash, now);

        this.api.post('/client-errors', {
            level: 'error',
            message: message.slice(0, 2000),
            component: opts?.component,
            context: opts?.context?.slice(0, 2000),
            stack: opts?.stack?.slice(0, 5000),
            url: window.location.pathname,
        }).subscribe({ error: () => {} });
    }

    reportWarn(message: string, opts?: { component?: string; context?: string }): void {
        if (!isPlatformBrowser(this.platformId)) return;
        this.pruneStaleHashes();

        const hash = this.hashMessage(message);
        const now = Date.now();
        const last = this.recentHashes.get(hash);
        if (last && now - last < 60_000) return;
        this.recentHashes.set(hash, now);

        this.api.post('/client-errors', {
            level: 'warn',
            message: message.slice(0, 2000),
            component: opts?.component,
            context: opts?.context?.slice(0, 2000),
            url: window.location.pathname,
        }).subscribe({ error: () => {} });
    }

    private pruneStaleHashes(): void {
        if (this.recentHashes.size < 50) return;
        const cutoff = Date.now() - 60_000;
        for (const [hash, ts] of this.recentHashes) {
            if (ts < cutoff) this.recentHashes.delete(hash);
        }
    }

    private hashMessage(msg: string): string {
        let h = 0;
        for (let i = 0; i < msg.length; i++) {
            h = ((h << 5) - h + msg.charCodeAt(i)) | 0;
        }
        return String(h);
    }
}
