/**
 * StepIdentityComponent — Step 1: Playbook Identity in the playbook wizard.
 *
 * Collects the foundational identity fields for a playbook: name, headline,
 * manifesto (brand narrative), content type, target audience, surface,
 * playbook language, and translation approach mode.
 *
 * Features three custom searchable dropdowns (content type, language,
 * translation mode) and supports creating custom content types that are
 * persisted to the workspace via ContentTypeService.
 *
 * Emits output events when the user changes content type or translation mode
 * so the parent PlaybookFormComponent can trigger LLM approach recommendations.
 */

import { Component, ChangeDetectionStrategy, inject, signal, computed, viewChild, ElementRef, output, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ClickOutsideDirective } from '../../../../shared/directives/click-outside.directive';
import { PlaybookFormStateService } from '../../playbook-form-state.service';
import { PlaybookFormValidationService } from '../../playbook-form-validation.service';
import { PlaybookPersistenceService } from '../../playbook-persistence.service';
import { ContentTypeService } from '../../content-type.service';
import { ApiService } from '../../../../core/services/api.service';
import { TranslationIntent, PLAYBOOK_CONTENT_TYPES, PLAYBOOK_LANGUAGES } from '../../playbook.models';

@Component({
    selector: 'app-step-identity',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule, ClickOutsideDirective],
    templateUrl: './step-identity.component.html',
    styleUrl: './step-identity.component.css',
})
export class StepIdentityComponent implements OnDestroy {
    /** Central form state — provides all playbook fields as signals */
    readonly state = inject(PlaybookFormStateService);

    /** Validation service — provides inline error messages for required identity fields */
    readonly validation = inject(PlaybookFormValidationService);

    /** Persistence service — provides editingPlaybookKey for the preview endpoint */
    private readonly persistence = inject(PlaybookPersistenceService);

    /** Content type service — persists custom content types to the workspace backend */
    private readonly contentTypeService = inject(ContentTypeService);

    /** API service — used for dimension preview calls */
    private readonly api = inject(ApiService);

    /** Timer handle for debouncing dimension preview API calls */
    private dimPreviewTimer: ReturnType<typeof setTimeout> | null = null;

    /** Sequence counter to discard stale dimension preview responses */
    private dimPreviewSeqId = 0;

    /** Whether the dimension preview panel has any data to show */
    readonly hasDimensionPreview = computed(() => {
        const p = this.state.dimensionPreview();
        return p !== null && (p.added.length > 0 || p.removed.length > 0);
    });

    /** Open the document import modal (autogen upload wizard) */
    openImportModal(): void {
        this.state.showImportModal.set(true);
    }

    // ============================================================
    // Output Events
    // ============================================================

    /** Emitted when user selects a content type — triggers approach recommendation in parent */
    readonly contentTypeChanged = output<string>();
    /** Emitted when user manually selects a translation mode — signals user override in parent */
    readonly translationModeChanged = output<string>();

    // ============================================================
    // UI Micro-State Signals (local to this component)
    // ============================================================

    /** ViewChild ref to the content type search input for programmatic focus (S11/B14/M9) */
    readonly contentTypeSearchInput = viewChild<ElementRef<HTMLInputElement>>('contentTypeSearchInput');
    /** ViewChild ref to the language search input for programmatic focus */
    readonly languageSearchInput = viewChild<ElementRef<HTMLInputElement>>('languageSearchInput');

    /** Whether the content type dropdown is currently open */
    readonly contentTypeDropdownOpen = signal(false);
    /** Current search query in the content type dropdown filter */
    readonly contentTypeSearch = signal('');
    /** Whether the translation mode dropdown is currently open */
    readonly translationModeDropdownOpen = signal(false);
    /** Whether the language dropdown is currently open */
    readonly languageDropdownOpen = signal(false);
    /** Current search query in the language dropdown filter */
    readonly languageSearch = signal('');

    // ============================================================
    // Computed Properties — Content Type Dropdown
    // ============================================================

    /** Standard content types filtered by the current search query (excludes 'custom') */
    readonly filteredStandardTypes = computed(() => {
        const search = this.contentTypeSearch().toLowerCase().trim();
        const types = PLAYBOOK_CONTENT_TYPES.filter(ct => ct.value !== 'custom');
        if (!search) return types;
        return types.filter(ct => ct.label.toLowerCase().includes(search));
    });

    /** Workspace custom content types filtered by search, including any unsaved current type */
    readonly filteredCustomTypes = computed(() => {
        const search = this.contentTypeSearch().toLowerCase().trim();
        const customs = this.state.workspaceCustomTypes();
        const currentType = this.state.form().content.type;
        const knownValues = new Set([
            ...PLAYBOOK_CONTENT_TYPES.map(ct => ct.value as string),
            ...customs.map(ct => ct.value.toLowerCase()),
        ]);
        const unsaved = currentType && !knownValues.has(currentType.toLowerCase())
            ? [{ value: currentType, label: currentType }]
            : [];
        const allCustom = [...customs, ...unsaved];
        if (!search) return allCustom;
        return allCustom.filter(ct => ct.label.toLowerCase().includes(search));
    });

    /** Combined list of standard + custom content types for the dropdown */
    readonly filteredContentTypes = computed(() => [
        ...this.filteredStandardTypes(),
        ...this.filteredCustomTypes(),
    ]);

    /** True if the current search text exactly matches an existing content type label */
    readonly contentTypeSearchMatchesExisting = computed(() => {
        const search = this.contentTypeSearch().toLowerCase().trim();
        if (!search) return true;
        return this.filteredContentTypes().some(ct => ct.label.toLowerCase() === search);
    });

    /** Available languages filtered by the language search query (name or code) */
    readonly filteredLanguages = computed(() => {
        const q = this.languageSearch().toLowerCase().trim();
        if (!q) return [...PLAYBOOK_LANGUAGES];
        return PLAYBOOK_LANGUAGES.filter(l =>
            l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q)
        );
    });

    // ============================================================
    // Immutable Field Update Helpers
    // ============================================================

    /**
     * Update a top-level text field on the playbook form.
     * @param field — the field key ('name', 'headline', or 'manifesto')
     * @param value — the new string value
     */
    updateField(field: 'name' | 'headline' | 'manifesto', value: string): void {
        this.state.form.update(f => ({ ...f, [field]: value }));
    }

    /**
     * Update a nested content field on the playbook form.
     * @param field — the content sub-field key ('surface' or 'audience')
     * @param value — the new string value
     */
    updateContentField(field: 'surface' | 'audience', value: string): void {
        this.state.form.update(f => ({
            ...f,
            content: { ...f.content, [field]: value }
        }));
        // Trigger dimension preview when surface or audience changes (edit mode only)
        this.scheduleDimensionPreview();
    }

    // ============================================================
    // Dimension Preview (edit mode only)
    // ============================================================

    /**
     * Schedule a debounced dimension preview API call.
     * Only fires in edit mode — new playbooks have no existing dimensions to compare against.
     */
    private scheduleDimensionPreview(): void {
        if (!this.state.isEditing() || !this.persistence.editingPlaybookKey) return;

        if (this.dimPreviewTimer) {
            clearTimeout(this.dimPreviewTimer);
        }
        this.state.dimensionPreviewLoading.set(true);
        this.dimPreviewTimer = setTimeout(() => this.fetchDimensionPreview(), 500);
    }

    /**
     * Fetch the dimension delta from the backend.
     * Uses a sequence counter to discard stale responses from overlapping requests.
     */
    private async fetchDimensionPreview(): Promise<void> {
        const playbookKey = this.persistence.editingPlaybookKey;
        if (!playbookKey) return;

        const mySeq = ++this.dimPreviewSeqId;
        this.state.dimensionPreviewLoading.set(true);

        try {
            const form = this.state.form();
            const result = await firstValueFrom(
                this.api.post<{
                    added: { key: string; label: string }[];
                    removed: { key: string; label: string }[];
                    unchanged: { key: string; label: string }[];
                }>(`/playbooks/${playbookKey}/dimension-preview`, {
                    contentType: form.content.type,
                    surface: form.content.surface,
                    audience: form.content.audience,
                    intentMode: form.translationIntent.mode,
                })
            );

            // Discard stale response
            if (mySeq !== this.dimPreviewSeqId) return;
            this.state.dimensionPreview.set(result);
        } catch {
            if (mySeq !== this.dimPreviewSeqId) return;
            this.state.dimensionPreview.set(null);
        } finally {
            if (mySeq === this.dimPreviewSeqId) {
                this.state.dimensionPreviewLoading.set(false);
            }
        }
    }

    ngOnDestroy(): void {
        if (this.dimPreviewTimer) {
            clearTimeout(this.dimPreviewTimer);
            this.dimPreviewTimer = null;
        }
    }

    /**
     * Select a content type from the dropdown, update form, and emit change event.
     * Resets custom content type and closes the dropdown.
     * @param type — the selected content type value (e.g. 'marketing', 'legal')
     */
    selectContentType(type: string): void {
        this.state.form.update(f => ({
            ...f,
            content: { ...f.content, type }
        }));
        this.state.customContentType.set('');
        this.contentTypeSearch.set('');
        this.contentTypeDropdownOpen.set(false);
        this.contentTypeChanged.emit(type);
        this.scheduleDimensionPreview();
    }

    /**
     * Handle Enter key in the content type search: select the single match
     * or create a custom type if the search text is new.
     * @param event — the keyboard event (preventDefault stops form submission)
     */
    confirmContentTypeSearch(event: Event): void {
        event.preventDefault();
        const search = this.contentTypeSearch().trim();
        if (!search) return;

        const filtered = this.filteredContentTypes();
        if (filtered.length === 1) {
            this.selectContentType(filtered[0].value);
        } else if (!this.contentTypeSearchMatchesExisting()) {
            this.createCustomContentType();
        }
    }

    /**
     * Create a new custom content type from the search text.
     * Validates length (max 100 chars) and allowed characters, then
     * persists to the backend via ContentTypeService (fire-and-forget).
     */
    createCustomContentType(): void {
        const val = this.contentTypeSearch().trim();
        if (!val) return;

        // Security: validate custom content type input
        if (val.length > 100) return;
        if (!/^[\w\s\-&\/().,:]+$/i.test(val)) return;

        this.state.form.update(f => ({
            ...f,
            content: { ...f.content, type: val }
        }));
        this.contentTypeSearch.set('');
        this.contentTypeDropdownOpen.set(false);
        this.contentTypeChanged.emit(val);
        this.scheduleDimensionPreview();

        // Persist to backend (fire-and-forget — form still works if this fails)
        this.contentTypeService.create(val);
    }

    /** Toggle the content type dropdown open/closed and auto-focus the search input */
    toggleContentTypeDropdown(): void {
        this.contentTypeDropdownOpen.update(v => !v);
        if (this.contentTypeDropdownOpen()) {
            this.contentTypeSearch.set('');
            setTimeout(() => {
                this.contentTypeSearchInput()?.nativeElement.focus();
            }, 50);
        }
    }

    /** Close the content type dropdown and clear the search query */
    closeContentTypeDropdown(): void {
        this.contentTypeSearch.set('');
        this.contentTypeDropdownOpen.set(false);
    }

    /** Toggle the translation mode dropdown open/closed */
    toggleTranslationModeDropdown(): void {
        this.translationModeDropdownOpen.update(v => !v);
    }

    /** Close the translation mode dropdown */
    closeTranslationModeDropdown(): void {
        this.translationModeDropdownOpen.set(false);
    }

    /**
     * Select a translation mode, update the form, close the dropdown, and emit event.
     * @param mode — the selected mode (e.g. 'native', 'faithful', 'balanced')
     */
    selectTranslationMode(mode: string): void {
        this.state.form.update(f => ({
            ...f,
            translationIntent: { ...f.translationIntent, mode: mode as TranslationIntent['mode'] }
        }));
        this.translationModeDropdownOpen.set(false);
        this.translationModeChanged.emit(mode);
        this.scheduleDimensionPreview();
    }

    /** Toggle the playbook language dropdown open/closed and auto-focus the search input */
    toggleLanguageDropdown(): void {
        this.languageDropdownOpen.update(v => !v);
        if (this.languageDropdownOpen()) {
            this.languageSearch.set('');
            setTimeout(() => {
                this.languageSearchInput()?.nativeElement.focus();
            }, 50);
        }
    }

    /** Close the language dropdown and clear the search query */
    closeLanguageDropdown(): void {
        this.languageSearch.set('');
        this.languageDropdownOpen.set(false);
    }

    /**
     * Select a playbook language, update the form, and close the dropdown.
     * @param langName — the language name (e.g. 'English', 'German')
     */
    selectPlaybookLanguage(langName: string): void {
        this.state.form.update(f => ({ ...f, language: langName }));
        this.languageDropdownOpen.set(false);
    }

}
