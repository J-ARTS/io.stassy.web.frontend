// ============================================================================
// LLM PROVIDER SETTINGS — CRUD for LLM provider configuration
// ============================================================================

import { Component, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { PromptStudioStateService } from '../../services/prompt-studio-state.service';
import { PromptStudioApiService } from '../../services/prompt-studio-api.service';
import type { LlmProviderView, CreateProviderBody } from '../../prompt-studio.models';

// ── Provider Presets ────────────────────────────────────────────────────────

interface ProviderPreset {
    name: string;
    slug: string;
    icon: string;
    apiUrl: string;
    defaultModel: string;
    models: string[];
    keyPlaceholder: string;
}

const PROVIDER_PRESETS: ProviderPreset[] = [
    {
        name: 'OpenAI',
        slug: 'openai',
        icon: '🤖',
        apiUrl: 'https://api.openai.com/v1',
        defaultModel: 'gpt-4o',
        models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4.1-nano', 'o3-mini'],
        keyPlaceholder: 'sk-...',
    },
    {
        name: 'Baseten',
        slug: 'baseten',
        icon: '🔷',
        apiUrl: 'https://bridge.baseten.co/v1/direct',
        defaultModel: 'llama-3.1-70b',
        models: ['llama-3.1-70b', 'llama-3.1-8b', 'mistral-7b', 'qwen-2.5-72b'],
        keyPlaceholder: 'API key from baseten.co',
    },
    {
        name: 'DeepSeek',
        slug: 'deepseek',
        icon: '🌊',
        apiUrl: 'https://api.deepseek.com/v1',
        defaultModel: 'deepseek-chat',
        models: ['deepseek-chat', 'deepseek-reasoner'],
        keyPlaceholder: 'sk-...',
    },
    {
        name: 'Anthropic',
        slug: 'anthropic',
        icon: '🧠',
        apiUrl: 'https://api.anthropic.com/v1',
        defaultModel: 'claude-sonnet-4-20250514',
        models: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-20241022', 'claude-3-opus-20240229'],
        keyPlaceholder: 'sk-ant-...',
    },
    {
        name: 'Groq',
        slug: 'groq',
        icon: '⚡',
        apiUrl: 'https://api.groq.com/openai/v1',
        defaultModel: 'llama-3.1-70b-versatile',
        models: ['llama-3.1-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768', 'gemma2-9b-it'],
        keyPlaceholder: 'gsk_...',
    },
];

// ── Component ───────────────────────────────────────────────────────────────

@Component({
    selector: 'app-llm-provider-settings',
    standalone: true,
    imports: [FormsModule],
    template: `
        <div class="lps-container">
            <div class="lps-header">
                <h2 class="lps-title">LLM Providers</h2>
                <button class="lps-add-btn" (click)="showForm.set(true)">+ Add Provider</button>
            </div>

            @if (actionError()) {
                <div class="lps-error-banner">{{ actionError() }}</div>
            }

            <!-- Provider list -->
            @for (provider of state.providers(); track provider.id) {
                <div class="lps-card" [class.lps-card-default]="provider.isDefault">
                    <div class="lps-card-header">
                        <div class="lps-card-name">
                            @if (provider.isDefault) {
                                <span class="lps-default-star">&#9733;</span>
                            }
                            {{ provider.name }}
                            @if (provider.isDefault) {
                                <span class="lps-default-badge">(Default)</span>
                            }
                        </div>
                        <div class="lps-card-status" [class.lps-status-ok]="provider.hasApiKey">
                            {{ provider.hasApiKey ? 'Configured' : 'No key' }}
                        </div>
                    </div>
                    <div class="lps-card-details">
                        <div class="lps-detail">{{ provider.apiUrl }}</div>
                        <div class="lps-detail">Model: {{ provider.defaultModel }}</div>
                        <div class="lps-detail">Key: {{ provider.hasApiKey ? 'configured' : 'missing' }}</div>
                    </div>
                    <div class="lps-card-actions">
                        <button class="lps-action-btn" (click)="testConnection(provider)">
                            @if (testingId() === provider.id) {
                                <span class="lps-spinner"></span>
                            }
                            Test Connection
                        </button>
                        @if (!provider.isDefault) {
                            <button class="lps-action-btn" (click)="setDefault(provider)">Set as Default</button>
                        }
                        <button class="lps-action-btn lps-action-danger" (click)="removeProvider(provider)">Remove</button>
                    </div>
                    @if (testResultId() === provider.id && testResultMsg()) {
                        <div class="lps-test-result" [class.lps-test-ok]="testResultOk()">
                            {{ testResultMsg() }}
                        </div>
                    }
                </div>
            }

            @if (state.providers().length === 0) {
                <div class="lps-empty">
                    No LLM providers configured. Add one to start testing prompts.
                </div>
            }

            <!-- Quick-add presets -->
            @if (!showForm()) {
                @if (availablePresets().length > 0) {
                    <div class="lps-presets">
                        <div class="lps-presets-label">Quick Add</div>
                        <div class="lps-presets-grid">
                            @for (preset of availablePresets(); track preset.slug) {
                                <button class="lps-preset-btn" (click)="applyPreset(preset)">
                                    <span class="lps-preset-icon">{{ preset.icon }}</span>
                                    <span class="lps-preset-name">{{ preset.name }}</span>
                                    <span class="lps-preset-models">{{ preset.models[0] }}</span>
                                </button>
                            }
                            <button class="lps-preset-btn lps-preset-custom" (click)="showForm.set(true)">
                                <span class="lps-preset-icon">⚙</span>
                                <span class="lps-preset-name">Custom</span>
                                <span class="lps-preset-models">any endpoint</span>
                            </button>
                        </div>
                    </div>
                }
            }

            <!-- Add provider form -->
            @if (showForm()) {
                <div class="lps-form-card">
                    <div class="lps-form-title">
                        @if (activePreset()) {
                            Add {{ activePreset()!.name }} Provider
                        } @else {
                            Add Custom Provider
                        }
                    </div>
                    <div class="lps-form-fields">
                        <div class="lps-field">
                            <label>Name</label>
                            <input type="text" [ngModel]="formName()" (ngModelChange)="formName.set($event)" placeholder="e.g. OpenAI"/>
                        </div>
                        <div class="lps-field">
                            <label>Slug</label>
                            <input type="text" [ngModel]="formSlug()" (ngModelChange)="formSlug.set($event)" placeholder="e.g. openai"/>
                        </div>
                        <div class="lps-field">
                            <label>API URL</label>
                            <input type="text" [ngModel]="formApiUrl()" (ngModelChange)="formApiUrl.set($event)" placeholder="https://api.openai.com/v1"/>
                        </div>
                        <div class="lps-field">
                            <label>API Key</label>
                            <input type="password" [ngModel]="formApiKey()" (ngModelChange)="formApiKey.set($event)"
                                   [attr.placeholder]="activePreset()?.keyPlaceholder || 'sk-...'"/>
                        </div>
                        <div class="lps-field">
                            <label>Default Model</label>
                            @if (activePreset()?.models?.length) {
                                <select [ngModel]="formModel()" (ngModelChange)="formModel.set($event)">
                                    @for (m of activePreset()!.models; track m) {
                                        <option [value]="m">{{ m }}</option>
                                    }
                                </select>
                            } @else {
                                <input type="text" [ngModel]="formModel()" (ngModelChange)="formModel.set($event)" placeholder="model-name"/>
                            }
                        </div>
                    </div>
                    <div class="lps-form-actions">
                        <button class="lps-cancel-btn" (click)="resetForm()">Cancel</button>
                        <button class="lps-submit-btn" [disabled]="!canSubmit()" (click)="createProvider()">
                            Save & Test Connection
                        </button>
                    </div>
                </div>
            }
        </div>
    `,
    styles: [`
        .lps-container { max-width: 720px; margin: 0 auto; }

        .lps-error-banner {
            padding: 0.5rem 0.75rem;
            font-size: 0.8125rem;
            font-weight: 500;
            color: #EF4444;
            background: rgba(239, 68, 68, 0.06);
            border: 1px solid rgba(239, 68, 68, 0.2);
            border-radius: 8px;
            margin-bottom: 1rem;
        }

        .lps-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 1.5rem;
        }

        .lps-title {
            font-size: 1.125rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0;
        }

        .lps-add-btn {
            padding: 0.5rem 1rem;
            font-size: 0.8125rem;
            font-weight: 500;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            color: var(--copper);
            cursor: pointer;
            transition: all 0.15s;
        }

        .lps-add-btn:hover {
            border-color: var(--copper);
            background: rgba(184, 115, 51, 0.04);
        }

        /* ── Provider cards ──────────────────────────── */

        .lps-card {
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 1.25rem;
            margin-bottom: 1rem;
        }

        .lps-card-default {
            border-color: var(--copper);
            background: rgba(184, 115, 51, 0.02);
        }

        .lps-card-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 0.625rem;
        }

        .lps-card-name {
            font-size: 0.9375rem;
            font-weight: 600;
            color: var(--charcoal);
            display: flex;
            align-items: center;
            gap: 0.375rem;
        }

        .lps-default-star { color: var(--copper); }
        .lps-default-badge {
            font-size: 0.6875rem;
            font-weight: 500;
            color: var(--muted);
        }

        .lps-card-status {
            font-size: 0.6875rem;
            font-weight: 500;
            padding: 0.125rem 0.5rem;
            border-radius: 100px;
            background: rgba(245, 158, 11, 0.1);
            color: #F59E0B;
        }

        .lps-status-ok {
            background: rgba(16, 185, 129, 0.1) !important;
            color: #10B981 !important;
        }

        .lps-card-details {
            display: flex;
            flex-direction: column;
            gap: 0.125rem;
            margin-bottom: 0.75rem;
        }

        .lps-detail {
            font-size: 0.75rem;
            color: var(--muted);
        }

        .lps-card-actions {
            display: flex;
            gap: 0.5rem;
        }

        .lps-action-btn {
            padding: 0.375rem 0.75rem;
            font-size: 0.75rem;
            font-weight: 500;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            color: var(--stone);
            cursor: pointer;
            transition: all 0.15s;
            display: flex;
            align-items: center;
            gap: 0.375rem;
        }

        .lps-action-btn:hover {
            border-color: var(--charcoal);
            color: var(--charcoal);
        }

        .lps-action-danger { color: #EF4444; }
        .lps-action-danger:hover { border-color: #EF4444 !important; color: #EF4444 !important; }

        .lps-spinner {
            width: 12px;
            height: 12px;
            border: 2px solid var(--warm-200);
            border-top-color: var(--copper);
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }

        @keyframes spin { to { transform: rotate(360deg); } }

        .lps-test-result {
            margin-top: 0.75rem;
            padding: 0.5rem 0.75rem;
            font-size: 0.75rem;
            border-radius: 6px;
            background: rgba(239, 68, 68, 0.05);
            color: #EF4444;
        }

        .lps-test-ok {
            background: rgba(16, 185, 129, 0.05) !important;
            color: #10B981 !important;
        }

        .lps-empty {
            text-align: center;
            padding: 3rem;
            color: var(--muted);
            font-size: 0.875rem;
        }

        /* ── Form ────────────────────────────────────── */

        .lps-form-card {
            border: 2px solid var(--copper);
            border-radius: 12px;
            padding: 1.25rem;
            margin-top: 1.5rem;
        }

        .lps-form-title {
            font-size: 0.9375rem;
            font-weight: 600;
            color: var(--charcoal);
            margin-bottom: 1rem;
        }

        .lps-form-fields {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
        }

        .lps-field {
            display: flex;
            flex-direction: column;
            gap: 0.25rem;
        }

        .lps-field label {
            font-size: 0.6875rem;
            font-weight: 500;
            color: var(--muted);
        }

        .lps-field input {
            padding: 0.5rem 0.75rem;
            font-size: 0.8125rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            outline: none;
            transition: border-color 0.15s;
        }

        .lps-field input:focus { border-color: var(--copper); }

        .lps-form-actions {
            display: flex;
            justify-content: flex-end;
            gap: 0.5rem;
            margin-top: 1rem;
        }

        .lps-cancel-btn {
            padding: 0.5rem 1rem;
            font-size: 0.8125rem;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            color: var(--stone);
            cursor: pointer;
        }

        .lps-submit-btn {
            padding: 0.5rem 1rem;
            font-size: 0.8125rem;
            font-weight: 600;
            background: var(--copper);
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            transition: opacity 0.15s;
        }

        .lps-submit-btn:hover:not(:disabled) { opacity: 0.85; }
        .lps-submit-btn:disabled { opacity: 0.5; cursor: default; }

        .lps-field select {
            padding: 0.5rem 0.75rem;
            font-size: 0.8125rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            outline: none;
            transition: border-color 0.15s;
            background: var(--white);
        }

        .lps-field select:focus { border-color: var(--copper); }

        /* ── Presets ──────────────────────────────────── */

        .lps-presets {
            margin-top: 1.5rem;
        }

        .lps-presets-label {
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.05em;
            margin-bottom: 0.625rem;
        }

        .lps-presets-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
            gap: 0.625rem;
        }

        .lps-preset-btn {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 0.25rem;
            padding: 1rem 0.75rem;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 10px;
            cursor: pointer;
            transition: all 0.15s;
        }

        .lps-preset-btn:hover {
            border-color: var(--copper);
            background: rgba(184, 115, 51, 0.03);
            transform: translateY(-1px);
        }

        .lps-preset-custom {
            border-style: dashed;
        }

        .lps-preset-icon {
            font-size: 1.5rem;
            line-height: 1;
        }

        .lps-preset-name {
            font-size: 0.8125rem;
            font-weight: 600;
            color: var(--charcoal);
        }

        .lps-preset-models {
            font-size: 0.6875rem;
            color: var(--muted);
        }
    `],
})
export class LlmProviderSettingsComponent {
    state = inject(PromptStudioStateService);
    private api = inject(PromptStudioApiService);

    // ── Presets ──────────────────────────────────────────────────────────

    /** Only show presets whose slug hasn't been added yet. */
    availablePresets = computed(() => {
        const existing = new Set(this.state.providers().map(p => p.slug));
        return PROVIDER_PRESETS.filter(preset => !existing.has(preset.slug));
    });

    activePreset = signal<ProviderPreset | null>(null);

    applyPreset(preset: ProviderPreset): void {
        this.activePreset.set(preset);
        this.formName.set(preset.name);
        this.formSlug.set(preset.slug);
        this.formApiUrl.set(preset.apiUrl);
        this.formModel.set(preset.defaultModel);
        this.formApiKey.set('');
        this.showForm.set(true);
    }

    // ── Form state ──────────────────────────────────────────────────────

    showForm = signal(false);
    formName = signal('');
    formSlug = signal('');
    formApiUrl = signal('');
    formApiKey = signal('');
    formModel = signal('');

    canSubmit = computed(() =>
        !!this.formName() && !!this.formSlug() && !!this.formApiUrl() && !!this.formApiKey() && !!this.formModel(),
    );

    // ── Test state ──────────────────────────────────────────────────────

    testingId = signal('');
    testResultId = signal('');
    testResultMsg = signal('');
    testResultOk = signal(false);

    // ── Error state ─────────────────────────────────────────────────────

    actionError = signal<string | null>(null);

    private clearErrorAfterDelay(): void {
        setTimeout(() => this.actionError.set(null), 5000);
    }

    resetForm(): void {
        this.showForm.set(false);
        this.activePreset.set(null);
        this.formName.set('');
        this.formSlug.set('');
        this.formApiUrl.set('');
        this.formApiKey.set('');
        this.formModel.set('');
    }

    async createProvider(): Promise<void> {
        this.actionError.set(null);
        try {
            const body: CreateProviderBody = {
                name: this.formName(),
                slug: this.formSlug(),
                apiUrl: this.formApiUrl(),
                apiKey: this.formApiKey(),
                defaultModel: this.formModel(),
                models: this.activePreset()?.models,
            };
            await firstValueFrom(this.api.createProvider(body));
            await this.state.refreshProviders();
            this.resetForm();
        } catch (err) {
            console.error('[ProviderSettings] Create failed:', err);
            this.actionError.set('Failed to create provider. Check the form values.');
            this.clearErrorAfterDelay();
        }
    }

    async testConnection(provider: LlmProviderView): Promise<void> {
        this.testingId.set(provider.id);
        this.testResultId.set('');
        try {
            const result = await firstValueFrom(this.api.testProvider(provider.id));
            this.testResultId.set(provider.id);
            this.testResultMsg.set(result.message + ` (${result.latencyMs}ms)`);
            this.testResultOk.set(result.success);
        } catch (err) {
            this.testResultId.set(provider.id);
            this.testResultMsg.set(`Connection failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
            this.testResultOk.set(false);
        } finally {
            this.testingId.set('');
        }
    }

    async setDefault(provider: LlmProviderView): Promise<void> {
        this.actionError.set(null);
        try {
            await firstValueFrom(this.api.updateProvider(provider.id, { isDefault: true }));
            await this.state.refreshProviders();
        } catch (err) {
            console.error('[ProviderSettings] Set default failed:', err);
            this.actionError.set('Failed to set default provider.');
            this.clearErrorAfterDelay();
        }
    }

    async removeProvider(provider: LlmProviderView): Promise<void> {
        this.actionError.set(null);
        try {
            await firstValueFrom(this.api.deleteProvider(provider.id));
            await this.state.refreshProviders();
        } catch (err) {
            console.error('[ProviderSettings] Remove failed:', err);
            this.actionError.set('Failed to remove provider.');
            this.clearErrorAfterDelay();
        }
    }
}
