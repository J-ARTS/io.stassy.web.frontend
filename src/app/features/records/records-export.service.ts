// ============================================================================
// Records Export Service — CSV, Translations, TMX, STR export logic
// ============================================================================
// Extracted from RecordsComponent to reduce monolith size.
// All export-related state and methods live here.

import { Injectable, inject, signal, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RecordApiService } from './record-api.service';
import { ToastService } from '../../shared/toast/toast.service';
import { splitLangPair } from './records-utils';

@Injectable()
export class RecordsExportService {
    private recordApiService = inject(RecordApiService);
    private toastService = inject(ToastService);
    private destroyRef = inject(DestroyRef);

    /** Whether a CSV export is in flight (prevents double-click). */
    readonly exporting = signal(false);

    /**
     * R7-01: Exports the currently filtered decisions as a CSV file download.
     * Uses backend streaming endpoint — no 100k cap, O(1) server memory.
     * Supports customers with 1M+ records.
     */
    exportCSV(langPairFilter: string | null, granularity: string, scope?: string, origin?: string, search?: string): void {
        if (this.exporting()) return;
        this.exporting.set(true);

        const [sourceLang, targetLang] = langPairFilter ? splitLangPair(langPairFilter) : ['', ''];
        const datePart = new Date().toISOString().split('T')[0];
        const filterPart = langPairFilter ? langPairFilter.replaceAll('|', '_') : 'all';

        this.recordApiService.exportRecords({ sourceLang, targetLang, granularity, scope, origin, search }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (blob) => {
                // R8-U5: Only show success toast when download actually triggered.
                // downloadBlob returns false if the response is a disguised JSON error.
                const downloaded = this.downloadBlob(blob, `records-${filterPart}-${datePart}.csv`);
                this.exporting.set(false);
                if (downloaded) {
                    this.toastService.success('CSV export complete');
                }
                // Error toast already shown by downloadBlob when downloaded === false
            },
            error: () => {
                this.exporting.set(false);
                this.toastService.error('CSV export failed');
            },
        });
    }

    /** Export approved translations as CSV via backend API. E-06: Uses RecordApiService. */
    exportTranslations(langPairFilter: string | null): void {
        if (this.exporting()) return;
        this.exporting.set(true);

        const [sourceLang, targetLang] = langPairFilter ? splitLangPair(langPairFilter) : ['', ''];
        const datePart = new Date().toISOString().split('T')[0];
        const filterPart = langPairFilter ? langPairFilter.replaceAll('|', '_') : 'all';

        this.recordApiService.exportTranslations(sourceLang, targetLang).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (blob) => {
                const downloaded = this.downloadBlob(blob, `translations-${filterPart}-${datePart}.csv`);
                this.exporting.set(false);
                if (downloaded) {
                    this.toastService.success('Translation export complete');
                }
            },
            error: (err) => {
                this.exporting.set(false);
                this.toastService.error(`Translation export failed: ${err?.message || 'Unknown error'}`);
            },
        });
    }

    /** Export records as TMX via backend API. E-06: Uses RecordApiService. */
    exportTMX(langPairFilter: string | null): void {
        if (this.exporting()) return;
        this.exporting.set(true);

        const [sourceLang, targetLang] = langPairFilter ? splitLangPair(langPairFilter) : ['', ''];

        this.recordApiService.exportTMX(sourceLang, targetLang).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (response) => {
                if (response.headers.get('X-Export-Truncated') === 'true') {
                    const total = response.headers.get('X-Export-Total');
                    this.toastService.warning(`TMX export is incomplete: only 100,000 of ${total} records exported. Use CSV export for complete data.`);
                }
                if (!response.body) {
                    this.exporting.set(false);
                    this.toastService.error('TMX export failed: empty response from server');
                    return;
                }
                this.downloadBlob(response.body, `records-${new Date().toISOString().split('T')[0]}.tmx`);
                this.exporting.set(false);
            },
            error: (err) => {
                this.exporting.set(false);
                this.toastService.error(`TMX export failed: ${err?.message || 'Unknown error'}`);
            },
        });
    }

    /** Export records as encrypted .str via backend API. E-06: Uses RecordApiService. */
    exportSTR(langPairFilter: string | null): void {
        if (this.exporting()) return;
        this.exporting.set(true);

        const [sourceLang, targetLang] = langPairFilter ? splitLangPair(langPairFilter) : ['', ''];

        this.recordApiService.exportSTR(sourceLang, targetLang).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (response) => {
                if (response.headers.get('X-Export-Truncated') === 'true') {
                    const total = response.headers.get('X-Export-Total');
                    this.toastService.warning(`STR export is incomplete: only 100,000 of ${total} records exported. Use CSV export for complete data.`);
                }
                if (!response.body) {
                    this.exporting.set(false);
                    this.toastService.error('STR export failed: empty response from server');
                    return;
                }
                this.downloadBlob(response.body, `records-${new Date().toISOString().split('T')[0]}.str`);
                this.exporting.set(false);
            },
            error: (err) => {
                this.exporting.set(false);
                this.toastService.error(`STR export failed: ${err?.message || 'Unknown error'}`);
            },
        });
    }

    /**
     * Download a blob as a file. Validates that the response is not a JSON error disguised as a blob.
     * Returns true if download was triggered, false if validation failed.
     * R8-U5: Callers MUST check the return value to avoid showing a success toast after a failure.
     */
    private downloadBlob(blob: Blob, filename: string): boolean {
        // Guard: if backend returned JSON error with 200, blob.type will be application/json
        if (blob.type === 'application/json' || blob.size < 20) {
            this.toastService.error('Export failed — server returned an error instead of a file.');
            return false;
        }
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        return true;
    }
}
