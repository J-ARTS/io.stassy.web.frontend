// ============================================================================
// RECORD CONTEXT PANEL — Read-only detail panel for concept variants
// ============================================================================
// Shows context, synonyms, usage, scope, and pivot chains for a selected
// translation record. Part of the concept-grouped Records view layout.

import { Component, input, output, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslationRecord, PivotChain, SCOPE_LABELS, GRANULARITY_LABELS } from './record.models';

@Component({
    selector: 'app-record-context-panel',
    standalone: true,
    imports: [CommonModule],
    templateUrl: './record-context-panel.component.html',
    styleUrl: './record-context-panel.component.css',
})
export class RecordContextPanelComponent {
    record = input.required<TranslationRecord>();
    pivotChains = input<PivotChain[]>([]);
    pivotLoadFailed = input(false);
    isOpen = input(false);

    close = output<void>();
    openEditDrawer = output<TranslationRecord>();

    scopeLabels = SCOPE_LABELS;
    granularityLabels = GRANULARITY_LABELS;

    directPairs = computed(() => this.pivotChains().filter(p => p.isDirect));
    pivotPairs = computed(() => this.pivotChains().filter(p => !p.isDirect));

    relativeTime = computed(() => {
        const r = this.record();
        if (!r.lastUsedAt) return 'Never used';
        const diff = Date.now() - new Date(r.lastUsedAt).getTime();
        const days = Math.floor(diff / 86400000);
        if (days === 0) return 'Today';
        if (days === 1) return '1d ago';
        if (days < 30) return `${days}d ago`;
        const months = Math.floor(days / 30);
        return months === 1 ? '1mo ago' : `${months}mo ago`;
    });

    onEdit(): void {
        this.openEditDrawer.emit(this.record());
    }

    onClose(): void {
        this.close.emit();
    }
}
