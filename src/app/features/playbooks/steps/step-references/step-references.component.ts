/**
 * StepReferencesComponent — Step 5: References in the playbook wizard.
 *
 * Manages translation examples (before/after pairs grouped by category)
 * and reference document uploads (source + target language files).
 *
 * Key features:
 * - Manual example entry: add categories, then source/translated/note rows
 * - Document upload: drag-and-drop or file picker for source and target docs
 * - Backend extraction: upload docs to the backend LLM pipeline, get structured
 *   translation examples back, then accept/dismiss individual or all results
 * - LLM enrichment: new example themes trigger background enrichment for
 *   pre-filling source/translated pairs
 *
 * File validation (S6): only specific extensions are allowed, max 10 MB per file.
 * File objects are held in component-local signals (not in form state) for
 * backend upload via ReferenceExtractionService.
 */

import { Component, ChangeDetectionStrategy, inject, ViewChild, ElementRef, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlaybookFormStateService } from '../../playbook-form-state.service';
import { EnrichmentOrchestratorService } from '../../enrichment-orchestrator.service';
import { ReferenceExtractionService } from '../../reference-extraction.service';
import { extractInputValue } from '../../../../shared/utils/dom.utils';
import { isGarbageValue } from '../../playbook-validation.utils';

@Component({
    selector: 'app-step-references',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule],
    templateUrl: './step-references.component.html',
    styleUrl: './step-references.component.css',
})
export class StepReferencesComponent {
    /** Central form state — provides examples, references, and form signals */
    readonly state = inject(PlaybookFormStateService);

    /** Enrichment orchestrator — fires LLM calls to pre-fill example source/translated pairs */
    readonly enricher = inject(EnrichmentOrchestratorService);

    /** Reference extraction service — handles document upload and LLM-based example extraction */
    readonly extractor = inject(ReferenceExtractionService);

    /** ViewChild ref to the hidden source file input (triggered programmatically) */
    @ViewChild('sourceFileInput') sourceFileInput?: ElementRef<HTMLInputElement>;

    /** ViewChild ref to the hidden target file input (triggered programmatically) */
    @ViewChild('targetFileInput') targetFileInput?: ElementRef<HTMLInputElement>;

    /** B12: Hold actual File objects keyed by filename for backend upload */
    readonly pendingSourceFiles = signal<Map<string, File>>(new Map());
    /** B12: Hold actual target File objects keyed by filename for backend upload */
    readonly pendingTargetFiles = signal<Map<string, File>>(new Map());

    /** Whether a drag operation is active over the source upload zone */
    readonly sourceDragActive = signal(false);
    /** Whether a drag operation is active over the target upload zone */
    readonly targetDragActive = signal(false);
    /** Open custom language dropdown, scoped to source or target selector. */
    readonly openLanguageDropdown = signal<'sourceLanguage' | 'targetLanguage' | null>(null);

    // ============================================================
    // Immutable Field Update Helpers
    // ============================================================

    /**
     * Update the category name of an example group.
     * @param catIndex — the array index of the example category
     * @param value — the new category name
     */
    updateExampleCategory(catIndex: number, value: string): void {
        this.state.form.update(f => ({
            ...f,
            examples: f.examples.map((cat, i) =>
                i === catIndex ? { ...cat, category: value } : cat
            )
        }));
    }

    /**
     * Update a field on a specific example within a category.
     * @param catIndex — the array index of the example category
     * @param exIndex — the index of the example within the category
     * @param field — the field key ('source', 'translated', or 'note')
     * @param value — the new string value
     */
    updateExampleField(catIndex: number, exIndex: number, field: 'source' | 'translated' | 'note', value: string): void {
        this.state.form.update(f => ({
            ...f,
            examples: f.examples.map((cat, ci) =>
                ci === catIndex ? {
                    ...cat,
                    examples: cat.examples.map((ex, ei) =>
                        ei === exIndex ? { ...ex, [field]: value } : ex
                    )
                } : cat
            )
        }));
    }

    /**
     * Update the source or target language for reference documents.
     * @param field — 'sourceLanguage' or 'targetLanguage'
     * @param value — the language name
     */
    updateReferenceField(field: 'sourceLanguage' | 'targetLanguage', value: string): void {
        this.state.form.update(f => ({
            ...f,
            references: { ...f.references, [field]: value }
        }));
        this.openLanguageDropdown.set(null);
    }

    toggleLanguageDropdown(field: 'sourceLanguage' | 'targetLanguage'): void {
        this.openLanguageDropdown.update(open => open === field ? null : field);
    }

    closeLanguageDropdown(): void {
        this.openLanguageDropdown.set(null);
    }

    languageDisplay(value: string): string {
        return value || 'Select language...';
    }

    /**
     * Add a new example category (theme) from input or ghost card.
     * Creates the category with one empty example row and triggers LLM enrichment.
     * @param eventOrValue — either a DOM Event or a string from ghost card
     */
    addCustomExampleTheme(eventOrValue: Event | string): void {
        const category = extractInputValue(eventOrValue);
        if (!category || isGarbageValue(category)) return;

        this.state.form.update(f => ({
            ...f,
            examples: [...f.examples, { category, examples: [{ source: '', translated: '', note: '' }] }]
        }));

        if (this.state.llmAvailable() && this.state.form().manifesto) {
            this.enricher.enrich('example', category);
        }
    }

    /**
     * Remove an entire example category and all its examples.
     * @param i — the array index of the category to remove
     */
    removeExampleCategory(i: number): void {
        this.state.form.update(f => ({
            ...f,
            examples: f.examples.filter((_, idx) => idx !== i)
        }));
    }

    /**
     * Add an empty before/after example row to a category.
     * @param catIndex — the array index of the target category
     */
    addBeforeAfter(catIndex: number): void {
        this.state.form.update(f => ({
            ...f,
            examples: f.examples.map((cat, idx) =>
                idx === catIndex ? { ...cat, examples: [...cat.examples, { source: '', translated: '', note: '' }] } : cat
            )
        }));
    }

    /**
     * Remove a specific before/after example row from a category.
     * @param catIndex — the array index of the category
     * @param exIndex — the index of the example to remove within the category
     */
    removeBeforeAfter(catIndex: number, exIndex: number): void {
        this.state.form.update(f => ({
            ...f,
            examples: f.examples.map((cat, idx) =>
                idx === catIndex ? { ...cat, examples: cat.examples.filter((_, ei) => ei !== exIndex) } : cat
            )
        }));
    }

    /**
     * Remove a source document by index and clean up the pending File object (B12).
     * @param i — the array index of the source doc filename to remove
     */
    removeSourceDoc(i: number): void {
        const removedName = this.state.form().references.sourceDocs[i];
        this.state.form.update(f => ({
            ...f,
            references: { ...f.references, sourceDocs: f.references.sourceDocs.filter((_, idx) => idx !== i) }
        }));
        // B12: Clean up pending File object
        if (removedName) {
            this.pendingSourceFiles.update(map => { const next = new Map(map); next.delete(removedName); return next; });
        }
    }

    /**
     * Remove a target document by index and clean up the pending File object (B12).
     * @param i — the array index of the target doc filename to remove
     */
    removeTargetDoc(i: number): void {
        const removedName = this.state.form().references.targetDocs[i];
        this.state.form.update(f => ({
            ...f,
            references: { ...f.references, targetDocs: f.references.targetDocs.filter((_, idx) => idx !== i) }
        }));
        // B12: Clean up pending File object
        if (removedName) {
            this.pendingTargetFiles.update(map => { const next = new Map(map); next.delete(removedName); return next; });
        }
    }

    /** Programmatically click the hidden source file input to open the file picker */
    triggerSourceUpload(): void {
        this.sourceFileInput?.nativeElement.click();
    }

    /** Programmatically click the hidden target file input to open the file picker */
    triggerTargetUpload(): void {
        this.targetFileInput?.nativeElement.click();
    }

    // ============================================================
    // Document Extraction
    // ============================================================

    /** Trigger backend extraction of translation examples from uploaded documents */
    extractReferenceExamples(): void {
        this.extractor.extract(this.pendingSourceFiles(), this.pendingTargetFiles());
    }

    /** Accept all extracted examples into the form */
    acceptAllExtractedExamples(): void {
        const results = this.extractor.extractionResults();
        if (results.length === 0) return;

        const newExamples = results.map(cat => ({
            category: cat.category,
            examples: cat.examples.map(ex => ({
                source: ex.source || '',
                translated: ex.translated || '',
                note: ex.note || '',
            })),
        }));

        this.state.form.update(f => ({
            ...f,
            examples: [...f.examples, ...newExamples],
        }));

        this.extractor.reset();
    }

    /**
     * Accept a single extracted category into the form (skip if category already exists).
     * @param catIndex — the index of the category in the extraction results
     */
    acceptExtractedCategory(catIndex: number): void {
        const results = this.extractor.extractionResults();
        const cat = results[catIndex];
        if (!cat) return;

        if (this.state.form().examples.some(e => e.category.toLowerCase() === cat.category.toLowerCase())) return;

        this.state.form.update(f => ({
            ...f,
            examples: [...f.examples, {
                category: cat.category,
                examples: cat.examples.map(ex => ({
                    source: ex.source || '',
                    translated: ex.translated || '',
                    note: ex.note || '',
                })),
            }],
        }));
    }

    /**
     * Accept a single extracted example into the form.
     * If the category already exists in the form, appends to it; otherwise creates a new category.
     * @param catIndex — the index of the category in the extraction results
     * @param exIndex — the index of the example within the category
     */
    acceptSingleExtractedExample(catIndex: number, exIndex: number): void {
        const results = this.extractor.extractionResults();
        const cat = results[catIndex];
        if (!cat) return;
        const ex = cat.examples[exIndex];
        if (!ex) return;

        const existingCatIdx = this.state.form().examples.findIndex(
            e => e.category.toLowerCase() === cat.category.toLowerCase(),
        );

        if (existingCatIdx >= 0) {
            this.state.form.update(f => ({
                ...f,
                examples: f.examples.map((c, i) =>
                    i === existingCatIdx ? {
                        ...c,
                        examples: [...c.examples, { source: ex.source || '', translated: ex.translated || '', note: ex.note || '' }],
                    } : c,
                ),
            }));
        } else {
            this.state.form.update(f => ({
                ...f,
                examples: [...f.examples, {
                    category: cat.category,
                    examples: [{ source: ex.source || '', translated: ex.translated || '', note: ex.note || '' }],
                }],
            }));
        }
    }

    /** Dismiss extracted results */
    dismissExtractedExamples(): void {
        this.extractor.reset();
    }

    // ============================================================
    // File Validation (S6)
    // ============================================================

    /** Allowed file extensions for reference documents */
    private readonly ALLOWED_REF_EXTENSIONS = ['.pdf', '.docx', '.pptx', '.xlsx', '.xls', '.txt', '.csv', '.tmx', '.xliff', '.sdlxliff', '.tbx'];

    /** Maximum file size for reference documents (10 MB) */
    private readonly MAX_REF_FILE_SIZE = 10 * 1024 * 1024; // 10MB

    /**
     * Validate a reference file by extension and size.
     * @param file — the File to validate
     * @returns true if the file extension is allowed and size is within the limit
     */
    private isRefFileValid(file: File): boolean {
        const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
        return this.ALLOWED_REF_EXTENSIONS.includes(ext) && file.size <= this.MAX_REF_FILE_SIZE;
    }

    /**
     * Handle source file selection from the file picker.
     * Validates files, stores File objects in pendingSourceFiles, and updates form state.
     * @param event — the input change event
     */
    onSourceFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        if (input.files) {
            const valid = Array.from(input.files).filter(f => this.isRefFileValid(f));
            if (valid.length > 0) {
                // B12: Store actual File objects for later backend upload
                this.pendingSourceFiles.update(map => {
                    const next = new Map(map);
                    valid.forEach(f => next.set(f.name, f));
                    return next;
                });
                this.state.form.update(f => ({
                    ...f,
                    references: { ...f.references, sourceDocs: [...f.references.sourceDocs, ...valid.map(f => f.name)] }
                }));
            }
            input.value = '';
        }
    }

    /**
     * Handle target file selection from the file picker.
     * Validates files, stores File objects in pendingTargetFiles, and updates form state.
     * @param event — the input change event
     */
    onTargetFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        if (input.files) {
            const valid = Array.from(input.files).filter(f => this.isRefFileValid(f));
            if (valid.length > 0) {
                // B12: Store actual File objects for later backend upload
                this.pendingTargetFiles.update(map => {
                    const next = new Map(map);
                    valid.forEach(f => next.set(f.name, f));
                    return next;
                });
                this.state.form.update(f => ({
                    ...f,
                    references: { ...f.references, targetDocs: [...f.references.targetDocs, ...valid.map(f => f.name)] }
                }));
            }
            input.value = '';
        }
    }

    // ============================================================
    // Drag & Drop Handlers
    // ============================================================

    /** Prevent default drag behavior to allow drop */
    onDragOver(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
    }

    /** Activate the source upload zone visual highlight on drag enter */
    onSourceDragEnter(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.sourceDragActive.set(true);
    }

    /** Deactivate the source upload zone highlight on drag leave (ignores child transitions) */
    onSourceDragLeave(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        // Only deactivate if leaving the dropzone itself (not entering a child)
        const related = event.relatedTarget as HTMLElement | null;
        const target = event.currentTarget as HTMLElement;
        if (!related || !target.contains(related)) {
            this.sourceDragActive.set(false);
        }
    }

    /** Handle file drop on the source upload zone — validates and stores files */
    onSourceDrop(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.sourceDragActive.set(false);
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
            const valid = Array.from(files).filter(f => this.isRefFileValid(f));
            if (valid.length > 0) {
                this.pendingSourceFiles.update(map => {
                    const next = new Map(map);
                    valid.forEach(f => next.set(f.name, f));
                    return next;
                });
                this.state.form.update(f => ({
                    ...f,
                    references: { ...f.references, sourceDocs: [...f.references.sourceDocs, ...valid.map(f => f.name)] }
                }));
            }
        }
    }

    /** Activate the target upload zone visual highlight on drag enter */
    onTargetDragEnter(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.targetDragActive.set(true);
    }

    /** Deactivate the target upload zone highlight on drag leave (ignores child transitions) */
    onTargetDragLeave(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        const related = event.relatedTarget as HTMLElement | null;
        const target = event.currentTarget as HTMLElement;
        if (!related || !target.contains(related)) {
            this.targetDragActive.set(false);
        }
    }

    /** Handle file drop on the target upload zone — validates and stores files */
    onTargetDrop(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.targetDragActive.set(false);
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
            const valid = Array.from(files).filter(f => this.isRefFileValid(f));
            if (valid.length > 0) {
                this.pendingTargetFiles.update(map => {
                    const next = new Map(map);
                    valid.forEach(f => next.set(f.name, f));
                    return next;
                });
                this.state.form.update(f => ({
                    ...f,
                    references: { ...f.references, targetDocs: [...f.references.targetDocs, ...valid.map(f => f.name)] }
                }));
            }
        }
    }
}
