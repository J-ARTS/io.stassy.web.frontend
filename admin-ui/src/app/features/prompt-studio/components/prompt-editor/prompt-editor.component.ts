// ============================================================================
// PROMPT EDITOR — Main editor view (Shell for Phase 3+)
// ============================================================================

import { Component, inject, signal, computed, OnInit, OnDestroy, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser, SlicePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { PromptStudioApiService } from '../../services/prompt-studio-api.service';
import { PromptStudioStateService } from '../../services/prompt-studio-state.service';
import { VariableDetectionService } from '../../services/variable-detection.service';
import { TemplateTextareaComponent } from '../template-textarea/template-textarea.component';
import { ResolvedPreviewComponent } from '../resolved-preview/resolved-preview.component';
import { PromptDiffComponent } from '../prompt-diff/prompt-diff.component';
import type {
    PromptTemplateView,
    PromptVersion,
    PromptTestResult,
    EditorRightTab,
} from '../../prompt-studio.models';

@Component({
    selector: 'app-prompt-editor',
    standalone: true,
    imports: [RouterLink, FormsModule, SlicePipe, TemplateTextareaComponent, ResolvedPreviewComponent, PromptDiffComponent],
    template: `
        <div class="pe-container">
            <!-- Top bar -->
            <div class="pe-topbar">
                <a routerLink="/" class="pe-back">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M19 12H5M12 19l-7-7 7-7"/>
                    </svg>
                    Library
                </a>
                <span class="pe-slug">{{ slug() }}</span>
                @if (systemTemplate()) {
                    <span class="pe-version">v{{ systemTemplate()!.version }}</span>
                }

                <!-- Labels -->
                @if (currentLabels().length > 0) {
                    <div class="pe-labels">
                        @for (label of currentLabels(); track label.slug) {
                            <span class="pe-label" [style.--label-color]="label.color || '#6B7280'">
                                {{ label.name }}
                            </span>
                        }
                    </div>
                }

                <div class="pe-topbar-spacer"></div>

                @if (isDirty()) {
                    <span class="pe-dirty-indicator">unsaved</span>
                }

                <button class="pe-save-btn" [disabled]="!isDirty() || isSaving()" (click)="saveAll()">
                    @if (isSaving()) {
                        <span class="pe-spinner"></span>
                    }
                    Save
                </button>
            </div>

            <!-- Error banners -->
            @if (saveError()) {
                <div class="pe-error-banner">{{ saveError() }}</div>
            }
            @if (testError()) {
                <div class="pe-error-banner">{{ testError() }}</div>
            }

            <!-- Main content: Editor (left) + Panel (right) -->
            <div class="pe-main">
                <!-- Left: Editors -->
                <div class="pe-editors">
                    @if (!showDiff()) {
                        <!-- System prompt -->
                        @if (systemTemplate()) {
                            <app-template-textarea
                                [value]="systemText()"
                                (valueChange)="systemText.set($event)"
                                label="system"
                                [rows]="12"
                            />
                        }

                        <!-- User prompt -->
                        @if (userTemplate()) {
                            <app-template-textarea
                                [value]="userText()"
                                (valueChange)="userText.set($event)"
                                label="user"
                                [rows]="12"
                            />
                        }

                        <!-- Metadata accordion -->
                        @if (systemTemplate()?.metadataJson) {
                            <details class="pe-metadata">
                                <summary>Metadata</summary>
                                <div class="pe-metadata-content">
                                    @if (systemTemplate()!.metadataJson?.['temperature'] !== undefined) {
                                        <div class="pe-meta-row">
                                            <span>Temperature:</span>
                                            <span>{{ systemTemplate()!.metadataJson!['temperature'] }}</span>
                                        </div>
                                    }
                                    @if (systemTemplate()!.metadataJson?.['maxCompletionTokens'] !== undefined) {
                                        <div class="pe-meta-row">
                                            <span>Max Tokens:</span>
                                            <span>{{ systemTemplate()!.metadataJson!['maxCompletionTokens'] }}</span>
                                        </div>
                                    }
                                </div>
                            </details>
                        }
                    } @else {
                        <!-- Diff view (Ctrl+D) -->
                        @if (systemTemplate()) {
                            <app-prompt-diff
                                [oldText]="systemTemplate()!.templateText"
                                [newText]="systemText()"
                                oldLabel="Saved"
                                newLabel="Current"
                            />
                        }
                        @if (userTemplate()) {
                            <app-prompt-diff
                                [oldText]="userTemplate()!.templateText"
                                [newText]="userText()"
                                oldLabel="Saved"
                                newLabel="Current"
                            />
                        }
                    }
                </div>

                <!-- Right: Tabs -->
                <div class="pe-panel">
                    <div class="pe-tabs">
                        <button class="pe-tab" [class.pe-tab-active]="activeTab() === 'variables'" (click)="activeTab.set('variables')">Variables</button>
                        <button class="pe-tab" [class.pe-tab-active]="activeTab() === 'test'" (click)="activeTab.set('test')">Test</button>
                        <button class="pe-tab" [class.pe-tab-active]="activeTab() === 'versions'" (click)="activeTab.set('versions')">Versions</button>
                    </div>

                    <div class="pe-tab-content">
                        @switch (activeTab()) {
                            @case ('variables') {
                                <div class="pe-variables">
                                    @if (allVariables().length === 0) {
                                        <div class="pe-variables-empty">No variables detected</div>
                                    }
                                    @for (v of allVariables(); track v) {
                                        <div class="pe-var-field">
                                            <label class="pe-var-label">{{ v }}</label>
                                            <input
                                                type="text"
                                                class="pe-var-input"
                                                [ngModel]="variableValues()[v] || ''"
                                                (ngModelChange)="setVariable(v, $event)"
                                                [placeholder]="'Enter ' + v + '...'"
                                            />
                                        </div>
                                    }

                                    <!-- Resolved preview -->
                                    @if (allVariables().length > 0) {
                                        <div class="pe-resolved-section">
                                            @if (systemTemplate()) {
                                                <app-resolved-preview
                                                    [template]="systemText()"
                                                    [variables]="variableValues()"
                                                    label="System — Resolved"
                                                />
                                            }
                                            @if (userTemplate()) {
                                                <app-resolved-preview
                                                    [template]="userText()"
                                                    [variables]="variableValues()"
                                                    label="User — Resolved"
                                                />
                                            }
                                        </div>
                                    }
                                </div>
                            }
                            @case ('test') {
                                <div class="pe-test-placeholder">
                                    <!-- Will be replaced by PromptTestPanel in Phase 4 -->
                                    <div class="pe-test-controls">
                                        <div class="pe-test-row">
                                            <label>Provider</label>
                                            <select class="pe-test-select" [ngModel]="testProviderId()" (ngModelChange)="testProviderId.set($event)">
                                                @for (p of state.providers(); track p.id) {
                                                    <option [value]="p.id">{{ p.name }}{{ p.isDefault ? ' (Default)' : '' }}</option>
                                                }
                                            </select>
                                        </div>
                                        <div class="pe-test-row">
                                            <label>Temperature</label>
                                            <input type="number" class="pe-test-input" [ngModel]="testTemperature()" (ngModelChange)="testTemperature.set(+$event || 0.3)" min="0" max="2" step="0.1"/>
                                        </div>
                                        <button class="pe-test-run" [disabled]="isTestRunning()" (click)="runTest()">
                                            @if (isTestRunning()) {
                                                <span class="pe-spinner"></span>
                                            }
                                            Run Test
                                        </button>
                                    </div>

                                    @if (testResults().length > 0) {
                                        <div class="pe-test-results">
                                            @for (result of testResults(); track result.timestamp; let i = $index) {
                                                <div class="pe-test-result" [class.pe-test-latest]="i === 0">
                                                    <div class="pe-test-result-content">{{ result.content }}</div>
                                                    <div class="pe-test-result-meta">
                                                        {{ result.providerName }} · {{ result.model }} · {{ result.durationMs }}ms · {{ result.usage.totalTokens }} tokens
                                                        @if (result.estimatedCost) {
                                                            · {{ formatCost(result.estimatedCost) }}
                                                        }
                                                    </div>
                                                </div>
                                            }
                                        </div>
                                    }
                                </div>
                            }
                            @case ('versions') {
                                <div class="pe-versions">
                                    @if (versions().length === 0) {
                                        <div class="pe-versions-empty">
                                            <button class="pe-load-versions" (click)="loadVersions()">Load version history</button>
                                        </div>
                                    }
                                    @for (v of versions(); track v.id) {
                                        <div class="pe-version-item" [class.pe-version-active]="v.isActive">
                                            <div class="pe-version-header">
                                                <span class="pe-version-badge">v{{ v.version }}</span>
                                                @if (v.isActive) {
                                                    <span class="pe-version-current">active</span>
                                                }
                                                <span class="pe-version-date">{{ v.createdAt | slice:0:10 }}</span>
                                            </div>
                                            <div class="pe-version-actions">
                                                @if (!v.isActive) {
                                                    <button class="pe-version-diff-btn" (click)="showVersionDiff(v.version)">Diff</button>
                                                    <button class="pe-rollback-btn" (click)="rollback(v.version)">Rollback</button>
                                                }
                                            </div>
                                        </div>
                                    }

                                    <!-- Version diff viewer -->
                                    @if (diffVersion() && diffOldText()) {
                                        <div class="pe-version-diff">
                                            <app-prompt-diff
                                                [oldText]="diffOldText()"
                                                [newText]="diffNewText()"
                                                [oldLabel]="'v' + diffVersion()"
                                                [newLabel]="'v' + activeVersionNumber()"
                                            />
                                        </div>
                                    }
                                </div>
                            }
                        }
                    </div>
                </div>
            </div>

            <!-- Status bar -->
            <div class="pe-statusbar">
                <span>Ctrl+S Save</span>
                <span>·</span>
                <span>Ctrl+Enter Test</span>
                <span>·</span>
                <span class="pe-statusbar-toggle" [class.pe-statusbar-toggle-active]="showDiff()" (click)="toggleDiff()">Ctrl+D Diff</span>
                @if (isDirty()) {
                    <span class="pe-statusbar-spacer"></span>
                    <span class="pe-statusbar-dirty">Unsaved changes</span>
                }
            </div>
        </div>
    `,
    styles: [`
        .pe-container {
            display: flex;
            flex-direction: column;
            height: calc(100vh - 12rem);
            min-height: 500px;
        }

        /* ── Top bar ─────────────────────────────────── */

        .pe-topbar {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            padding-bottom: 1rem;
            border-bottom: 1px solid var(--border-subtle);
            margin-bottom: 1rem;
            flex-shrink: 0;
        }

        .pe-back {
            display: flex;
            align-items: center;
            gap: 0.375rem;
            font-size: 0.8125rem;
            color: var(--muted);
            text-decoration: none;
            transition: color 0.15s;
        }

        .pe-back:hover { color: var(--copper); }

        .pe-slug {
            font-family: var(--font-mono, monospace);
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--charcoal);
        }

        .pe-version {
            font-size: 0.6875rem;
            font-weight: 500;
            color: var(--muted);
            background: var(--warm-100);
            padding: 0.125rem 0.5rem;
            border-radius: 4px;
        }

        .pe-labels {
            display: flex;
            gap: 0.25rem;
        }

        .pe-label {
            font-size: 0.5625rem;
            font-weight: 500;
            padding: 0.125rem 0.375rem;
            border-radius: 100px;
            background: color-mix(in srgb, var(--label-color) 12%, transparent);
            color: var(--label-color);
        }

        .pe-topbar-spacer { flex: 1; }

        .pe-dirty-indicator {
            font-size: 0.6875rem;
            color: var(--copper);
            font-weight: 500;
        }

        .pe-save-btn {
            display: flex;
            align-items: center;
            gap: 0.375rem;
            padding: 0.5rem 1.25rem;
            font-size: 0.8125rem;
            font-weight: 600;
            background: var(--copper);
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.15s;
        }

        .pe-save-btn:hover:not(:disabled) { background: var(--copper-dark); }
        .pe-save-btn:disabled { opacity: 0.5; cursor: default; }

        .pe-spinner {
            width: 14px;
            height: 14px;
            border: 2px solid rgba(255,255,255,0.3);
            border-top-color: white;
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }

        @keyframes spin { to { transform: rotate(360deg); } }

        /* ── Error banner ───────────────────────────── */

        .pe-error-banner {
            padding: 0.5rem 0.75rem;
            font-size: 0.8125rem;
            font-weight: 500;
            color: #EF4444;
            background: rgba(239, 68, 68, 0.06);
            border: 1px solid rgba(239, 68, 68, 0.2);
            border-radius: 8px;
            margin-bottom: 0.75rem;
            flex-shrink: 0;
        }

        /* ── Main content ────────────────────────────── */

        .pe-main {
            flex: 1;
            display: grid;
            grid-template-columns: 1fr 380px;
            gap: 1.5rem;
            min-height: 0;
            overflow: hidden;
        }

        /* ── Editors (left) ──────────────────────────── */

        .pe-editors {
            display: flex;
            flex-direction: column;
            gap: 1rem;
            overflow-y: auto;
        }

        /* Editor sections are now handled by template-textarea component */

        .pe-metadata {
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            overflow: hidden;
        }

        .pe-metadata summary {
            padding: 0.5rem 0.75rem;
            font-size: 0.75rem;
            font-weight: 500;
            color: var(--muted);
            cursor: pointer;
            background: var(--warm-50);
        }

        .pe-metadata-content {
            padding: 0.5rem 0.75rem;
        }

        .pe-meta-row {
            display: flex;
            justify-content: space-between;
            font-size: 0.75rem;
            color: var(--stone);
            padding: 0.25rem 0;
        }

        /* ── Panel (right) ───────────────────────────── */

        .pe-panel {
            display: flex;
            flex-direction: column;
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            overflow: hidden;
            min-height: 0;
        }

        .pe-tabs {
            display: flex;
            border-bottom: 1px solid var(--border-subtle);
            flex-shrink: 0;
        }

        .pe-tab {
            flex: 1;
            padding: 0.625rem;
            font-size: 0.75rem;
            font-weight: 500;
            background: none;
            border: none;
            color: var(--muted);
            cursor: pointer;
            transition: all 0.15s;
            border-bottom: 2px solid transparent;
        }

        .pe-tab:hover { color: var(--charcoal); }

        .pe-tab-active {
            color: var(--copper) !important;
            border-bottom-color: var(--copper) !important;
        }

        .pe-tab-content {
            flex: 1;
            overflow-y: auto;
            padding: 1rem;
        }

        /* ── Variables tab ───────────────────────────── */

        .pe-variables {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
        }

        .pe-variables-empty {
            font-size: 0.8125rem;
            color: var(--muted);
            text-align: center;
            padding: 2rem;
        }

        .pe-var-field {
            display: flex;
            flex-direction: column;
            gap: 0.25rem;
        }

        .pe-var-label {
            font-family: var(--font-mono, monospace);
            font-size: 0.6875rem;
            font-weight: 500;
            color: var(--copper);
        }

        .pe-var-input {
            padding: 0.5rem 0.75rem;
            font-size: 0.8125rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            background: var(--white);
            outline: none;
            transition: border-color 0.15s;
        }

        .pe-var-input:focus { border-color: var(--copper); }

        .pe-resolved-section {
            margin-top: 1rem;
            border-top: 1px solid var(--border-subtle);
            padding-top: 0.75rem;
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
        }

        /* ── Test tab ────────────────────────────────── */

        .pe-test-controls {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
        }

        .pe-test-row {
            display: flex;
            flex-direction: column;
            gap: 0.25rem;
        }

        .pe-test-row label {
            font-size: 0.6875rem;
            font-weight: 500;
            color: var(--muted);
        }

        .pe-test-select, .pe-test-input {
            padding: 0.5rem 0.75rem;
            font-size: 0.8125rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            background: var(--white);
            outline: none;
        }

        .pe-test-select:focus, .pe-test-input:focus { border-color: var(--copper); }

        .pe-test-run {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.5rem;
            padding: 0.625rem;
            font-size: 0.8125rem;
            font-weight: 600;
            background: var(--charcoal);
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            transition: opacity 0.15s;
        }

        .pe-test-run:hover:not(:disabled) { opacity: 0.85; }
        .pe-test-run:disabled { opacity: 0.5; cursor: default; }

        .pe-test-results {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
            margin-top: 1rem;
        }

        .pe-test-result {
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            overflow: hidden;
        }

        .pe-test-latest {
            border-color: var(--copper);
        }

        .pe-test-result-content {
            font-family: var(--font-mono, monospace);
            font-size: 0.75rem;
            line-height: 1.5;
            padding: 0.75rem;
            white-space: pre-wrap;
            word-break: break-word;
            max-height: 300px;
            overflow-y: auto;
            color: var(--charcoal);
        }

        .pe-test-result-meta {
            font-size: 0.625rem;
            color: var(--muted);
            padding: 0.375rem 0.75rem;
            background: var(--warm-50);
            border-top: 1px solid var(--border-subtle);
        }

        /* ── Versions tab ────────────────────────────── */

        .pe-versions {
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
        }

        .pe-versions-empty {
            text-align: center;
            padding: 2rem;
        }

        .pe-load-versions {
            padding: 0.5rem 1rem;
            font-size: 0.8125rem;
            background: var(--white);
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
            color: var(--copper);
            cursor: pointer;
        }

        .pe-load-versions:hover {
            border-color: var(--copper);
        }

        .pe-version-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0.625rem 0.75rem;
            border: 1px solid var(--border-subtle);
            border-radius: 8px;
        }

        .pe-version-active {
            border-color: var(--copper);
            background: rgba(184, 115, 51, 0.04);
        }

        .pe-version-header {
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }

        .pe-version-badge {
            font-family: var(--font-mono, monospace);
            font-size: 0.6875rem;
            font-weight: 600;
            color: var(--charcoal);
        }

        .pe-version-current {
            font-size: 0.5625rem;
            font-weight: 600;
            text-transform: uppercase;
            color: var(--copper);
            background: rgba(184, 115, 51, 0.1);
            padding: 0.0625rem 0.375rem;
            border-radius: 4px;
        }

        .pe-version-date {
            font-size: 0.6875rem;
            color: var(--muted);
        }

        .pe-version-actions {
            display: flex;
            gap: 0.375rem;
        }

        .pe-version-diff-btn {
            font-size: 0.6875rem;
            color: var(--muted);
            background: none;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            padding: 0.25rem 0.625rem;
            cursor: pointer;
            transition: all 0.15s;
        }

        .pe-version-diff-btn:hover {
            border-color: var(--charcoal);
            color: var(--charcoal);
        }

        .pe-rollback-btn {
            font-size: 0.6875rem;
            color: var(--copper);
            background: none;
            border: 1px solid var(--border-subtle);
            border-radius: 6px;
            padding: 0.25rem 0.625rem;
            cursor: pointer;
            transition: all 0.15s;
        }

        .pe-rollback-btn:hover {
            border-color: var(--copper);
            background: rgba(184, 115, 51, 0.04);
        }

        .pe-version-diff {
            margin-top: 0.75rem;
        }

        /* ── Status bar ──────────────────────────────── */

        .pe-statusbar {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding-top: 0.75rem;
            margin-top: 1rem;
            border-top: 1px solid var(--border-subtle);
            font-size: 0.6875rem;
            color: var(--warm-400);
            flex-shrink: 0;
        }

        .pe-statusbar-spacer { flex: 1; }

        .pe-statusbar-toggle {
            cursor: pointer;
            transition: color 0.15s;
        }

        .pe-statusbar-toggle:hover {
            color: var(--charcoal);
        }

        .pe-statusbar-toggle-active {
            color: var(--copper);
            font-weight: 500;
        }

        .pe-statusbar-dirty {
            color: var(--copper);
            font-weight: 500;
        }
    `],
})
export class PromptEditorComponent implements OnInit, OnDestroy {
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private api = inject(PromptStudioApiService);
    state = inject(PromptStudioStateService);
    private varService = inject(VariableDetectionService);
    private platformId = inject(PLATFORM_ID);

    // ── Route params ────────────────────────────────────────────────────

    slug = signal('');

    // ── Template state ──────────────────────────────────────────────────

    systemTemplate = signal<PromptTemplateView | null>(null);
    userTemplate = signal<PromptTemplateView | null>(null);
    systemText = signal('');
    userText = signal('');

    currentLabels = computed(() => {
        const s = this.systemTemplate();
        return s?.labels || this.userTemplate()?.labels || [];
    });

    // ── Dirty tracking ──────────────────────────────────────────────────

    isDirty = computed(() => {
        const s = this.systemTemplate();
        const u = this.userTemplate();
        return (s && this.systemText() !== s.templateText) ||
               (u && this.userText() !== u.templateText) || false;
    });

    isSaving = signal(false);

    // ── Variables ───────────────────────────────────────────────────────

    allVariables = computed(() =>
        this.varService.extractVariablesFromMultiple(this.systemText(), this.userText()),
    );

    variableValues = signal<Record<string, string>>({});

    resolvedSystem = computed(() =>
        this.varService.resolve(this.systemText(), this.variableValues()),
    );

    resolvedUser = computed(() =>
        this.varService.resolve(this.userText(), this.variableValues()),
    );

    // ── Error state ─────────────────────────────────────────────────────

    saveError = signal<string | null>(null);
    testError = signal<string | null>(null);

    // ── Test state ──────────────────────────────────────────────────────

    activeTab = signal<EditorRightTab>('variables');
    testProviderId = signal('');
    testTemperature = signal(0.3);
    testResults = signal<PromptTestResult[]>([]);
    isTestRunning = signal(false);

    // ── Versions ────────────────────────────────────────────────────────

    versions = signal<PromptVersion[]>([]);
    diffVersion = signal<number | null>(null);
    diffOldText = signal('');
    diffNewText = signal('');
    activeVersionNumber = computed(() => this.systemTemplate()?.version ?? this.userTemplate()?.version ?? 0);

    // ── Diff toggle ───────────────────────────────────────────────────

    showDiff = signal(false);

    // ── Timer cleanup ────────────────────────────────────────────────

    private errorTimers: ReturnType<typeof setTimeout>[] = [];

    toggleDiff(): void {
        this.showDiff.update(v => !v);
    }

    // ── Keyboard handler ────────────────────────────────────────────────

    private keyHandler = (e: KeyboardEvent) => {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.key === 's') { e.preventDefault(); this.saveAll(); }
        if (mod && e.key === 'Enter') { e.preventDefault(); this.runTest(); }
        if (mod && e.key === 'd') { e.preventDefault(); this.showDiff.update(v => !v); }
    };

    // ── Lifecycle ───────────────────────────────────────────────────────

    ngOnInit(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        const slugParam = this.route.snapshot.paramMap.get('slug') || '';
        this.slug.set(slugParam);

        // Load from state or API
        this.loadTemplate(slugParam);

        // Load last used variable values
        const lastVals = this.varService.getLastUsedValues(slugParam);
        if (Object.keys(lastVals).length > 0) {
            this.variableValues.set(lastVals);
        }

        // Set default provider
        const defaultProvider = this.state.defaultProvider();
        if (defaultProvider) {
            this.testProviderId.set(defaultProvider.id);
        }

        // Set temperature from metadata
        const meta = this.systemTemplate()?.metadataJson;
        if (meta?.['temperature'] !== undefined) {
            this.testTemperature.set(meta['temperature'] as number);
        }

        // Keyboard shortcuts
        document.addEventListener('keydown', this.keyHandler);
    }

    ngOnDestroy(): void {
        if (isPlatformBrowser(this.platformId)) {
            document.removeEventListener('keydown', this.keyHandler);

            // Save last used variable values
            const slug = this.slug();
            const vals = this.variableValues();
            if (slug && Object.keys(vals).length > 0) {
                this.varService.saveLastUsedValues(slug, vals);
            }
        }

        // Clear pending error-dismiss timers
        this.errorTimers.forEach(t => clearTimeout(t));
    }

    // ── Load ────────────────────────────────────────────────────────────

    private async loadTemplate(slug: string): Promise<void> {
        try {
            const [system, user] = await Promise.allSettled([
                firstValueFrom(this.api.getTemplate(slug, 'system')),
                firstValueFrom(this.api.getTemplate(slug, 'user')),
            ]);

            if (system.status === 'fulfilled') {
                this.systemTemplate.set(system.value);
                this.systemText.set(system.value.templateText);
            }

            if (user.status === 'fulfilled') {
                this.userTemplate.set(user.value);
                this.userText.set(user.value.templateText);
            }

            if (system.status === 'rejected' && user.status === 'rejected') {
                console.error('[PromptEditor] Template not found:', slug);
                this.router.navigate(['/']);
            }
        } catch (err) {
            console.error('[PromptEditor] Failed to load template:', err);
        }
    }

    // ── Save ────────────────────────────────────────────────────────────

    async saveAll(): Promise<void> {
        if (!this.isDirty() || this.isSaving()) return;
        this.isSaving.set(true);
        this.saveError.set(null);

        try {
            const slug = this.slug();

            // Save system prompt if changed
            const s = this.systemTemplate();
            if (s && this.systemText() !== s.templateText) {
                const updated = await firstValueFrom(this.api.updateTemplate(slug, 'system', {
                    templateText: this.systemText(),
                }));
                this.systemTemplate.set(updated as PromptTemplateView);
                await this.state.refreshTemplate(slug, 'system');
            }

            // Save user prompt if changed
            const u = this.userTemplate();
            if (u && this.userText() !== u.templateText) {
                const updated = await firstValueFrom(this.api.updateTemplate(slug, 'user', {
                    templateText: this.userText(),
                }));
                this.userTemplate.set(updated as PromptTemplateView);
                await this.state.refreshTemplate(slug, 'user');
            }

        } catch (err) {
            console.error('[PromptEditor] Save failed:', err);
            this.saveError.set('Save failed — please try again.');
            this.errorTimers.push(setTimeout(() => this.saveError.set(null), 5000));
        } finally {
            this.isSaving.set(false);
        }
    }

    // ── Variables ────────────────────────────────────────────────────────

    setVariable(key: string, value: string): void {
        this.variableValues.update(vars => ({ ...vars, [key]: value }));
    }

    estimateTokens(text: string): number {
        return this.varService.estimateTokens(text);
    }

    formatCost(cost: number): string {
        return '$' + cost.toFixed(4);
    }

    // ── Test ─────────────────────────────────────────────────────────────

    async runTest(): Promise<void> {
        if (this.isTestRunning()) return;
        this.isTestRunning.set(true);
        this.activeTab.set('test');
        this.testError.set(null);

        try {
            const messages: { role: 'system' | 'user'; content: string }[] = [];

            if (this.systemTemplate()) {
                messages.push({ role: 'system', content: this.resolvedSystem() });
            }
            if (this.userTemplate()) {
                messages.push({ role: 'user', content: this.resolvedUser() });
            }

            if (messages.length === 0) return;

            const result = await firstValueFrom(this.api.testPrompt({
                messages,
                providerId: this.testProviderId() || undefined,
                temperature: this.testTemperature(),
            }));

            this.testResults.update(results => [
                { ...result, timestamp: new Date().toISOString() },
                ...results.slice(0, 9), // Keep last 10
            ]);
        } catch (err) {
            console.error('[PromptEditor] Test failed:', err);
            this.testError.set('Test failed — check provider configuration.');
            this.errorTimers.push(setTimeout(() => this.testError.set(null), 5000));
        } finally {
            this.isTestRunning.set(false);
        }
    }

    // ── Versions ────────────────────────────────────────────────────────

    async loadVersions(): Promise<void> {
        try {
            const role = this.systemTemplate() ? 'system' : 'user';
            const versions = await firstValueFrom(this.api.getVersions(this.slug(), role));
            this.versions.set(versions);
        } catch (err) {
            console.error('[PromptEditor] Failed to load versions:', err);
        }
    }

    showVersionDiff(versionNumber: number): void {
        if (this.diffVersion() === versionNumber) {
            // Toggle off
            this.diffVersion.set(null);
            this.diffOldText.set('');
            this.diffNewText.set('');
            return;
        }
        const version = this.versions().find(v => v.version === versionNumber);
        const active = this.versions().find(v => v.isActive);
        if (version && active) {
            this.diffVersion.set(versionNumber);
            this.diffOldText.set(version.templateText);
            this.diffNewText.set(active.templateText);
        }
    }

    async rollback(targetVersion: number): Promise<void> {
        try {
            const role = this.systemTemplate() ? 'system' : 'user';
            const result = await firstValueFrom(this.api.rollback(this.slug(), role, targetVersion));
            // Reload template
            await this.loadTemplate(this.slug());
            await this.loadVersions();
            await this.state.refreshTemplate(this.slug(), role);
        } catch (err) {
            console.error('[PromptEditor] Rollback failed:', err);
        }
    }
}
