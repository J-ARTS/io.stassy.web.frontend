// ============================================================================
// PLAYBOOK LAB — Inspect compilation artifacts & regenerate technique blocks
// ============================================================================
// Tabs: Blocks | Technique | References | Pronouns
// Technique tab includes challenger system for multi-provider comparison.

import { Component, signal, computed, inject, OnInit, OnDestroy, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser, NgClass, DecimalPipe } from '@angular/common';
import { Router } from '@angular/router';
import { PromptStudioApiService } from '../../services/prompt-studio-api.service';
import { PromptDiffComponent } from '../prompt-diff/prompt-diff.component';
import type { SandboxPlaybook } from '../translation-sandbox/translation-sandbox.models';
import type { LlmProviderView } from '../../prompt-studio.models';
import type {
    PlaybookInspectResult,
    TechniqueChallenger,
    RegenerateTechniqueRequest,
    SaveTechniqueRequest,
} from './playbook-lab.models';
import { Subscription } from 'rxjs';

// ── Unique ID counter ──────────────────────────────────────────────────────

let _slotCounter = 0;
function nextSlotId(): string { return `tc-${++_slotCounter}`; }

// ── Constants ──────────────────────────────────────────────────────────────

const MAX_CHALLENGERS = 5;

// ── Types ──────────────────────────────────────────────────────────────────

type LabTab = 'blocks' | 'technique' | 'references' | 'pronouns';
type InspectState = 'idle' | 'loading' | 'done' | 'error';

interface BlockInfo {
    key: string;
    label: string;
    content: string;
}

// ── Component ──────────────────────────────────────────────────────────────

@Component({
    selector: 'app-playbook-lab',
    standalone: true,
    imports: [NgClass, DecimalPipe, PromptDiffComponent],
    template: `
        <div class="lab-container">
            <h2 class="lab-title">Playbook Lab</h2>
            <p class="lab-subtitle">Inspect compilation artifacts and regenerate technique blocks with different providers.</p>

            <!-- ── Playbook Selection ────────────────────────── -->
            <div class="lab-config">
                <div class="config-row">
                    <label class="config-label">Playbook</label>
                    <select class="config-select config-select--wide"
                            [value]="selectedPlaybookKey()"
                            (change)="onPlaybookChange($any($event.target).value)">
                        <option value="">-- Select Playbook --</option>
                        @for (pb of playbooks(); track pb.playbookKey) {
                            <option [value]="pb.playbookKey">{{ pb.name }} ({{ pb.contentType }} / {{ pb.language }})</option>
                        }
                    </select>
                    <button class="btn btn-primary"
                            [disabled]="!selectedPlaybookKey() || inspectState() === 'loading'"
                            (click)="inspect()">
                        @if (inspectState() === 'loading') {
                            <span class="spinner"></span> Loading...
                        } @else {
                            Inspect
                        }
                    </button>
                </div>
            </div>

            <!-- ── Error State ───────────────────────────────── -->
            @if (inspectState() === 'error') {
                <div class="lab-error">
                    {{ errorMessage() }}
                    <button class="btn btn-sm" (click)="inspect()">Retry</button>
                </div>
            }

            <!-- ── Results ───────────────────────────────────── -->
            @if (inspectResult()) {
                <!-- Playbook summary -->
                <div class="lab-summary">
                    <span class="summary-badge">{{ inspectResult()!.playbook.contentType }}</span>
                    <span class="summary-badge">{{ inspectResult()!.playbook.surface }}</span>
                    <span class="summary-badge">{{ inspectResult()!.playbook.translationMode }}</span>
                    <span class="summary-badge">{{ inspectResult()!.playbook.language }}</span>
                    @if (inspectResult()!.playbook.audience) {
                        <span class="summary-badge">{{ inspectResult()!.playbook.audience }}</span>
                    }
                    <button class="btn btn-sm btn-sandbox" (click)="navigateToSandbox()">
                        Open in Sandbox &rarr;
                    </button>
                </div>

                <!-- Tab navigation -->
                <div class="lab-tabs">
                    <button class="lab-tab" [ngClass]="{ 'lab-tab--active': activeTab() === 'blocks' }"
                            (click)="activeTab.set('blocks')">
                        Blocks
                        @if (inspectResult()!.compiledPrompt) {
                            <span class="tab-count">{{ blockList().length }}</span>
                        }
                    </button>
                    <button class="lab-tab" [ngClass]="{ 'lab-tab--active': activeTab() === 'technique' }"
                            (click)="activeTab.set('technique')">
                        Technique
                        @if (inspectResult()!.technique) {
                            <span class="tab-dot tab-dot--green"></span>
                        } @else {
                            <span class="tab-dot tab-dot--red"></span>
                        }
                    </button>
                    <button class="lab-tab" [ngClass]="{ 'lab-tab--active': activeTab() === 'references' }"
                            (click)="activeTab.set('references')">
                        References
                        <span class="tab-count">{{ inspectResult()!.references.count }}</span>
                    </button>
                    <button class="lab-tab" [ngClass]="{ 'lab-tab--active': activeTab() === 'pronouns' }"
                            (click)="activeTab.set('pronouns')">
                        Pronouns
                        <span class="tab-count">{{ inspectResult()!.pronouns.length }}</span>
                    </button>
                </div>

                <!-- ── Tab: Blocks ───────────────────────────── -->
                @if (activeTab() === 'blocks') {
                    <div class="tab-content">
                        @if (inspectResult()!.compiledPrompt) {
                            @for (block of blockList(); track block.key) {
                                <div class="block-card">
                                    <div class="block-header" (click)="toggleBlock(block.key)">
                                        <span class="block-chevron" [ngClass]="{ 'block-chevron--open': isBlockExpanded(block.key) }">&#9654;</span>
                                        <span class="block-name">{{ block.label }}</span>
                                        <span class="block-chars">{{ block.content.length | number }} chars</span>
                                        <button class="btn btn-xs btn-ghost" (click)="copyToClipboard(block.content); $event.stopPropagation()">Copy</button>
                                    </div>
                                    @if (isBlockExpanded(block.key)) {
                                        <pre class="block-content">{{ block.content }}</pre>
                                    }
                                </div>
                            }

                            <!-- Metadata summary -->
                            <div class="metadata-bar">
                                {{ inspectResult()!.compiledPrompt!.metadata.traitCount }} traits
                                · {{ inspectResult()!.compiledPrompt!.metadata.ruleCount }} rules
                                · {{ inspectResult()!.compiledPrompt!.metadata.terminologyCount }} terms
                                · {{ inspectResult()!.compiledPrompt!.metadata.exampleCount }} examples
                            </div>
                        } @else {
                            <div class="empty-state">No compiled prompt found for this playbook.</div>
                        }
                    </div>
                }

                <!-- ── Tab: Technique ────────────────────────── -->
                @if (activeTab() === 'technique') {
                    <div class="tab-content">
                        <!-- Current technique block -->
                        @if (inspectResult()!.technique; as tech) {
                            <div class="section-title">Current Technique Block</div>
                            <div class="technique-current">
                                <pre class="block-content">{{ tech.techniqueGuidance }}</pre>
                                <div class="technique-meta">
                                    Model: {{ tech.modelUsed }} · Generated: {{ tech.generatedAt }}
                                    · References: {{ tech.referenceCount }} pairs · Hash: {{ tech.referenceHash }}
                                </div>
                                <button class="btn btn-xs btn-ghost" (click)="copyToClipboard(tech.techniqueGuidance)">Copy</button>
                            </div>

                            @if (tech.contentFitCriteria) {
                                <div class="section-title">Content-Fit Criteria (extracted)</div>
                                <pre class="block-content block-content--compact">{{ tech.contentFitCriteria }}</pre>
                            }
                        } @else {
                            <div class="empty-state">No technique block generated yet.</div>
                        }

                        <!-- Technique Regeneration Challengers -->
                        <div class="section-title" style="margin-top: 2rem">Technique Regeneration (Challenger System)</div>

                        <div class="challenger-config">
                            @for (slot of challengers(); track slot.id; let i = $index) {
                                <div class="challenger-row">
                                    <span class="challenger-num">#{{ i + 1 }}</span>
                                    <select class="config-select"
                                            [value]="slot.providerId"
                                            (change)="updateChallengerProvider(slot.id, $any($event.target).value)">
                                        <option value="">Default Provider</option>
                                        @for (p of providers(); track p.id) {
                                            <option [value]="p.id">{{ p.name }} ({{ p.defaultModel }})</option>
                                        }
                                    </select>
                                    <label class="temp-label">T:</label>
                                    <input type="number" class="temp-input"
                                           [value]="slot.temperature"
                                           min="0" max="2" step="0.1"
                                           (change)="updateChallengerTemp(slot.id, +$any($event.target).value)">
                                    @if (challengers().length > 1) {
                                        <button class="btn btn-xs btn-ghost btn-danger" (click)="removeChallenger(slot.id)">×</button>
                                    }
                                </div>
                            }
                            @if (challengers().length < 5) {
                                <button class="btn btn-xs btn-ghost" (click)="addChallenger()">+ Add Challenger</button>
                            }
                        </div>

                        <button class="btn btn-primary"
                                [disabled]="!selectedPlaybookKey() || regenRunning()"
                                (click)="regenerateAll()">
                            @if (regenRunning()) {
                                <span class="spinner"></span> Regenerating...
                            } @else {
                                Regenerate All
                            }
                        </button>

                        <!-- Challenger results -->
                        @if (hasAnyResult()) {
                            <div class="challenger-results" [ngClass]="{ 'challenger-results--grid': challengers().length > 1 }">
                                @for (ch of challengers(); track ch.id; let i = $index) {
                                    <div class="challenger-result-card">
                                        <div class="result-card-header">
                                            <span class="challenger-num">#{{ i + 1 }}</span>
                                            @if (ch.state === 'running') {
                                                <span class="spinner"></span> Running...
                                            }
                                            @if (ch.state === 'done' && ch.result) {
                                                <span class="result-model">{{ ch.result.modelUsed }}</span>
                                                <span class="result-meta">T={{ ch.temperature }}@if (ch.result.durationMs) { · {{ (ch.result.durationMs / 1000) | number:'1.1-1' }}s}@if (ch.result.tokenUsage) { · {{ ch.result.tokenUsage.totalTokens | number }} tokens}</span>
                                            }
                                            @if (ch.state === 'error') {
                                                <span class="result-error">{{ ch.errorMessage }}</span>
                                            }
                                        </div>
                                        @if (ch.state === 'done' && ch.result) {
                                            <pre class="block-content block-content--scrollable">{{ ch.result.techniqueGuidance }}</pre>
                                            @if (ch.result.contentFitCriteria) {
                                                <div class="criteria-label">Content-Fit Criteria:</div>
                                                <pre class="block-content block-content--compact">{{ ch.result.contentFitCriteria }}</pre>
                                            }
                                            <div class="result-actions">
                                                <button class="btn btn-xs btn-ghost" (click)="copyToClipboard(ch.result.techniqueGuidance)">Copy</button>
                                                @if (inspectResult()?.technique) {
                                                    <button class="btn btn-xs btn-ghost"
                                                            (click)="toggleDiff(ch.id)">
                                                        {{ diffActiveFor().has(ch.id) ? 'Hide Diff' : 'Show Diff' }}
                                                    </button>
                                                }
                                                @if (ch.saveState === 'idle' || ch.saveState === 'error') {
                                                    <button class="btn btn-xs btn-save"
                                                            (click)="saveTechnique(ch)">
                                                        Save as Active
                                                    </button>
                                                }
                                                @if (ch.saveState === 'saving') {
                                                    <span class="save-status"><span class="spinner"></span> Saving...</span>
                                                }
                                                @if (ch.saveState === 'saved') {
                                                    <span class="save-status save-status--success">&#10003; Saved</span>
                                                }
                                                @if (ch.saveState === 'error') {
                                                    <span class="save-status save-status--error">Save failed</span>
                                                }
                                            </div>

                                            <!-- Diff view (current vs challenger) -->
                                            @if (diffActiveFor().has(ch.id) && inspectResult()?.technique) {
                                                <div class="diff-container">
                                                    <app-prompt-diff
                                                        [oldText]="inspectResult()!.technique!.techniqueGuidance"
                                                        [newText]="ch.result!.techniqueGuidance"
                                                        oldLabel="Current Technique"
                                                        [newLabel]="'Challenger #' + (i + 1)"
                                                    />
                                                </div>
                                            }
                                        }
                                    </div>
                                }
                            </div>
                        }
                    </div>
                }

                <!-- ── Tab: References ───────────────────────── -->
                @if (activeTab() === 'references') {
                    <div class="tab-content">
                        <div class="ref-stats">
                            {{ inspectResult()!.references.count }} reference pairs
                            @if (inspectResult()!.references.hash) {
                                · Hash: <code>{{ inspectResult()!.references.hash }}</code>
                            }
                        </div>
                        @if (inspectResult()!.references.formattedBlock) {
                            <pre class="block-content">{{ inspectResult()!.references.formattedBlock }}</pre>
                            <button class="btn btn-xs btn-ghost" (click)="copyToClipboard(inspectResult()!.references.formattedBlock)">Copy</button>
                        } @else {
                            <div class="empty-state">No reference translations configured.</div>
                        }
                    </div>
                }

                <!-- ── Tab: Pronouns ─────────────────────────── -->
                @if (activeTab() === 'pronouns') {
                    <div class="tab-content">
                        @if (inspectResult()!.pronouns.length) {
                            @for (pn of inspectResult()!.pronouns; track pn.language) {
                                <div class="pronoun-card">
                                    <div class="pronoun-header">
                                        <span class="pronoun-lang">{{ pn.language }}</span>
                                        <span class="pronoun-info">{{ pn.formality }} · {{ pn.genderApproach }}</span>
                                        @if (pn.notes) {
                                            <span class="pronoun-notes">{{ pn.notes }}</span>
                                        }
                                    </div>
                                    <pre class="block-content">{{ pn.blockText }}</pre>
                                    <button class="btn btn-xs btn-ghost" (click)="copyToClipboard(pn.blockText)">Copy</button>
                                </div>
                            }
                        } @else {
                            <div class="empty-state">No pronoun policies configured.</div>
                        }
                    </div>
                }
            }
        </div>
    `,
    styles: [`
        /* ── Container ────────────────────────────────── */
        .lab-container { max-width: 1200px; margin: 0 auto; }
        .lab-title { font-size: 1.375rem; font-weight: 600; color: var(--charcoal); margin: 0 0 0.25rem; }
        .lab-subtitle { font-size: 0.8125rem; color: var(--muted); margin: 0 0 1.5rem; }

        /* ── Config ───────────────────────────────────── */
        .lab-config { margin-bottom: 1.5rem; }
        .config-row { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
        .config-label { font-size: 0.8125rem; font-weight: 500; color: var(--charcoal); white-space: nowrap; }
        .config-select {
            padding: 0.5rem 0.75rem; border: 1px solid var(--border-subtle);
            border-radius: 8px; font-size: 0.8125rem; background: var(--white);
            color: var(--charcoal); min-width: 160px;
        }
        .config-select--wide { flex: 1; min-width: 300px; }

        /* ── Buttons ──────────────────────────────────── */
        .btn {
            display: inline-flex; align-items: center; gap: 0.375rem;
            padding: 0.5rem 1rem; border: 1px solid var(--border-subtle);
            border-radius: 8px; font-size: 0.8125rem; font-weight: 500;
            cursor: pointer; transition: all 0.15s ease; background: var(--white);
            color: var(--charcoal);
        }
        .btn:hover { background: var(--warm-50); }
        .btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-primary { background: var(--copper); color: white; border-color: var(--copper); }
        .btn-primary:hover { background: #a0642d; }
        .btn-primary:disabled { background: var(--copper); }
        .btn-sm { padding: 0.375rem 0.75rem; font-size: 0.75rem; }
        .btn-xs { padding: 0.25rem 0.5rem; font-size: 0.6875rem; }
        .btn-ghost { border: none; background: transparent; color: var(--muted); }
        .btn-ghost:hover { color: var(--copper); background: transparent; }
        .btn-danger:hover { color: #dc2626; }

        /* ── Spinner ──────────────────────────────────── */
        .spinner {
            display: inline-block; width: 14px; height: 14px;
            border: 2px solid rgba(0,0,0,0.1); border-top-color: currentColor;
            border-radius: 50%; animation: spin 0.6s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        /* ── Error ────────────────────────────────────── */
        .lab-error {
            display: flex; align-items: center; gap: 0.75rem;
            padding: 0.75rem 1rem; background: #fef2f2; border: 1px solid #fecaca;
            border-radius: 8px; font-size: 0.8125rem; color: #991b1b; margin-bottom: 1rem;
        }

        /* ── Summary badges ───────────────────────────── */
        .lab-summary { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1rem; }
        .summary-badge {
            display: inline-flex; padding: 0.25rem 0.625rem;
            background: rgba(184,115,51,0.08); color: var(--copper);
            border-radius: 12px; font-size: 0.75rem; font-weight: 500;
        }

        /* ── Tabs ─────────────────────────────────────── */
        .lab-tabs {
            display: flex; gap: 0.25rem; border-bottom: 1px solid var(--border-subtle);
            margin-bottom: 1.5rem;
        }
        .lab-tab {
            display: flex; align-items: center; gap: 0.375rem;
            padding: 0.625rem 1rem; border: none; background: none;
            font-size: 0.8125rem; font-weight: 500; color: var(--muted);
            cursor: pointer; border-bottom: 2px solid transparent;
            transition: all 0.15s ease;
        }
        .lab-tab:hover { color: var(--charcoal); }
        .lab-tab--active { color: var(--copper); border-bottom-color: var(--copper); }
        .tab-count {
            display: inline-flex; align-items: center; justify-content: center;
            min-width: 18px; height: 18px; padding: 0 4px;
            background: var(--warm-100, #f5f0eb); color: var(--muted);
            border-radius: 9px; font-size: 0.6875rem; font-weight: 600;
        }
        .lab-tab--active .tab-count { background: rgba(184,115,51,0.12); color: var(--copper); }
        .tab-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; }
        .tab-dot--green { background: #22c55e; }
        .tab-dot--red { background: #ef4444; }

        /* ── Tab content ──────────────────────────────── */
        .tab-content { }
        .section-title {
            font-size: 0.8125rem; font-weight: 600; color: var(--charcoal);
            text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 0.75rem;
        }
        .empty-state {
            padding: 2rem; text-align: center; color: var(--muted);
            font-size: 0.875rem; background: var(--warm-50); border-radius: 8px;
        }

        /* ── Block cards ──────────────────────────────── */
        .block-card {
            border: 1px solid var(--border-subtle); border-radius: 8px;
            margin-bottom: 0.5rem; overflow: hidden;
        }
        .block-header {
            display: flex; align-items: center; gap: 0.5rem;
            padding: 0.625rem 0.75rem; cursor: pointer;
            transition: background 0.15s ease;
        }
        .block-header:hover { background: var(--warm-50); }
        .block-chevron {
            font-size: 0.625rem; color: var(--muted);
            transition: transform 0.15s ease; display: inline-block;
        }
        .block-chevron--open { transform: rotate(90deg); }
        .block-name { font-size: 0.8125rem; font-weight: 600; color: var(--charcoal); flex: 1; }
        .block-chars { font-size: 0.6875rem; color: var(--muted); font-variant-numeric: tabular-nums; }
        .block-content {
            margin: 0; padding: 1rem; background: #fafaf8;
            font-family: 'SF Mono', 'Fira Code', 'Consolas', monospace;
            font-size: 0.75rem; line-height: 1.6; white-space: pre-wrap;
            word-break: break-word; color: var(--charcoal);
            border-top: 1px solid var(--border-subtle);
            max-height: 500px; overflow-y: auto;
        }
        .block-content--compact { max-height: 200px; }
        .block-content--scrollable { max-height: 400px; overflow-y: auto; }

        /* ── Metadata bar ─────────────────────────────── */
        .metadata-bar {
            padding: 0.75rem 1rem; font-size: 0.75rem; color: var(--muted);
            background: var(--warm-50); border-radius: 8px; margin-top: 0.75rem;
        }

        /* ── Technique ────────────────────────────────── */
        .technique-current { margin-bottom: 1rem; }
        .technique-meta {
            padding: 0.5rem 0; font-size: 0.6875rem; color: var(--muted);
        }
        .criteria-label {
            font-size: 0.75rem; font-weight: 600; color: var(--charcoal);
            margin: 0.5rem 0 0.25rem;
        }

        /* ── Challengers ──────────────────────────────── */
        .challenger-config {
            background: var(--warm-50); border-radius: 8px;
            padding: 0.75rem; margin-bottom: 1rem;
        }
        .challenger-row {
            display: flex; align-items: center; gap: 0.5rem;
            margin-bottom: 0.5rem;
        }
        .challenger-num {
            font-size: 0.75rem; font-weight: 600; color: var(--copper);
            min-width: 24px;
        }
        .temp-label { font-size: 0.75rem; color: var(--muted); margin-left: 0.25rem; }
        .temp-input {
            width: 60px; padding: 0.375rem 0.5rem;
            border: 1px solid var(--border-subtle); border-radius: 6px;
            font-size: 0.8125rem; text-align: center;
        }

        /* ── Challenger results ────────────────────────── */
        .challenger-results { margin-top: 1.5rem; }
        .challenger-results--grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
            gap: 1rem;
        }
        .challenger-result-card {
            border: 1px solid var(--border-subtle); border-radius: 8px;
            overflow: hidden;
        }
        .result-card-header {
            display: flex; align-items: center; gap: 0.5rem;
            padding: 0.625rem 0.75rem; background: var(--warm-50);
            border-bottom: 1px solid var(--border-subtle);
            flex-wrap: wrap;
        }
        .result-model { font-size: 0.75rem; font-weight: 600; color: var(--charcoal); }
        .result-meta { font-size: 0.6875rem; color: var(--muted); }
        .result-error { font-size: 0.75rem; color: #dc2626; }

        /* ── References ───────────────────────────────── */
        .ref-stats {
            font-size: 0.8125rem; color: var(--muted); margin-bottom: 0.75rem;
        }
        .ref-stats code {
            font-family: 'SF Mono', monospace; font-size: 0.75rem;
            background: var(--warm-50); padding: 0.125rem 0.375rem;
            border-radius: 4px;
        }

        /* ── Pronouns ─────────────────────────────────── */
        .pronoun-card {
            border: 1px solid var(--border-subtle); border-radius: 8px;
            margin-bottom: 0.75rem; overflow: hidden;
        }
        .pronoun-header {
            display: flex; align-items: center; gap: 0.75rem;
            padding: 0.625rem 0.75rem; background: var(--warm-50);
            border-bottom: 1px solid var(--border-subtle);
        }
        .pronoun-lang {
            font-size: 0.8125rem; font-weight: 700; color: var(--copper);
            text-transform: uppercase;
        }
        .pronoun-info { font-size: 0.75rem; color: var(--charcoal); }
        .pronoun-notes { font-size: 0.6875rem; color: var(--muted); font-style: italic; }

        /* ── Result actions ───────────────────────────── */
        .result-actions {
            display: flex; align-items: center; gap: 0.5rem;
            padding: 0.5rem 0.75rem; flex-wrap: wrap;
        }
        .btn-save {
            background: var(--copper); color: white; border-color: var(--copper);
        }
        .btn-save:hover { background: #a0642d; }
        .save-status {
            display: inline-flex; align-items: center; gap: 0.25rem;
            font-size: 0.6875rem; color: var(--muted);
        }
        .save-status--success { color: #22c55e; font-weight: 600; }
        .save-status--error { color: #dc2626; font-weight: 500; }

        /* ── Diff container ───────────────────────────── */
        .diff-container {
            padding: 0.75rem; border-top: 1px solid var(--border-subtle);
        }

        /* ── Sandbox button ──────────────────────────── */
        .btn-sandbox {
            margin-left: auto; background: transparent;
            color: var(--copper); border-color: var(--copper);
        }
        .btn-sandbox:hover { background: rgba(184,115,51,0.08); }
    `],
})
export class PlaybookLabComponent implements OnInit, OnDestroy {
    private api = inject(PromptStudioApiService);
    private router = inject(Router);
    private platformId = inject(PLATFORM_ID);
    private subs: Subscription[] = [];

    // ── State ────────────────────────────────────────────────────────────────

    playbooks = signal<SandboxPlaybook[]>([]);
    providers = signal<LlmProviderView[]>([]);
    selectedPlaybookKey = signal('');
    inspectState = signal<InspectState>('idle');
    inspectResult = signal<PlaybookInspectResult | null>(null);
    errorMessage = signal('');
    activeTab = signal<LabTab>('blocks');

    // Block expand state
    private expandedBlocks = signal<Set<string>>(new Set());

    // Technique challengers
    challengers = signal<TechniqueChallenger[]>([
        { id: nextSlotId(), providerId: '', temperature: 0.4, state: 'idle', result: null, errorMessage: '', saveState: 'idle' },
    ]);

    // Diff toggle state (set of challenger IDs showing diff)
    diffActiveFor = signal<Set<string>>(new Set());

    // ── Computed ─────────────────────────────────────────────────────────────

    blockList = computed<BlockInfo[]>(() => {
        const cp = this.inspectResult()?.compiledPrompt;
        if (!cp) return [];
        const blocks: BlockInfo[] = [];
        if (cp.instructions) blocks.push({ key: 'instructions', label: 'instructions', content: cp.instructions });
        if (cp.brandNameInstructions) blocks.push({ key: 'brandNameInstructions', label: 'brandNameInstructions', content: cp.brandNameInstructions });
        if (cp.brandSteps) blocks.push({ key: 'brandSteps', label: 'brandSteps', content: cp.brandSteps });
        if (cp.brandNotes) blocks.push({ key: 'brandNotes', label: 'brandNotes', content: cp.brandNotes });
        if (cp.examples) blocks.push({ key: 'examples', label: 'examples', content: cp.examples });
        if (cp.brandExample) blocks.push({ key: 'brandExample', label: 'brandExample', content: cp.brandExample });
        if (cp.contentTypeGuidance) blocks.push({ key: 'contentTypeGuidance', label: 'contentTypeGuidance (technique)', content: cp.contentTypeGuidance });
        if (cp.contentFitCriteria) blocks.push({ key: 'contentFitCriteria', label: 'contentFitCriteria', content: cp.contentFitCriteria });
        return blocks;
    });

    regenRunning = computed(() => this.challengers().some(c => c.state === 'running'));

    hasAnyResult = computed(() => this.challengers().some(c => c.state === 'done' || c.state === 'error'));

    // ── Lifecycle ────────────────────────────────────────────────────────────

    ngOnInit(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        this.subs.push(
            this.api.getSandboxPlaybooks().subscribe(data => this.playbooks.set(data)),
            this.api.getProviders().subscribe(data => this.providers.set(data)),
        );
    }

    ngOnDestroy(): void {
        this.subs.forEach(s => s.unsubscribe());
    }

    // ── Playbook selection ───────────────────────────────────────────────────

    onPlaybookChange(key: string): void {
        this.selectedPlaybookKey.set(key);
        this.inspectResult.set(null);
        this.inspectState.set('idle');
    }

    // ── Inspect ──────────────────────────────────────────────────────────────

    inspect(): void {
        const key = this.selectedPlaybookKey();
        if (!key) return;

        this.inspectState.set('loading');
        this.errorMessage.set('');

        this.subs.push(
            this.api.inspectPlaybook(key).subscribe({
                next: data => {
                    this.inspectResult.set(data);
                    this.inspectState.set('done');
                },
                error: err => {
                    this.errorMessage.set(err?.error?.message || err?.message || 'Failed to inspect playbook');
                    this.inspectState.set('error');
                },
            }),
        );
    }

    // ── Block expand/collapse ────────────────────────────────────────────────

    toggleBlock(key: string): void {
        const current = new Set(this.expandedBlocks());
        if (current.has(key)) {
            current.delete(key);
        } else {
            current.add(key);
        }
        this.expandedBlocks.set(current);
    }

    isBlockExpanded(key: string): boolean {
        return this.expandedBlocks().has(key);
    }

    // ── Challenger management ────────────────────────────────────────────────

    addChallenger(): void {
        const slots = this.challengers();
        if (slots.length >= MAX_CHALLENGERS) return;
        const lastTemp = slots[slots.length - 1]?.temperature ?? 0.4;
        this.challengers.set([
            ...slots,
            { id: nextSlotId(), providerId: '', temperature: lastTemp, state: 'idle', result: null, errorMessage: '', saveState: 'idle' },
        ]);
    }

    removeChallenger(id: string): void {
        const filtered = this.challengers().filter(c => c.id !== id);
        if (filtered.length === 0) return; // min 1
        this.challengers.set(filtered);
    }

    updateChallengerProvider(id: string, providerId: string): void {
        this.challengers.set(
            this.challengers().map(c => c.id === id ? { ...c, providerId } : c),
        );
    }

    updateChallengerTemp(id: string, temperature: number): void {
        if (isNaN(temperature) || temperature < 0 || temperature > 2) return;
        this.challengers.set(
            this.challengers().map(c => c.id === id ? { ...c, temperature } : c),
        );
    }

    // ── Regenerate ───────────────────────────────────────────────────────────

    regenerateAll(): void {
        const key = this.selectedPlaybookKey();
        if (!key) return;

        const slots = this.challengers();

        // Reset all states to running
        this.challengers.set(
            slots.map(c => ({ ...c, state: 'running' as const, result: null, errorMessage: '', saveState: 'idle' as const })),
        );

        // Clear any active diffs
        this.diffActiveFor.set(new Set());

        for (const slot of slots) {
            const req: RegenerateTechniqueRequest = { temperature: slot.temperature };
            if (slot.providerId) req.providerId = slot.providerId;

            this.subs.push(
                this.api.regenerateTechnique(key, req).subscribe({
                    next: result => {
                        this.updateChallenger(slot.id, { state: 'done', result });
                    },
                    error: err => {
                        const msg = err?.error?.message || err?.message || 'Regeneration failed';
                        this.updateChallenger(slot.id, { state: 'error', errorMessage: msg });
                    },
                }),
            );
        }
    }

    private updateChallenger(id: string, update: Partial<TechniqueChallenger>): void {
        this.challengers.set(
            this.challengers().map(c => c.id === id ? { ...c, ...update } : c),
        );
    }

    // ── Save technique ─────────────────────────────────────────────────────

    saveTechnique(ch: TechniqueChallenger): void {
        const key = this.selectedPlaybookKey();
        if (!key || !ch.result) return;

        this.updateChallenger(ch.id, { saveState: 'saving' });

        const provider = this.providers().find(p => p.id === ch.providerId);
        const providerLabel = provider ? `${provider.name} (${provider.defaultModel})` : 'Default Provider';

        const body: SaveTechniqueRequest = {
            techniqueGuidance: ch.result.techniqueGuidance,
            contentFitCriteria: ch.result.contentFitCriteria || '',
            referenceCount: ch.result.referenceCount,
            referenceHash: ch.result.referenceHash,
            modelUsed: ch.result.modelUsed,
            generationContext: `Lab regeneration via ${providerLabel} at T=${ch.temperature}`,
        };

        this.subs.push(
            this.api.saveTechnique(key, body).subscribe({
                next: () => {
                    this.updateChallenger(ch.id, { saveState: 'saved' });
                    // Re-inspect to refresh the "Current Technique" section
                    this.inspect();
                },
                error: () => {
                    this.updateChallenger(ch.id, { saveState: 'error' });
                },
            }),
        );
    }

    // ── Diff toggle ─────────────────────────────────────────────────────────

    toggleDiff(challengerId: string): void {
        const current = new Set(this.diffActiveFor());
        if (current.has(challengerId)) {
            current.delete(challengerId);
        } else {
            current.add(challengerId);
        }
        this.diffActiveFor.set(current);
    }

    // ── Lab → Sandbox navigation ────────────────────────────────────────────

    navigateToSandbox(): void {
        const key = this.selectedPlaybookKey();
        if (!key) return;

        const result = this.inspectResult();
        const config = {
            playbookKey: key,
            sourceLang: 'en',
            targetLang: result?.playbook.language || 'de',
            runInsights: true,
            challengers: [{ providerId: '', temperature: 0.3 }],
        };

        localStorage.setItem('sandbox-config', JSON.stringify(config));
        this.router.navigate(['/sandbox']);
    }

    // ── Clipboard ────────────────────────────────────────────────────────────

    copyToClipboard(text: string): void {
        navigator.clipboard.writeText(text).catch(() => {
            // Fallback: noop
        });
    }
}
