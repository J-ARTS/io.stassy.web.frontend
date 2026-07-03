# Playbook Service - Database Schema

PostgreSQL 15+ database schema for the Playbook Service. Migrated from the SQLite prototype (`better-sqlite3` with WAL mode).

## Overview

```mermaid
erDiagram
    playbooks ||--o{ playbook_versions : "has versions"
    playbooks ||--o{ translation_prompts : "has prompts"
    playbooks ||--o{ pronoun_policy_blocks : "has pronoun blocks"
    playbooks ||--o{ content_type_techniques : "has techniques"

    playbooks {
        text playbook_key PK
        varchar name
        boolean is_system_default
        boolean locked
        text created_by_user_id
        timestamptz created_at
        timestamptz updated_at
        jsonb data
    }

    playbook_versions {
        text version_id PK
        text playbook_key FK
        varchar version
        varchar label
        jsonb content_json
        jsonb diff_json
        text created_by_user_id
        timestamptz created_at
        text change_note
    }

    translation_prompts {
        text playbook_key PK,FK
        varchar version PK
        timestamptz compiled_at
        text system_prompt
        jsonb blocks_json
        jsonb metadata_json
    }

    pronoun_policy_blocks {
        text playbook_key PK,FK
        varchar version PK
        varchar language PK
        text block_text
        varchar formality
        varchar gender_approach
        text notes
    }

    content_type_techniques {
        text id PK
        text playbook_key FK
        varchar playbook_version
        varchar content_type
        varchar surface
        varchar translation_mode
        varchar audience
        text technique_guidance
        text content_fit_criteria
        integer reference_count
        text reference_hash
        text few_shot_examples
        jsonb generation_context
        varchar model_used
        timestamptz generated_at
        integer regenerated_count
    }

    custom_content_types {
        text id PK
        text workspace_id
        varchar label
        text description
        text created_by_user_id
        timestamptz created_at
    }
```

---

## Tables

### playbooks

Main playbook table. Stores the current state as a JSONB `data` column with indexed lookup columns.

```sql
-- =============================================================================
-- PLAYBOOKS TABLE
-- =============================================================================

CREATE TABLE playbooks (
    -- Primary key (format: 'playbook-{uuid}')
    playbook_key    TEXT PRIMARY KEY,

    -- Indexed lookup columns (denormalized from data for queries)
    name            VARCHAR(255) NOT NULL,
    is_system_default BOOLEAN NOT NULL DEFAULT false,
    locked          BOOLEAN NOT NULL DEFAULT false,

    -- Audit
    created_by_user_id TEXT NOT NULL,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    -- Full playbook JSON (all fields including tone, rules, vocabulary, etc.)
    data            JSONB NOT NULL,

    -- Constraints
    CONSTRAINT playbooks_name_length CHECK (char_length(name) >= 1)
);

-- Indexes
CREATE INDEX idx_playbooks_created_by ON playbooks(created_by_user_id);
CREATE INDEX idx_playbooks_created_at ON playbooks(created_at DESC);
CREATE INDEX idx_playbooks_system_default ON playbooks(is_system_default)
    WHERE is_system_default = true;

-- GIN index for JSONB queries (e.g., team member lookups)
CREATE INDEX idx_playbooks_data ON playbooks USING GIN (data);

-- Comments
COMMENT ON TABLE playbooks IS 'Playbook entities — translation tone profiles';
COMMENT ON COLUMN playbooks.playbook_key IS 'Server-generated UUID key (format: playbook-{uuid})';
COMMENT ON COLUMN playbooks.data IS 'Full playbook JSON including tone, rules, vocabulary, team, governance';
COMMENT ON COLUMN playbooks.is_system_default IS 'System defaults are hidden from Playbooks page but available for translation';
```

---

### playbook_versions

Append-only version history. Each save creates a new version record with the full playbook snapshot.

```sql
-- =============================================================================
-- PLAYBOOK VERSIONS TABLE
-- =============================================================================

CREATE TABLE playbook_versions (
    -- Primary key (format: '{playbookKey}-{semver}')
    version_id          TEXT PRIMARY KEY,

    -- Foreign key
    playbook_key        TEXT NOT NULL,

    -- Version info
    version             VARCHAR(20) NOT NULL,
    label               VARCHAR(255) NOT NULL DEFAULT '',

    -- Full snapshot and diff
    content_json        JSONB NOT NULL,
    diff_json           JSONB NOT NULL DEFAULT '{}',

    -- Audit
    created_by_user_id  TEXT NOT NULL,
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    change_note         TEXT NOT NULL DEFAULT '',

    -- Constraints
    CONSTRAINT fk_versions_playbook
        FOREIGN KEY (playbook_key)
        REFERENCES playbooks(playbook_key)
        ON DELETE CASCADE,

    CONSTRAINT versions_playbook_version_unique
        UNIQUE (playbook_key, version),

    CONSTRAINT versions_semver_format
        CHECK (version ~ '^\d+\.\d+\.\d+$')
);

-- Indexes
CREATE INDEX idx_versions_playbook_created
    ON playbook_versions(playbook_key, created_at DESC);

-- Comments
COMMENT ON TABLE playbook_versions IS 'Append-only playbook version history with full snapshots';
COMMENT ON COLUMN playbook_versions.version IS 'Semantic version string (e.g., 1.0.0, 1.1.0)';
COMMENT ON COLUMN playbook_versions.content_json IS 'Full playbook JSON snapshot at this version';
COMMENT ON COLUMN playbook_versions.diff_json IS 'Computed diff from previous version (for display)';
COMMENT ON COLUMN playbook_versions.change_note IS 'Human-readable description of the change';
```

---

### translation_prompts

Compiled translation prompts generated deterministically from a Playbook on save. One record per playbook version.

```sql
-- =============================================================================
-- TRANSLATION PROMPTS TABLE
-- =============================================================================

CREATE TABLE translation_prompts (
    -- Composite primary key
    playbook_key    TEXT NOT NULL,
    version         VARCHAR(20) NOT NULL,

    -- Compilation timestamp
    compiled_at     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    -- Legacy combined prompt
    system_prompt   TEXT NOT NULL,

    -- Separate injection blocks (instructions, brandNameInstructions, etc.)
    blocks_json     JSONB NOT NULL DEFAULT '{}',

    -- Diagnostic metadata (name, contentType, mode, counts)
    metadata_json   JSONB NOT NULL,

    -- Constraints
    PRIMARY KEY (playbook_key, version),

    CONSTRAINT fk_prompts_playbook
        FOREIGN KEY (playbook_key)
        REFERENCES playbooks(playbook_key)
        ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_prompts_playbook
    ON translation_prompts(playbook_key);

-- Comments
COMMENT ON TABLE translation_prompts IS 'Compiled translation prompts — injection blocks for the refinement template';
COMMENT ON COLUMN translation_prompts.system_prompt IS 'Legacy combined prompt (all blocks in one string)';
COMMENT ON COLUMN translation_prompts.blocks_json IS 'Separate injection blocks: instructions, brandNameInstructions, brandSteps, brandNotes, examples, brandExample, contentTypeGuidance, contentFitCriteria';
COMMENT ON COLUMN translation_prompts.metadata_json IS 'Diagnostic metadata: name, contentType, translationMode, language, traitCount, ruleCount, terminologyCount, exampleCount';
```

---

### pronoun_policy_blocks

Per-language pronoun policy blocks. One row per language per playbook version. Stored separately from `blocks_json` for efficient per-language runtime lookups.

```sql
-- =============================================================================
-- PRONOUN POLICY BLOCKS TABLE
-- =============================================================================

CREATE TABLE pronoun_policy_blocks (
    -- Composite primary key
    playbook_key    TEXT NOT NULL,
    version         VARCHAR(20) NOT NULL,
    language        VARCHAR(50) NOT NULL,

    -- Compiled pronoun block text
    block_text      TEXT NOT NULL,

    -- Policy details (denormalized for queries)
    formality       VARCHAR(20) NOT NULL,
    gender_approach VARCHAR(30) NOT NULL,
    notes           TEXT NOT NULL DEFAULT '',

    -- Constraints
    PRIMARY KEY (playbook_key, version, language),

    CONSTRAINT fk_pronoun_blocks_playbook
        FOREIGN KEY (playbook_key)
        REFERENCES playbooks(playbook_key)
        ON DELETE CASCADE,

    CONSTRAINT pronoun_blocks_formality_check
        CHECK (formality IN ('formal', 'informal')),

    CONSTRAINT pronoun_blocks_gender_check
        CHECK (gender_approach IN ('neutral', 'masculine-default', 'inclusive'))
);

-- Indexes
CREATE INDEX idx_pronoun_blocks_pk_version
    ON pronoun_policy_blocks(playbook_key, version);

-- Comments
COMMENT ON TABLE pronoun_policy_blocks IS 'Per-language pronoun policy blocks for translation prompt injection';
COMMENT ON COLUMN pronoun_policy_blocks.block_text IS 'Compiled prompt text for this language (e.g., "Pronoun & Address Policy for German...")';
COMMENT ON COLUMN pronoun_policy_blocks.formality IS 'Address formality: formal or informal';
COMMENT ON COLUMN pronoun_policy_blocks.gender_approach IS 'Gender handling: neutral, masculine-default, or inclusive';
```

---

### content_type_techniques

System-generated technique blocks (business secret). Generated by LLM from 4 axes + reference translations on playbook save. One technique block per playbook version.

```sql
-- =============================================================================
-- CONTENT TYPE TECHNIQUES TABLE
-- =============================================================================

CREATE TABLE content_type_techniques (
    -- Primary key
    id                  TEXT PRIMARY KEY,

    -- Foreign key
    playbook_key        TEXT NOT NULL,

    -- Generation context (the 4 axes)
    playbook_version    VARCHAR(20) NOT NULL,
    content_type        VARCHAR(255) NOT NULL,
    surface             VARCHAR(255) NOT NULL,
    translation_mode    VARCHAR(50) NOT NULL,
    audience            VARCHAR(5000) NOT NULL,

    -- Generated content
    technique_guidance  TEXT NOT NULL,
    content_fit_criteria TEXT,

    -- Reference tracking
    reference_count     INTEGER NOT NULL DEFAULT 0,
    reference_hash      TEXT,

    -- Supplementary data
    few_shot_examples   TEXT,
    generation_context  JSONB,
    model_used          VARCHAR(100),

    -- Timestamps
    generated_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    regenerated_count   INTEGER NOT NULL DEFAULT 0,

    -- Constraints
    CONSTRAINT technique_playbook_version_unique
        UNIQUE (playbook_key, playbook_version),

    CONSTRAINT fk_technique_playbook
        FOREIGN KEY (playbook_key)
        REFERENCES playbooks(playbook_key)
        ON DELETE CASCADE,

    CONSTRAINT technique_mode_check
        CHECK (translation_mode IN ('native', 'strict', 'balanced', 'faithful', 'transcreation'))
);

-- Indexes
CREATE INDEX idx_technique_playbook
    ON content_type_techniques(playbook_key);
CREATE INDEX idx_technique_combo
    ON content_type_techniques(content_type, surface, translation_mode);

-- Comments
COMMENT ON TABLE content_type_techniques IS 'LLM-generated technique blocks — business secret, invisible to users';
COMMENT ON COLUMN content_type_techniques.technique_guidance IS 'Full technique text injected as {content-type-guidance} into the translation prompt';
COMMENT ON COLUMN content_type_techniques.content_fit_criteria IS 'Extracted content-fit criteria section — defines quality for this content type';
COMMENT ON COLUMN content_type_techniques.reference_count IS 'Number of reference translation pairs used in generation';
COMMENT ON COLUMN content_type_techniques.reference_hash IS 'SHA-256 hash (first 16 chars) of reference content for change detection';
COMMENT ON COLUMN content_type_techniques.generation_context IS 'JSONB snapshot of generation inputs (contentType, surface, audience, mode, counts)';
COMMENT ON COLUMN content_type_techniques.regenerated_count IS 'Number of times this technique has been regenerated';
```

---

### custom_content_types

Workspace-scoped custom content types shared across all playbooks for a customer.

```sql
-- =============================================================================
-- CUSTOM CONTENT TYPES TABLE
-- =============================================================================

CREATE TABLE custom_content_types (
    -- Primary key
    id                  TEXT PRIMARY KEY,

    -- Workspace scope
    workspace_id        TEXT NOT NULL,

    -- Content type definition
    label               VARCHAR(255) NOT NULL,
    description         TEXT NOT NULL DEFAULT '',

    -- Audit
    created_by_user_id  TEXT NOT NULL DEFAULT '',
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    -- Constraints
    CONSTRAINT custom_content_types_ws_label_unique
        UNIQUE (workspace_id, label)
);

-- Indexes
CREATE INDEX idx_custom_content_types_ws
    ON custom_content_types(workspace_id);

-- Comments
COMMENT ON TABLE custom_content_types IS 'Workspace-scoped custom content types for playbook configuration';
COMMENT ON COLUMN custom_content_types.label IS 'Display label (unique per workspace, case-insensitive)';
```

---

## Migration Notes

### SQLite to PostgreSQL

| SQLite | PostgreSQL | Notes |
|--------|-----------|-------|
| `TEXT` (JSON strings) | `JSONB` | `data`, `content_json`, `diff_json`, `blocks_json`, `metadata_json`, `generation_context` |
| `INTEGER` (0/1 boolean) | `BOOLEAN` | `is_system_default`, `locked` |
| `TEXT` (ISO date strings) | `TIMESTAMP WITH TIME ZONE` | `created_at`, `updated_at`, `compiled_at`, `generated_at` |
| `TEXT PRIMARY KEY` | `TEXT PRIMARY KEY` | No change — playbook keys are string-format UUIDs |
| `INTEGER NOT NULL DEFAULT 0` | `INTEGER NOT NULL DEFAULT 0` | `reference_count`, `regenerated_count` unchanged |
| `INSERT OR REPLACE` | `INSERT ... ON CONFLICT DO UPDATE` | Upsert syntax for `translation_prompts`, `pronoun_policy_blocks`, `content_type_techniques` |
| `UNIQUE(workspace_id, label COLLATE NOCASE)` | `UNIQUE(workspace_id, label)` + `citext` extension | Case-insensitive uniqueness for `custom_content_types` |
| WAL mode pragma | Default (PostgreSQL is WAL-based) | No equivalent needed |
| `foreign_keys = ON` pragma | Default (always enforced) | No equivalent needed |
| `busy_timeout = 5000` pragma | Connection pool timeout | Use PgBouncer or pool config |
| `datetime('now')` | `NOW()` | Default timestamp function |

### Key Migration Steps

```sql
-- =============================================================================
-- MIGRATION: 001_playbook_initial_schema.sql
-- =============================================================================

BEGIN;

-- 1. Create all tables (as defined above)
-- 2. Create all indexes
-- 3. Add comments

-- Note: No custom enum types needed — playbook uses TEXT/VARCHAR with CHECK constraints
-- for translation_mode, formality, gender_approach. This avoids ALTER TYPE complexity
-- when adding new enum values.

COMMIT;
```

### Data Migration

```sql
-- Migrate existing SQLite data to PostgreSQL
-- 1. Export playbooks with data column (already JSONB-compatible)
-- 2. Convert INTEGER booleans: is_system_default = (is_system_default = 1)
-- 3. Convert TEXT dates to TIMESTAMPTZ: created_at::timestamptz
-- 4. JSON text columns -> JSONB: content_json::jsonb, diff_json::jsonb, blocks_json::jsonb
```

---

## Sample Queries

### Get all playbooks accessible to a user

```sql
SELECT data
FROM playbooks
WHERE is_system_default = false
  AND (
    data->'team'->'primaryOwnerId' = to_jsonb($1::text)
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(data->'team'->'members') AS m
      WHERE m->>'memberId' = $1
    )
  )
ORDER BY created_at DESC;
```

### Get playbook version history

```sql
SELECT version_id, version, change_note, created_by_user_id, created_at
FROM playbook_versions
WHERE playbook_key = $1
ORDER BY created_at DESC;
```

### Get latest compiled prompt with pronoun block for a specific language

```sql
-- Step 1: Get latest prompt
SELECT playbook_key, version, compiled_at, system_prompt, blocks_json, metadata_json
FROM translation_prompts
WHERE playbook_key = $1
ORDER BY compiled_at DESC
LIMIT 1;

-- Step 2: Get pronoun block for target language
SELECT block_text, formality, gender_approach, notes
FROM pronoun_policy_blocks
WHERE playbook_key = $1 AND version = $2 AND language = $3;
```

### Get technique block with change detection

```sql
SELECT id, technique_guidance, content_fit_criteria,
       reference_count, reference_hash, model_used,
       generated_at, regenerated_count
FROM content_type_techniques
WHERE playbook_key = $1
ORDER BY generated_at DESC
LIMIT 1;
```

### Atomic word count for technique regeneration tracking

```sql
UPDATE content_type_techniques
SET regenerated_count = regenerated_count + 1
WHERE playbook_key = $1 AND playbook_version = $2
RETURNING regenerated_count;
```

---

## Performance Considerations

1. **JSONB GIN Index**: Enables efficient queries on playbook `data` column (team member lookups, content type filters)
2. **Composite Indexes**: `(playbook_key, created_at DESC)` on versions for efficient history queries
3. **Technique Combo Index**: `(content_type, surface, translation_mode)` for cross-playbook technique analysis
4. **Partial Indexes**: System default index only includes `is_system_default = true` rows
5. **CASCADE Deletes**: Deleting a playbook automatically removes all versions, prompts, pronoun blocks, and techniques
6. **Connection Pooling**: Use PgBouncer or similar for connection management (replaces SQLite's single-writer model)
7. **JSONB vs Normalized**: The `data` column stores the full playbook as JSONB for simplicity; lookup columns are denormalized for indexed queries
