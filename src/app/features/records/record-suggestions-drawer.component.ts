// ============================================================================
// RECORD SUGGESTIONS DRAWER — Standalone drawer for reviewing AI suggestions
// ============================================================================
// Displays pending record suggestions with accept/dismiss actions.
// Accepts workspace-scoped suggestions generated from translation patterns.

import { Component, inject, input, output, signal, effect, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RecordApiService } from './record-api.service';
import { ToastService } from '../../shared/toast/toast.service';
import { RecordSuggestion } from './record.models';

@Component({
    selector: 'app-record-suggestions-drawer',
    standalone: true,
    imports: [CommonModule],
    templateUrl: './record-suggestions-drawer.component.html',
    styleUrl: './record-suggestions-drawer.component.css',
})
export class RecordSuggestionsDrawerComponent {
    private destroyRef = inject(DestroyRef);
    private recordApiService = inject(RecordApiService);
    private toastService = inject(ToastService);

    /** Whether the drawer is visible — controlled by parent. */
    readonly visible = input.required<boolean>();

    /** Emitted when the drawer should close. */
    readonly close = output<void>();

    /** Emitted when a suggestion is accepted (parent should refresh records + count). */
    readonly accepted = output<RecordSuggestion>();

    /** Emitted when a suggestion is dismissed (parent can update badge count). */
    readonly dismissed = output<void>();

    /** Loaded suggestion list. */
    readonly suggestions = signal<RecordSuggestion[]>([]);

    /** Whether suggestions are being loaded. */
    readonly suggestionsLoading = signal(false);

    constructor() {
        // Auto-load suggestions when the drawer becomes visible.
        effect(() => {
            if (this.visible()) {
                this.loadSuggestions();
            }
        });
    }

    /** Load suggestion list from the backend. */
    loadSuggestions(): void {
        this.suggestionsLoading.set(true);
        this.recordApiService.getSuggestions(50).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (suggestions) => {
                this.suggestions.set(suggestions);
                this.suggestionsLoading.set(false);
            },
            error: () => this.suggestionsLoading.set(false),
        });
    }

    /** Accept a suggestion — create a record and mark as accepted. */
    acceptSuggestion(suggestion: RecordSuggestion): void {
        // R12-U05: Pass the suggestion's own metadata instead of hardcoded defaults.
        // relatedTerms = Jaccard cluster members = the core value of the suggestion system.
        const synonyms = suggestion.relatedTerms.length > 0
            ? suggestion.relatedTerms.map(t => ({ text: t, context: '' }))
            : (suggestion.synonyms ?? []).map(t => ({ text: t, context: '' }));

        this.recordApiService.acceptSuggestion(suggestion.id, {
            matchType: 'EXACT',
            scope: 'ALL',
            playbookKeys: suggestion.playbookKey ? [suggestion.playbookKey] : [],
            reason: suggestion.reason || '',
            contextConditions: {},
            priority: 0,
            synonyms,
            granularity: suggestion.granularity || undefined,
            sourceLang: suggestion.sourceLang || undefined,
            targetLang: suggestion.targetLang || undefined,
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: () => {
                this.suggestions.update(list => list.filter(s => s.id !== suggestion.id));
                this.accepted.emit(suggestion);
            },
            error: () => this.toastService.error('Failed to accept suggestion'),
        });
    }

    /** Dismiss a suggestion. */
    dismissSuggestion(suggestion: RecordSuggestion): void {
        this.recordApiService.dismissSuggestion(suggestion.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: () => {
                this.suggestions.update(list => list.filter(s => s.id !== suggestion.id));
                this.dismissed.emit();
            },
            error: () => this.toastService.error('Failed to dismiss suggestion'),
        });
    }

    /** Manually trigger suggestion generation. */
    generateSuggestions(): void {
        this.recordApiService.generateSuggestions().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: () => {
                this.loadSuggestions();
                this.toastService.success('Suggestions generated');
            },
            error: () => this.toastService.error('Failed to generate suggestions'),
        });
    }

    /** Helper for template: Object.entries() for iterating key-value pairs. */
    objectEntries(obj: Record<string, string> | null | undefined): [string, string][] {
        if (!obj) return [];
        return Object.entries(obj);
    }

    /** Template helper: truncate text with ellipsis. */
    truncateSnippet(text: string, max = 120): string {
        return text.length > max ? text.slice(0, max) + '...' : text;
    }
}
