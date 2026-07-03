# Playbook Service - Domain Models

This document defines the domain models for the Playbook Service with Rust implementation examples. All types are derived from the Angular TypeScript interfaces in `playbook.models.ts`.

## Entity Overview

```mermaid
classDiagram
    Playbook "1" --> "1" PlaybookContent
    Playbook "1" --> "1" TranslationIntent
    Playbook "1" --> "1" ToneConfiguration
    Playbook "1" --> "*" CommunicationRule
    Playbook "1" --> "*" MessagingCategory
    Playbook "1" --> "*" TranslationExample
    Playbook "1" --> "1" VocabularyConfiguration
    Playbook "1" --> "1" ReferenceConfiguration
    Playbook "1" --> "1" GovernanceConfiguration
    Playbook "1" --> "0..1" ReviewConfiguration
    Playbook "1" --> "0..1" PlaybookTeam

    ToneConfiguration "1" --> "*" TonePillar
    ToneConfiguration "1" --> "*" VoiceCharacteristic

    VocabularyConfiguration "1" --> "*" ForbiddenTerm
    VocabularyConfiguration "1" --> "*" TerminologyEntry
    VocabularyConfiguration "1" --> "*" PronounPolicy
    VocabularyConfiguration "1" --> "*" RecommendedPhraseGroup

    ReviewConfiguration "1" --> "*" WorkflowColumn
    WorkflowColumn "1" --> "1..*" ReviewStage
    ReviewStage "1" --> "0..1" InsightsStageConfig

    PlaybookTeam "1" --> "1..*" PlaybookTeamMember

    MessagingCategory "1" --> "*" MessagingPhrase
    TranslationExample "1" --> "*" BeforeAfterExample

    class Playbook {
        +String playbookKey
        +String name
        +String headline
        +String manifesto
        +Option~String~ bgTint
        +Option~String~ language
        +Option~bool~ isSystemDefault
    }

    class PlaybookTeam {
        +String primaryOwnerId
        +Vec~PlaybookTeamMember~ members
    }

    class PlaybookTeamMember {
        +String memberId
        +String memberName
        +String memberInitials
        +PlaybookRole role
        +bool canReview
        +String addedAt
        +String addedByUserId
    }
```

---

## Core Entities

### Playbook

The root aggregate representing a complete translation tone profile. Contains all structured fields that define how content should be translated.

**TypeScript** (from `playbook.models.ts`):
```typescript
export interface Playbook {
    playbookKey: string;
    name: string;
    headline: string;
    manifesto: string;
    bgTint?: string;
    language?: string;
    isSystemDefault?: boolean;
    content: PlaybookContent;
    translationIntent: TranslationIntent;
    tone: ToneConfiguration;
    rules: CommunicationRule[];
    messaging: MessagingCategory[];
    examples: TranslationExample[];
    vocabulary: VocabularyConfiguration;
    references: ReferenceConfiguration;
    governance: GovernanceConfiguration;
    reviewConfig?: ReviewConfiguration;
    team?: PlaybookTeam;
}
```

**Rust**:
```rust
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

/// Root aggregate — a complete translation tone profile.
/// Users define structured fields (Tone Pillars, Rules, Vocabulary, Examples),
/// and the system generates the prompt section for translation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Playbook {
    /// Unique identifier (format: 'playbook-{uuid}')
    pub playbook_key: String,
    /// Short playbook name shown in list and header
    pub name: String,
    /// One-line tagline/subtitle
    pub headline: String,
    /// Free-text brand manifesto — drives LLM generation
    pub manifesto: String,
    /// Optional background tint CSS color for card styling
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bg_tint: Option<String>,
    /// Primary output language for LLM-generated content (e.g., 'English', 'German')
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    /// System default playbooks are hidden from Playbooks page
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_system_default: Option<bool>,

    pub content: PlaybookContent,
    pub translation_intent: TranslationIntent,
    pub tone: ToneConfiguration,
    pub rules: Vec<CommunicationRule>,
    pub messaging: Vec<MessagingCategory>,
    pub examples: Vec<TranslationExample>,
    pub vocabulary: VocabularyConfiguration,
    pub references: ReferenceConfiguration,
    pub governance: GovernanceConfiguration,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub review_config: Option<ReviewConfiguration>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub team: Option<PlaybookTeam>,
}
```

**Validation** (from Zod `CreatePlaybookSchema`):
- `name`: required, min 1, max 255 chars
- `headline`: max 500 chars, default `''`
- `manifesto`: max 5000 chars, default `''`
- `bgTint`: max 50 chars, must be valid CSS color (hex, rgb/rgba, hsl/hsla, or named keyword)
- `language`: max 50 chars
- `playbookKey`: server-generated, format `playbook-{uuid}` — client-supplied values are ignored

---

### PlaybookContent

Defines what type of content this playbook applies to.

**TypeScript**:
```typescript
export interface PlaybookContent {
    type: string;
    surface: string;
    audience: string;
    extraNotes?: string;
}
```

**Rust**:
```rust
/// Content type, surface/channel, and target audience for this playbook.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybookContent {
    /// Content type — standard values (e.g., 'marketing', 'support') or custom string
    #[serde(rename = "type")]
    pub content_type: String,
    /// Content surface/channel (e.g., 'website', 'app', 'print', 'push notification')
    pub surface: String,
    /// Target audience description (e.g., 'young professionals', 'B2B decision makers')
    pub audience: String,
    /// Free-text notes for additional content context
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extra_notes: Option<String>,
}
```

**Validation**: `type` max 255, `surface` max 5000, `audience` max 5000, `extraNotes` max 5000.

---

### TranslationIntent

Controls how freely the translation may deviate from the source text.

**TypeScript**:
```typescript
export interface TranslationIntent {
    mode: 'native' | 'strict' | 'balanced' | 'faithful' | 'transcreation';
    preserveStructure: boolean;
}
```

**Rust**:
```rust
/// Translation fidelity mode — from literal to creative.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(type_name = "translation_mode", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum TranslationMode {
    Native,
    Strict,
    Balanced,
    Faithful,
    Transcreation,
}

/// Controls translation freedom and structure preservation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslationIntent {
    pub mode: TranslationMode,
    pub preserve_structure: bool,
}
```

**Validation**: `mode` defaults to `'balanced'`, `preserveStructure` defaults to `false`.

---

### ToneConfiguration / TonePillar / VoiceCharacteristic

Voice DNA — the core feature of the playbook. Defines tone, voice, and personality.

**TypeScript**:
```typescript
export interface ToneConfiguration {
    voiceStatement?: string;
    voiceCharacteristics?: VoiceCharacteristic[];
    pillars: TonePillar[];
    voiceDosAndDonts?: VoiceDoAndDont[];      // @deprecated
    contextualNotes?: string;                  // @deprecated
}

export interface VoiceCharacteristic {
    readonly statement: string;
    readonly origin?: ContentOrigin;
}

export interface TonePillar {
    readonly name: string;
    readonly description: string;
    readonly intensity?: 'subtle' | 'moderate' | 'strong';
    readonly tier?: 'core' | 'style';
    readonly examplePhrases?: readonly string[];
    readonly origin?: ContentOrigin;
}
```

**Rust**:
```rust
/// Voice DNA — tone, voice, and personality configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToneConfiguration {
    /// Free-text voice narrative — the soul of the playbook
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice_statement: Option<String>,
    /// "We sound like..." statements
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice_characteristics: Option<Vec<VoiceCharacteristic>>,
    /// Personality traits with intensity and examples
    pub pillars: Vec<TonePillar>,
    /// @deprecated — use voice_characteristics
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice_dos_and_donts: Option<Vec<VoiceDoAndDont>>,
    /// @deprecated — removed, different channels should be separate playbooks
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contextual_notes: Option<String>,
}

/// A single "We sound like..." statement.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceCharacteristic {
    pub statement: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<ContentOrigin>,
}

/// Pillar intensity level.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PillarIntensity {
    Subtle,
    Moderate,
    Strong,
}

/// Pillar classification tier.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PillarTier {
    Core,
    Style,
}

/// A personality trait that defines the brand's tone.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TonePillar {
    /// Trait name (e.g., 'Confident', 'Empathetic')
    pub name: String,
    /// One-line description
    pub description: String,
    /// How strongly this trait should come through
    #[serde(skip_serializing_if = "Option::is_none")]
    pub intensity: Option<PillarIntensity>,
    /// 'core' = non-negotiable, 'style' = nice-to-have
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tier: Option<PillarTier>,
    /// Example phrases demonstrating this trait
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example_phrases: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<ContentOrigin>,
}
```

**Validation**: `voiceStatement` max 2000, `pillars` max 20, pillar `name` max 100, pillar `description` max 1000, `examplePhrases` max 20 items of max 500 chars each.

---

### VocabularyConfiguration / ForbiddenTerm / TerminologyEntry / PronounPolicy / RecommendedPhraseGroup

Protected terms, forbidden words, terminology rules, pronoun policies, and recommended phrases.

**TypeScript**:
```typescript
export interface VocabularyConfiguration {
    readonly doNotTranslate: readonly string[];
    readonly forbiddenTerms: readonly ForbiddenTerm[];
    readonly preferredTerminology: readonly TerminologyEntry[];
    readonly pronounPolicies: readonly PronounPolicy[];
    readonly recommendedPhrases: readonly RecommendedPhraseGroup[];
    readonly alwaysPreserve: readonly string[];
    readonly placeholderPatterns: readonly string[];
}

export interface ForbiddenTerm {
    readonly term: string;
    readonly reason: string;
    readonly category?: string;
    readonly origin?: ContentOrigin;
}

export interface TerminologyEntry {
    readonly source: string;
    readonly preferred: string;
    readonly context?: string;
    readonly language?: string;
    readonly origin?: ContentOrigin;
}

export interface PronounPolicy {
    readonly language: string;
    readonly formality: 'formal' | 'informal';
    readonly genderApproach: 'neutral' | 'masculine-default' | 'inclusive';
    readonly notes?: string;
    readonly origin?: ContentOrigin;
}

export interface RecommendedPhraseGroup {
    readonly category: string;
    readonly terms: readonly string[];
    readonly language?: string;
    readonly origin?: ContentOrigin;
}
```

**Rust**:
```rust
/// Complete vocabulary configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VocabularyConfiguration {
    /// Terms that must never be translated (brand names, product names, etc.)
    pub do_not_translate: Vec<String>,
    /// Words/phrases to never use, with reasons
    pub forbidden_terms: Vec<ForbiddenTerm>,
    /// Source -> preferred translation pairs
    pub preferred_terminology: Vec<TerminologyEntry>,
    /// Language-specific pronoun and formality policies
    pub pronoun_policies: Vec<PronounPolicy>,
    /// Themed groups of recommended words/phrases
    pub recommended_phrases: Vec<RecommendedPhraseGroup>,
    /// Patterns that must always be preserved (URLs, emails, etc.)
    pub always_preserve: Vec<String>,
    /// Regex patterns for placeholders (e.g., {name}, {{var}})
    pub placeholder_patterns: Vec<String>,
}

/// A word or phrase that must never appear in content.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForbiddenTerm {
    pub term: String,
    pub reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<ContentOrigin>,
}

/// Source term -> preferred translation mapping.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminologyEntry {
    pub source: String,
    pub preferred: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<ContentOrigin>,
}

/// Address formality level.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Formality {
    Formal,
    Informal,
}

/// Gender handling strategy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum GenderApproach {
    Neutral,
    MasculineDefault,
    Inclusive,
}

/// Language-specific pronoun and formality policy.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PronounPolicy {
    /// Target language name (e.g., 'German', 'French')
    pub language: String,
    pub formality: Formality,
    pub gender_approach: GenderApproach,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<ContentOrigin>,
}

/// A themed group of recommended words/phrases.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecommendedPhraseGroup {
    /// Theme/category name (e.g., 'Dynamic Verbs', 'Brand Terms')
    pub category: String,
    pub terms: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<ContentOrigin>,
}
```

**Validation**: `doNotTranslate` max 200 items of max 200 chars, `forbiddenTerms` max 100, `preferredTerminology` max 200, `pronounPolicies` max 20, `recommendedPhrases` max 50 groups of max 100 terms, `alwaysPreserve` max 100, `placeholderPatterns` max 50.

---

### ReviewConfiguration / WorkflowColumn / ReviewStage / InsightsStageConfig

Multi-stage review pipeline for translation approval workflows.

**TypeScript**:
```typescript
export interface ReviewConfiguration {
    readonly requiredApprovals: number;
    readonly stages?: readonly ReviewStage[];
    readonly columns?: readonly WorkflowColumn[];
}

export interface WorkflowColumn {
    readonly id: string;
    readonly stages: readonly ReviewStage[];
}

export interface ReviewStage {
    readonly id: string;
    readonly name: string;
    readonly type: ReviewStageType;   // 'review' | 'insights' | 'gate'
    readonly reviewerIds: readonly string[];
    readonly requiredApprovals: number;
    readonly insightsConfig?: InsightsStageConfig;
}

export interface InsightsStageConfig {
    readonly checkTypes: readonly InsightCheckType[];
    readonly autoRun: boolean;
    readonly minScore: number;
}
```

**Rust**:
```rust
/// Node type for a workflow stage.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(type_name = "stage_type", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum StageType {
    Review,
    Insights,
    Gate,
}

/// Check types available for Stassy Analysis (Insights) stages.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum InsightCheckType {
    Terminology,
    ToneConsistency,
    Formatting,
    Completeness,
    Grammar,
    CulturalFit,
}

/// Configuration for LLM-powered Insights stages.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InsightsStageConfig {
    /// Which checks to run (subset of InsightCheckType)
    pub check_types: Vec<InsightCheckType>,
    /// Run automatically when translation enters this stage
    pub auto_run: bool,
    /// Minimum score (0-100) to pass; below this the stage blocks advancement
    pub min_score: i32,
}

/// A single stage in the review workflow pipeline.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewStage {
    /// Unique identifier (format: 'stage-{uuid}')
    pub id: String,
    /// Human-readable stage name
    pub name: String,
    /// Node type: review, insights, or gate
    #[serde(rename = "type")]
    pub stage_type: StageType,
    /// User IDs of reviewers assigned to this stage
    pub reviewer_ids: Vec<String>,
    /// Number of approvals required before advancement
    pub required_approvals: i32,
    /// Insights config — only present when type === 'insights'
    #[serde(skip_serializing_if = "Option::is_none")]
    pub insights_config: Option<InsightsStageConfig>,
}

/// A column in the workflow pipeline (1+ stages execute in parallel).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkflowColumn {
    /// Unique identifier (format: 'col-{uuid}')
    pub id: String,
    /// Stages in this column (1 = sequential, 2+ = parallel)
    pub stages: Vec<ReviewStage>,
}

/// Review policy for translations using this playbook.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewConfiguration {
    /// Number of unique reviewer approvals required (1-5)
    pub required_approvals: i32,
    /// Legacy flat list of stages
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stages: Option<Vec<ReviewStage>>,
    /// Workflow columns — preferred format
    #[serde(skip_serializing_if = "Option::is_none")]
    pub columns: Option<Vec<WorkflowColumn>>,
}
```

**Validation**: `requiredApprovals` 1-5 (default 1), `columns` max 10, each column max 5 stages, stage `id` min 1/max 255, stage `name` min 1/max 100, `reviewerIds` default `[]`, `insightsConfig.checkTypes` min 1/max 6, `insightsConfig.minScore` 0-100 (default 80).

---

### PlaybookTeam / PlaybookTeamMember

Team composition for a playbook with role-based access control.

**TypeScript**:
```typescript
export interface PlaybookTeam {
    primaryOwnerId: string;
    members: PlaybookTeamMember[];
}

export interface PlaybookTeamMember {
    memberId: string;
    memberName: string;
    memberInitials: string;
    role: PlaybookRole;     // 'primary_owner' | 'co_owner' | 'user' | 'reviewer'
    canReview: boolean;
    addedAt: string;
    addedByUserId: string;
}
```

**Rust**:
```rust
/// Team roles — determines edit/view/review permissions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlaybookRole {
    PrimaryOwner,
    CoOwner,
    User,
    Reviewer,
}

/// Edit roles — subset that can modify playbook content.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlaybookEditRole {
    PrimaryOwner,
    CoOwner,
    User,
}

/// A single member of a playbook team.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybookTeamMember {
    /// Unique user ID — matches JWT userId for permission checks
    pub member_id: String,
    /// Display name (denormalized from workspace member)
    pub member_name: String,
    /// Two-letter initials for avatar display
    pub member_initials: String,
    /// Team role
    pub role: PlaybookRole,
    /// Independent reviewer capability (orthogonal to role)
    pub can_review: bool,
    /// ISO date string — when this member was added
    pub added_at: String,
    /// User ID of the person who added this member
    pub added_by_user_id: String,
}

/// Team composition for a playbook.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybookTeam {
    /// User ID of the single primary owner
    pub primary_owner_id: String,
    /// All team members including the primary owner
    pub members: Vec<PlaybookTeamMember>,
}
```

**Validation**: `memberId` min 1/max 255, alphanumeric + hyphens + underscores only; `memberName` required, max 255; `role` enum validated; `members` max 50; `primaryOwnerId` forced to creating user on POST.

---

### CommunicationRule

A writing guideline with category and priority level.

**TypeScript**:
```typescript
export interface CommunicationRule {
    readonly category: string;
    readonly guideline: string;
    readonly priority: 'must' | 'should' | 'nice-to-have';
    readonly origin?: ContentOrigin;
}
```

**Rust**:
```rust
/// Enforcement level for a communication rule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RulePriority {
    Must,
    Should,
    NiceToHave,
}

/// A writing guideline with category and priority.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommunicationRule {
    /// Rule category (e.g., 'Active Language', 'Sentence Style')
    pub category: String,
    /// The actual guideline text
    pub guideline: String,
    /// Enforcement level
    pub priority: RulePriority,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<ContentOrigin>,
}
```

**Validation**: `category` max 100, `guideline` max 1000, `priority` default `'should'`, max 50 rules.

---

### TranslationExample / BeforeAfterExample

Before/after translation examples organized by category.

**TypeScript**:
```typescript
export interface TranslationExample {
    readonly category: string;
    readonly examples: readonly BeforeAfterExample[];
}

export interface BeforeAfterExample {
    readonly source: string;
    readonly translated?: string;
    readonly note?: string;
}
```

**Rust**:
```rust
/// A single before/after translation example.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeforeAfterExample {
    /// Original source text
    pub source: String,
    /// Approved/ideal translation
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translated: Option<String>,
    /// Explanation of why this translation works
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

/// A group of before/after translation examples organized by category.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslationExample {
    /// Category name (e.g., 'Product Descriptions', 'Call-to-Action')
    pub category: String,
    pub examples: Vec<BeforeAfterExample>,
}
```

**Validation**: `category` max 100, `source`/`translated` max 2000, `note` max 1000, max 50 categories of max 50 examples each.

---

### MessagingCategory / MessagingPhrase

Bilingual key phrases organized by category.

**TypeScript**:
```typescript
export interface MessagingCategory {
    readonly type: string;
    readonly examples: readonly MessagingPhrase[];
}

export interface MessagingPhrase {
    readonly source: string;
    readonly translated?: string;
}
```

**Rust**:
```rust
/// A single bilingual phrase pair.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessagingPhrase {
    pub source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translated: Option<String>,
}

/// A group of key phrases organized by category.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessagingCategory {
    /// Category name (e.g., 'Hero Lines', 'Error Messages')
    #[serde(rename = "type")]
    pub category_type: String,
    pub examples: Vec<MessagingPhrase>,
}
```

---

### ReferenceConfiguration

Reference documents configuration for context extraction.

**TypeScript**:
```typescript
export interface ReferenceConfiguration {
    sourceLanguage: string;
    targetLanguage: string;
    sourceDocs: string[];
    targetDocs: string[];
    packs: string[];           // @deprecated
    injection: {
        enabled: boolean;
        maxSnippets: number;
        strategy: string;
        strength: number;
    };                          // @deprecated
}
```

**Rust**:
```rust
/// Reference injection configuration (legacy).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReferenceInjection {
    pub enabled: bool,
    pub max_snippets: i32,
    pub strategy: String,
    pub strength: f64,
}

/// Reference documents configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReferenceConfiguration {
    pub source_language: String,
    pub target_language: String,
    pub source_docs: Vec<String>,
    pub target_docs: Vec<String>,
    pub packs: Vec<String>,
    pub injection: ReferenceInjection,
}
```

---

### GovernanceConfiguration

Version and governance metadata for a playbook.

**TypeScript**:
```typescript
export interface GovernanceConfiguration {
    versionId: string;
    version: string;
    locked: boolean;
    createdByUserId: string;
    createdAt: string;
    lastEditedByUserId?: string;
    lastEditedAt?: string;
    changeNote: string;
    status?: 'Active' | 'Draft' | 'Archived';
}
```

**Rust**:
```rust
/// Playbook lifecycle status.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PlaybookStatus {
    Active,
    Draft,
    Archived,
}

/// Version and governance metadata.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GovernanceConfiguration {
    /// Unique version identifier (format: '{playbookKey}-{semver}')
    pub version_id: String,
    /// Semantic version string (e.g., '1.0.0', '1.2.0')
    pub version: String,
    /// Whether this playbook is locked from editing
    pub locked: bool,
    /// User ID of the playbook creator (immutable)
    pub created_by_user_id: String,
    /// ISO date string — when the playbook was created (immutable)
    pub created_at: String,
    /// User ID of the last editor
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_edited_by_user_id: Option<String>,
    /// ISO date string — when last edited
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_edited_at: Option<String>,
    /// Human-readable description of the last change
    pub change_note: String,
    /// Lifecycle status
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<PlaybookStatus>,
}
```

---

### CompiledTranslationPrompt

Backend-internal artifact generated deterministically from a Playbook on save.

**TypeScript** (from `compiled-prompt.types.ts`):
```typescript
export interface CompiledTranslationPrompt {
    playbookKey: string;
    version: string;
    compiledAt: string;
    instructions: string;
    brandNameInstructions: string;
    brandSteps: string;
    brandNotes: string;
    examples: string;
    brandExample: string;
    contentTypeGuidance: string;
    contentFitCriteria: string;
    pronounPolicyByLanguage: Record<string, {
        blockText: string; formality: string;
        genderApproach: string; notes: string;
    }>;
    systemPrompt: string;
    metadata: { name: string; contentType: string; translationMode: string;
                language: string; traitCount: number; ruleCount: number;
                terminologyCount: number; exampleCount: number; };
}
```

**Rust**:
```rust
/// Compiled translation prompt — injection blocks for the refinement template.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompiledTranslationPrompt {
    pub playbook_key: String,
    pub version: String,
    pub compiled_at: String,
    /// {instructions} — main brand block
    pub instructions: String,
    /// {brand-name-instructions} — naming/preserve rules
    pub brand_name_instructions: String,
    /// {brand-steps} — brand-specific processing steps
    pub brand_steps: String,
    /// {brand-notes} — extra guidance
    pub brand_notes: String,
    /// {examples} — translation examples
    pub examples: String,
    /// {brand-example} — key phrase pairs
    pub brand_example: String,
    /// {content-type-guidance} — system-generated technique block (business secret)
    pub content_type_guidance: String,
    /// Content-fit criteria from the technique block
    pub content_fit_criteria: String,
    /// Per-language pronoun policy blocks
    pub pronoun_policy_by_language: HashMap<String, PronounPolicyBlock>,
    /// Legacy combined prompt
    pub system_prompt: String,
    pub metadata: PromptMetadata,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PronounPolicyBlock {
    pub block_text: String,
    pub formality: String,
    pub gender_approach: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptMetadata {
    pub name: String,
    pub content_type: String,
    pub translation_mode: String,
    pub language: String,
    pub trait_count: i32,
    pub rule_count: i32,
    pub terminology_count: i32,
    pub example_count: i32,
}
```

---

### TechniqueRow

Content-type technique block generated by LLM (business secret).

**TypeScript** (from `playbook.repository.ts`):
```typescript
export interface TechniqueRow {
    id: string;
    playbookKey: string;
    playbookVersion: string;
    contentType: string;
    surface: string;
    translationMode: string;
    audience: string;
    techniqueGuidance: string;
    contentFitCriteria: string | null;
    referenceCount: number;
    referenceHash: string | null;
    fewShotExamples: string | null;
    generationContext: string | null;
    modelUsed: string | null;
    generatedAt: string;
    regeneratedCount: number;
}
```

**Rust**:
```rust
/// Content-type technique block — system-generated, invisible to users.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct TechniqueRow {
    pub id: String,
    pub playbook_key: String,
    pub playbook_version: String,
    pub content_type: String,
    pub surface: String,
    pub translation_mode: String,
    pub audience: String,
    pub technique_guidance: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content_fit_criteria: Option<String>,
    pub reference_count: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reference_hash: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub few_shot_examples: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub generation_context: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model_used: Option<String>,
    pub generated_at: String,
    pub regenerated_count: i32,
}
```

---

## Enums

| Enum | Variants | Usage |
|------|----------|-------|
| `PlaybookRole` | `primary_owner`, `co_owner`, `user`, `reviewer` | Team member permissions |
| `PlaybookEditRole` | `primary_owner`, `co_owner`, `user` | Edit-capable subset |
| `TranslationMode` | `native`, `strict`, `balanced`, `faithful`, `transcreation` | Translation fidelity |
| `ContentOrigin` | `llm`, `user` | Tracks AI-generated vs user-added content |
| `PillarIntensity` | `subtle`, `moderate`, `strong` | Tone pillar strength |
| `PillarTier` | `core`, `style` | Trait classification |
| `RulePriority` | `must`, `should`, `nice-to-have` | Rule enforcement level |
| `StageType` | `review`, `insights`, `gate` | Workflow stage node type |
| `InsightCheckType` | `terminology`, `tone-consistency`, `formatting`, `completeness`, `grammar`, `cultural-fit` | Stassy Analysis check types |
| `Formality` | `formal`, `informal` | Pronoun policy address style |
| `GenderApproach` | `neutral`, `masculine-default`, `inclusive` | Pronoun gender handling |
| `PlaybookStatus` | `Active`, `Draft`, `Archived` | Lifecycle status |

---

## Type Mappings

| TypeScript | Rust | PostgreSQL |
|------------|------|------------|
| `string` | `String` | `VARCHAR` / `TEXT` |
| `string` (uuid) | `String` | `TEXT` (stored as `playbook-{uuid}`) |
| `number` | `i32` / `i64` | `INTEGER` / `BIGINT` |
| `boolean` | `bool` | `BOOLEAN` |
| `string` (ISO date) | `String` / `DateTime<Utc>` | `TIMESTAMP WITH TIME ZONE` |
| `string[]` | `Vec<String>` | `TEXT[]` |
| `object` (JSON) | `serde_json::Value` | `JSONB` |
| `Record<string, T>` | `HashMap<String, T>` | `JSONB` |
| `'must' \| 'should' \| 'nice-to-have'` | `enum RulePriority` | `rule_priority` (custom type) |
| `'primary_owner' \| 'co_owner' \| 'user' \| 'reviewer'` | `enum PlaybookRole` | `playbook_role` (custom type) |
| `'native' \| 'strict' \| 'balanced' \| 'faithful' \| 'transcreation'` | `enum TranslationMode` | `translation_mode` (custom type) |
| `'review' \| 'insights' \| 'gate'` | `enum StageType` | `stage_type` (custom type) |
| `'formal' \| 'informal'` | `enum Formality` | `formality` (custom type) |
| `'neutral' \| 'masculine-default' \| 'inclusive'` | `enum GenderApproach` | `gender_approach` (custom type) |
