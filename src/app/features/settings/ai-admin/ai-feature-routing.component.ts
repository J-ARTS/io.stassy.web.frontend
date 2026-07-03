// ============================================================================
// AI Feature Routing Component — Per-stage model routing with language/content overrides
// ============================================================================
// Shows all AI features grouped by category with provider/model dropdowns.
// Supports per-language-pair and per-content-type routing overrides.
// Example: stage_4_refinement + *->de → Claude Sonnet (best for German tone)
//          stage_4_refinement + *->ja → GPT-5.4 (best for Japanese cultural fit)
//          stage_3_base + *->* → Gemini Flash (cheap, gets refined anyway)

import {
    Component,
    ChangeDetectionStrategy,
    computed,
    inject,
    signal,
} from '@angular/core';
import { KeyValuePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AiAdminService } from './ai-admin.service.js';
import type { AiFeatureRouting, AiProviderView } from './ai-admin.models.js';

@Component({
    selector: 'app-ai-feature-routing',
    standalone: true,
    imports: [KeyValuePipe, FormsModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="ai-feature-routing">
      <div class="mb-6">
        <h3 class="text-lg font-semibold text-[#1A1512]">Feature Routing</h3>
        <p class="text-sm text-[#6B5E54] mt-1">
          Assign LLM providers per stage, language pair, and content type.
          More specific overrides take priority over defaults.
        </p>
      </div>

      <!-- Translation stages (special section with override support) -->
      <div class="mb-8">
        <div class="flex items-center justify-between mb-3">
          <h4 class="text-sm font-semibold uppercase tracking-wider text-[#B87333]">Translation Pipeline</h4>
          <button class="px-3 py-1.5 text-xs font-medium bg-[#B87333] text-white rounded-md hover:bg-[#A06328] transition-colors"
                  (click)="showOverrideForm.set(true)">
            + Add Override
          </button>
        </div>

        @for (feature of translationFeatures(); track featureKey(feature)) {
          <div class="flex items-center gap-3 py-2.5 px-4 bg-white border border-[#E8E0D8] rounded-lg mb-1.5"
               [class.border-l-4]="!isDefault(feature)"
               [class.border-l-[#B87333]]="!isDefault(feature)">

            <!-- Stage badge -->
            <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#F5F0EB] text-[#6B5E54] min-w-[70px] justify-center">
              {{ feature.stage }}
            </span>

            <!-- Language + Content pattern badges -->
            @if (!isDefault(feature)) {
              <span class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#B87333]/10 text-[#B87333]">
                {{ feature.languagePairPattern }}
              </span>
              @if (feature.contentTypePattern !== '*') {
                <span class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-700">
                  {{ feature.contentTypePattern }}
                </span>
              }
            } @else {
              <span class="text-xs text-[#9B8E82]">default</span>
            }

            <!-- Description (compact for overrides) -->
            <span class="flex-1 text-sm text-[#1A1512] truncate">{{ feature.description }}</span>

            <!-- Provider dropdown -->
            <select class="text-xs border border-[#E8E0D8] rounded px-2 py-1 min-w-[140px]"
                    [value]="feature.providerId"
                    (change)="updateFeature(feature, $any($event.target).value)">
              @for (p of llmProviders(); track p.id) {
                <option [value]="p.id">{{ p.name }}</option>
              }
            </select>

            <!-- Saving indicator -->
            @if (savingKey() === featureKey(feature)) {
              <span class="text-xs text-[#B87333] animate-pulse">Saving...</span>
            }
          </div>
        }
      </div>

      <!-- Override creation form -->
      @if (showOverrideForm()) {
        <div class="mb-8 p-4 bg-[#F5F0EB] border border-[#E8E0D8] rounded-lg">
          <h4 class="text-sm font-semibold text-[#1A1512] mb-3">New Routing Override</h4>
          <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div>
              <label class="text-xs text-[#6B5E54] block mb-1">Stage</label>
              <select class="w-full text-xs border border-[#E8E0D8] rounded px-2 py-1.5"
                      [(ngModel)]="newOverride.slug">
                @for (s of translationSlugs(); track s) {
                  <option [value]="s">{{ s }}</option>
                }
              </select>
            </div>
            <div>
              <label class="text-xs text-[#6B5E54] block mb-1">Target Language</label>
              <select class="w-full text-xs border border-[#E8E0D8] rounded px-2 py-1.5"
                      [(ngModel)]="newOverride.langPair">
                <option value="*->*">All (*->*)</option>
                <option value="*->de">*->DE</option>
                <option value="*->fr">*->FR</option>
                <option value="*->es">*->ES</option>
                <option value="*->it">*->IT</option>
                <option value="*->ja">*->JA</option>
                <option value="*->zh">*->ZH</option>
                <option value="*->ko">*->KO</option>
                <option value="*->pl">*->PL</option>
                <option value="*->ru">*->RU</option>
                <option value="*->ar">*->AR</option>
                <option value="*->pt">*->PT</option>
                <option value="*->nl">*->NL</option>
                <option value="*->th">*->TH</option>
                <option value="*->hi">*->HI</option>
                <option value="*->el">*->EL</option>
                <option value="*->tr">*->TR</option>
              </select>
            </div>
            <div>
              <label class="text-xs text-[#6B5E54] block mb-1">Content Type</label>
              <select class="w-full text-xs border border-[#E8E0D8] rounded px-2 py-1.5"
                      [(ngModel)]="newOverride.contentType">
                <option value="*">All</option>
                <option value="marketing">Marketing</option>
                <option value="technical">Technical</option>
                <option value="legal">Legal</option>
                <option value="medical">Medical</option>
                <option value="literary">Literary</option>
                <option value="creative">Creative</option>
              </select>
            </div>
            <div>
              <label class="text-xs text-[#6B5E54] block mb-1">Provider</label>
              <select class="w-full text-xs border border-[#E8E0D8] rounded px-2 py-1.5"
                      [(ngModel)]="newOverride.providerId">
                @for (p of llmProviders(); track p.id) {
                  <option [value]="p.id">{{ p.name }}</option>
                }
              </select>
            </div>
            <div class="flex items-end gap-2">
              <button class="px-3 py-1.5 text-xs font-medium bg-[#B87333] text-white rounded-md hover:bg-[#A06328]"
                      (click)="createOverride()">
                Create
              </button>
              <button class="px-3 py-1.5 text-xs font-medium text-[#6B5E54] border border-[#E8E0D8] rounded-md hover:bg-[#F5F0EB]"
                      (click)="showOverrideForm.set(false)">
                Cancel
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Other features (non-translation, simple list) -->
      @for (entry of otherFeatures() | keyvalue; track entry.key) {
        <div class="mb-8">
          <h4 class="text-sm font-semibold uppercase tracking-wider text-[#B87333] mb-3">{{ entry.key }}</h4>
          <div class="space-y-1.5">
            @for (feature of entry.value; track feature.slug) {
              <div class="flex items-center gap-4 py-2.5 px-4 bg-white border border-[#E8E0D8] rounded-lg">
                <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#F5F0EB] text-[#6B5E54] min-w-[70px] justify-center">{{ feature.stage }}</span>
                <span class="flex-1 text-sm text-[#1A1512]">{{ feature.description }}</span>
                <select class="text-xs border border-[#E8E0D8] rounded px-2 py-1 min-w-[140px]"
                        [value]="feature.providerId"
                        (change)="updateFeature(feature, $any($event.target).value)">
                  @for (p of llmProviders(); track p.id) {
                    <option [value]="p.id">{{ p.name }}</option>
                  }
                </select>
              </div>
            }
          </div>
        </div>
      }
    </div>
    `,
})
export class AiFeatureRoutingComponent {
    private service = inject(AiAdminService);

    // ── State ──────────────────────────────────────────────────────────────

    features = signal<AiFeatureRouting[]>([]);
    providers = signal<AiProviderView[]>([]);
    loading = signal(false);
    savingKey = signal<string | null>(null);
    showOverrideForm = signal(false);

    newOverride = {
        slug: 'stage_3_base',
        langPair: '*->*',
        contentType: '*',
        providerId: '',
    };

    // ── Computed ────────────────────────────────────────────────────────────

    /** Translation pipeline features (with override support). */
    translationFeatures = computed(() =>
        this.features()
            .filter(f => f.category === 'translation')
            .sort((a, b) => {
                // Sort by slug first, then defaults before overrides
                if (a.slug !== b.slug) return a.slug.localeCompare(b.slug);
                if (this.isDefault(a) && !this.isDefault(b)) return -1;
                if (!this.isDefault(a) && this.isDefault(b)) return 1;
                return a.languagePairPattern.localeCompare(b.languagePairPattern);
            }),
    );

    /** All non-translation features grouped by category. */
    otherFeatures = computed(() => {
        const groups = new Map<string, AiFeatureRouting[]>();
        for (const f of this.features()) {
            if (f.category === 'translation') continue;
            const list = groups.get(f.category) || [];
            list.push(f);
            groups.set(f.category, list);
        }
        return groups;
    });

    /** Unique translation stage slugs for the override form. */
    translationSlugs = computed(() => {
        const slugs = new Set<string>();
        for (const f of this.features()) {
            if (f.category === 'translation') slugs.add(f.slug);
        }
        return [...slugs].sort();
    });

    /** Only LLM providers for dropdowns. */
    llmProviders = computed(() => this.providers().filter(p => p.type === 'llm'));

    // ── Helpers ────────────────────────────────────────────────────────────

    isDefault(f: AiFeatureRouting): boolean {
        return (f.languagePairPattern ?? '*->*') === '*->*' && (f.contentTypePattern ?? '*') === '*';
    }

    featureKey(f: AiFeatureRouting): string {
        return `${f.slug}|${f.languagePairPattern ?? '*->*'}|${f.contentTypePattern ?? '*'}`;
    }

    // ── Lifecycle ──────────────────────────────────────────────────────────

    ngOnInit(): void {
        this.load();
    }

    // ── Data Loading ───────────────────────────────────────────────────────

    load(): void {
        this.loading.set(true);
        this.service.getFeatures().subscribe({
            next: (features) => this.features.set(features),
            error: () => this.loading.set(false),
        });
        this.service.getProviders().subscribe({
            next: (providers) => {
                this.providers.set(providers);
                this.loading.set(false);
                // Pre-select first LLM provider for override form
                const llm = providers.find(p => p.type === 'llm');
                if (llm) this.newOverride.providerId = llm.id;
            },
            error: () => this.loading.set(false),
        });
    }

    // ── Feature Update ─────────────────────────────────────────────────────

    updateFeature(feature: AiFeatureRouting, newProviderId: string): void {
        const key = this.featureKey(feature);
        this.savingKey.set(key);
        this.service.updateFeature(feature.slug, {
            providerId: newProviderId,
            model: feature.model,
            languagePairPattern: feature.languagePairPattern,
            contentTypePattern: feature.contentTypePattern,
        }).subscribe({
            next: () => { this.savingKey.set(null); this.load(); },
            error: () => this.savingKey.set(null),
        });
    }

    // ── Override Creation ───────────────────────────────────────────────────

    createOverride(): void {
        if (!this.newOverride.providerId) return;
        this.service.createFeatureOverride({
            slug: this.newOverride.slug,
            providerId: this.newOverride.providerId,
            languagePairPattern: this.newOverride.langPair,
            contentTypePattern: this.newOverride.contentType,
        }).subscribe({
            next: () => {
                this.showOverrideForm.set(false);
                this.load();
            },
        });
    }
}
