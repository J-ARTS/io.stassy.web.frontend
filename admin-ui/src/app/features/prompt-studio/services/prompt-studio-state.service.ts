// ============================================================================
// PROMPT STUDIO STATE SERVICE — Global state management (Signals)
// ============================================================================
// Root-provided service holding all prompt templates, labels, providers,
// and pipelines as signals. Computed signals group templates into pairs.

import { Injectable, inject, signal, computed } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PromptStudioApiService } from './prompt-studio-api.service';
import { VariableDetectionService } from './variable-detection.service';
import type {
    PromptTemplateView,
    PromptLabelView,
    PromptPair,
    LlmProviderView,
    PipelineDefinition,
} from '../prompt-studio.models';

@Injectable({ providedIn: 'root' })
export class PromptStudioStateService {
    private api = inject(PromptStudioApiService);
    private varService = inject(VariableDetectionService);

    // ── State Signals ────────────────────────────────────────────────────

    readonly templates = signal<PromptTemplateView[]>([]);
    readonly labels = signal<PromptLabelView[]>([]);
    readonly providers = signal<LlmProviderView[]>([]);
    readonly pipelines = signal<PipelineDefinition[]>([]);
    readonly isLoading = signal(false);
    readonly error = signal<string | null>(null);

    // ── Computed: Group templates into pairs by slug ──────────────────────

    readonly promptPairs = computed<PromptPair[]>(() => {
        const templates = this.templates();
        const pairMap = new Map<string, { system: PromptTemplateView | null; user: PromptTemplateView | null }>();

        for (const t of templates) {
            if (!pairMap.has(t.slug)) {
                pairMap.set(t.slug, { system: null, user: null });
            }
            const pair = pairMap.get(t.slug)!;
            if (t.role === 'system') pair.system = t;
            if (t.role === 'user') pair.user = t;
        }

        const pairs: PromptPair[] = [];
        for (const [slug, { system, user }] of pairMap) {
            const primary = system || user;
            if (!primary) continue;

            const allVars = this.varService.extractVariablesFromMultiple(
                system?.templateText, user?.templateText,
            );

            pairs.push({
                slug,
                name: primary.name,
                description: primary.description,
                labels: primary.labels || [],
                system,
                user,
                allVariables: allVars,
                lastUpdated: this.maxDate(system?.updatedAt, user?.updatedAt),
            });
        }

        return pairs.sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated));
    });

    /** Count templates per label slug. */
    readonly labelCounts = computed(() => {
        const counts = new Map<string, number>();
        for (const t of this.templates()) {
            for (const l of t.labels || []) {
                counts.set(l.slug, (counts.get(l.slug) || 0) + 1);
            }
        }
        return counts;
    });

    /** Default provider (first one that is default). */
    readonly defaultProvider = computed(() => {
        return this.providers().find(p => p.isDefault) || this.providers()[0] || null;
    });

    // ── Actions ──────────────────────────────────────────────────────────

    /** Load all data (templates, labels, providers, pipelines). */
    async loadAll(): Promise<void> {
        this.isLoading.set(true);
        this.error.set(null);
        try {
            const [templates, labels, providers, pipelines] = await Promise.all([
                firstValueFrom(this.api.getTemplates()),
                firstValueFrom(this.api.getLabels()),
                firstValueFrom(this.api.getProviders()),
                firstValueFrom(this.api.getPipelines()),
            ]);

            this.templates.set(this.enrichTemplates(templates));
            this.labels.set(labels);
            this.providers.set(providers);
            this.pipelines.set(pipelines);
        } catch (err) {
            this.error.set(err instanceof Error ? err.message : 'Failed to load data');
            console.error('[PromptStudioState] loadAll failed:', err);
        } finally {
            this.isLoading.set(false);
        }
    }

    /** Refresh a single template after save/rollback. */
    async refreshTemplate(slug: string, role: string): Promise<void> {
        try {
            const updated = await firstValueFrom(this.api.getTemplate(slug, role));
            const enriched = this.enrichTemplate(updated);
            this.templates.update(list => {
                const idx = list.findIndex(t => t.slug === slug && t.role === role);
                if (idx >= 0) {
                    const copy = [...list];
                    copy[idx] = enriched;
                    return copy;
                }
                return [...list, enriched];
            });
        } catch (err) {
            console.error(`[PromptStudioState] refreshTemplate ${slug}/${role} failed:`, err);
        }
    }

    /** Refresh providers list. */
    async refreshProviders(): Promise<void> {
        try {
            const providers = await firstValueFrom(this.api.getProviders());
            this.providers.set(providers);
        } catch (err) {
            console.error('[PromptStudioState] refreshProviders failed:', err);
        }
    }

    // ── Helpers ──────────────────────────────────────────────────────────

    private enrichTemplates(templates: PromptTemplateView[]): PromptTemplateView[] {
        return templates.map(t => this.enrichTemplate(t));
    }

    private enrichTemplate(t: PromptTemplateView): PromptTemplateView {
        return {
            ...t,
            variables: this.varService.extractVariables(t.templateText),
            charCount: t.templateText.length,
            estimatedTokens: this.varService.estimateTokens(t.templateText),
        };
    }

    private maxDate(a?: string, b?: string): string {
        if (!a) return b || '';
        if (!b) return a;
        return a > b ? a : b;
    }
}
