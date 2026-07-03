// ============================================================================
// PROMPT PIPELINE — SVG pipeline visualization
// ============================================================================

import { Component, inject, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { PromptStudioStateService } from '../../services/prompt-studio-state.service';
import type { PipelineDefinition } from '../../prompt-studio.models';

@Component({
    selector: 'app-prompt-pipeline',
    standalone: true,
    template: `
        <div class="pp-container">
            <div class="pp-layout">
                <!-- Sidebar: Pipeline list -->
                <div class="pp-sidebar">
                    <div class="pp-sidebar-label">Pipelines</div>
                    @for (pipeline of state.pipelines(); track pipeline.id) {
                        <button
                            class="pp-pipeline-btn"
                            [class.pp-pipeline-active]="selectedId() === pipeline.id"
                            (click)="selectedId.set(pipeline.id)">
                            {{ pipeline.name }}
                        </button>
                    }
                </div>

                <!-- Main: Selected pipeline -->
                <div class="pp-main">
                    @if (selectedPipeline(); as pipeline) {
                        <div class="pp-header">
                            <h2 class="pp-title">{{ pipeline.name }}</h2>
                            <p class="pp-description">{{ pipeline.description }}</p>
                            <span class="pp-category">{{ pipeline.category }}</span>
                        </div>

                        <!-- Nodes -->
                        <div class="pp-nodes">
                            @for (node of uniqueStages(pipeline); track node.slug + node.stageNumber) {
                                <div class="pp-stage">
                                    @if ($index > 0 && hasEdgeTo(pipeline, node.slug)) {
                                        <div class="pp-edge-arrow">
                                            <svg width="24" height="32" viewBox="0 0 24 32">
                                                <line x1="12" y1="0" x2="12" y2="24" stroke="var(--warm-300)" stroke-width="2"/>
                                                <polygon points="6,24 18,24 12,32" fill="var(--warm-300)"/>
                                            </svg>
                                        </div>
                                    }
                                    <button
                                        class="pp-node"
                                        [class.pp-node-conditional]="node.isConditional"
                                        (click)="openPrompt(node.slug)">
                                        <div class="pp-node-stage">Stage {{ node.stageNumber }}</div>
                                        <div class="pp-node-label">{{ node.label }}</div>
                                        @if (node.isConditional && node.conditionLabel) {
                                            <div class="pp-node-condition">{{ node.conditionLabel }}</div>
                                        }
                                    </button>
                                </div>
                            }
                        </div>
                    } @else {
                        <div class="pp-empty">Select a pipeline to view its flow</div>
                    }
                </div>
            </div>
        </div>
    `,
    styles: [`
        .pp-container { max-width: 1200px; margin: 0 auto; }

        .pp-layout {
            display: grid;
            grid-template-columns: 200px 1fr;
            gap: 2rem;
            min-height: 400px;
        }

        /* ── Sidebar ─────────────────────────────────── */

        .pp-sidebar {
            display: flex;
            flex-direction: column;
            gap: 0.25rem;
        }

        .pp-sidebar-label {
            font-size: 0.625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.12em;
            color: var(--muted);
            padding: 0.5rem;
            margin-bottom: 0.5rem;
        }

        .pp-pipeline-btn {
            text-align: left;
            padding: 0.625rem 0.75rem;
            font-size: 0.8125rem;
            font-weight: 500;
            border: none;
            background: none;
            border-radius: 8px;
            color: var(--stone);
            cursor: pointer;
            transition: all 0.15s;
        }

        .pp-pipeline-btn:hover {
            background: var(--warm-50);
            color: var(--charcoal);
        }

        .pp-pipeline-active {
            background: rgba(184, 115, 51, 0.08) !important;
            color: var(--copper) !important;
        }

        /* ── Main ────────────────────────────────────── */

        .pp-main {
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 1.5rem;
        }

        .pp-header {
            margin-bottom: 2rem;
        }

        .pp-title {
            font-size: 1.125rem;
            font-weight: 600;
            color: var(--charcoal);
            margin: 0 0 0.375rem;
        }

        .pp-description {
            font-size: 0.8125rem;
            color: var(--stone);
            margin: 0 0 0.5rem;
            line-height: 1.5;
        }

        .pp-category {
            font-size: 0.625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--copper);
            background: rgba(184, 115, 51, 0.08);
            padding: 0.125rem 0.5rem;
            border-radius: 4px;
        }

        /* ── Nodes ────────────────────────────────────── */

        .pp-nodes {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 0;
        }

        .pp-stage {
            display: flex;
            flex-direction: column;
            align-items: center;
        }

        .pp-edge-arrow {
            margin: 0.25rem 0;
        }

        .pp-node {
            min-width: 200px;
            padding: 1rem 1.25rem;
            border: 2px solid var(--border-subtle);
            border-radius: 10px;
            background: var(--white);
            cursor: pointer;
            transition: all 0.15s;
            text-align: center;
        }

        .pp-node:hover {
            border-color: var(--copper);
            box-shadow: 0 2px 8px rgba(184, 115, 51, 0.1);
        }

        .pp-node-conditional {
            border-style: dashed;
        }

        .pp-node-stage {
            font-size: 0.5625rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.1em;
            color: var(--muted);
            margin-bottom: 0.25rem;
        }

        .pp-node-label {
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--charcoal);
        }

        .pp-node-condition {
            font-size: 0.625rem;
            color: var(--warm-400);
            margin-top: 0.375rem;
            font-style: italic;
        }

        .pp-empty {
            text-align: center;
            padding: 4rem;
            color: var(--muted);
            font-size: 0.875rem;
        }
    `],
})
export class PromptPipelineComponent {
    state = inject(PromptStudioStateService);
    private router = inject(Router);

    selectedId = signal('');

    selectedPipeline = computed(() => {
        const id = this.selectedId();
        const pipelines = this.state.pipelines();
        if (id) return pipelines.find(p => p.id === id) || null;
        return pipelines[0] || null;
    });

    /** Get unique stages (deduplicate system/user pairs by slug+stageNumber). */
    uniqueStages(pipeline: PipelineDefinition) {
        const seen = new Set<string>();
        return pipeline.nodes.filter(n => {
            const key = `${n.slug}:${n.stageNumber}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return n.role === 'system'; // Show system nodes (or user if no system)
        });
    }

    hasEdgeTo(pipeline: PipelineDefinition, slug: string): boolean {
        return pipeline.edges.some(e => e.to === slug);
    }

    openPrompt(slug: string): void {
        this.router.navigate(['/', slug]);
    }
}
