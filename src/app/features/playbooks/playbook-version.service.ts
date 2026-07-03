/**
 * PlaybookVersionService — Append-only version history with semantic versioning.
 *
 * Manages the immutable audit trail of playbook changes. Each save creates a
 * new PlaybookVersion containing a full content snapshot and a JSON diff.
 *
 * Version numbering uses diff-based semantic classification:
 * - MAJOR (X+1.0.0): Brand identity changes (General, Content, Translation)
 * - MINOR (X.Y+1.0): Structural content changes (Tone, Rules, Vocabulary, etc.)
 * - PATCH (X.Y.Z+1): Cosmetic / metadata-only changes
 *
 * Also supports restore (creates a NEW version from an old snapshot) and
 * human-readable version labels (e.g. "Launch Version", "Pre-Rebrand").
 *
 * Provided in root — single instance shared across the application.
 */
import { Injectable, signal, computed, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PlaybookVersion, PlaybookDiffItem } from '../audit/audit.models';
import { Playbook } from './playbook.models';
import { WorkspaceService } from '../workspace/workspace.service';
import { ApiService } from '../../core/services/api.service';
import { computeJsonDiff, summarizeDiff } from '../../shared/utils/json-diff';

/**
 * Shape returned by GET /playbooks/:id/versions.
 * Maps directly to the raw SQLite row structure from the backend.
 */
interface BackendVersionRecord {
    /** Unique version identifier (e.g. 'pbv-playbook-xyz-1.2.0-1234-abcd'). */
    versionId: string;
    /** The parent playbook's unique key. */
    playbookKey: string;
    /** SemVer string (e.g. '1.2.0'). */
    version: string;
    /** Optional human-readable label (e.g. 'Launch Version'). */
    label: string;
    /** JSON-serialized full playbook snapshot at this version. */
    contentJson: string;
    /** JSON-serialized diff array (PlaybookDiffItem[]). */
    diffJson: string;
    /** Auth user ID of the person who created this version. */
    createdByUserId: string;
    /** ISO 8601 timestamp of version creation. */
    createdAt: string;
    /** Human-readable change summary. */
    changeNote: string;
}

@Injectable({
    providedIn: 'root'
})
export class PlaybookVersionService {
    private workspaceService = inject(WorkspaceService);
    private api = inject(ApiService);

    /** Append-only collection of all playbook versions across all playbooks. */
    private versionsState = signal<PlaybookVersion[]>([]);

    /** Read-only view of all versions. */
    readonly versions = this.versionsState.asReadonly();

    /** Track which playbooks have been fetched to avoid redundant calls */
    private fetchedPlaybooks = new Set<string>();

    // ========================================
    // Query Methods
    // ========================================

    /**
     * Get all versions for a specific playbook, sorted by version descending.
     *
     * @param playbookKey — The playbook to query
     * @returns Version array sorted newest-first
     */
    getVersionsForPlaybook(playbookKey: string): PlaybookVersion[] {
        return this.versionsState()
            .filter(v => v.playbookKey === playbookKey)
            .sort((a, b) => this.compareVersions(b.version, a.version));
    }

    /**
     * Get a specific version by its unique ID.
     *
     * @param versionId — The unique version identifier
     * @returns The matching PlaybookVersion or undefined
     */
    getVersion(versionId: string): PlaybookVersion | undefined {
        return this.versionsState().find(v => v.id === versionId);
    }

    /**
     * Get the latest (highest semver) version for a playbook.
     *
     * @param playbookKey — The playbook to query
     * @returns The most recent PlaybookVersion, or undefined if none exist
     */
    getLatestVersion(playbookKey: string): PlaybookVersion | undefined {
        const versions = this.getVersionsForPlaybook(playbookKey);
        return versions[0]; // Already sorted descending
    }

    /**
     * Get the total number of versions for a playbook.
     *
     * @param playbookKey — The playbook to count versions for
     * @returns Number of version records
     */
    getVersionCount(playbookKey: string): number {
        return this.versionsState().filter(v => v.playbookKey === playbookKey).length;
    }

    // ========================================
    // Backend Sync
    // ========================================

    /**
     * Fetch version history from backend for a playbook.
     * Merges backend versions with any locally-created versions (e.g. from current session).
     * Idempotent — skips if already fetched for this playbookKey.
     */
    async fetchVersions(playbookKey: string): Promise<void> {
        if (this.fetchedPlaybooks.has(playbookKey)) return;

        try {
            const response = await firstValueFrom(
                this.api.get<BackendVersionRecord[]>(`/playbooks/${playbookKey}/versions`)
            );
            const records = response ?? [];

            const backendVersions: PlaybookVersion[] = records.map(r => this.mapBackendVersion(r));

            // Merge: keep local versions that don't exist in backend (e.g. created this session)
            const backendIds = new Set(backendVersions.map(v => v.id));
            const localOnly = this.versionsState()
                .filter(v => v.playbookKey === playbookKey && !backendIds.has(v.id));

            // Remove old versions for this playbook, add backend + local-only
            this.versionsState.update(current => [
                ...current.filter(v => v.playbookKey !== playbookKey),
                ...backendVersions,
                ...localOnly,
            ]);

            this.fetchedPlaybooks.add(playbookKey);
        } catch (err) {
            console.error(`[VersionService] Failed to fetch versions for ${playbookKey}:`, err);
            // Silently fail — local versions still available
        }
    }

    /**
     * Invalidate the fetch cache so the next fetchVersions() call re-fetches from backend.
     *
     * @param playbookKey — Optional: invalidate only this playbook. Omit to clear all.
     */
    invalidateFetchCache(playbookKey?: string): void {
        if (playbookKey) {
            this.fetchedPlaybooks.delete(playbookKey);
        } else {
            this.fetchedPlaybooks.clear();
        }
    }

    /**
     * Delete an older version snapshot from backend and local state.
     * Current versions are protected by the API; the caller should hide this action for current entries.
     */
    async deleteVersion(playbookKey: string, versionId: string): Promise<void> {
        await firstValueFrom(
            this.api.delete<void>(`/playbooks/${playbookKey}/versions/${encodeURIComponent(versionId)}`)
        );
        this.versionsState.update(current => current.filter(v => v.id !== versionId));
        this.invalidateFetchCache(playbookKey);
    }

    /**
     * Map a raw BackendVersionRecord to a frontend PlaybookVersion.
     * Safely parses JSON strings for contentJson and diffJson, falling back to empty defaults.
     *
     * @param record — The raw SQLite row from the backend
     * @returns A fully hydrated PlaybookVersion
     */
    private mapBackendVersion(record: BackendVersionRecord): PlaybookVersion {
        let contentJson: Playbook;
        try {
            contentJson = JSON.parse(record.contentJson);
        } catch {
            contentJson = {} as Playbook;
        }

        let diffJson: PlaybookDiffItem[] = [];
        try {
            const parsed = JSON.parse(record.diffJson);
            if (Array.isArray(parsed)) diffJson = parsed;
        } catch { /* empty diff */ }

        return {
            id: record.versionId,
            playbookId: record.playbookKey,
            playbookKey: record.playbookKey,
            version: record.version,
            contentJson,
            editedByUserId: record.createdByUserId,
            editedAt: record.createdAt,
            changeSummary: record.changeNote,
            diffJson,
            diffSummary: summarizeDiff(diffJson),
            label: record.label || undefined,
        };
    }

    // ========================================
    // Version Creation
    // ========================================

    /**
     * Create a new version when a playbook is saved.
     * Computes the diff from the previous version and classifies the version bump.
     *
     * @param playbook — The current (post-save) playbook content
     * @param previousPlaybook — The prior version for diff computation (null for first version)
     * @param changeSummary — Optional human-readable change note
     * @returns The newly created PlaybookVersion record
     */
    createVersion(
        playbook: Playbook,
        previousPlaybook: Playbook | null,
        changeSummary?: string
    ): PlaybookVersion {
        const currentMember = this.workspaceService.currentMember();
        const now = new Date().toISOString();

        // Compute diff (needed for both version classification and storage)
        const diffJson = previousPlaybook
            ? this.computePlaybookDiff(previousPlaybook, playbook)
            : [];

        // Determine version number using diff-based classification
        const latestVersion = this.getLatestVersion(playbook.playbookKey);
        const newVersionStr = previousPlaybook
            ? this.classifyAndIncrement(latestVersion?.version || '0.0.0', diffJson)
            : '1.0.0';

        // Auto-generate summary if not provided
        const autoSummary = diffJson.length > 0
            ? summarizeDiff(diffJson)
            : 'Initial version';

        const newVersion: PlaybookVersion = {
            id: `pbv-${playbook.playbookKey}-${newVersionStr}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            playbookId: playbook.playbookKey, // Using playbookKey as ID
            playbookKey: playbook.playbookKey,
            version: newVersionStr,
            contentJson: structuredClone(playbook), // Deep clone
            editedByUserId: currentMember?.userId ?? '',
            editedByName: currentMember?.name,
            editedAt: now,
            changeSummary: changeSummary || autoSummary,
            diffJson,
            diffSummary: summarizeDiff(diffJson)
        };

        // Append to state (immutable)
        this.versionsState.update(current => [...current, newVersion]);

        // Invalidate fetch cache — next fetchVersions() will re-fetch from backend
        this.invalidateFetchCache(playbook.playbookKey);

        // Log activity
        this.workspaceService.logActivity({
            type: 'playbook_version_created',
            metadata: {
                type: 'playbook_version_created',
                playbookName: playbook.name,
                playbookKey: playbook.playbookKey,
                version: newVersionStr,
                changeSummary: newVersion.changeSummary
            }
        });

        return newVersion;
    }

    // ========================================
    // Version Comparison
    // ========================================

    /**
     * Compute diff between two playbooks.
     * Excludes governance metadata from diff (it's version metadata, not content).
     * Public so PlaybookService can use it for diff-based version classification.
     */
    computePlaybookDiff(before: Playbook, after: Playbook): PlaybookDiffItem[] {
        // Clone and remove governance for comparison (it always changes)
        const beforeContent = this.stripGovernanceForDiff(before);
        const afterContent = this.stripGovernanceForDiff(after);

        return computeJsonDiff(beforeContent, afterContent);
    }

    /**
     * Remove governance metadata from a playbook before diffing.
     * Governance always changes on every save, so including it would create noise.
     *
     * @param playbook — The playbook to strip governance from
     * @returns A shallow copy without the governance field
     */
    private stripGovernanceForDiff(playbook: Playbook): Partial<Playbook> {
        const { governance, ...rest } = playbook;
        return rest;
    }

    // ========================================
    // Version Numbering
    // ========================================

    /** Sections that indicate brand identity changes → Major bump */
    private static readonly MAJOR_SECTIONS = new Set(['General', 'Content', 'Translation']);

    /** Sections that indicate structural content changes → Minor bump */
    private static readonly MINOR_SECTIONS = new Set(['Tone', 'Rules', 'Vocabulary', 'Messaging', 'Examples', 'References']);

    /**
     * Increment version based on the size/significance of changes.
     * Used as fallback when no diff is available (e.g., restoreVersion).
     * Always performs a minor bump (1.0.0 -> 1.1.0) for regular edits.
     *
     * @param currentVersion — The current SemVer string
     * @param previousPlaybook — The prior playbook (null triggers first-version '1.0.0')
     * @returns The incremented version string
     */
    incrementVersion(currentVersion: string, previousPlaybook: Playbook | null): string {
        // Validate version string format (should be X.Y.Z where X, Y, Z are numbers)
        const validVersionPattern = /^\d+\.\d+\.\d+$/;
        const normalizedVersion = validVersionPattern.test(currentVersion) ? currentVersion : '0.0.0';

        // Parse current version
        const parts = normalizedVersion.split('.').map(Number);
        const [major = 0, minor = 0] = parts;

        // Guard against NaN values
        const safeMajor = Number.isFinite(major) ? major : 0;
        const safeMinor = Number.isFinite(minor) ? minor : 0;

        // First version
        if (normalizedVersion === '0.0.0' || !previousPlaybook) {
            return '1.0.0';
        }

        // Fallback: always bump minor (used by restoreVersion where diff significance is unknown)
        return `${safeMajor}.${safeMinor + 1}.0`;
    }

    /**
     * Classify change significance from diff sections and return the incremented version.
     *
     * Versioning concept:
     * - PATCH (X.Y.Z+1): No classified section changes (cosmetic, metadata-only)
     * - MINOR (X.Y+1.0): Tone, Rules, Vocabulary, Messaging, Examples, References changed
     * - MAJOR (X+1.0.0): Brand identity changed (General, Content, Translation)
     *
     * @param currentVersion — The current SemVer string
     * @param diff — The computed diff items from which section membership is derived
     * @returns The incremented version string
     */
    classifyAndIncrement(currentVersion: string, diff: PlaybookDiffItem[]): string {
        const validVersionPattern = /^\d+\.\d+\.\d+$/;
        const normalized = validVersionPattern.test(currentVersion) ? currentVersion : '0.0.0';
        const [major = 0, minor = 0, patch = 0] = normalized.split('.').map(Number);
        const safeMajor = Number.isFinite(major) ? major : 0;
        const safeMinor = Number.isFinite(minor) ? minor : 0;
        const safePatch = Number.isFinite(patch) ? patch : 0;

        if (normalized === '0.0.0') return '1.0.0';
        if (diff.length === 0) return `${safeMajor}.${safeMinor}.${safePatch + 1}`;

        const sections = new Set(diff.map(d => d.section || 'Other'));

        // Check for major-level changes (brand identity)
        for (const s of sections) {
            if (PlaybookVersionService.MAJOR_SECTIONS.has(s)) {
                return `${safeMajor + 1}.0.0`;
            }
        }

        // Check for minor-level changes (content structure)
        for (const s of sections) {
            if (PlaybookVersionService.MINOR_SECTIONS.has(s)) {
                return `${safeMajor}.${safeMinor + 1}.0`;
            }
        }

        // Only non-classified sections (Team, Other, etc.) → patch
        return `${safeMajor}.${safeMinor}.${safePatch + 1}`;
    }

    /**
     * Compare two SemVer strings.
     * Returns positive if a > b, negative if a < b, 0 if equal.
     * B3: Safely handles malformed version strings by treating non-numeric segments as 0.
     */
    compareVersions(a: string, b: string): number {
        const parse = (v: string): number[] =>
            v.split('.').map(s => { const n = Number(s); return Number.isFinite(n) ? n : 0; });
        const aParts = parse(a);
        const bParts = parse(b);

        for (let i = 0; i < 3; i++) {
            const aVal = aParts[i] || 0;
            const bVal = bParts[i] || 0;
            if (aVal !== bVal) {
                return aVal - bVal;
            }
        }
        return 0;
    }

    // ========================================
    // Utility Methods
    // ========================================

    /**
     * Get the diff between two specific versions.
     *
     * @param fromVersionId — The "before" version ID
     * @param toVersionId — The "after" version ID
     * @returns Array of diff items, or empty array if either version is not found
     */
    getDiffBetweenVersions(fromVersionId: string, toVersionId: string): PlaybookDiffItem[] {
        const fromVersion = this.getVersion(fromVersionId);
        const toVersion = this.getVersion(toVersionId);

        if (!fromVersion || !toVersion) {
            return [];
        }

        return this.computePlaybookDiff(fromVersion.contentJson, toVersion.contentJson);
    }

    /**
     * Get a deep clone of a version's content for restoration.
     *
     * @param versionId — The version to retrieve
     * @returns A deep clone of the version's content, or undefined if not found
     */
    getVersionContent(versionId: string): Playbook | undefined {
        const version = this.getVersion(versionId);
        if (!version) return undefined;
        return structuredClone(version.contentJson);
    }

    /**
     * Check if a playbook has any version records (local or fetched).
     *
     * @param playbookKey — The playbook to check
     * @returns True if at least one version exists
     */
    hasVersions(playbookKey: string): boolean {
        return this.versionsState().some(v => v.playbookKey === playbookKey);
    }

    /**
     * Initialize version history for an existing playbook.
     * Fetches from backend first, then falls back to creating an initial version locally.
     *
     * @param playbook — The playbook to initialize history for
     * @returns The latest version (either fetched or newly created)
     */
    async initializeVersionHistory(playbook: Playbook): Promise<PlaybookVersion> {
        // Try to fetch existing versions from backend
        await this.fetchVersions(playbook.playbookKey);

        // Only create locally if no versions exist (neither backend nor local)
        if (this.hasVersions(playbook.playbookKey)) {
            return this.getLatestVersion(playbook.playbookKey)!;
        }
        return this.createVersion(playbook, null, 'Initial version');
    }

    // ========================================
    // Restore & Label (Append-Only Versioning)
    // ========================================

    /**
     * Restore a playbook to a previous version.
     * Creates a NEW version with the content from the old version.
     * The original version is never modified or deleted (append-only).
     *
     * Example: If current is v1.5.0 and user restores v1.2.0,
     * a new v1.6.0 is created with v1.2.0's content.
     *
     * @returns The restored content (caller should save it via PlaybookService.updatePlaybook)
     */
    restoreVersion(
        playbookKey: string,
        fromVersionId: string
    ): { content: Playbook; newVersion: PlaybookVersion } | undefined {
        const sourceVersion = this.getVersion(fromVersionId);
        if (!sourceVersion) return undefined;

        const latestVersion = this.getLatestVersion(playbookKey);
        if (!latestVersion) return undefined;

        // Clone the content from the old version
        const restoredContent = structuredClone(sourceVersion.contentJson);

        // Create the new version entry
        const currentMember = this.workspaceService.currentMember();
        const now = new Date().toISOString();
        const newVersionStr = this.incrementVersion(latestVersion.version, latestVersion.contentJson);

        // Diff against the current latest version (not the source)
        const diffJson = this.computePlaybookDiff(latestVersion.contentJson, restoredContent);
        const changeSummary = `Restored from v${sourceVersion.version}`;

        const newVersion: PlaybookVersion = {
            id: `pbv-${playbookKey}-${newVersionStr}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            playbookId: playbookKey,
            playbookKey,
            version: newVersionStr,
            contentJson: structuredClone(restoredContent),
            editedByUserId: currentMember?.userId ?? '',
            editedByName: currentMember?.name,
            editedAt: now,
            changeSummary,
            diffJson,
            diffSummary: summarizeDiff(diffJson),
            restoredFromVersionId: fromVersionId
        };

        // M4: Override governance in restored content with current version info.
        // Without this, the caller saves the old governance (e.g., version "1.2.0")
        // even though the new version record has a higher version number.
        restoredContent.governance = {
            ...restoredContent.governance,
            versionId: newVersion.id,
            version: newVersionStr,
            createdByUserId: currentMember?.userId ?? '',
            createdAt: now,
            changeNote: changeSummary,
        };

        // Append to state (immutable, append-only)
        this.versionsState.update(current => [...current, newVersion]);

        // Log activity
        this.workspaceService.logActivity({
            type: 'playbook_version_created',
            metadata: {
                type: 'playbook_version_created',
                playbookName: restoredContent.name,
                playbookKey,
                version: newVersionStr,
                changeSummary
            }
        });

        return { content: restoredContent, newVersion };
    }

    /**
     * Set or update a label on a version.
     * Labels are human-readable markers like "Launch Version", "Pre-Rebrand".
     *
     * @param versionId — The version to label
     * @param label — The label text (empty string clears the label)
     */
    labelVersion(versionId: string, label: string): void {
        this.versionsState.update(current =>
            current.map(v =>
                v.id === versionId
                    ? { ...v, label: label.trim() || undefined }
                    : v
            )
        );
    }
}
