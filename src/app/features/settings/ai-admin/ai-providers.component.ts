// ============================================================================
// AI PROVIDERS COMPONENT — Manage AI Provider Configurations
// ============================================================================
// Admin UI for managing AI providers (LLM, Embedding, ColBERT, Reranker).
// Supports CRUD operations, connection testing, and provider activation.

import {
    Component,
    ChangeDetectionStrategy,
    signal,
    computed,
    inject,
    OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { AiAdminService } from './ai-admin.service';
import type { AiProviderView, TestResult, ProviderType, ProviderAdapter } from './ai-admin.models';

/**
 * AiProvidersComponent — Admin panel for AI provider management.
 *
 * - Table view of all configured providers
 * - Create / Edit via slide-over form
 * - Connection testing with latency reporting
 * - Activate / Deactivate providers
 */
@Component({
    selector: 'app-ai-providers',
    standalone: true,
    imports: [CommonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="ai-providers">
      <!-- Error Banner -->
      @if (errorMessage()) {
        <div class="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {{ errorMessage() }}
        </div>
      }

      <!-- Header -->
      <div class="flex items-center justify-between mb-6">
        <div>
          <h3 class="text-lg font-semibold text-[#1A1512]">AI Providers</h3>
          <p class="text-sm text-[#8C7B6B] mt-1">
            Configure LLM, embedding, and reranker providers for your workspace.
          </p>
        </div>
        <button
          class="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white
                 bg-[#B87333] rounded-lg hover:bg-[#A0622B] transition-colors"
          (click)="openCreateForm()"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M12 5v14m-7-7h14"/>
          </svg>
          Add Provider
        </button>
      </div>

      <!-- Loading State -->
      @if (loading()) {
        <div class="flex items-center justify-center py-16 text-sm text-[#8C7B6B]">
          <svg class="animate-spin mr-2" width="16" height="16" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2">
            <path d="M12 2v4m0 12v4m-7-7H2m20 0h-3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1m0-12.8l-2.1 2.1m-8.6 8.6l-2.1 2.1"/>
          </svg>
          Loading providers...
        </div>
      }

      <!-- Empty State -->
      @if (!loading() && providers().length === 0) {
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#C4B5A4" stroke-width="1">
            <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
          </svg>
          <p class="text-sm text-[#8C7B6B] mt-4">No AI providers configured yet.</p>
          <button
            class="mt-3 text-sm font-medium text-[#B87333] hover:text-[#A0622B] transition-colors"
            (click)="openCreateForm()"
          >
            Add your first provider
          </button>
        </div>
      }

      <!-- Provider Table -->
      @if (!loading() && providers().length > 0) {
        <div class="overflow-x-auto rounded-lg border border-[#E8E0D8]">
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-[#E8E0D8] bg-[#FAFAF8]">
                <th class="px-4 py-3 text-left font-medium text-[#5C5147]">Name</th>
                <th class="px-4 py-3 text-left font-medium text-[#5C5147]">Type</th>
                <th class="px-4 py-3 text-left font-medium text-[#5C5147]">Adapter</th>
                <th class="px-4 py-3 text-left font-medium text-[#5C5147]">Default Model</th>
                <th class="px-4 py-3 text-center font-medium text-[#5C5147]">Models</th>
                <th class="px-4 py-3 text-center font-medium text-[#5C5147]">Default</th>
                <th class="px-4 py-3 text-center font-medium text-[#5C5147]">Active</th>
                <th class="px-4 py-3 text-right font-medium text-[#5C5147]">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (p of providers(); track p.id) {
                <tr class="border-b border-[#F0EBE4] hover:bg-[#FAFAF8] transition-colors">
                  <!-- Name -->
                  <td class="px-4 py-3">
                    <div class="font-medium text-[#1A1512]">{{ p.name }}</div>
                    <div class="text-xs text-[#8C7B6B] mt-0.5">{{ p.slug }}</div>
                  </td>

                  <!-- Type Badge -->
                  <td class="px-4 py-3">
                    <span [class]="getTypeBadgeClasses(p.type)">
                      {{ p.type | uppercase }}
                    </span>
                  </td>

                  <!-- Adapter -->
                  <td class="px-4 py-3 text-[#5C5147]">
                    <code class="text-xs bg-[#F5F0EB] px-1.5 py-0.5 rounded">{{ p.adapter }}</code>
                  </td>

                  <!-- Default Model -->
                  <td class="px-4 py-3 text-[#5C5147]">
                    <code class="text-xs bg-[#F5F0EB] px-1.5 py-0.5 rounded">{{ p.defaultModel }}</code>
                  </td>

                  <!-- Models Count -->
                  <td class="px-4 py-3 text-center text-[#5C5147]">
                    {{ getModelCount(p) }}
                  </td>

                  <!-- Default -->
                  <td class="px-4 py-3 text-center">
                    @if (p.isDefault) {
                      <svg class="inline-block text-[#B87333]" width="16" height="16" viewBox="0 0 24 24"
                           fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M5 13l4 4L19 7"/>
                      </svg>
                    } @else {
                      <span class="text-[#C4B5A4]">--</span>
                    }
                  </td>

                  <!-- Active Toggle -->
                  <td class="px-4 py-3 text-center">
                    @if (p.isActive) {
                      <span class="inline-block w-2 h-2 rounded-full bg-green-500" title="Active"></span>
                    } @else {
                      <span class="inline-block w-2 h-2 rounded-full bg-[#C4B5A4]" title="Inactive"></span>
                    }
                  </td>

                  <!-- Actions -->
                  <td class="px-4 py-3">
                    <div class="flex items-center justify-end gap-2">
                      <!-- Test Button -->
                      @if (testResults()[p.id] === 'loading') {
                        <span class="inline-flex items-center gap-1 text-xs text-[#8C7B6B]">
                          <svg class="animate-spin" width="12" height="12" viewBox="0 0 24 24"
                               fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M12 2v4m0 12v4m-7-7H2m20 0h-3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1m0-12.8l-2.1 2.1m-8.6 8.6l-2.1 2.1"/>
                          </svg>
                          Testing...
                        </span>
                      } @else if (isTestResult(testResults()[p.id])) {
                        @if (asTestResult(testResults()[p.id]).ok) {
                          <span class="inline-flex items-center gap-1 text-xs text-green-600">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                                 stroke="currentColor" stroke-width="2.5">
                              <path d="M5 13l4 4L19 7"/>
                            </svg>
                            {{ asTestResult(testResults()[p.id]).latencyMs }}ms
                          </span>
                        } @else {
                          <span class="inline-flex items-center gap-1 text-xs text-red-500"
                                [title]="asTestResult(testResults()[p.id]).error ?? 'Connection failed'">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                                 stroke="currentColor" stroke-width="2.5">
                              <path d="M18 6L6 18M6 6l12 12"/>
                            </svg>
                            Failed
                          </span>
                        }
                      } @else {
                        <button
                          class="text-xs text-[#8C7B6B] hover:text-[#B87333] transition-colors"
                          (click)="testProvider(p.id)"
                          title="Test connection"
                        >
                          Test
                        </button>
                      }

                      <!-- Edit -->
                      <button
                        class="text-xs text-[#8C7B6B] hover:text-[#B87333] transition-colors"
                        (click)="openEditForm(p)"
                        title="Edit provider"
                      >
                        Edit
                      </button>

                      <!-- Deactivate / Activate -->
                      @if (p.isActive) {
                        <button
                          class="text-xs text-[#8C7B6B] hover:text-red-500 transition-colors"
                          (click)="deactivateProvider(p.id)"
                          title="Deactivate provider"
                        >
                          Deactivate
                        </button>
                      } @else {
                        <button
                          class="text-xs text-[#8C7B6B] hover:text-green-600 transition-colors"
                          (click)="activateProvider(p.id)"
                          title="Activate provider"
                        >
                          Activate
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      <!-- Create/Edit Slide-Over -->
      @if (showForm()) {
        <div class="fixed inset-0 bg-black/30 z-50 transition-opacity" (click)="closeForm()">
          <div
            class="absolute right-0 top-0 h-full w-[480px] bg-white shadow-xl overflow-y-auto
                   border-l border-[#E8E0D8]"
            (click)="$event.stopPropagation()"
          >
            <!-- Slide-Over Header -->
            <div class="flex items-center justify-between px-6 py-4 border-b border-[#E8E0D8]">
              <h3 class="text-base font-semibold text-[#1A1512]">
                {{ editingProvider() ? 'Edit Provider' : 'Create Provider' }}
              </h3>
              <button
                class="text-[#8C7B6B] hover:text-[#1A1512] transition-colors"
                (click)="closeForm()"
                aria-label="Close form"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            </div>

            <!-- Slide-Over Body -->
            <div class="px-6 py-5 space-y-5">
              <!-- Name -->
              <div>
                <label class="block text-xs font-medium text-[#5C5147] mb-1.5">Name</label>
                <input
                  type="text"
                  class="w-full px-3 py-2 text-sm border border-[#E8E0D8] rounded-lg
                         focus:outline-none focus:border-[#B87333] focus:ring-1 focus:ring-[#B87333]/20
                         text-[#1A1512] placeholder-[#C4B5A4]"
                  placeholder="e.g. Azure GPT-4o"
                  [value]="formName()"
                  (input)="formName.set($any($event.target).value)"
                />
              </div>

              <!-- Slug -->
              <div>
                <label class="block text-xs font-medium text-[#5C5147] mb-1.5">Slug</label>
                <input
                  type="text"
                  class="w-full px-3 py-2 text-sm border border-[#E8E0D8] rounded-lg
                         focus:outline-none focus:border-[#B87333] focus:ring-1 focus:ring-[#B87333]/20
                         text-[#1A1512] placeholder-[#C4B5A4] font-mono"
                  placeholder="e.g. azure-gpt4o"
                  [value]="formSlug()"
                  (input)="formSlug.set($any($event.target).value)"
                  [disabled]="!!editingProvider()"
                />
                @if (editingProvider()) {
                  <p class="text-xs text-[#8C7B6B] mt-1">Slug cannot be changed after creation.</p>
                }
              </div>

              <!-- Type -->
              <div>
                <label class="block text-xs font-medium text-[#5C5147] mb-1.5">Type</label>
                <select
                  class="w-full px-3 py-2 text-sm border border-[#E8E0D8] rounded-lg
                         focus:outline-none focus:border-[#B87333] focus:ring-1 focus:ring-[#B87333]/20
                         text-[#1A1512] bg-white"
                  [value]="formType()"
                  (change)="formType.set($any($event.target).value)"
                >
                  <option value="llm">LLM</option>
                  <option value="embedding">Embedding</option>
                  <option value="colbert">ColBERT</option>
                  <option value="reranker">Reranker</option>
                </select>
              </div>

              <!-- Adapter -->
              <div>
                <label class="block text-xs font-medium text-[#5C5147] mb-1.5">Adapter</label>
                <input
                  type="text"
                  class="w-full px-3 py-2 text-sm border border-[#E8E0D8] rounded-lg
                         focus:outline-none focus:border-[#B87333] focus:ring-1 focus:ring-[#B87333]/20
                         text-[#1A1512] placeholder-[#C4B5A4] font-mono"
                  placeholder="e.g. openai-compat, azure, jina"
                  [value]="formAdapter()"
                  (input)="formAdapter.set($any($event.target).value)"
                />
              </div>

              <!-- API URL -->
              <div>
                <label class="block text-xs font-medium text-[#5C5147] mb-1.5">API URL</label>
                <input
                  type="url"
                  class="w-full px-3 py-2 text-sm border border-[#E8E0D8] rounded-lg
                         focus:outline-none focus:border-[#B87333] focus:ring-1 focus:ring-[#B87333]/20
                         text-[#1A1512] placeholder-[#C4B5A4] font-mono"
                  placeholder="https://api.openai.com/v1"
                  [value]="formApiUrl()"
                  (input)="formApiUrl.set($any($event.target).value)"
                />
              </div>

              <!-- API Key -->
              <div>
                <label class="block text-xs font-medium text-[#5C5147] mb-1.5">API Key</label>
                <input
                  type="password"
                  class="w-full px-3 py-2 text-sm border border-[#E8E0D8] rounded-lg
                         focus:outline-none focus:border-[#B87333] focus:ring-1 focus:ring-[#B87333]/20
                         text-[#1A1512] placeholder-[#C4B5A4] font-mono"
                  placeholder="sk-..."
                  [value]="formApiKey()"
                  (input)="formApiKey.set($any($event.target).value)"
                />
                @if (editingProvider()) {
                  <p class="text-xs text-[#8C7B6B] mt-1">Leave blank to keep the existing key.</p>
                }
              </div>

              <!-- Default Model -->
              <div>
                <label class="block text-xs font-medium text-[#5C5147] mb-1.5">Default Model</label>
                <input
                  type="text"
                  class="w-full px-3 py-2 text-sm border border-[#E8E0D8] rounded-lg
                         focus:outline-none focus:border-[#B87333] focus:ring-1 focus:ring-[#B87333]/20
                         text-[#1A1512] placeholder-[#C4B5A4] font-mono"
                  placeholder="e.g. gpt-4o, text-embedding-3-large"
                  [value]="formDefaultModel()"
                  (input)="formDefaultModel.set($any($event.target).value)"
                />
              </div>

              <!-- Models JSON -->
              <div>
                <label class="block text-xs font-medium text-[#5C5147] mb-1.5">
                  Models Configuration
                  <span class="font-normal text-[#8C7B6B]">(JSON)</span>
                </label>
                <textarea
                  class="w-full px-3 py-2 text-sm border border-[#E8E0D8] rounded-lg
                         focus:outline-none focus:border-[#B87333] focus:ring-1 focus:ring-[#B87333]/20
                         text-[#1A1512] placeholder-[#C4B5A4] font-mono resize-y"
                  rows="5"
                  placeholder='{ "gpt-4o": { "maxTokens": 4096 } }'
                  [value]="formModelsJson()"
                  (input)="formModelsJson.set($any($event.target).value)"
                ></textarea>
                @if (modelsJsonError()) {
                  <p class="text-xs text-red-500 mt-1">{{ modelsJsonError() }}</p>
                }
              </div>
            </div>

            <!-- Slide-Over Footer -->
            <div class="px-6 py-4 border-t border-[#E8E0D8] flex items-center justify-end gap-3">
              <button
                class="px-4 py-2 text-sm font-medium text-[#5C5147] bg-[#F5F0EB]
                       rounded-lg hover:bg-[#E8E0D8] transition-colors"
                (click)="closeForm()"
              >
                Cancel
              </button>
              <button
                class="px-4 py-2 text-sm font-medium text-white bg-[#B87333]
                       rounded-lg hover:bg-[#A0622B] transition-colors
                       disabled:opacity-50 disabled:cursor-not-allowed"
                [disabled]="!isFormValid() || saving()"
                (click)="saveProvider()"
              >
                @if (saving()) {
                  <svg class="inline-block animate-spin mr-1.5" width="14" height="14"
                       viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 2v4m0 12v4m-7-7H2m20 0h-3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1m0-12.8l-2.1 2.1m-8.6 8.6l-2.1 2.1"/>
                  </svg>
                  Saving...
                } @else {
                  {{ editingProvider() ? 'Update Provider' : 'Create Provider' }}
                }
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
    styles: [`
    .ai-providers {
      font-family: 'DM Sans', 'Inter', sans-serif;
    }

    /* Spin animation for loading spinners */
    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    .animate-spin {
      animation: spin 1s linear infinite;
    }
  `],
})
export class AiProvidersComponent implements OnInit {
    private aiAdminService = inject(AiAdminService);

    // ── State ──────────────────────────────────────────────────────────────

    /** All configured AI providers. */
    providers = signal<AiProviderView[]>([]);
    /** Whether the initial load is in progress. */
    loading = signal(false);
    /** Whether the create/edit form slide-over is visible. */
    showForm = signal(false);
    /** The provider currently being edited (null = create mode). */
    editingProvider = signal<AiProviderView | null>(null);
    /** Test results keyed by provider ID. */
    testResults = signal<Record<string, TestResult | 'loading'>>({});
    /** Whether a save operation is in flight. */
    saving = signal(false);
    /** Error message to display (auto-clears after 5 seconds). */
    errorMessage = signal<string | null>(null);

    // ── Form Fields ────────────────────────────────────────────────────────

    formName = signal('');
    formSlug = signal('');
    formType = signal<ProviderType>('llm');
    formAdapter = signal('openai-compat');
    formApiUrl = signal('');
    formApiKey = signal('');
    formDefaultModel = signal('');
    formModelsJson = signal('{}');

    // ── Computed ────────────────────────────────────────────────────────────

    /** Validates the models JSON field. Returns an error message or null. */
    modelsJsonError = computed(() => {
        const raw = this.formModelsJson().trim();
        if (!raw) return null;
        try {
            JSON.parse(raw);
            return null;
        } catch {
            return 'Invalid JSON. Please check the syntax.';
        }
    });

    /** Whether the form has all required fields filled and valid. */
    isFormValid = computed(() => {
        return (
            this.formName().trim().length > 0 &&
            this.formSlug().trim().length > 0 &&
            this.formAdapter().trim().length > 0 &&
            this.formDefaultModel().trim().length > 0 &&
            !this.modelsJsonError()
        );
    });

    // ── Lifecycle ───────────────────────────────────────────────────────────

    ngOnInit(): void {
        this.loadProviders();
    }

    // ── Data Loading ────────────────────────────────────────────────────────

    /** Fetches all providers from the backend. */
    loadProviders(): void {
        this.loading.set(true);
        this.aiAdminService.getProviders().subscribe({
            next: (data) => {
                this.providers.set(data);
                this.loading.set(false);
            },
            error: (err) => {
                this.loading.set(false);
                this.errorMessage.set(err?.error?.error || err?.message || 'Failed to load providers');
                setTimeout(() => this.errorMessage.set(null), 5000);
            },
        });
    }

    // ── Form Operations ─────────────────────────────────────────────────────

    /** Opens the slide-over in create mode with blank form fields. */
    openCreateForm(): void {
        this.editingProvider.set(null);
        this.resetForm();
        this.showForm.set(true);
    }

    /** Opens the slide-over in edit mode, pre-filled with provider data. */
    openEditForm(provider: AiProviderView): void {
        this.editingProvider.set(provider);
        this.formName.set(provider.name);
        this.formSlug.set(provider.slug);
        this.formType.set(provider.type);
        this.formAdapter.set(provider.adapter);
        this.formApiUrl.set(provider.apiUrl);
        this.formApiKey.set('');
        this.formDefaultModel.set(provider.defaultModel);
        this.formModelsJson.set(JSON.stringify(provider.models, null, 2));
        this.showForm.set(true);
    }

    /** Closes the slide-over and resets form state. */
    closeForm(): void {
        this.showForm.set(false);
        this.editingProvider.set(null);
        this.resetForm();
    }

    /** Persists the form data as a new or updated provider. */
    saveProvider(): void {
        if (!this.isFormValid()) return;

        this.saving.set(true);

        const payload = {
            name: this.formName().trim(),
            slug: this.formSlug().trim(),
            type: this.formType(),
            adapter: this.formAdapter().trim() as ProviderAdapter,
            apiUrl: this.formApiUrl().trim(),
            apiKey: this.formApiKey().trim() || undefined,
            defaultModel: this.formDefaultModel().trim(),
            models: JSON.parse(this.formModelsJson().trim() || '{}'),
        };

        const editing = this.editingProvider();

        if (editing) {
            this.aiAdminService.updateProvider(editing.id, payload).subscribe({
                next: () => {
                    this.saving.set(false);
                    this.closeForm();
                    this.loadProviders();
                },
                error: (err) => {
                    this.saving.set(false);
                    this.errorMessage.set(err?.error?.error || err?.message || 'Update failed');
                    setTimeout(() => this.errorMessage.set(null), 5000);
                },
            });
        } else {
            this.aiAdminService.createProvider(payload).subscribe({
                next: () => {
                    this.saving.set(false);
                    this.closeForm();
                    this.loadProviders();
                },
                error: (err) => {
                    this.saving.set(false);
                    this.errorMessage.set(err?.error?.error || err?.message || 'Creation failed');
                    setTimeout(() => this.errorMessage.set(null), 5000);
                },
            });
        }
    }

    // ── Provider Actions ────────────────────────────────────────────────────

    /**
     * Tests connectivity to a provider and reports latency.
     *
     * @param id — Provider ID to test
     */
    testProvider(id: string): void {
        this.testResults.update((r) => ({ ...r, [id]: 'loading' }));

        this.aiAdminService.testProvider(id).subscribe({
            next: (result) => {
                this.testResults.update((r) => ({ ...r, [id]: result }));
            },
            error: () => {
                this.testResults.update((r) => ({
                    ...r,
                    [id]: { ok: false, latencyMs: 0, model: '', error: 'Connection failed' },
                }));
            },
        });
    }

    /**
     * Deactivates a provider (soft-disable, not delete).
     *
     * @param id — Provider ID to deactivate
     */
    deactivateProvider(id: string): void {
        this.aiAdminService.deactivateProvider(id).subscribe({
            next: () => this.loadProviders(),
            error: (err) => {
                this.errorMessage.set(err?.error?.error || err?.message || 'Deactivation failed');
                setTimeout(() => this.errorMessage.set(null), 5000);
            },
        });
    }

    /**
     * Activates a previously deactivated provider.
     *
     * @param id — Provider ID to activate
     */
    activateProvider(id: string): void {
        this.aiAdminService.updateProvider(id, { isActive: true }).subscribe({
            next: () => this.loadProviders(),
        });
    }

    // ── Display Helpers ─────────────────────────────────────────────────────

    /**
     * Returns Tailwind classes for a provider type badge.
     *
     * @param type — The provider type
     */
    getTypeBadgeClasses(type: ProviderType): string {
        const base = 'inline-block px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full tracking-wide';
        switch (type) {
            case 'llm':
                return `${base} bg-[#FDF0E2] text-[#B87333]`;
            case 'embedding':
                return `${base} bg-blue-50 text-blue-600`;
            case 'colbert':
                return `${base} bg-purple-50 text-purple-600`;
            case 'reranker':
                return `${base} bg-green-50 text-green-600`;
            default:
                return `${base} bg-[#F5F0EB] text-[#5C5147]`;
        }
    }

    /** Returns the count of models configured for a provider. */
    getModelCount(provider: AiProviderView): number {
        if (!provider.models || typeof provider.models !== 'object') return 0;
        return Object.keys(provider.models).length;
    }

    /** Type guard: checks whether a test result value is a TestResult (not 'loading'). */
    isTestResult(value: TestResult | 'loading' | undefined): value is TestResult {
        return !!value && typeof value === 'object';
    }

    /** Casts a test result value to TestResult (use after isTestResult check). */
    asTestResult(value: TestResult | 'loading' | undefined): TestResult {
        return value as TestResult;
    }

    // ── Private ─────────────────────────────────────────────────────────────

    /** Resets all form fields to their default values. */
    private resetForm(): void {
        this.formName.set('');
        this.formSlug.set('');
        this.formType.set('llm');
        this.formAdapter.set('openai-compat');
        this.formApiUrl.set('');
        this.formApiKey.set('');
        this.formDefaultModel.set('');
        this.formModelsJson.set('{}');
    }
}
