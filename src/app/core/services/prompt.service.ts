// ============================================================================
// PROMPT SERVICE — Frontend access to centralized prompt templates
// ============================================================================
// Fetches prompt templates from the backend prompt registry API and caches
// them in memory. Provides variable resolution for template placeholders.
//
// Usage:
//   const template = await promptService.getTemplate('wizard.voice-dna.identity-to-voice', 'system');
//   const resolved = promptService.resolve(template, { brandName: 'STASSY' });

import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

// ── Types ────────────────────────────────────────────────────────────────────

export interface PromptTemplate {
    id: number;
    slug: string;
    role: string;
    name: string;
    description: string | null;
    templateText: string;
    version: number;
    isActive: boolean;
    metadataJson: Record<string, unknown> | null;
    createdAt: string;
    updatedAt: string;
    labels?: PromptLabel[];
}

export interface PromptLabel {
    id: number;
    slug: string;
    name: string;
    color: string | null;
}

// ── API Configuration ────────────────────────────────────────────────────────

const API_BASE = '/v1/prompts';

// ── Service ──────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class PromptService {
    private http = inject(HttpClient);
    private platformId = inject(PLATFORM_ID);

    /** In-memory cache: "slug:role" → template text. */
    private cache = new Map<string, string>();

    /**
     * Get a prompt template's text by slug and role.
     * Cached after first fetch — no TTL (templates rarely change at runtime).
     */
    async getTemplate(slug: string, role: string): Promise<string> {
        if (!isPlatformBrowser(this.platformId)) return '';

        const key = `${slug}:${role}`;
        const cached = this.cache.get(key);
        if (cached !== undefined) return cached;

        try {
            const response = await firstValueFrom(
                this.http.get<{ data: PromptTemplate }>(`${API_BASE}/${slug}/${role}`),
            );
            const text = response.data.templateText;
            this.cache.set(key, text);
            return text;
        } catch (err) {
            console.error(`[PromptService] Failed to load template ${slug}/${role}:`, err);
            return '';
        }
    }

    /**
     * Replace {{variable}} placeholders in a template string.
     * Unresolved variables are left as-is.
     */
    resolve(template: string, vars: Record<string, string>): string {
        return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
            return key in vars ? vars[key] : match;
        });
    }

    /**
     * Convenience: fetch template + resolve variables in one call.
     */
    async resolveTemplate(slug: string, role: string, vars: Record<string, string>): Promise<string> {
        const template = await this.getTemplate(slug, role);
        return this.resolve(template, vars);
    }

    /**
     * Get all prompt templates, optionally filtered by label slug.
     */
    async getAllTemplates(labelSlug?: string): Promise<PromptTemplate[]> {
        if (!isPlatformBrowser(this.platformId)) return [];

        try {
            const params = labelSlug ? `?label=${encodeURIComponent(labelSlug)}` : '';
            const response = await firstValueFrom(
                this.http.get<{ data: PromptTemplate[] }>(`${API_BASE}${params}`),
            );
            return response.data;
        } catch (err) {
            console.error('[PromptService] Failed to load templates:', err);
            return [];
        }
    }

    /**
     * Get all available labels.
     */
    async getLabels(): Promise<PromptLabel[]> {
        if (!isPlatformBrowser(this.platformId)) return [];

        try {
            const response = await firstValueFrom(
                this.http.get<{ data: PromptLabel[] }>(`${API_BASE}/labels`),
            );
            return response.data;
        } catch (err) {
            console.error('[PromptService] Failed to load labels:', err);
            return [];
        }
    }

    /**
     * Clear the template cache (e.g. after admin updates a prompt).
     */
    clearCache(): void {
        this.cache.clear();
    }
}
