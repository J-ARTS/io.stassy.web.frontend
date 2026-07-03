// ============================================================================
// VARIABLE DETECTION SERVICE — {{variable}} extraction and resolution
// ============================================================================
// Handles template variable parsing, token estimation, and variable presets
// stored in localStorage. Root-provided utility used across the editor.

import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

const VARIABLE_REGEX = /\{\{(\w+)\}\}/g;
const PRESET_KEY_PREFIX = 'prompt-studio:presets:';
const LAST_VALUES_KEY_PREFIX = 'prompt-studio:last-values:';

@Injectable({ providedIn: 'root' })
export class VariableDetectionService {
    private platformId = inject(PLATFORM_ID);

    // ── Variable Extraction ──────────────────────────────────────────────

    /** Extract unique {{variable}} names from template text. */
    extractVariables(text: string): string[] {
        const matches = new Set<string>();
        let match: RegExpExecArray | null;
        const regex = new RegExp(VARIABLE_REGEX.source, 'g');
        while ((match = regex.exec(text)) !== null) {
            matches.add(match[1]);
        }
        return Array.from(matches);
    }

    /** Extract variables from multiple template texts and merge (deduplicate). */
    extractVariablesFromMultiple(...texts: (string | null | undefined)[]): string[] {
        const all = new Set<string>();
        for (const text of texts) {
            if (text) {
                for (const v of this.extractVariables(text)) {
                    all.add(v);
                }
            }
        }
        return Array.from(all);
    }

    // ── Resolution ───────────────────────────────────────────────────────

    /** Replace {{variable}} placeholders with values. Unresolved vars stay as-is. */
    resolve(template: string, vars: Record<string, string>): string {
        return template.replace(VARIABLE_REGEX, (match, key: string) => {
            return key in vars ? vars[key] : match;
        });
    }

    // ── Token Estimation ─────────────────────────────────────────────────

    /** Rough token count estimate (~4 characters per token). */
    estimateTokens(text: string): number {
        return Math.ceil(text.length / 4);
    }

    // ── Presets (localStorage) ───────────────────────────────────────────

    /** Save a named preset for a prompt slug. */
    savePreset(promptSlug: string, name: string, vars: Record<string, string>): void {
        if (!isPlatformBrowser(this.platformId)) return;
        const presets = this.loadPresets(promptSlug);
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        presets.push({ id, name, promptSlug, variables: vars, createdAt: new Date().toISOString() });
        try {
            localStorage.setItem(`${PRESET_KEY_PREFIX}${promptSlug}`, JSON.stringify(presets));
        } catch { /* localStorage full or unavailable */ }
    }

    /** Load all presets for a prompt slug. */
    loadPresets(promptSlug: string): Array<{ id: string; name: string; promptSlug: string; variables: Record<string, string>; createdAt: string }> {
        if (!isPlatformBrowser(this.platformId)) return [];
        try {
            const raw = localStorage.getItem(`${PRESET_KEY_PREFIX}${promptSlug}`);
            return raw ? JSON.parse(raw) : [];
        } catch { return []; }
    }

    /** Delete a preset by ID. */
    deletePreset(promptSlug: string, presetId: string): void {
        if (!isPlatformBrowser(this.platformId)) return;
        const presets = this.loadPresets(promptSlug).filter(p => p.id !== presetId);
        try {
            localStorage.setItem(`${PRESET_KEY_PREFIX}${promptSlug}`, JSON.stringify(presets));
        } catch { /* ignore */ }
    }

    /** Get the last used variable values for a prompt slug. */
    getLastUsedValues(promptSlug: string): Record<string, string> {
        if (!isPlatformBrowser(this.platformId)) return {};
        try {
            const raw = localStorage.getItem(`${LAST_VALUES_KEY_PREFIX}${promptSlug}`);
            return raw ? JSON.parse(raw) : {};
        } catch { return {}; }
    }

    /** Save the last used variable values for a prompt slug. */
    saveLastUsedValues(promptSlug: string, vars: Record<string, string>): void {
        if (!isPlatformBrowser(this.platformId)) return;
        try {
            localStorage.setItem(`${LAST_VALUES_KEY_PREFIX}${promptSlug}`, JSON.stringify(vars));
        } catch { /* ignore */ }
    }
}
