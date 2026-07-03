// ============================================================================
// AUDIT COMPONENT — Top-level audit log page with tabbed navigation
// ============================================================================
// Central hub for reviewing all translation-related audit events.
// Displays stat cards, enforces admin-only access, and delegates to
// specialised child tabs (approvals, memory decisions, imports, playbook
// changes, workflow events). Also provides per-tab CSV export.

import { Component, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuditService } from './audit.service';
import { AuditApprovalsTabComponent } from './audit-approvals-tab.component';
import { AuditDecisionsTabComponent } from './audit-decisions-tab.component';
// AuditImportsTabComponent removed — import events are now in the unified timeline
import { AuditPlaybookTabComponent } from './audit-playbook-tab.component';
import { AuditWorkflowTabComponent } from './audit-workflow-tab.component';
import { AuditUnifiedTabComponent } from './audit-unified-tab.component';
import { WorkspaceService } from '../workspace/workspace.service';

/** Union of all valid audit tab identifiers used for navigation. */
type AuditTab = 'timeline' | 'approvals' | 'decisions' | 'playbook-changes' | 'workflow';

@Component({
    selector: 'app-audit',
    standalone: true,
    imports: [
        CommonModule,
        AuditApprovalsTabComponent,
        AuditDecisionsTabComponent,
        AuditPlaybookTabComponent,
        AuditWorkflowTabComponent,
        AuditUnifiedTabComponent
    ],
    template: `
        <div class="page">
            @if (!canAccess()) {
                <!-- No Access -->
                <div class="empty-state">
                    <div class="empty-icon">
                        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                            <path d="M12 15v.01M12 12v.01M12 9v.01M12 3c7.2 0 9 1.8 9 9s-1.8 9-9 9-9-1.8-9-9 1.8-9 9-9z"/>
                        </svg>
                    </div>
                    <h2>Workspace Access Required</h2>
                    <p>Join a workspace to view the audit log.</p>
                </div>
            } @else {
                <!-- Insight stat cards -->
                <section class="audit-hero" aria-label="Audit overview">
                    <article class="audit-stat-card audit-stat-card--approvals">
                        <div class="audit-stat-head">
                            <span class="audit-stat-icon audit-stat-icon--approvals" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/>
                                </svg>
                            </span>
                            <div class="audit-stat-copy">
                                <span class="audit-stat-label">Approvals</span>
                                <span class="audit-stat-hint">Requests approved by reviewers</span>
                            </div>
                        </div>
                        <div class="audit-stat-visual" aria-hidden="true">
                            <span class="audit-stat-ring">
                                <span class="audit-stat-value">{{ totalApprovals() }}</span>
                            </span>
                        </div>
                        <div class="audit-stat-pill">
                            <span class="audit-stat-pill-icon" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3v8z"/>
                                    <path d="M9 12l2 2 4-4"/>
                                </svg>
                            </span>
                            <span>Awaiting proposal resolution</span>
                        </div>
                    </article>

                    <article class="audit-stat-card audit-stat-card--decisions">
                        <div class="audit-stat-head">
                            <span class="audit-stat-icon audit-stat-icon--decisions" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 6.25C10.83 5.48 9.25 5 7.5 5S4.17 5.48 3 6.25v13C4.17 18.48 5.75 18 7.5 18s3.33.48 4.5 1.25m0-13C13.17 5.48 14.75 5 16.5 5S19.83 5.48 21 6.25v13C19.83 18.48 18.25 18 16.5 18s-3.33.48-4.5 1.25m0-13v13"/>
                                </svg>
                            </span>
                            <div class="audit-stat-copy">
                                <span class="audit-stat-label">Memory Decisions</span>
                                <span class="audit-stat-hint">Decisions logged to system memory</span>
                            </div>
                        </div>
                        <div class="audit-stat-visual" aria-hidden="true">
                            <span class="audit-stat-ring">
                                <span class="audit-stat-value">{{ totalDecisions() }}</span>
                            </span>
                        </div>
                        <div class="audit-stat-pill">
                            <span class="audit-stat-pill-icon" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 6.25C10.83 5.48 9.25 5 7.5 5S4.17 5.48 3 6.25v13C4.17 18.48 5.75 18 7.5 18s3.33.48 4.5 1.25m0-13C13.17 5.48 14.75 5 16.5 5S19.83 5.48 21 6.25v13C19.83 18.48 18.25 18 16.5 18s-3.33.48-4.5 1.25m0-13v13"/>
                                </svg>
                            </span>
                            <span>Building a smarter, knowledge memory</span>
                        </div>
                    </article>

                    <article class="audit-stat-card audit-stat-card--playbook">
                        <div class="audit-stat-head">
                            <span class="audit-stat-icon audit-stat-icon--playbook" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                                    <polyline points="14 2 14 8 20 8"/><path d="M12 18v-6M9 15l3 3 3-3"/>
                                </svg>
                            </span>
                            <div class="audit-stat-copy">
                                <span class="audit-stat-label">Playbook Changes</span>
                                <span class="audit-stat-hint">Edits to playbooks or triggers</span>
                            </div>
                        </div>
                        <div class="audit-stat-visual" aria-hidden="true">
                            <span class="audit-stat-ring">
                                <span class="audit-stat-value">{{ totalPlaybookChanges() }}</span>
                            </span>
                        </div>
                        <div class="audit-stat-pill">
                            <span class="audit-stat-pill-icon" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/>
                                    <path d="M19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14z"/>
                                </svg>
                            </span>
                            <span>Keeping your playbooks up to date</span>
                        </div>
                    </article>
                </section>

                <!-- Shell: tabs + content -->
                <div class="audit-shell">
                    <div class="audit-tabs-bar" role="tablist">
                        <div class="tab-group">
                            <button
                                class="tab-btn"
                                [class.active]="activeTab() === 'timeline'"
                                role="tab"
                                [attr.aria-selected]="activeTab() === 'timeline'"
                                (click)="activeTab.set('timeline')"
                            >
                                <span>Timeline</span>
                            </button>
                            <button
                                class="tab-btn"
                                [class.active]="activeTab() === 'approvals'"
                                role="tab"
                                [attr.aria-selected]="activeTab() === 'approvals'"
                                (click)="activeTab.set('approvals')"
                            >
                                <span>Approvals</span>
                                <span class="tab-count">{{ totalApprovals() }}</span>
                            </button>
                            <button
                                class="tab-btn"
                                [class.active]="activeTab() === 'decisions'"
                                role="tab"
                                [attr.aria-selected]="activeTab() === 'decisions'"
                                (click)="activeTab.set('decisions')"
                            >
                                <span>Memory Decisions</span>
                                <span class="tab-count">{{ totalDecisions() }}</span>
                            </button>
                            <button
                                class="tab-btn"
                                [class.active]="activeTab() === 'playbook-changes'"
                                role="tab"
                                [attr.aria-selected]="activeTab() === 'playbook-changes'"
                                (click)="activeTab.set('playbook-changes')"
                            >
                                <span>Playbook Changes</span>
                                <span class="tab-count">{{ totalPlaybookChanges() }}</span>
                            </button>
                            <button
                                class="tab-btn"
                                [class.active]="activeTab() === 'workflow'"
                                role="tab"
                                [attr.aria-selected]="activeTab() === 'workflow'"
                                (click)="activeTab.set('workflow')"
                            >
                                <span>Workflow</span>
                            </button>
                        </div>
                        <div class="audit-actions">
                            <button class="audit-action-btn" (click)="exportCurrentTab()">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/>
                                </svg>
                                <span>Export {{ getExportLabel() }}</span>
                            </button>
                            <button class="audit-action-btn audit-action-btn--pdf" (click)="openPdfReport()">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                                    <polyline points="14 2 14 8 20 8"/>
                                </svg>
                                <span>PDF Report</span>
                            </button>
                        </div>
                    </div>

                    <!-- Tab Content -->
                    <div class="tab-content">
                        @switch (activeTab()) {
                            @case ('timeline') {
                                <app-audit-unified-tab />
                            }
                            @case ('approvals') {
                                <app-audit-approvals-tab />
                            }
                            @case ('decisions') {
                                <app-audit-decisions-tab />
                            }
                            @case ('playbook-changes') {
                                <app-audit-playbook-tab />
                            }
                            @case ('workflow') {
                                <app-audit-workflow-tab />
                            }
                        }
                    </div>
                </div>
            }
        </div>
    `,
    styles: [`
        .page {
            --audit-control-size: var(--control-size, 2.75rem);
            --audit-icon-size: var(--control-icon-size, 1.2rem);
            --audit-icon-small: var(--control-icon-small, 1rem);
            --audit-control-font: var(--doc-control-font, var(--record-control-font, var(--control-font, 12px)));
            max-width: 1400px;
            padding: var(--space-6) var(--space-8);
            color: var(--text-secondary, #6b7078);
        }

        /* ── Insight stat cards ── */
        .audit-hero {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 1.35rem;
            margin-bottom: 1.5rem;
        }
        .audit-stat-card {
            --audit-stat-accent: #5E8C6A;
            --audit-stat-accent-rgb: 94, 140, 106;
            --audit-stat-glow: rgba(94, 140, 106, 0.14);
            position: relative;
            display: flex;
            flex-direction: column;
            justify-content: flex-start;
            min-height: 24.25rem;
            padding: 1.75rem 1.85rem 1.55rem;
            border: 1px solid rgba(26, 21, 18, 0.08);
            border-radius: 32px;
            background:
                radial-gradient(circle at 82% 18%, var(--audit-stat-glow), transparent 32%),
                linear-gradient(145deg, rgba(255, 255, 255, 0.98), rgba(250, 247, 242, 0.92));
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.78) inset,
                0 34px 76px -52px rgba(45, 39, 28, 0.32),
                0 9px 28px -24px rgba(45, 39, 28, 0.2);
            backdrop-filter: blur(var(--glass-blur-md));
            -webkit-backdrop-filter: blur(var(--glass-blur-md));
            overflow: hidden;
        }
        .audit-stat-card::after {
            content: "";
            position: absolute;
            pointer-events: none;
            top: 2.25rem;
            right: 2rem;
            width: 2.55rem;
            height: 2.25rem;
            background-image: radial-gradient(circle, rgba(var(--audit-stat-accent-rgb), 0.5) 1px, transparent 1.2px);
            background-size: 0.62rem 0.62rem;
            opacity: 0.5;
        }
        .audit-stat-card--approvals {
            --audit-stat-accent: #2f6c4f;
            --audit-stat-accent-rgb: 47, 108, 79;
            --audit-stat-glow: rgba(47, 108, 79, 0.11);
        }
        .audit-stat-card--decisions {
            --audit-stat-accent: var(--copper, #B87333);
            --audit-stat-accent-rgb: 184, 115, 51;
            --audit-stat-glow: rgba(184, 115, 51, 0.13);
        }
        .audit-stat-card--decisions::after {
            background-image: radial-gradient(circle, rgba(var(--audit-stat-accent-rgb), 0.44) 0.95px, transparent 1.15px);
        }
        .audit-stat-card--playbook {
            --audit-stat-accent: #4d36a9;
            --audit-stat-accent-rgb: 77, 54, 169;
            --audit-stat-glow: rgba(112, 85, 255, 0.16);
        }
        .audit-stat-head {
            position: relative;
            z-index: 1;
            display: flex;
            align-items: center;
            gap: 1.05rem;
            min-width: 0;
        }
        .audit-stat-value {
            position: relative;
            z-index: 1;
            align-self: center;
            font-size: 80px;
            font-weight: 500;
            line-height: 1;
            letter-spacing: 0;
            color: var(--audit-stat-accent);
            transform: translateY(-0.02em);
        }
        .audit-stat-visual {
            position: relative;
            z-index: 1;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 12.6rem;
            margin: 0.45rem 0 0.65rem;
        }
        .audit-stat-visual::before,
        .audit-stat-visual::after {
            content: "";
            position: absolute;
            top: 52%;
            width: 5.8rem;
            height: 3.75rem;
            transform: translateY(-50%);
            background-image: radial-gradient(circle, rgba(var(--audit-stat-accent-rgb), 0.44) 1.3px, transparent 1.55px);
            background-size: 0.82rem 0.82rem;
            opacity: 0.5;
        }
        .audit-stat-visual::before { left: 0.4rem; }
        .audit-stat-visual::after { right: 0.4rem; }
        .audit-stat-ring {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 9.75rem;
            height: 9.75rem;
            border-radius: 50%;
            background:
                conic-gradient(from 286deg, rgba(var(--audit-stat-accent-rgb), 0.84) 0 44deg, rgba(var(--audit-stat-accent-rgb), 0.16) 44deg 360deg);
            box-shadow:
                0 0 0 1px rgba(var(--audit-stat-accent-rgb), 0.04) inset,
                0 0 0 1.05rem rgba(var(--audit-stat-accent-rgb), 0.03),
                0 24px 64px -36px rgba(var(--audit-stat-accent-rgb), 0.76);
        }
        .audit-stat-ring::before {
            content: "";
            position: absolute;
            inset: 0.72rem;
            border-radius: inherit;
            background:
                radial-gradient(circle at 50% 38%, rgba(var(--audit-stat-accent-rgb), 0.1), transparent 62%),
                rgba(255, 255, 255, 0.96);
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.82) inset;
        }
        .audit-stat-pill {
            position: relative;
            z-index: 1;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            align-self: center;
            gap: 0.8rem;
            max-width: min(100%, 21rem);
            min-height: 2.75rem;
            padding: 0 1.2rem;
            border-radius: 999px;
            background: linear-gradient(90deg, rgba(var(--audit-stat-accent-rgb), 0.1), rgba(var(--audit-stat-accent-rgb), 0.055));
            color: #30343a;
            font-size: var(--audit-control-font);
            font-weight: 800;
            line-height: 1.25;
            text-align: center;
            box-shadow: 0 18px 44px -36px rgba(var(--audit-stat-accent-rgb), 0.48);
        }
        .audit-stat-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 3.75rem;
            width: 3.75rem;
            height: 3.75rem;
            border-radius: 1rem;
            background: rgba(var(--audit-stat-accent-rgb), 0.12);
            color: var(--audit-stat-accent);
        }
        .audit-stat-icon svg {
            width: 2rem;
            height: 2rem;
        }
        .audit-stat-pill-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 1.4rem;
            width: 1.4rem;
            height: 1.4rem;
            color: var(--audit-stat-accent);
        }
        .audit-stat-pill-icon svg {
            width: 1.4rem;
            height: 1.4rem;
        }
        .audit-stat-copy {
            display: flex;
            flex-direction: column;
            gap: 0.35rem;
            min-width: 0;
        }
        .audit-stat-label {
            font-size: 18px;
            line-height: 1.15;
            font-weight: 800;
            color: #30343a;
        }
        .audit-stat-hint {
            font-size: var(--audit-control-font);
            line-height: 1.45;
            font-weight: 600;
            color: #6b7078;
        }

        /* ── Empty state ── */
        .empty-state {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 5rem 2rem;
            text-align: center;
        }
        .empty-icon {
            width: 120px;
            height: 120px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: var(--warm-100);
            border-radius: 24px;
            margin-bottom: var(--space-6);
            color: var(--muted);
        }
        .empty-state h2 {
            font-family: var(--font-display);
            font-size: var(--text-xl);
            font-weight: 500;
            color: var(--charcoal);
            margin: 0 0 var(--space-2) 0;
        }
        .empty-state p {
            font-size: var(--text-base);
            color: var(--muted);
            max-width: 400px;
            margin: 0;
        }

        /* ── Shell ── */
        .audit-shell {
            position: relative;
            border: 1px solid rgba(255, 255, 255, 0.76);
            border-radius: 28px;
            background: rgba(255, 255, 255, 0.92);
            color: var(--text-secondary, #6b7078);
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.64) inset,
                0 30px 74px -42px rgba(45, 39, 28, 0.2),
                0 6px 18px -12px rgba(45, 39, 28, 0.08);
            backdrop-filter: blur(var(--glass-blur-md));
            -webkit-backdrop-filter: blur(var(--glass-blur-md));
            overflow: visible;
        }

        /* ── Tabs bar ── */
        .audit-tabs-bar {
            display: flex;
            align-items: stretch;
            justify-content: space-between;
            gap: 1.5rem;
            min-height: 80px;
            height: 80px;
            padding: 0 1.75rem;
            box-shadow: inset 0 -1px 0 rgba(11, 13, 16, 0.08);
        }
        .tab-group {
            display: flex;
            align-items: stretch;
            gap: 2.35rem;
            flex: 1 1 auto;
            min-width: 0;
            overflow-x: auto;
            scrollbar-width: none;
        }
        .tab-group::-webkit-scrollbar { display: none; }
        .tab-btn {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 0.55rem;
            min-height: 80px;
            padding: 0 0.9rem;
            border-top: 1px solid transparent;
            border-right: 1px solid transparent;
            border-left: 1px solid transparent;
            border-bottom: 0;
            border-radius: 0;
            background: transparent;
            color: #686d78;
            font: inherit;
            font-size: 16px;
            font-weight: 800;
            letter-spacing: 0;
            white-space: nowrap;
            cursor: pointer;
            box-shadow: none;
            transition: color var(--duration-fast, 150ms) ease, background-color var(--duration-fast, 150ms) ease;
        }
        .tab-btn::after {
            content: '';
            position: absolute;
            left: 0;
            right: 0;
            bottom: -1px;
            height: 3px;
            border-radius: 999px 999px 0 0;
            background: transparent;
            transition: background-color var(--duration-fast, 150ms) ease;
        }
        .tab-btn:hover:not(.active) {
            color: #30343a;
            background: transparent;
        }
        .tab-btn.active { color: var(--copper, #B87333); }
        .tab-btn.active::after { background: var(--copper, #B87333); }
        .tab-count {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 1.7rem;
            height: 1.7rem;
            padding: 0 0.5rem;
            border-radius: 999px;
            background: rgba(107, 112, 120, 0.1);
            color: #686d78;
            font-size: 0.9rem;
            font-weight: 800;
        }
        .tab-btn.active .tab-count {
            background: rgba(184, 115, 51, 0.14);
            color: var(--copper, #B87333);
        }

        /* ── Export actions ── */
        .audit-actions {
            display: inline-flex;
            align-items: center;
            gap: 0.6rem;
            flex: 0 0 auto;
            align-self: center;
        }
        .audit-action-btn {
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            min-height: var(--audit-control-size);
            padding: 0 1rem;
            border: 1px solid var(--glass-surface-border);
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.7);
            color: #6b7078;
            font: inherit;
            font-size: var(--audit-control-font);
            font-weight: 800;
            white-space: nowrap;
            cursor: pointer;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
            transition: border-color var(--duration-fast, 150ms) ease, color var(--duration-fast, 150ms) ease, background-color var(--duration-fast, 150ms) ease, box-shadow var(--duration-fast, 150ms) ease;
        }
        .audit-action-btn svg {
            width: var(--audit-icon-small);
            height: var(--audit-icon-small);
        }
        .audit-action-btn:hover {
            border-color: rgba(184, 115, 51, 0.22);
            color: #6b7078;
            background: rgba(255, 255, 255, 0.9);
            box-shadow: 0 12px 28px -22px rgba(154, 95, 39, 0.38);
        }

        /* ── Tab content ── */
        .tab-content {
            padding: 0;
            min-height: 400px;
            overflow: visible;
        }

        /* ── Responsive ── */
        @media (max-width: 960px) {
            .audit-hero { grid-template-columns: 1fr; }
            .audit-stat-card { min-height: 21.5rem; }
        }
        @media (max-width: 768px) {
            .page { padding: var(--space-4); }
            .audit-stat-card {
                min-height: 19.5rem;
                padding: 1.55rem;
                border-radius: 28px;
            }
            .audit-stat-value { font-size: 3.8rem; }
            .audit-stat-visual {
                min-height: 9.5rem;
                margin-top: 0.65rem;
            }
            .audit-stat-visual::before,
            .audit-stat-visual::after {
                width: 3.6rem;
                opacity: 0.34;
            }
            .audit-stat-ring {
                width: 7rem;
                height: 7rem;
            }
            .audit-stat-icon {
                flex-basis: 3.1rem;
                width: 3.1rem;
                height: 3.1rem;
            }
            .audit-stat-icon svg {
                width: 1.55rem;
                height: 1.55rem;
            }
            .audit-tabs-bar { flex-direction: column; align-items: stretch; gap: 0; padding: 0 1rem; }
            .audit-actions { padding: 0.75rem 0; }
            .audit-action-btn { flex: 1 1 auto; }
            .tab-content { padding: 0; }
        }
    `]
})
/**
 * AuditComponent — Top-level audit log page with tabbed sub-views.
 *
 * - Displays summary statistics (approvals, decisions, imports, playbook changes) above the tabs.
 * - Gates the entire view behind admin-only access via `canAccess`.
 * - Renders one of five child tab components based on `activeTab`.
 * - Supports per-tab CSV export for offline review.
 */
export class AuditComponent {
    private auditService = inject(AuditService);
    private workspaceService = inject(WorkspaceService);

    /** Currently selected tab — drives which child component is rendered. */
    activeTab = signal<AuditTab>('timeline');

    /** Whether the current user can view audit logs (all workspace members). */
    canAccess = this.auditService.canAccessAudit;

    /** Total number of translation approval records. */
    totalApprovals = this.auditService.totalApprovals;

    /** Total number of translation memory decision records. */
    totalDecisions = this.auditService.totalDecisions;

    /** Total number of decision import batch records. */

    /** Total number of playbook change records. */
    totalPlaybookChanges = this.auditService.totalPlaybookChanges;

    /**
     * Returns a human-readable label for the currently active tab,
     * used in the export button text (e.g. "Export Approvals").
     *
     * @returns Display label corresponding to the active tab
     */
    getExportLabel(): string {
        const labels: Record<AuditTab, string> = {
            timeline: 'Timeline',
            approvals: 'Approvals',
            decisions: 'Decisions',
            'playbook-changes': 'Playbook Changes',
            workflow: 'Workflow Events',
        };
        return labels[this.activeTab()];
    }

    /**
     * Exports the data for the currently active tab as a CSV download.
     * Delegates to the appropriate AuditService export method based on
     * the active tab, then triggers a browser file download.
     * Workflow tab export is not yet implemented (data comes from backend API).
     */
    /** Open printable PDF audit report in new tab. */
    openPdfReport(): void {
        const wsId = this.workspaceService.workspace().id || 'default';
        window.open(`/v1/workspaces/${encodeURIComponent(wsId)}/audit/report?days=30`, '_blank');
    }

    exportCurrentTab(): void {
        const tab = this.activeTab();
        let csv: string;
        let filename: string;

        switch (tab) {
            case 'timeline': {
                // Backend streaming CSV export
                const wsId = this.workspaceService.workspace().id || 'default';
                const url = `/v1/workspaces/${encodeURIComponent(wsId)}/audit/export/csv`;
                window.open(url, '_blank');
                return;
            }
            case 'approvals':
                csv = this.auditService.exportApprovalsToCSV({});
                filename = 'approvals-export.csv';
                break;
            case 'decisions':
                csv = this.auditService.exportDecisionsToCSV({});
                filename = 'memory-decisions-export.csv';
                break;
            case 'playbook-changes':
                csv = this.auditService.exportPlaybookChangesToCSV({});
                filename = 'playbook-changes-export.csv';
                break;
            case 'workflow':
                // Workflow export is not yet implemented (loaded from backend API)
                return;
        }

        this.downloadCSV(csv, filename);
    }

    /**
     * Creates a Blob from CSV content and triggers a browser file download.
     *
     * @param content — Raw CSV string to write to the file
     * @param filename — Suggested download filename (e.g. "approvals-export.csv")
     */
    private downloadCSV(content: string, filename: string): void {
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        URL.revokeObjectURL(link.href);
    }
}
