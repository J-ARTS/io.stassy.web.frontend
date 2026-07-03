/**
 * PlaybookVersionHistoryComponent -- Slide-over panel displaying version history
 * with diff inspection and point-in-time restore.
 *
 * Features:
 * - Paginated version list (10 at a time, load-more pattern)
 * - Expandable diff viewer per version showing JSON-diff grouped by section
 * - Inline label editing for version bookmarking
 * - Two-step restore flow (request -> confirm) to prevent accidental rollbacks
 * - Emits `restored` output with the full Playbook content for parent to apply
 *
 * Delegates to PlaybookVersionService for version retrieval and restore logic.
 * Formatting helpers (M6) use shared utilities for SSR-safe date formatting.
 */
import { Component, ChangeDetectionStrategy, input, output, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlaybookVersionService } from './playbook-version.service';
import { PlaybookVersion, PlaybookDiffItem } from '../audit/audit.models';
import { Playbook } from './playbook.models';
import { formatDiffPath, getUniqueSections, getDiffBySection } from '../../shared/utils/json-diff';
import { formatShortDate } from '../../shared/utils/formatting.utils';

@Component({
    selector: 'app-playbook-version-history',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule],
    templateUrl: './playbook-version-history.component.html',
    styleUrl: './playbook-version-history.component.css'
})
export class PlaybookVersionHistoryComponent {

    // ============================================================
    // Inputs & Outputs
    // ============================================================

    /** Playbook key identifying which playbook's history to display */
    readonly playbookKey = input.required<string>();

    /** Whether the slide-over panel is currently visible */
    readonly isOpen = input<boolean>(false);

    /** Current playbook snapshot, used when the history feed does not include the current version yet. */
    readonly currentPlaybook = input<Playbook | null>(null);

    /** Emitted when the panel should close */
    readonly close = output<void>();

    /** Emitted with the full Playbook content when a version is restored */
    readonly restored = output<Playbook>();

    // ============================================================
    // Injected Services
    // ============================================================

    private versionService = inject(PlaybookVersionService);

    // ============================================================
    // Signals -- UI State
    // ============================================================

    /** ID of the currently expanded version (null = all collapsed) */
    readonly expandedVersionId = signal<string | null>(null);

    /** ID of the version awaiting restore confirmation (two-step flow) */
    readonly confirmRestoreId = signal<string | null>(null);

    /** Number of versions currently visible (load-more pagination) */
    readonly visibleCount = signal(10);

    /** Version awaiting permanent deletion confirmation. */
    readonly confirmDeleteVersionId = signal<string | null>(null);

    /** Version currently being deleted. */
    readonly deletingVersionId = signal<string | null>(null);

    /** Version selected for the restore confirmation dialog. */
    readonly restoreCandidateVersion = computed(() => {
        const versionId = this.confirmRestoreId();
        if (!versionId) return null;
        return this.versions().find(version => version.id === versionId) ?? null;
    });

    /** Version selected for the destructive delete confirmation dialog. */
    readonly deleteCandidateVersion = computed(() => {
        const versionId = this.confirmDeleteVersionId();
        if (!versionId) return null;
        return this.versions().find(version => version.id === versionId) ?? null;
    });

    // ============================================================
    // Computed Signals -- Derived Data
    // ============================================================

    /** All version entries for this playbook, ordered newest-first */
    readonly versions = computed(() => {
        const key = this.playbookKey();
        if (!key) return [];

        const storedVersions = this.versionService.getVersionsForPlaybook(key);
        const current = this.currentPlaybook();
        if (!current) return storedVersions;

        const currentVersion = current.governance.version;
        const currentVersionId = current.governance.versionId;
        const hasCurrentVersion = storedVersions.some(version =>
            version.id === currentVersionId || version.version === currentVersion
        );

        if (hasCurrentVersion) return storedVersions;

        const currentSnapshot: PlaybookVersion = {
            id: currentVersionId || `${key}-${currentVersion}`,
            playbookId: key,
            playbookKey: key,
            version: currentVersion,
            contentJson: structuredClone(current),
            editedByUserId: current.governance.lastEditedByUserId || current.governance.createdByUserId || '',
            editedAt: current.governance.lastEditedAt || current.governance.createdAt,
            changeSummary: current.governance.changeNote || 'Current version',
            diffJson: [],
            diffSummary: 'Current version',
        };

        return [currentSnapshot, ...storedVersions]
            .sort((a, b) => this.versionService.compareVersions(b.version, a.version));
    });

    /** Paginated subset of versions currently visible in the UI */
    readonly visibleVersions = computed(() => {
        return this.versions().slice(0, this.visibleCount());
    });

    /** Whether additional versions exist beyond the visible set */
    readonly hasMore = computed(() => {
        return this.versions().length > this.visibleCount();
    });

    /** Count of versions not yet shown (displayed on the "Load more" button) */
    readonly remainingCount = computed(() => {
        return Math.max(0, this.versions().length - this.visibleCount());
    });

    constructor() {
        effect(() => {
            const key = this.playbookKey();
            if (this.isOpen() && key) {
                void this.versionService.fetchVersions(key);
            }
        });
    }

    // ========================================
    // Actions
    // ========================================

    /**
     * Toggle the expanded state of a version entry.
     * Resets the restore confirmation when switching to a different version.
     * @param versionId - ID of the version to expand/collapse
     */
    toggleVersion(versionId: string): void {
        this.expandedVersionId.update(current =>
            current === versionId ? null : versionId
        );
        // Reset confirmations when switching versions
        this.confirmRestoreId.set(null);
        this.confirmDeleteVersionId.set(null);
    }

    /** Load the next batch of 10 versions into the visible set */
    loadMore(): void {
        this.visibleCount.update(current => current + 10);
    }

    // ========================================
    // Label Management
    // ========================================

    /**
     * Handle label input events (no-op; actual save happens on blur/enter).
     * @param event - Input DOM event
     * @param versionId - Version being labeled
     */
    onLabelInput(event: Event, versionId: string): void {
        // Just capture the input, save on blur/enter
    }

    /**
     * Persist the version label on blur or Enter key.
     * @param event - Blur/keydown DOM event
     * @param versionId - Version whose label is being saved
     */
    saveLabelFromInput(event: Event, versionId: string): void {
        const input = event.target as HTMLInputElement;
        this.versionService.labelVersion(versionId, input.value);
    }

    // ========================================
    // Restore Flow
    // ========================================

    /**
     * Initiate the two-step restore flow by showing the confirmation UI.
     * @param versionId - Version to potentially restore
     * @param event - Click event (stopped to prevent version toggle)
     */
    requestRestore(versionId: string, event: MouseEvent): void {
        event.stopPropagation();
        this.confirmDeleteVersionId.set(null);
        this.confirmRestoreId.set(versionId);
    }

    /** Cancel the restore confirmation and hide the confirmation UI */
    cancelRestore(): void {
        this.confirmRestoreId.set(null);
    }

    /**
     * Determine whether a version is the current playbook version.
     * Falls back to the first sorted row when no current playbook input is available.
     */
    isCurrentVersion(version: PlaybookVersion): boolean {
        const current = this.currentPlaybook();
        if (current) {
            return version.id === current.governance.versionId || version.version === current.governance.version;
        }
        return this.visibleVersions()[0]?.id === version.id;
    }

    requestDeleteVersion(versionId: string, event: MouseEvent): void {
        event.stopPropagation();
        this.confirmRestoreId.set(null);
        this.confirmDeleteVersionId.set(versionId);
    }

    cancelDeleteVersion(): void {
        if (this.deletingVersionId()) return;
        this.confirmDeleteVersionId.set(null);
    }

    async executeDeleteVersion(versionId: string): Promise<void> {
        const key = this.playbookKey();
        if (!key || this.deletingVersionId()) return;

        this.deletingVersionId.set(versionId);
        try {
            await this.versionService.deleteVersion(key, versionId);
            this.confirmDeleteVersionId.set(null);
            this.expandedVersionId.set(null);
        } catch (err) {
            console.error(`[VersionHistory] Failed to delete version ${versionId}:`, err);
        } finally {
            this.deletingVersionId.set(null);
        }
    }

    /**
     * Execute the version restore and emit the restored content to the parent.
     * Creates a new version entry (handled by the version service) and resets UI state.
     * @param fromVersionId - ID of the version to restore from
     */
    executeRestore(fromVersionId: string): void {
        const key = this.playbookKey();
        const result = this.versionService.restoreVersion(key, fromVersionId);

        if (result) {
            // Emit the restored content to the parent
            this.restored.emit(result.content);
            // Reset UI state
            this.confirmRestoreId.set(null);
            this.expandedVersionId.set(null);
        }
    }

    // ========================================
    // Formatting Helpers
    // ========================================

    /**
     * M6: Format an ISO date string into a short display format (SSR-safe).
     * @param isoString - ISO 8601 date string
     * @returns Formatted date string
     */
    formatDate(isoString: string): string {
        return formatShortDate(isoString);
    }

    /**
     * Format a JSON diff path into a human-readable section label.
     * @param path - Dot-separated JSON path (e.g., "voice.pillars.0.name")
     * @returns Readable label (e.g., "Voice > Pillars > Name")
     */
    formatPath(path: string): string {
        return formatDiffPath(path);
    }

    /**
     * Extract unique top-level section names from a diff array.
     * @param diff - Array of diff items
     * @returns Sorted unique section names
     */
    getSections(diff: PlaybookDiffItem[]): string[] {
        return getUniqueSections(diff);
    }

    /**
     * Filter diff items belonging to a specific section.
     * @param diff - Full diff array
     * @param section - Section name to filter by
     * @returns Diff items for the given section
     */
    getSectionDiffs(diff: PlaybookDiffItem[], section: string): PlaybookDiffItem[] {
        return getDiffBySection(diff, section);
    }

    /**
     * Check whether a diff value is a simple primitive (string, number, boolean).
     * Used to decide between inline display vs. structured rendering.
     * @param value - Value to check
     * @returns True if the value is a primitive type
     */
    isSimpleValue(value: unknown): boolean {
        return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
    }

    /**
     * Format a diff value for display, truncating long strings.
     * @param value - Value to format
     * @returns Display string (truncated to 40 chars for strings)
     */
    formatValue(value: unknown): string {
        if (typeof value === 'string') {
            return value.length > 40 ? value.substring(0, 37) + '...' : value;
        }
        return String(value);
    }
}
