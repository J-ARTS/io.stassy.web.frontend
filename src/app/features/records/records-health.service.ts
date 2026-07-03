// DEPRECATED: Health Scan is now internal-only (called by Auto-Curation).
// This service is kept for type exports only. The UI buttons have been removed.
// TODO: Move types to a shared types file and delete this service.
// ============================================================================
// Records Health Service — Health Scan and Auto-Curation logic
// ============================================================================
// Extracted from RecordsComponent to reduce monolith size.
// All health scan state and methods live here.

import { Injectable, inject, signal, computed, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RecordApiService } from './record-api.service';
import { ToastService } from '../../shared/toast/toast.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { HealthScanEstimate, HealthScanResult, RecordHealthResult, AutoCurationReport } from './record.models';

@Injectable()
export class RecordsHealthService {
    private recordApiService = inject(RecordApiService);
    private toastService = inject(ToastService);
    private workspaceService = inject(WorkspaceService);
    private destroyRef = inject(DestroyRef);

    /** Whether the health scan estimate dialog is shown. */
    readonly showHealthScanDialog = signal(false);
    /** Health scan estimate (cost, duration, record counts). */
    readonly healthScanEstimate = signal<HealthScanEstimate | null>(null);
    /** Whether a health scan is currently running. */
    readonly healthScanRunning = signal(false);
    /** Results from a completed health scan. */
    readonly healthScanResult = signal<HealthScanResult | null>(null);
    /** Health scan error message, if any. */
    readonly healthScanError = signal<string | null>(null);
    /** Last auto-curation report (from weekly run). */
    readonly autoCurationReport = signal<AutoCurationReport | null>(null);

    /** Map of recordId -> health result for inline display in the table. */
    readonly healthScanMap = computed<Map<string, RecordHealthResult>>(() => {
        const result = this.healthScanResult();
        if (!result) return new Map();
        // R5-01: Include BOTH freshly scanned AND cached results for complete inline display.
        // Without cachedResults, incremental scans lose tier badges for previously scanned records.
        const all = [...result.results, ...(result.cachedResults ?? [])];
        return new Map(all.map(r => [r.recordId, r]));
    });

    /** Opens the health scan estimate dialog. */
    openHealthScan(): void {
        this.healthScanError.set(null);
        this.healthScanResult.set(null);

        this.recordApiService.getHealthScanEstimate().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (estimate: HealthScanEstimate) => {
                this.healthScanEstimate.set(estimate);
                this.showHealthScanDialog.set(true);
            },
            error: () => {
                this.toastService.error('Failed to get health scan estimate');
            },
        });
    }

    /** Runs the health scan after the user confirms. */
    confirmHealthScan(): void {
        this.showHealthScanDialog.set(false);
        this.healthScanRunning.set(true);
        this.healthScanError.set(null);

        this.recordApiService.runHealthScan().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (result: HealthScanResult) => {
                this.healthScanResult.set(result);
                this.healthScanRunning.set(false);

                // Deduct record credits (separate from word billing)
                const scannedCount = result?.results?.length ?? 0;
                if (scannedCount > 0) {
                    this.workspaceService.incrementRecordsUsed(scannedCount);
                }

                this.toastService.success(`Health scan complete: ${scannedCount} records analyzed`);
            },
            error: () => {
                this.healthScanRunning.set(false);
                this.healthScanError.set('Health scan failed');
                this.toastService.error('Health scan failed');
            },
        });
    }

    /** Cancels the health scan estimate dialog. */
    cancelHealthScan(): void {
        this.showHealthScanDialog.set(false);
    }

    /** Returns the health result for a specific record (for inline badges). */
    getRecordHealth(recordId: string): RecordHealthResult | undefined {
        return this.healthScanMap().get(recordId);
    }

    /** Returns the health scan summary if available. */
    getHealthScanSummary() {
        return this.healthScanResult()?.summary ?? null;
    }

    /** Clears health scan results (called after CRUD mutations invalidate data). */
    clearResults(): void {
        this.healthScanResult.set(null);
    }
}
