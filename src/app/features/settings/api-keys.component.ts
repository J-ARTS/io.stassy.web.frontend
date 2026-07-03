/**
 * ApiKeysComponent — "API Keys" tab in Workspace Settings.
 *
 * Lists all API keys across all playbooks in the workspace.
 * Grouped by playbook. Users can:
 *   - Generate a new key for any playbook (dropdown selector)
 *   - See the key prefix + last-used date for each key
 *   - Revoke any key (soft-delete, stays in DB for audit trail)
 *   - Copy the plaintext key once, immediately after generation
 */

import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';

interface ApiKeyRecord {
    id: string;
    keyPrefix: string;
    name: string;
    createdAt: string;
    lastUsedAt: string | null;
    isActive: boolean;
    playbookKey: string | null;
}

interface CreateApiKeyResult extends ApiKeyRecord {
    plaintextKey: string;
}

interface PlaybookOption {
    key: string;
    name: string;
}

interface UsageStat {
    apiKeyId: string;
    yearMonth: string;
    requestCount: number;
}

@Component({
    selector: 'app-api-keys',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule],
    template: `
<div class="api-keys-panel">

  <!-- Header -->
  <div class="panel-header">
    <div>
      <h2 class="panel-title">API Keys</h2>
      <p class="panel-subtitle">
        Connect external systems to STASSY using API keys. Each key is scoped to one playbook — it defines which brand voice is used for translations. Generate keys via Settings, not inside the playbook editor.
      </p>
    </div>
  </div>

  <!-- Generate new key -->
  <div class="generate-card">
    <div class="generate-row">
      <div class="generate-fields">
        <div class="field-group">
          <label class="field-label">Playbook</label>
          <select class="field-select" [(ngModel)]="selectedPlaybookKey" [disabled]="loadingPlaybooks()">
            <option value="">— select a playbook —</option>
            @for (pb of playbooks(); track pb.key) {
              <option [value]="pb.key">{{ pb.name }}</option>
            }
          </select>
        </div>
        <div class="field-group">
          <label class="field-label">Label (optional)</label>
          <input class="field-input" type="text" [(ngModel)]="newKeyName" placeholder="e.g. Production, Partner XYZ" maxlength="100" />
        </div>
      </div>
      <button class="btn-generate" (click)="generateKey()" [disabled]="!selectedPlaybookKey || generating()">
        @if (generating()) {
          <span class="spinner"></span> Generating…
        } @else {
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Generate Key
        }
      </button>
    </div>
  </div>

  <!-- Error -->
  @if (error()) {
    <div class="error-banner">{{ error() }}</div>
  }

  <!-- Newly generated key -->
  @if (newPlaintextKey()) {
    <div class="new-key-banner">
      <div class="new-key-header">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        <strong>Key generated — copy it now. It will not be shown again.</strong>
      </div>
      <div class="key-reveal">
        <code class="key-value">{{ newPlaintextKey() }}</code>
        <button type="button" class="btn-copy" (click)="copyKey(newPlaintextKey()!)">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
          Copy
        </button>
      </div>
      <p class="key-usage-hint">Use as <code>X-API-Key: {{ newPlaintextKey() }}</code> — endpoint: <code>POST /v1/external/translations</code></p>
      <button type="button" class="btn-dismiss" (click)="newPlaintextKey.set(null)">I've copied it</button>
    </div>
  }

  <!-- Keys list -->
  @if (loading()) {
    <div class="empty-state">Loading keys…</div>
  } @else if (keys().length === 0) {
    <div class="empty-state">No API keys yet. Generate one above to connect an external system.</div>
  } @else {
    <div class="keys-list">
      @for (group of groupedKeys(); track group.playbookKey) {
        <div class="group">
          <div class="group-header">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
            {{ group.playbookName }}
          </div>
          @for (key of group.keys; track key.id) {
            <div class="key-row" [class.revoked]="!key.isActive">
              <div class="key-info">
                <span class="key-prefix">{{ key.keyPrefix }}…</span>
                <span class="key-name">{{ key.name }}</span>
                <span class="key-badge" [class.active]="key.isActive" [class.revoked]="!key.isActive">
                  {{ key.isActive ? 'Active' : 'Revoked' }}
                </span>
              </div>
              <div class="key-meta">
                <span>Created {{ formatDate(key.createdAt) }}</span>
                <span>Last used: {{ formatDate(key.lastUsedAt) }}</span>
                @if (key.isActive && getUsageThisMonth(key.id) > 0) {
                  <span class="key-usage">{{ getUsageThisMonth(key.id) }} req/mo</span>
                }
              </div>
              @if (key.isActive) {
                <div class="key-actions">
                  <button type="button" class="btn-rotate"
                    (click)="rotateKey(key.id)"
                    [disabled]="rotatingId() === key.id || revokingId() === key.id">
                    {{ rotatingId() === key.id ? 'Rotating…' : 'Rotate' }}
                  </button>
                  <button type="button" class="btn-revoke"
                    (click)="revokeKey(key.id, group.playbookKey)"
                    [disabled]="revokingId() === key.id || rotatingId() === key.id">
                    {{ revokingId() === key.id ? 'Revoking…' : 'Revoke' }}
                  </button>
                </div>
              }
            </div>
          }
        </div>
      }
    </div>
  }

</div>
    `,
    styles: [`
.api-keys-panel { display: flex; flex-direction: column; gap: 1.5rem; }

.panel-header { display: flex; justify-content: space-between; align-items: flex-start; }
.panel-title { font-size: 1rem; font-weight: 600; color: #1a1512; margin: 0 0 0.25rem; }
.panel-subtitle { font-size: 0.8125rem; color: #6b7280; margin: 0; max-width: 70ch; line-height: 1.5; }

/* Generate card */
.generate-card { background: #f8f8f6; border: 1px solid #e5e3de; border-radius: 10px; padding: 1.25rem; }
.generate-row { display: flex; align-items: flex-end; gap: 1rem; flex-wrap: wrap; }
.generate-fields { display: flex; gap: 0.75rem; flex: 1; min-width: 0; flex-wrap: wrap; }
.field-group { display: flex; flex-direction: column; gap: 0.375rem; flex: 1; min-width: 160px; }
.field-label { font-size: 0.75rem; font-weight: 600; color: #6b7280; text-transform: uppercase; letter-spacing: 0.04em; }
.field-select, .field-input { padding: 0.5rem 0.75rem; border: 1px solid #d1d5db; border-radius: 6px; font-size: 0.875rem; background: #fff; color: #1a1512; outline: none; }
.field-select:focus, .field-input:focus { border-color: #b87333; }
.btn-generate { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.5rem 1.125rem; font-size: 0.8125rem; font-weight: 500; border-radius: 6px; border: none; background: #b87333; color: #fff; cursor: pointer; white-space: nowrap; flex-shrink: 0; transition: opacity 150ms; }
.btn-generate:disabled { opacity: 0.6; cursor: not-allowed; }
.spinner { width: 12px; height: 12px; border: 2px solid rgba(255,255,255,0.3); border-top-color: #fff; border-radius: 50%; animation: spin 600ms linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

/* Error */
.error-banner { padding: 0.75rem 1rem; background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; color: #dc2626; font-size: 0.8125rem; }

/* New key */
.new-key-banner { padding: 1rem 1.25rem; background: #f0fdf4; border: 1px solid #86efac; border-radius: 8px; display: flex; flex-direction: column; gap: 0.75rem; }
.new-key-header { display: flex; align-items: center; gap: 0.5rem; color: #15803d; font-size: 0.875rem; }
.key-reveal { display: flex; align-items: center; gap: 0.5rem; background: #fff; border: 1px solid #d1fae5; border-radius: 6px; padding: 0.5rem 0.75rem; }
.key-value { flex: 1; font-family: monospace; font-size: 0.8125rem; color: #1a1512; word-break: break-all; }
.btn-copy { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.35rem 0.75rem; font-size: 0.75rem; font-weight: 500; border-radius: 5px; border: 1px solid #d1d5db; background: #fff; color: #374151; cursor: pointer; white-space: nowrap; flex-shrink: 0; }
.btn-copy:hover { background: #f9fafb; }
.key-usage-hint { font-size: 0.75rem; color: #374151; margin: 0; }
.key-usage-hint code { background: #e5e7eb; padding: 0.1em 0.4em; border-radius: 3px; font-family: monospace; font-size: 0.75rem; }
.btn-dismiss { align-self: flex-start; padding: 0.375rem 0.875rem; font-size: 0.8125rem; font-weight: 500; border-radius: 6px; border: 1px solid #86efac; background: #dcfce7; color: #15803d; cursor: pointer; }

/* Empty / loading */
.empty-state { padding: 2.5rem; text-align: center; color: #9ca3af; font-size: 0.875rem; background: #fafafa; border: 1px dashed #e5e3de; border-radius: 8px; }

/* Groups + keys */
.keys-list { display: flex; flex-direction: column; gap: 1.25rem; }
.group { display: flex; flex-direction: column; gap: 0.5rem; }
.group-header { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; font-weight: 600; color: #374151; padding: 0 0.25rem; }
.key-row { display: flex; align-items: center; gap: 1rem; padding: 0.875rem 1rem; background: #fff; border: 1px solid #e5e3de; border-radius: 8px; flex-wrap: wrap; }
.key-row.revoked { opacity: 0.5; }
.key-info { display: flex; align-items: center; gap: 0.5rem; flex: 1; min-width: 0; }
.key-prefix { font-family: monospace; font-size: 0.8125rem; font-weight: 600; color: #1a1512; }
.key-name { font-size: 0.8125rem; color: #374151; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.key-badge { font-size: 0.6875rem; font-weight: 600; padding: 0.15em 0.6em; border-radius: 9999px; flex-shrink: 0; }
.key-badge.active { background: #dcfce7; color: #15803d; }
.key-badge.revoked { background: #f3f4f6; color: #6b7280; }
.key-meta { display: flex; gap: 1rem; font-size: 0.75rem; color: #9ca3af; flex-shrink: 0; }
.key-actions { display: flex; gap: 0.5rem; flex-shrink: 0; }
.key-usage { color: #b87333; font-weight: 500; }
.btn-rotate { padding: 0.35rem 0.75rem; font-size: 0.75rem; font-weight: 500; border-radius: 5px; border: 1px solid #d1d5db; background: #fff; color: #374151; cursor: pointer; flex-shrink: 0; }
.btn-rotate:hover:not(:disabled) { background: #f9fafb; }
.btn-rotate:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-revoke { padding: 0.35rem 0.75rem; font-size: 0.75rem; font-weight: 500; border-radius: 5px; border: 1px solid #fca5a5; background: #fff; color: #dc2626; cursor: pointer; flex-shrink: 0; }
.btn-revoke:hover:not(:disabled) { background: #fef2f2; }
.btn-revoke:disabled { opacity: 0.6; cursor: not-allowed; }
    `],
})
export class ApiKeysComponent implements OnInit {
    private api = inject(ApiService);

    readonly loading = signal(false);
    readonly loadingPlaybooks = signal(false);
    readonly generating = signal(false);
    readonly keys = signal<ApiKeyRecord[]>([]);
    readonly playbooks = signal<PlaybookOption[]>([]);
    readonly newPlaintextKey = signal<string | null>(null);
    readonly revokingId = signal<string | null>(null);
    readonly rotatingId = signal<string | null>(null);
    readonly usageStats = signal<UsageStat[]>([]);
    readonly error = signal<string | null>(null);

    selectedPlaybookKey = '';
    newKeyName = '';

    /** Keys grouped by playbook, ordered by playbook name. */
    readonly groupedKeys = computed(() => {
        const pbMap = new Map(this.playbooks().map(p => [p.key, p.name]));
        const grouped = new Map<string, { playbookKey: string; playbookName: string; keys: ApiKeyRecord[] }>();

        for (const key of this.keys()) {
            const pbKey = key.playbookKey ?? '_unscoped';
            if (!grouped.has(pbKey)) {
                grouped.set(pbKey, {
                    playbookKey: pbKey,
                    playbookName: pbMap.get(pbKey) ?? pbKey,
                    keys: [],
                });
            }
            grouped.get(pbKey)!.keys.push(key);
        }

        return Array.from(grouped.values()).sort((a, b) => a.playbookName.localeCompare(b.playbookName));
    });

    ngOnInit(): void {
        this.loadPlaybooks();
        this.loadAllKeys();
        this.loadUsageStats();
    }

    private loadPlaybooks(): void {
        this.loadingPlaybooks.set(true);
        this.api.get<{ id: string; name: string }[]>('/playbooks').subscribe({
            next: (pbs) => {
                this.playbooks.set(pbs.map(p => ({ key: p.id, name: p.name })));
                this.loadingPlaybooks.set(false);
            },
            error: () => this.loadingPlaybooks.set(false),
        });
    }

    private loadAllKeys(): void {
        this.loading.set(true);
        this.api.get<ApiKeyRecord[]>('/api-keys').subscribe({
            next: (keys) => {
                this.keys.set(keys);
                this.loading.set(false);
            },
            error: () => {
                this.error.set('Failed to load API keys.');
                this.loading.set(false);
            },
        });
    }

    generateKey(): void {
        if (!this.selectedPlaybookKey || this.generating()) return;

        this.generating.set(true);
        this.error.set(null);
        this.newPlaintextKey.set(null);

        const name = this.newKeyName.trim() || undefined;

        this.api.post<CreateApiKeyResult>(`/playbooks/${this.selectedPlaybookKey}/api-keys`, { name }).subscribe({
            next: (result) => {
                this.newPlaintextKey.set(result.plaintextKey);
                const { plaintextKey: _, ...record } = result;
                this.keys.update(prev => [record, ...prev]);
                this.newKeyName = '';
                this.generating.set(false);
            },
            error: () => {
                this.error.set('Failed to generate API key.');
                this.generating.set(false);
            },
        });
    }

    revokeKey(keyId: string, playbookKey: string): void {
        if (this.revokingId()) return;

        this.revokingId.set(keyId);
        this.error.set(null);

        this.api.delete<void>(`/playbooks/${playbookKey}/api-keys/${keyId}/revoke`).subscribe({
            next: () => {
                this.keys.update(prev => prev.map(k => k.id === keyId ? { ...k, isActive: false } : k));
                if (this.newPlaintextKey() !== null) this.newPlaintextKey.set(null);
                this.revokingId.set(null);
            },
            error: () => {
                this.error.set('Failed to revoke key.');
                this.revokingId.set(null);
            },
        });
    }

    private loadUsageStats(): void {
        this.api.get<UsageStat[]>('/api-keys/stats').subscribe({
            next: (stats) => this.usageStats.set(stats),
            error: () => { /* non-critical */ },
        });
    }

    getUsageThisMonth(keyId: string): number {
        const ym = new Date().toISOString().slice(0, 7);
        return this.usageStats().find(s => s.apiKeyId === keyId && s.yearMonth === ym)?.requestCount ?? 0;
    }

    rotateKey(keyId: string): void {
        if (this.rotatingId()) return;

        this.rotatingId.set(keyId);
        this.error.set(null);

        this.api.post<CreateApiKeyResult>(`/api-keys/${keyId}/rotate`, {}).subscribe({
            next: (result) => {
                this.newPlaintextKey.set(result.plaintextKey);
                const { plaintextKey: _, ...record } = result;
                // Replace old key (now revoked) + add new key
                this.keys.update(prev => [
                    record,
                    ...prev.map(k => k.id === keyId ? { ...k, isActive: false } : k),
                ]);
                this.rotatingId.set(null);
            },
            error: () => {
                this.error.set('Failed to rotate key.');
                this.rotatingId.set(null);
            },
        });
    }

    copyKey(key: string): void {
        navigator.clipboard.writeText(key).catch(() => {});
    }

    formatDate(iso: string | null): string {
        if (!iso) return 'Never';
        return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    }
}
