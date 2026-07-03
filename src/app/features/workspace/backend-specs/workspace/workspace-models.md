# Workspace Service - Domain Models

This document defines the domain models for the Workspace Service with Rust implementation examples.

## Entity Relationship

```mermaid
erDiagram
    Workspace ||--o{ WorkspaceMember : "has members"
    Workspace ||--o{ WorkspaceActivity : "logs activities"
    WorkspaceMember ||--o{ LanguagePair : "can review"
    WorkspaceMember }o--|| User : "belongs to"

    Workspace {
        uuid id PK
        string name
        string slug UK
        string logo_url
        enum plan
        int word_limit
        int words_used
        timestamp billing_reset
        timestamp created_at
        uuid created_by FK
    }

    WorkspaceMember {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        string email UK
        string name
        enum role
        enum status
        bool can_review
        array reviewer_playbooks
        timestamp invited_at
        uuid invited_by FK
        timestamp joined_at
    }

    LanguagePair {
        uuid member_id PK,FK
        string source_lang PK
        string target_lang PK
    }

    WorkspaceActivity {
        uuid id PK
        uuid workspace_id FK
        string type
        uuid actor_user_id
        string actor_name
        string actor_initials
        jsonb metadata
        timestamp created_at
    }
```

---

## Core Models

### Workspace

The root aggregate representing an organization/team.

```rust
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

/// Subscription plan tiers
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(type_name = "workspace_plan", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum WorkspacePlan {
    Free,
    Pro,
    Enterprise,
}

impl WorkspacePlan {
    /// Get the plan limits
    pub fn limits(&self) -> PlanLimits {
        match self {
            WorkspacePlan::Free => PlanLimits {
                word_limit: 10_000,
                member_limit: 2,
                playbook_limit: 1,
            },
            WorkspacePlan::Pro => PlanLimits {
                word_limit: 100_000,
                member_limit: 10,
                playbook_limit: 10,
            },
            WorkspacePlan::Enterprise => PlanLimits {
                word_limit: i32::MAX,
                member_limit: i32::MAX,
                playbook_limit: i32::MAX,
            },
        }
    }
}

/// Plan limits configuration
#[derive(Debug, Clone)]
pub struct PlanLimits {
    pub word_limit: i32,
    pub member_limit: i32,
    pub playbook_limit: i32,
}

/// Workspace entity
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub id: Uuid,
    pub name: String,
    pub slug: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub logo_url: Option<String>,
    pub plan: WorkspacePlan,
    pub word_limit: i32,
    pub words_used_this_month: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub billing_reset: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub created_by_user_id: Uuid,
}

/// Request to create a new workspace
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateWorkspaceRequest {
    pub name: String,
    pub slug: Option<String>,
}

/// Request to update a workspace
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateWorkspaceRequest {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub logo_url: Option<String>,
}
```

---

### WorkspaceMember

A member of a workspace with role and reviewer capabilities.

```rust
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

/// Member role within a workspace
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(type_name = "member_role", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum MemberRole {
    Owner,
    Admin,
    Member,
}

impl MemberRole {
    /// Check if role can manage members
    pub fn can_manage_members(&self) -> bool {
        matches!(self, MemberRole::Owner | MemberRole::Admin)
    }

    /// Check if role can manage workspace settings
    pub fn can_manage_workspace(&self) -> bool {
        matches!(self, MemberRole::Owner | MemberRole::Admin)
    }

    /// Check if role can delete workspace
    pub fn can_delete_workspace(&self) -> bool {
        matches!(self, MemberRole::Owner)
    }
}

/// Member status (invitation state)
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(type_name = "member_status", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum MemberStatus {
    Pending,
    Active,
}

/// Workspace member entity
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceMember {
    pub id: Uuid,
    pub workspace_id: Uuid,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_id: Option<Uuid>,
    pub email: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avatar_url: Option<String>,
    pub initials: String,
    pub role: MemberRole,
    pub status: MemberStatus,
    pub can_review: bool,
    pub reviewer_playbooks: Vec<String>,
    pub invited_at: DateTime<Utc>,
    pub invited_by_user_id: Uuid,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub joined_at: Option<DateTime<Utc>>,
}

impl WorkspaceMember {
    /// Calculate initials from name or email
    pub fn calculate_initials(name: Option<&str>, email: &str) -> String {
        if let Some(name) = name {
            name.split_whitespace()
                .filter_map(|word| word.chars().next())
                .take(2)
                .collect::<String>()
                .to_uppercase()
        } else {
            email.chars()
                .next()
                .map(|c| c.to_uppercase().to_string())
                .unwrap_or_default()
        }
    }
}

/// Request to invite a member
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InviteMemberRequest {
    pub emails: Vec<String>,
    pub role: MemberRole,
    #[serde(default)]
    pub can_review: bool,
    #[serde(default)]
    pub reviewer_playbooks: Vec<String>,
    #[serde(default)]
    pub reviewer_language_pairs: Vec<LanguagePair>,
}

/// Request to update member role
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateMemberRoleRequest {
    pub role: MemberRole,
}

/// Request to update reviewer status
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateReviewerStatusRequest {
    pub can_review: bool,
}
```

---

### LanguagePair

A source-target language combination for reviewer assignment.

```rust
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

/// Language pair for reviewer assignment
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct LanguagePair {
    pub source: String,
    pub target: String,
}

impl LanguagePair {
    pub fn new(source: impl Into<String>, target: impl Into<String>) -> Self {
        Self {
            source: source.into().to_uppercase(),
            target: target.into().to_uppercase(),
        }
    }
}

/// Database entity for member language pairs
#[derive(Debug, FromRow)]
pub struct WorkspaceMemberLanguagePair {
    pub member_id: Uuid,
    pub source_lang: String,
    pub target_lang: String,
}

/// Supported languages
pub const SUPPORTED_LANGUAGES: &[(&str, &str)] = &[
    ("EN", "English"),
    ("DE", "German"),
    ("FR", "French"),
    ("ES", "Spanish"),
    ("IT", "Italian"),
    ("PT", "Portuguese"),
    ("NL", "Dutch"),
    ("PL", "Polish"),
    ("RU", "Russian"),
    ("JA", "Japanese"),
    ("ZH", "Chinese"),
];

/// Validate language code
pub fn is_valid_language_code(code: &str) -> bool {
    SUPPORTED_LANGUAGES.iter().any(|(c, _)| *c == code.to_uppercase())
}
```

---

### WorkspaceActivity

Activity log entry for audit trail and feed display.

```rust
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

/// Activity types grouped by category
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(type_name = "activity_type", rename_all = "snake_case")]
#[serde(rename_all = "snake_case")]
pub enum ActivityType {
    // Translation
    TranslationCompleted,
    TranslationApproved,
    TranslationRejected,
    // Memory
    MemoryCreated,
    MemoryLearned,
    MemoryUpdated,
    ImportBatchCompleted,
    // Playbook
    PlaybookCreated,
    PlaybookVersionCreated,
    // Team
    MemberInvited,
    MemberJoined,
    MemberRemoved,
    MemberRoleChanged,
    MemberReviewerChanged,
}

impl ActivityType {
    /// Get the category for filtering
    pub fn category(&self) -> &'static str {
        match self {
            ActivityType::TranslationCompleted
            | ActivityType::TranslationApproved
            | ActivityType::TranslationRejected => "translation",

            ActivityType::MemoryCreated
            | ActivityType::MemoryLearned
            | ActivityType::MemoryUpdated
            | ActivityType::ImportBatchCompleted => "memory",

            ActivityType::PlaybookCreated
            | ActivityType::PlaybookVersionCreated => "playbook",

            ActivityType::MemberInvited
            | ActivityType::MemberJoined
            | ActivityType::MemberRemoved
            | ActivityType::MemberRoleChanged
            | ActivityType::MemberReviewerChanged => "team",
        }
    }
}

/// Activity log entry
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceActivity {
    pub id: Uuid,
    pub workspace_id: Uuid,
    #[serde(rename = "type")]
    pub activity_type: ActivityType,
    pub actor_user_id: Uuid,
    pub actor_name: String,
    pub actor_initials: String,
    pub metadata: serde_json::Value,
    pub created_at: DateTime<Utc>,
}

/// Request to log an activity
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogActivityRequest {
    #[serde(rename = "type")]
    pub activity_type: ActivityType,
    pub metadata: serde_json::Value,
}

/// Query parameters for activities
#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ActivityQueryParams {
    pub category: Option<String>,
    #[serde(rename = "type")]
    pub activity_type: Option<ActivityType>,
    pub actor_user_id: Option<Uuid>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
    pub from: Option<DateTime<Utc>>,
    pub to: Option<DateTime<Utc>>,
}
```

---

### Activity Metadata Types

Type-specific metadata for different activity types.

```rust
use serde::{Deserialize, Serialize};

/// Metadata for translation activities
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslationActivityMetadata {
    pub source_text: String,
    pub target_text: String,
    pub playbook_key: String,
    pub language_pair: LanguagePair,
    pub word_count: i32,
}

/// Metadata for translation approval activities
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslationApprovalMetadata {
    #[serde(flatten)]
    pub translation: TranslationActivityMetadata,
    pub approved: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub comment: Option<String>,
}

/// Metadata for memory activities
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryActivityMetadata {
    pub memory_id: String,
    pub memory_name: String,
    pub scope: String,
    pub language_pair: LanguagePair,
}

/// Metadata for import batch activities
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportBatchMetadata {
    pub entries_imported: i32,
    pub memory_name: String,
    pub memory_id: String,
    pub file_name: String,
}

/// Metadata for playbook activities
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybookActivityMetadata {
    pub playbook_key: String,
    pub playbook_name: String,
}

/// Metadata for playbook version activities
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybookVersionMetadata {
    #[serde(flatten)]
    pub playbook: PlaybookActivityMetadata,
    pub version: i32,
}

/// Metadata for member activities
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemberActivityMetadata {
    pub member_id: String,
    pub member_name: String,
    pub member_email: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub previous_role: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub can_review: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub previous_can_review: Option<bool>,
}
```

---

### UsageStats

Computed usage statistics for the workspace.

```rust
use chrono::NaiveDate;
use serde::Serialize;

/// Usage statistics response
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageStats {
    pub words_used_this_month: i32,
    pub word_limit: i32,
    pub word_percentage: f32,
    pub member_count: i32,
    pub member_limit: i32,
    pub member_percentage: f32,
    pub playbook_count: i32,
    pub playbook_limit: i32,
    pub playbook_percentage: f32,
    pub memory_count: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub billing_period_start: Option<NaiveDate>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub billing_period_end: Option<NaiveDate>,
}

impl UsageStats {
    pub fn calculate_percentage(used: i32, limit: i32) -> f32 {
        if limit == 0 || limit == i32::MAX {
            0.0
        } else {
            (used as f32 / limit as f32 * 100.0).min(100.0)
        }
    }
}

/// Request to increment word count
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncrementWordCountRequest {
    pub word_count: i32,
}

/// Response after incrementing word count
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WordCountResponse {
    pub words_used_this_month: i32,
    pub word_limit: i32,
    pub percentage_used: f32,
}
```

---

## API Response Types

```rust
use serde::Serialize;
use chrono::{DateTime, Utc};

/// Standard API response wrapper
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiResponse<T: Serialize> {
    pub data: T,
    pub meta: ResponseMeta,
}

/// Response metadata
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResponseMeta {
    pub request_id: String,
    pub timestamp: DateTime<Utc>,
}

/// Paginated list response
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaginatedResponse<T: Serialize> {
    pub data: Vec<T>,
    pub meta: PaginatedMeta,
}

/// Paginated response metadata
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaginatedMeta {
    pub request_id: String,
    pub timestamp: DateTime<Utc>,
    pub total: i64,
    pub limit: i64,
    pub offset: i64,
    pub has_more: bool,
}

impl<T: Serialize> ApiResponse<T> {
    pub fn new(data: T, request_id: impl Into<String>) -> Self {
        Self {
            data,
            meta: ResponseMeta {
                request_id: request_id.into(),
                timestamp: Utc::now(),
            },
        }
    }
}
```

---

## Validation

```rust
use validator::Validate;

/// Validated invite request
#[derive(Debug, Deserialize, Validate)]
#[serde(rename_all = "camelCase")]
pub struct ValidatedInviteMemberRequest {
    #[validate(length(min = 1, max = 10))]
    pub emails: Vec<String>,

    pub role: MemberRole,

    #[serde(default)]
    pub can_review: bool,

    #[serde(default)]
    #[validate(length(max = 50))]
    pub reviewer_playbooks: Vec<String>,

    #[serde(default)]
    #[validate(length(max = 50))]
    pub reviewer_language_pairs: Vec<LanguagePair>,
}

/// Validated workspace update
#[derive(Debug, Deserialize, Validate)]
#[serde(rename_all = "camelCase")]
pub struct ValidatedUpdateWorkspaceRequest {
    #[validate(length(min = 2, max = 100))]
    pub name: Option<String>,

    #[validate(url)]
    pub logo_url: Option<String>,
}
```

---

## Type Mappings

| TypeScript | Rust | PostgreSQL |
|------------|------|------------|
| `string` | `String` | `VARCHAR` / `TEXT` |
| `string` (uuid) | `Uuid` | `UUID` |
| `number` | `i32` / `i64` | `INTEGER` / `BIGINT` |
| `boolean` | `bool` | `BOOLEAN` |
| `Date` | `DateTime<Utc>` | `TIMESTAMP WITH TIME ZONE` |
| `string[]` | `Vec<String>` | `TEXT[]` |
| `object` | `serde_json::Value` | `JSONB` |
| `'free' \| 'pro' \| 'enterprise'` | `enum WorkspacePlan` | `workspace_plan` (custom type) |
| `'owner' \| 'admin' \| 'member'` | `enum MemberRole` | `member_role` (custom type) |
| `'pending' \| 'active'` | `enum MemberStatus` | `member_status` (custom type) |
