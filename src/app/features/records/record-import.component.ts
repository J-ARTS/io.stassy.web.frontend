// ============================================================================
// RECORD IMPORT COMPONENT — One-Shot Automated Import
// ============================================================================
// Fully automated: User selects file → backend runs entire pipeline
//   (parse → quality → enrich → import → embed)
// Frontend shows: File Drop → Progress Bar → Result Summary
//
// Inputs:  playbooks, languages, usageStats
// Outputs: importComplete (result + langs), closed (dismiss)

import { Component, inject, input, output, signal, computed, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RecordApiService } from './record-api.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { ToastService } from '../../shared/toast/toast.service';
import { SUPPORTED_LANGUAGES, RecordScope } from './record.models';
import { firstValueFrom } from 'rxjs';

@Component({
    selector: 'app-record-import',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './record-import.component.html',
    styleUrl: './record-import.component.css',
})
export class RecordImportComponent implements OnDestroy {
    private api = inject(RecordApiService);
    private workspaceService = inject(WorkspaceService);
    private toastService = inject(ToastService);

    // ── Inputs (same contract as before) ──
    playbooks = input.required<Array<{ playbookKey: string; name: string }>>();
    languages = input.required<typeof SUPPORTED_LANGUAGES>();
    usageStats = input.required<{ wordsUsed: number; wordLimit: number; wordsPercentage: number; isUnlimited: boolean }>();

    // ── Outputs (same contract as before) ──
    importComplete = output<{ result: { imported: number; updated: number; skipped: number; errors: { row: number; error: string }[] }; sourceLang: string; targetLang: string }>();
    closed = output<void>();

    // ── State ──
    step = signal<'upload' | 'processing' | 'complete'>('upload');
    file = signal<File | null>(null);
    isDragging = signal(false);

    // Config
    sourceLang = signal('');
    targetLang = signal('');
    scope = signal<RecordScope>('ALL');
    playbookKeys = signal<string[]>([]);
    updateExisting = signal(false);

    // Processing
    jobId = signal<string | null>(null);
    progress = signal<{ stage: string; percent: number; message: string } | null>(null);
    error = signal<string | null>(null);

    // Result
    result = signal<{
        imported: number;
        updated: number;
        skipped: number;
        errors: { row: number; error: string }[];
        parseStats?: { totalRows: number; format: string; sourceLang?: string; targetLang?: string };
        qualityStats?: { excluded: number };
        enrichStats?: { synonymGroups: number };
    } | null>(null);

    // Computed
    fileName = computed(() => this.file()?.name ?? '');
    fileSize = computed(() => {
        const size = this.file()?.size ?? 0;
        return size > 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} MB` : `${(size / 1024).toFixed(0)} KB`;
    });
    canStart = computed(() => !!this.file() && this.step() === 'upload');

    private pollTimer: ReturnType<typeof setInterval> | null = null;

    ngOnDestroy(): void {
        this.stopPolling();
    }

    // ── File Handling ──

    onDragOver(e: DragEvent): void {
        e.preventDefault();
        e.stopPropagation();
        this.isDragging.set(true);
    }

    onDragLeave(e: DragEvent): void {
        e.preventDefault();
        e.stopPropagation();
        this.isDragging.set(false);
    }

    onFileDrop(e: DragEvent): void {
        e.preventDefault();
        e.stopPropagation();
        this.isDragging.set(false);

        const files = e.dataTransfer?.files;
        if (files && files.length > 0) {
            this.selectFile(files[0]);
        }
    }

    onFileSelect(e: Event): void {
        const input = e.target as HTMLInputElement;
        if (input.files && input.files.length > 0) {
            this.selectFile(input.files[0]);
        }
    }

    private selectFile(file: File): void {
        const ext = file.name.split('.').pop()?.toLowerCase();
        const allowed = ['csv', 'txt', 'tmx', 'xlf', 'xliff', 'sdlxliff', 'mqxliff', 'str'];
        if (!ext || !allowed.includes(ext)) {
            this.toastService.error(`Unsupported file format: .${ext}`);
            return;
        }
        this.file.set(file);
    }

    // ── Import Flow ──

    async startImport(): Promise<void> {
        const file = this.file();
        if (!file) return;

        this.step.set('processing');
        this.error.set(null);
        this.progress.set({ stage: 'uploading', percent: 0, message: 'Uploading file...' });

        try {
            // Enqueue the full import pipeline
            const { jobId } = await firstValueFrom(this.api.enqueueImportFlow(file, {
                sourceLang: this.sourceLang() || undefined,
                targetLang: this.targetLang() || undefined,
                scope: this.scope(),
                playbookKeys: this.playbookKeys(),
                updateExisting: this.updateExisting(),
            }));

            this.jobId.set(jobId);
            this.startPolling(jobId);
        } catch (err) {
            this.error.set(err instanceof Error ? err.message : 'Import failed');
            this.step.set('upload');
        }
    }

    private pollCount = 0;

    private startPolling(jobId: string): void {
        this.stopPolling();
        this.pollCount = 0;
        this.schedulePoll(jobId);
    }

    /** Exponential backoff: 1s for first 10 polls, then 3s, then 10s after 30 polls. */
    private schedulePoll(jobId: string): void {
        const interval = this.pollCount < 10 ? 1000 : this.pollCount < 30 ? 3000 : 10000;
        this.pollTimer = setTimeout(() => {
            this.pollCount++;
            this.pollJob(jobId).finally(() => {
                if (this.step() === 'processing') this.schedulePoll(jobId);
            });
        }, interval);
    }

    private stopPolling(): void {
        if (this.pollTimer) {
            clearTimeout(this.pollTimer);
            this.pollTimer = null;
        }
    }

    private async pollJob(jobId: string): Promise<void> {
        try {
            const status = await firstValueFrom(this.api.pollRecordJob(jobId));

            if (status.progress) {
                this.progress.set(status.progress);
            }

            if (status.status === 'complete') {
                this.stopPolling();
                this.result.set(status.result as any);
                this.step.set('complete');
            } else if (status.status === 'failed') {
                this.stopPolling();
                this.error.set(status.error ?? 'Import failed');
                this.step.set('upload');
            }
        } catch {
            // Transient network error — keep polling
        }
    }

    async cancelImport(): Promise<void> {
        const id = this.jobId();
        if (!id) return;

        this.stopPolling();
        try {
            await firstValueFrom(this.api.cancelRecordJob(id));
        } catch { /* best effort */ }
        this.step.set('upload');
        this.progress.set(null);
        this.jobId.set(null);
    }

    // ── Complete ──

    done(): void {
        const r = this.result();
        if (r) {
            this.importComplete.emit({
                result: {
                    imported: r.imported,
                    updated: r.updated,
                    skipped: r.skipped,
                    errors: r.errors || [],
                },
                sourceLang: r.parseStats?.sourceLang || this.sourceLang() || '',
                targetLang: r.parseStats?.targetLang || this.targetLang() || '',
            });
        }
        this.closed.emit();
    }

    closeImportModal(): void {
        if (this.step() === 'processing') {
            // Don't close during active import
            return;
        }
        this.closed.emit();
    }

    // ── Config Helpers ──

    setScopeSingle(key: string): void {
        this.scope.set('THIS');
        this.playbookKeys.set([key]);
    }

    setScopeSelected(keys: string[]): void {
        this.scope.set('SELECTED');
        this.playbookKeys.set(keys);
    }

    togglePlaybook(key: string): void {
        const current = this.playbookKeys();
        if (current.includes(key)) {
            this.playbookKeys.set(current.filter(k => k !== key));
        } else {
            this.playbookKeys.set([...current, key]);
        }
    }
}
