// ============================================================================
// RECORD DETAIL PANEL — Slide-over for viewing, editing, and creating records
// ============================================================================
// Right-side drawer with progressive disclosure sections. Replaces the modal
// for record create/edit. Follows the same pattern as record-history-panel.

import { Component, input, output, computed, signal, effect, inject, DestroyRef, OnDestroy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
    TranslationRecord, RecordSynonym, RecordScope, RecordOrigin,
    RecordMatchType, RecordGranularity, RecordEffectivenessDetail,
    RecordConflictWarning, RecordImpact,
    SUPPORTED_LANGUAGES, SCOPE_LABELS, MATCH_TYPE_LABELS, GRANULARITY_LABELS,
} from './record.models';
import { RecordService } from './record.service';
import { RecordApiService } from './record-api.service';
import { RecordEventService } from '../audit/record-event.service';
import { RecordEvent } from '../audit/audit.models';
import { PlaybookService } from '../playbooks/playbook.service';
import { detectGranularity } from './record-granularity.utils';
import { CustomCheckboxListComponent, CustomCheckboxListItem } from '../../shared/components/custom-checkbox-list/custom-checkbox-list.component';

interface FormData {
    sourceLang: string;
    targetLang: string;
    sourceText: string;
    targetText: string;
    reason: string;
    scope: RecordScope;
    playbookKeys: string[];
    singlePlaybookKey: string;
    matchType: RecordMatchType;
    isNegative: boolean;
    priority: number;
    semanticThreshold: number;
    synonyms: RecordSynonym[];
    contextConditions: Record<string, string>;
}

const EMPTY_FORM: FormData = {
    sourceLang: 'EN',
    targetLang: 'DE',
    sourceText: '',
    targetText: '',
    reason: '',
    scope: 'ALL',
    playbookKeys: [],
    singlePlaybookKey: '',
    matchType: 'EXACT',
    isNegative: false,
    priority: 0,
    semanticThreshold: 80,
    synonyms: [],
    contextConditions: {},
};

@Component({
    selector: 'app-record-detail-panel',
    standalone: true,
    imports: [CommonModule, FormsModule, CustomCheckboxListComponent],
    templateUrl: './record-detail-panel.component.html',
    styleUrl: './record-detail-panel.component.css',
})
export class RecordDetailPanelComponent implements OnDestroy {
    private destroyRef = inject(DestroyRef);

    // ── Inputs ──
    readonly record = input<TranslationRecord | null>(null);
    readonly isOpen = input<boolean>(false);
    readonly activeGranularityTab = input<RecordGranularity>('TERM');
    readonly activeLangPair = input<{ sourceLang: string; targetLang: string } | null>(null);

    // ── Outputs ──
    readonly close = output<void>();
    readonly save = output<{ record: Partial<TranslationRecord>; isNew: boolean; existingId?: string }>();
    readonly deleteRecord = output<string>();
    readonly openHistory = output<TranslationRecord>();

    // ── Injections ──
    private recordService = inject(RecordService);
    private recordApiService = inject(RecordApiService);
    private eventService = inject(RecordEventService);
    playbookService = inject(PlaybookService);

    // ── Constants ──
    languages = SUPPORTED_LANGUAGES;
    granularityLabels = GRANULARITY_LABELS;

    // ── State ──
    form = signal<FormData>({ ...EMPTY_FORM });
    expandedSections = signal<Set<string>>(new Set(['translation']));
    expandedSynonymIndex = signal<number | null>(null);
    showDeleteConfirm = signal(false);
    detectedGranularity = signal<RecordGranularity>('TERM');
    conflictRecord = signal<TranslationRecord | null>(null);
    /** Backend-detected conflict warnings for the current source text. */
    backendConflicts = signal<RecordConflictWarning[]>([]);
    newSynonymText = '';
    showSourceLangDropdown = signal(false);
    showTargetLangDropdown = signal(false);
    showPlaybookDropdown = signal(false);

    // ── Effectiveness State ──
    effectivenessData = signal<RecordEffectivenessDetail | null>(null);
    effectivenessLoading = signal(false);

    // ── Impact State ──
    impactData = signal<RecordImpact | null>(null);
    impactLoading = signal(false);

    // ── Computed ──
    isCreateMode = computed(() => this.record() === null);

    currentGranularity = computed(() => {
        if (this.isCreateMode()) return this.detectedGranularity();
        return this.record()?.granularity ?? 'PHRASE';
    });

    matchTypeHint = computed(() => {
        const type = this.form().matchType;
        if (type === 'EXACT') return 'Exact text';
        if (type === 'SEMANTIC') return 'Similar text';
        if (type === 'ADAPTIVE') return 'Context-dependent';
        return '';
    });

    scopeHint = computed(() => {
        const scope = this.form().scope;
        if (scope === 'ALL') return 'Everywhere';
        if (scope === 'THIS') return '1 playbook';
        const count = this.form().playbookKeys.length;
        return count > 0 ? `${count} playbooks` : 'Choose...';
    });

    playbookCheckboxItems = computed<CustomCheckboxListItem[]>(() => {
        return this.playbookService.playbooks().map(playbook => ({
            value: playbook.playbookKey,
            label: playbook.name,
        }));
    });

    detectionLabel = computed(() => {
        const labels: Record<string, string> = {
            TERM: 'a term (single word / glossary entry)',
            PHRASE: 'a phrase (multi-word expression)',
            SENTENCE: 'a sentence (full sentence)',
        };
        return labels[this.currentGranularity()] || 'unknown';
    });

    createTitle = computed(() => {
        const labels: Record<string, string> = {
            TERM: 'New Term', PHRASE: 'New Phrase',
            SENTENCE: 'New Sentence',
        };
        return labels[this.currentGranularity()] || 'New Record';
    });

    showSynonymsSection = computed(() => {
        const g = this.currentGranularity();
        return g === 'TERM' || g === 'PHRASE';
    });

    /** Events loaded directly from backend for the current record. */
    private recordEvents = signal<RecordEvent[]>([]);

    recentEvents = computed(() => {
        return this.recordEvents()
            .sort((a: RecordEvent, b: RecordEvent) =>
                new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
            .slice(0, 5);
    });

    // ── Init Effect ──
    constructor() {
        effect(() => {
            const rec = this.record();
            const open = this.isOpen();
            if (!open) return;

            this.showDeleteConfirm.set(false);
            this.conflictRecord.set(null);
            this.expandedSynonymIndex.set(null);
            this.newSynonymText = '';
            this.showSourceLangDropdown.set(false);
            this.showTargetLangDropdown.set(false);
            this.showPlaybookDropdown.set(false);
            this.effectivenessData.set(null);
            this.effectivenessLoading.set(false);
            this.impactData.set(null);
            this.impactLoading.set(false);

            if (rec) {
                // Edit mode: populate from record
                this.form.set({
                    sourceLang: rec.sourceLang,
                    targetLang: rec.targetLang,
                    sourceText: rec.sourceText,
                    targetText: rec.targetText,
                    reason: rec.reason || '',
                    scope: rec.scope,
                    playbookKeys: [...rec.playbookKeys],
                    singlePlaybookKey: rec.playbookKeys.length === 1 ? rec.playbookKeys[0] : '',
                    matchType: rec.matchType,
                    isNegative: rec.isNegative,
                    priority: rec.priority,
                    semanticThreshold: rec.semanticThreshold,
                    synonyms: rec.synonyms ? rec.synonyms.map(s => ({ ...s })) : [],
                    contextConditions: rec.contextConditions ? { ...rec.contextConditions } : {},
                });
                this.detectedGranularity.set(rec.granularity);
                this.expandedSections.set(new Set(['translation']));
                // Fetch effectiveness + impact + events for existing records
                this.loadEffectiveness(rec.id);
                this.loadImpact(rec.id);
                // Guard against race condition: only set events if record hasn't changed
                const requestedId = rec.id;
                this.eventService.loadEventsForRecord(rec.id).then(events => {
                    if (this.record()?.id === requestedId) {
                        this.recordEvents.set(events);
                    }
                });
            } else {
                // Create mode: reset with pre-fills
                const pair = this.activeLangPair();
                this.form.set({
                    ...EMPTY_FORM,
                    sourceLang: pair?.sourceLang || 'EN',
                    targetLang: pair?.targetLang || 'DE',
                });
                this.detectedGranularity.set(this.activeGranularityTab());
                this.expandedSections.set(new Set(['translation', 'synonyms']));
            }
        }, { allowSignalWrites: true });
    }

    // ── Field Updates ──
    updateField(field: keyof FormData, value: unknown): void {
        // R12-C08: When switching away from ADAPTIVE with non-empty contextConditions,
        // warn the user that their conditions will be discarded on save.
        // We use a simple browser confirm() — no separate modal needed for this edge case.
        if (field === 'matchType' && value !== 'ADAPTIVE') {
            const conditions = this.form().contextConditions;
            if (conditions && Object.keys(conditions).length > 0) {
                const confirmed = confirm(
                    'Switching away from Adaptive matching will discard your context conditions. Continue?',
                );
                if (!confirmed) return; // keep ADAPTIVE
            }
        }

        this.form.update(f => {
            const updated = { ...f, [field]: value };

            // R13-U01: When scope switches to THIS and singlePlaybookKey is empty,
            // auto-populate from playbookKeys[0]. Without this, the save validator
            // sees scope=THIS + empty singlePlaybookKey and silently falls back to ALL.
            if (field === 'scope' && value === 'THIS' && !updated.singlePlaybookKey) {
                updated.singlePlaybookKey = updated.playbookKeys?.[0] ?? '';
            }

            return updated;
        });
        if (field === 'sourceText' || field === 'sourceLang' || field === 'targetLang') {
            this.checkConflict();
        }
    }

    onSourceTextChange(value: string): void {
        this.form.update(f => ({ ...f, sourceText: value }));
        if (this.isCreateMode()) {
            this.detectedGranularity.set(detectGranularity(value));
        }
        this.checkConflict();
    }

    // ── Section Toggle ──
    toggleSection(name: string): void {
        this.expandedSections.update(set => {
            const next = new Set(set);
            if (next.has(name)) next.delete(name);
            else next.add(name);
            return next;
        });
    }

    isSectionOpen(name: string): boolean {
        return this.expandedSections().has(name);
    }

    langLabel(code: string): string {
        return this.languages.find(lang => lang.code === code)?.label ?? code;
    }

    toggleSourceLangDropdown(event?: Event): void {
        event?.preventDefault();
        event?.stopPropagation();
        this.showSourceLangDropdown.update(open => !open);
        this.showTargetLangDropdown.set(false);
        this.showPlaybookDropdown.set(false);
    }

    toggleTargetLangDropdown(event?: Event): void {
        event?.preventDefault();
        event?.stopPropagation();
        this.showTargetLangDropdown.update(open => !open);
        this.showSourceLangDropdown.set(false);
        this.showPlaybookDropdown.set(false);
    }

    selectSourceLang(code: string): void {
        this.updateField('sourceLang', code);
        this.showSourceLangDropdown.set(false);
    }

    selectTargetLang(code: string): void {
        this.updateField('targetLang', code);
        this.showTargetLangDropdown.set(false);
    }

    selectedSinglePlaybookLabel(): string {
        const key = this.form().singlePlaybookKey;
        if (!key) return 'Select playbook...';
        return this.playbookService.playbooks().find(pb => pb.playbookKey === key)?.name ?? 'Select playbook...';
    }

    togglePlaybookDropdown(event?: Event): void {
        event?.preventDefault();
        event?.stopPropagation();
        this.showPlaybookDropdown.update(open => !open);
        this.showSourceLangDropdown.set(false);
        this.showTargetLangDropdown.set(false);
    }

    selectSinglePlaybook(playbookKey: string): void {
        this.updateField('singlePlaybookKey', playbookKey);
        this.showPlaybookDropdown.set(false);
    }

    // ── Synonyms ──
    addSynonym(): void {
        const text = this.newSynonymText.trim();
        if (!text) return;
        const current = this.form().synonyms;
        if (current.some(s => s.text.toLowerCase() === text.toLowerCase())) return;
        this.form.update(f => ({
            ...f,
            synonyms: [...f.synonyms, { text, context: '' }],
        }));
        this.newSynonymText = '';
    }

    removeSynonym(index: number): void {
        this.form.update(f => ({
            ...f,
            synonyms: f.synonyms.filter((_, i) => i !== index),
        }));
        // R11-02: Adjust expandedSynonymIndex after removal.
        // Previous code only nulled when index matched exactly — if a synonym BEFORE the
        // expanded one was removed, the expanded index pointed to the wrong element.
        // e.g. synonyms [A,B,C], B expanded (index=1), remove A → synonyms [B,C]
        // expandedSynonymIndex was still 1, now pointing at C instead of B.
        this.expandedSynonymIndex.update(i => {
            if (i === null) return null;
            if (i === index) return null;   // removed the expanded synonym → collapse
            if (i > index) return i - 1;   // removed a synonym before it → shift down
            return i;                       // removed a synonym after it → no change
        });
    }

    toggleSynonymExpanded(index: number): void {
        this.expandedSynonymIndex.update(i => i === index ? null : index);
    }

    updateSynonymContext(index: number, context: string): void {
        this.form.update(f => ({
            ...f,
            synonyms: f.synonyms.map((s, i) => i === index ? { ...s, context } : s),
        }));
    }

    updateContextCondition(key: string, value: string): void {
        this.form.update(f => {
            const conditions = { ...f.contextConditions };
            if (value.trim()) {
                conditions[key] = value.trim();
            } else {
                delete conditions[key];
            }
            return { ...f, contextConditions: conditions };
        });
    }

    togglePlaybookSelection(playbookKey: string): void {
        this.form.update(f => {
            const keys = f.playbookKeys.includes(playbookKey)
                ? f.playbookKeys.filter(k => k !== playbookKey)
                : [...f.playbookKeys, playbookKey];
            return { ...f, playbookKeys: keys };
        });
    }

    // ── Conflict Detection ──
    /** Debounce timer for backend conflict checks. */
    private conflictCheckTimer: ReturnType<typeof setTimeout> | null = null;

    private checkConflict(): void {
        // R12-C06: Run conflict detection in BOTH create AND edit mode.
        // Previously bailed early on edit mode — a user renaming sourceText to an
        // existing value got no warning and silently created a duplicate.
        // In edit mode we exclude the record being edited (existingId) from results.
        const f = this.form();
        if (!f.sourceText.trim()) {
            this.conflictRecord.set(null);
            this.backendConflicts.set([]);
            return;
        }

        // Client-side conflict detection (immediate)
        // In edit mode, exclude the current record so it doesn't conflict with itself
        const editingId = this.isCreateMode() ? undefined : this.record()?.id;
        const existing = this.recordService.findBySourceAndPair(f.sourceText, f.sourceLang, f.targetLang);
        this.conflictRecord.set(existing && existing.id !== editingId ? existing : null);

        // Backend conflict detection (debounced to avoid excessive API calls)
        if (this.conflictCheckTimer) clearTimeout(this.conflictCheckTimer);
        this.conflictCheckTimer = setTimeout(() => {
            this.fetchBackendConflicts(f.sourceText, f.sourceLang, f.targetLang, editingId);
        }, 500);
    }

    /**
     * Fetches conflict warnings from the backend for the given source text and
     * language pair. Updates the backendConflicts signal with the results.
     *
     * R12-C07: Uses RecordApiService (HttpClient) instead of raw fetch().
     * Raw fetch() bypassed Angular's XSRF interceptor, causing silent 403s on
     * CSRF-protected deployments. RecordApiService carries the correct auth cookies
     * AND the X-XSRF-TOKEN header via the app's HttpInterceptor chain.
     *
     * R12-C06: In edit mode, passes excludeId so the edited record isn't reported
     * as conflicting with itself.
     */
    private fetchBackendConflicts(sourceText: string, sourceLang: string, targetLang: string, excludeId?: string): void {
        this.recordApiService.getConflictsForText(sourceText, sourceLang, targetLang, excludeId)
            .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
                next: (res) => {
                    const conflicts: RecordConflictWarning[] = res.data ?? res.conflicts ?? [];
                    this.backendConflicts.set(conflicts);
                },
                error: () => {
                    // Silently ignore — client-side detection is the primary mechanism
                    this.backendConflicts.set([]);
                },
            });
    }

    // ── Validation ──
    isFormValid(): boolean {
        const f = this.form();
        const hasLangs = !!(f.sourceLang && f.targetLang);
        const hasTexts = !!(f.sourceText.trim() && f.targetText.trim());
        const hasPlaybooks = f.scope === 'ALL' ||
            (f.scope === 'THIS' && !!f.singlePlaybookKey) ||
            (f.scope === 'SELECTED' && f.playbookKeys.length > 0);
        return hasLangs && hasTexts && hasPlaybooks;
    }

    isSingleWord(): boolean {
        const text = this.form().sourceText.trim();
        if (!text) return true;
        return text.split(/\s+/).filter(w => w.length > 0).length <= 1;
    }

    // ── Save / Delete ──
    onSave(): void {
        if (!this.isFormValid()) return;
        const f = this.form();
        const reason = this.isSingleWord() ? undefined : (f.reason.trim() || undefined);

        let playbookKeys: string[] = [];
        if (f.scope === 'THIS' && f.singlePlaybookKey) playbookKeys = [f.singlePlaybookKey];
        else if (f.scope === 'SELECTED') playbookKeys = [...f.playbookKeys];

        const data: Partial<TranslationRecord> = {
            sourceLang: f.sourceLang,
            targetLang: f.targetLang,
            sourceText: f.sourceText.trim(),
            targetText: f.targetText.trim(),
            reason,
            scope: f.scope,
            playbookKeys,
            matchType: f.matchType,
            isNegative: f.isNegative,
            priority: f.priority,
            semanticThreshold: f.semanticThreshold,
            synonyms: f.synonyms,
            contextConditions: f.matchType === 'ADAPTIVE' ? f.contextConditions : {},
        };

        this.save.emit({
            record: data,
            isNew: this.isCreateMode(),
            existingId: this.record()?.id,
        });
    }

    onReplace(): void {
        if (!this.isFormValid() || !this.conflictRecord()) return;
        const f = this.form();
        const reason = this.isSingleWord() ? undefined : (f.reason.trim() || undefined);

        let playbookKeys: string[] = [];
        if (f.scope === 'THIS' && f.singlePlaybookKey) playbookKeys = [f.singlePlaybookKey];
        else if (f.scope === 'SELECTED') playbookKeys = [...f.playbookKeys];

        // R11-01: Emit the same full field set as onSave() — previously dropped matchType,
        // isNegative, priority, semanticThreshold, synonyms, contextConditions.
        // Replace is semantically "save my new record into the conflict target's slot" —
        // all user-configured fields must survive, not just targetText + scope.
        const data: Partial<TranslationRecord> = {
            targetText: f.targetText.trim(),
            reason,
            scope: f.scope,
            playbookKeys,
            matchType: f.matchType,
            isNegative: f.isNegative,
            priority: f.priority,
            semanticThreshold: f.semanticThreshold,
            synonyms: f.synonyms,
            contextConditions: f.matchType === 'ADAPTIVE' ? f.contextConditions : {},
        };

        this.save.emit({
            record: data,
            isNew: false,
            existingId: this.conflictRecord()!.id,
        });
    }

    onDelete(): void {
        const rec = this.record();
        if (rec) this.deleteRecord.emit(rec.id);
    }

    // ── Helpers ──
    truncate(text: string, max: number): string {
        return text.length > max ? text.substring(0, max - 3) + '...' : text;
    }

    eventLabel(type: string): string {
        const labels: Record<string, string> = {
            CREATED: 'Created', UPDATED: 'Updated',
            SCOPE_CHANGED: 'Scope Changed', DISABLED: 'Disabled',
        };
        return labels[type] || type;
    }

    formatRelativeTime(isoString: string): string {
        const date = new Date(isoString);
        const now = new Date();
        const diffMs = now.getTime() - date.getTime();
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMins / 60);
        const diffDays = Math.floor(diffHours / 24);

        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins}m ago`;
        if (diffHours < 24) return `${diffHours}h ago`;
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays}d ago`;
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }

    // ── Effectiveness ──

    /** Load effectiveness data for a record from the API. */
    private loadEffectiveness(recordId: string): void {
        this.effectivenessLoading.set(true);
        this.recordApiService.getRecordEffectiveness(recordId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (res) => {
                this.effectivenessData.set(res.data);
                this.effectivenessLoading.set(false);
            },
            error: () => {
                this.effectivenessLoading.set(false);
            },
        });
    }

    /** Load impact data for a record. */
    private loadImpact(recordId: string): void {
        this.impactLoading.set(true);
        this.impactData.set(null);
        this.recordApiService.getRecordImpact(recordId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (impact) => {
                this.impactData.set(impact);
                this.impactLoading.set(false);
            },
            error: () => {
                this.impactLoading.set(false);
            },
        });
    }

    /** Returns a color class for a score value. */
    scoreColorClass(score: number): string {
        if (score >= 80) return 'score-green';
        if (score >= 50) return 'score-yellow';
        return 'score-red';
    }

    /** Returns a label for an effectiveness value. */
    effectivenessLabel(value: string): string {
        const labels: Record<string, string> = {
            high: 'High', medium: 'Medium', low: 'Low',
        };
        return labels[value] || value;
    }

    ngOnDestroy(): void {
        if (this.conflictCheckTimer) {
            clearTimeout(this.conflictCheckTimer);
            this.conflictCheckTimer = null;
        }
    }
}
