// ============================================================================
// AI Admin Models — TypeScript interfaces for the AI provider admin API
// ============================================================================

/** Pricing info for a single model offered by a provider. */
export interface ModelPricing {
    inputPerM: number;
    outputPerM: number;
    batchDiscount: number;
}

/** Read-only view of an AI provider returned by GET /admin/ai/providers. */
export interface AiProviderView {
    id: string;
    name: string;
    slug: string;
    type: ProviderType;
    adapter: ProviderAdapter;
    apiUrl: string;
    hasApiKey: boolean;
    defaultModel: string;
    models: Record<string, ModelPricing>;
    isDefault: boolean;
    isActive: boolean;
    azureDeployment: string | null;
    azureApiVersion: string | null;
    createdAt: string;
    updatedAt: string;
}

/** A feature-to-provider routing entry returned by GET /admin/ai/features. */
export interface AiFeatureRouting {
    slug: string;
    category: FeatureCategory;
    stage: string;
    description: string;
    providerId: string;
    providerSlug: string;
    providerName?: string;
    model: string | null;
    isActive: boolean;
    updatedAt: string;
    /** Language pair routing pattern: '*->*', '*->de', 'en->*', 'en->de' */
    languagePairPattern: string;
    /** Content type routing pattern: '*', 'marketing', 'technical', 'legal' */
    contentTypePattern: string;
}

/** A single row in the monthly cost breakdown. */
export interface MonthlyCostRow {
    workspaceId: string;
    month: string;
    feature: string;
    model: string | null;
    provider: string | null;
    callCount: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCostUsd: number;
}

/** Result of a provider connectivity / health test. */
export interface TestResult {
    ok: boolean;
    latencyMs: number;
    model: string;
    error?: string;
}

// ── Discriminated union types ───────────────────────────────────────────────

export type ProviderType = 'llm' | 'embedding' | 'colbert' | 'reranker';

export type ProviderAdapter =
    | 'openai-compat'
    | 'azure-openai'
    | 'jina-embedding'
    | 'jina-colbert'
    | 'jina-reranker';

export type FeatureCategory =
    | 'translation'
    | 'records'
    | 'insights'
    | 'import'
    | 'playbook'
    | 'document';

// ── Workspace P&L Models ────────────────────────────────────────────────────

/** Per-workspace pricing configuration for revenue calculation. */
export interface WorkspacePricing {
    workspaceId: string;
    pricePerWord: number;
    pricePerRecordImport: number;
    pricePerRecordHealthScan: number;
    pricePerRecordCuration: number;
    currency: string;
    notes: string | null;
    updatedAt: string;
}

/** A single revenue line item (auto-calculated or manually overridden). */
export interface WorkspaceRevenue {
    id: string;
    workspaceId: string;
    month: string;
    category: 'words' | 'records';
    units: number;
    unitPrice: number;
    autoRevenue: number;
    manualRevenue: number | null;
    manualNote: string | null;
    effectiveRevenue: number;
    updatedAt: string;
}

// ── Audit Models ───────────────────────────────────────────────────────────

/** A single audit event from the unified audit timeline. */
export interface AuditEvent {
    id: string;
    source: 'record' | 'workflow' | 'document' | 'approval' | 'playbook_version' | 'playbook_team';
    event_type: string;
    actor_user_id: string;
    actor_name: string;
    occurred_at: string;
    entity_id: string;
    entity_type: string;
    summary: string;
    details_json: string;
}

/** Audit stats — event counts by source. */
export interface AuditStats {
    records: number;
    workflow: number;
    documents: number;
    approvals: number;
    playbookVersions: number;
    total: number;
}

/** Aggregated P&L row for a workspace in a given month. */
export interface WorkspacePnlRow {
    workspaceId: string;
    month: string;
    wordsTotal: number;
    revenueWords: number;
    revenueRecords: number;
    revenueTotal: number;
    costTotal: number;
    profit: number;
    marginPct: number;
}
