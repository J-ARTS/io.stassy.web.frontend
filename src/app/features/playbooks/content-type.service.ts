/**
 * ContentTypeService — Workspace-scoped custom content type management.
 *
 * Manages the lifecycle of custom content types (beyond the built-in set like
 * marketing, legal, manual, etc.). Custom types are persisted via the backend
 * and cached locally in a signal for reactive UI updates.
 *
 * Provided in root — shared across all playbook forms and listing pages.
 */
import { Injectable, signal, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

/**
 * A workspace-scoped custom content type record, persisted in the backend.
 */
export interface CustomContentType {
    /** Server-generated unique identifier. */
    id: string;
    /** Workspace this content type belongs to. */
    workspaceId: string;
    /** User-facing content type name (e.g. "Medical Device Labeling"). */
    label: string;
    /** Optional longer description of what this content type covers. */
    description: string;
    /** Auth user ID of the person who created this content type. */
    createdByUserId: string;
    /** ISO 8601 creation timestamp. */
    createdAt: string;
}
@Injectable({ providedIn: 'root' })
export class ContentTypeService {
    private api = inject(ApiService);

    /** Whether initial load has completed (prevents redundant fetches). */
    private loaded = false;

    /** Reactive list of custom content types for the current workspace. */
    readonly customTypes = signal<CustomContentType[]>([]);

    /** Load custom content types from backend (idempotent) */
    async loadCustomTypes(): Promise<void> {
        if (this.loaded) return;
        try {
            const types = await firstValueFrom(
                this.api.get<CustomContentType[]>('/content-types')
            );
            this.customTypes.set(types);
        } catch (err) {
            console.error('[ContentTypeService] Failed to load custom content types:', err);
        } finally {
            this.loaded = true;
        }
    }

    /** Force reload (e.g., after creating a new type) */
    async reload(): Promise<void> {
        this.loaded = false;
        await this.loadCustomTypes();
    }

    /**
     * Create a new custom content type and add it to the local cache.
     *
     * @param label — Display name for the content type
     * @param description — Optional description text
     * @returns The created CustomContentType, or null on failure
     */
    async create(label: string, description = ''): Promise<CustomContentType | null> {
        try {
            const created = await firstValueFrom(
                this.api.post<CustomContentType>('/content-types', { label, description })
            );
            // Update local cache
            this.customTypes.update(current => {
                // Avoid duplicates (idempotent POST may return existing)
                if (current.some(t => t.id === created.id)) return current;
                return [...current, created].sort((a, b) =>
                    a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })
                );
            });
            return created;
        } catch (err) {
            console.error('[ContentTypeService] Failed to create custom content type:', err);
            return null;
        }
    }

    /**
     * Delete a custom content type from the backend and local cache.
     *
     * @param id — Server ID of the content type to remove
     * @returns True if deletion succeeded, false on error
     */
    async remove(id: string): Promise<boolean> {
        try {
            await firstValueFrom(this.api.delete(`/content-types/${id}`));
            this.customTypes.update(current => current.filter(t => t.id !== id));
            return true;
        } catch (err) {
            console.error('[ContentTypeService] Failed to delete custom content type:', err);
            return false;
        }
    }
}
