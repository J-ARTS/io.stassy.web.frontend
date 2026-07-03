# Workspace Service - Database Schema

PostgreSQL 15+ database schema for the Workspace Service.

## Overview

```mermaid
erDiagram
    workspaces ||--o{ workspace_members : "has"
    workspace_members ||--o{ workspace_member_language_pairs : "has"
    workspaces ||--o{ workspace_activities : "logs"

    workspaces {
        uuid id PK
        varchar name
        varchar slug UK
        text logo_url
        workspace_plan plan
        int word_limit
        int words_used
        timestamptz billing_reset
        timestamptz created_at
        uuid created_by
    }

    workspace_members {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        varchar email UK
        varchar name
        member_role role
        member_status status
        bool can_review
        text_arr reviewer_playbooks
        timestamptz invited_at
        uuid invited_by
        timestamptz joined_at
    }

    workspace_member_language_pairs {
        uuid member_id PK,FK
        varchar source_lang PK
        varchar target_lang PK
    }

    workspace_activities {
        uuid id PK
        uuid workspace_id FK
        activity_type type
        uuid actor_user_id
        varchar actor_name
        varchar actor_initials
        jsonb metadata
        timestamptz created_at
    }
```

---

## Custom Types

```sql
-- =============================================================================
-- CUSTOM ENUM TYPES
-- =============================================================================

-- Workspace subscription plan
CREATE TYPE workspace_plan AS ENUM ('free', 'pro', 'enterprise');

-- Member role within a workspace
CREATE TYPE member_role AS ENUM ('owner', 'admin', 'member');

-- Member invitation status
CREATE TYPE member_status AS ENUM ('pending', 'active');

-- Activity types (grouped by category)
CREATE TYPE activity_type AS ENUM (
    -- Translation
    'translation_completed',
    'translation_approved',
    'translation_rejected',
    -- Decision
    'decision_created',
    'decision_learned',
    'decision_updated',
    'import_batch_completed',
    -- Playbook
    'playbook_created',
    'playbook_version_created',
    -- Team
    'member_invited',
    'member_joined',
    'member_removed',
    'member_role_changed',
    'member_reviewer_changed'
);
```

---

## Tables

### workspaces

Main workspace/organization table.

```sql
-- =============================================================================
-- WORKSPACES TABLE
-- =============================================================================

CREATE TABLE workspaces (
    -- Primary key
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Basic info
    name            VARCHAR(100) NOT NULL,
    slug            VARCHAR(100) NOT NULL,
    logo_url        TEXT,

    -- Plan & limits
    plan            workspace_plan NOT NULL DEFAULT 'free',
    word_limit      INTEGER NOT NULL DEFAULT 10000,
    words_used      INTEGER NOT NULL DEFAULT 0,

    -- Billing
    billing_reset   TIMESTAMP WITH TIME ZONE,

    -- Audit
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    created_by      UUID NOT NULL,

    -- Constraints
    CONSTRAINT workspaces_slug_unique UNIQUE (slug),
    CONSTRAINT workspaces_name_length CHECK (char_length(name) >= 2),
    CONSTRAINT workspaces_slug_format CHECK (slug ~ '^[a-z0-9-]+$'),
    CONSTRAINT workspaces_words_used_positive CHECK (words_used >= 0)
);

-- Indexes
CREATE INDEX idx_workspaces_created_by ON workspaces(created_by);
CREATE INDEX idx_workspaces_plan ON workspaces(plan);

-- Comments
COMMENT ON TABLE workspaces IS 'Workspace/organization entities';
COMMENT ON COLUMN workspaces.slug IS 'URL-safe unique identifier';
COMMENT ON COLUMN workspaces.word_limit IS 'Monthly word limit based on plan';
COMMENT ON COLUMN workspaces.words_used IS 'Words used in current billing period';
COMMENT ON COLUMN workspaces.billing_reset IS 'Next billing period reset date';
```

---

### workspace_members

Team members with roles and reviewer capabilities.

```sql
-- =============================================================================
-- WORKSPACE MEMBERS TABLE
-- =============================================================================

CREATE TABLE workspace_members (
    -- Primary key
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Foreign keys
    workspace_id        UUID NOT NULL,
    user_id             UUID,  -- NULL until invitation accepted

    -- Identity
    email               VARCHAR(255) NOT NULL,
    name                VARCHAR(100),
    avatar_url          TEXT,
    initials            VARCHAR(5) NOT NULL,

    -- Role & status
    role                member_role NOT NULL DEFAULT 'member',
    status              member_status NOT NULL DEFAULT 'pending',

    -- Reviewer capabilities
    can_review          BOOLEAN NOT NULL DEFAULT false,
    reviewer_playbooks  TEXT[] NOT NULL DEFAULT '{}',

    -- Timestamps
    invited_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    invited_by          UUID NOT NULL,
    joined_at           TIMESTAMP WITH TIME ZONE,

    -- Constraints
    CONSTRAINT fk_workspace_members_workspace
        FOREIGN KEY (workspace_id)
        REFERENCES workspaces(id)
        ON DELETE CASCADE,

    CONSTRAINT workspace_members_workspace_email_unique
        UNIQUE (workspace_id, email),

    CONSTRAINT workspace_members_email_format
        CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),

    CONSTRAINT workspace_members_joined_at_requires_active
        CHECK (
            (status = 'active' AND joined_at IS NOT NULL) OR
            (status = 'pending' AND joined_at IS NULL)
        ),

    CONSTRAINT workspace_members_user_id_requires_active
        CHECK (
            (status = 'active' AND user_id IS NOT NULL) OR
            (status = 'pending')
        )
);

-- Indexes
CREATE INDEX idx_workspace_members_workspace ON workspace_members(workspace_id);
CREATE INDEX idx_workspace_members_user ON workspace_members(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_workspace_members_email ON workspace_members(email);
CREATE INDEX idx_workspace_members_status ON workspace_members(workspace_id, status);
CREATE INDEX idx_workspace_members_reviewers ON workspace_members(workspace_id)
    WHERE can_review = true;

-- Comments
COMMENT ON TABLE workspace_members IS 'Workspace team members with roles and reviewer capabilities';
COMMENT ON COLUMN workspace_members.user_id IS 'NULL until invitation is accepted';
COMMENT ON COLUMN workspace_members.reviewer_playbooks IS 'Array of playbook keys this reviewer is assigned to';
COMMENT ON COLUMN workspace_members.can_review IS 'Whether member can review translations';
```

---

### workspace_member_language_pairs

Language pair assignments for reviewers.

```sql
-- =============================================================================
-- WORKSPACE MEMBER LANGUAGE PAIRS TABLE
-- =============================================================================

CREATE TABLE workspace_member_language_pairs (
    -- Composite primary key
    member_id       UUID NOT NULL,
    source_lang     VARCHAR(5) NOT NULL,
    target_lang     VARCHAR(5) NOT NULL,

    -- Primary key
    PRIMARY KEY (member_id, source_lang, target_lang),

    -- Foreign key
    CONSTRAINT fk_language_pairs_member
        FOREIGN KEY (member_id)
        REFERENCES workspace_members(id)
        ON DELETE CASCADE,

    -- Constraints
    CONSTRAINT language_pairs_different_languages
        CHECK (source_lang != target_lang),

    CONSTRAINT language_pairs_source_format
        CHECK (source_lang ~ '^[A-Z]{2,5}$'),

    CONSTRAINT language_pairs_target_format
        CHECK (target_lang ~ '^[A-Z]{2,5}$')
);

-- Index for querying by language pair
CREATE INDEX idx_language_pairs_languages
    ON workspace_member_language_pairs(source_lang, target_lang);

-- Comments
COMMENT ON TABLE workspace_member_language_pairs IS 'Language pairs assigned to reviewers';
COMMENT ON COLUMN workspace_member_language_pairs.source_lang IS 'ISO 639-1 source language code (uppercase)';
COMMENT ON COLUMN workspace_member_language_pairs.target_lang IS 'ISO 639-1 target language code (uppercase)';
```

---

### workspace_activities

Activity log for audit trail and feed display.

```sql
-- =============================================================================
-- WORKSPACE ACTIVITIES TABLE
-- =============================================================================

CREATE TABLE workspace_activities (
    -- Primary key
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Foreign key
    workspace_id    UUID NOT NULL,

    -- Activity info
    type            activity_type NOT NULL,
    actor_user_id   UUID NOT NULL,
    actor_name      VARCHAR(100) NOT NULL,
    actor_initials  VARCHAR(5) NOT NULL,

    -- Type-specific data
    metadata        JSONB NOT NULL DEFAULT '{}',

    -- Timestamp
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    -- Foreign key constraint
    CONSTRAINT fk_workspace_activities_workspace
        FOREIGN KEY (workspace_id)
        REFERENCES workspaces(id)
        ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_workspace_activities_workspace
    ON workspace_activities(workspace_id);

CREATE INDEX idx_workspace_activities_created
    ON workspace_activities(workspace_id, created_at DESC);

CREATE INDEX idx_workspace_activities_type
    ON workspace_activities(workspace_id, type);

CREATE INDEX idx_workspace_activities_actor
    ON workspace_activities(workspace_id, actor_user_id);

-- GIN index for JSONB queries
CREATE INDEX idx_workspace_activities_metadata
    ON workspace_activities USING GIN (metadata);

-- Comments
COMMENT ON TABLE workspace_activities IS 'Append-only activity log for audit trail';
COMMENT ON COLUMN workspace_activities.metadata IS 'Type-specific activity data as JSONB';
```

---

## Functions

### Helper Functions

```sql
-- =============================================================================
-- HELPER FUNCTIONS
-- =============================================================================

-- Generate initials from name or email
CREATE OR REPLACE FUNCTION generate_initials(
    p_name TEXT,
    p_email TEXT
) RETURNS VARCHAR(5) AS $$
DECLARE
    v_initials TEXT;
BEGIN
    IF p_name IS NOT NULL AND p_name != '' THEN
        -- Take first letter of each word (max 2)
        SELECT string_agg(upper(left(word, 1)), '')
        INTO v_initials
        FROM (
            SELECT unnest(string_to_array(p_name, ' ')) AS word
            LIMIT 2
        ) words;
    ELSE
        -- Use first letter of email
        v_initials := upper(left(p_email, 1));
    END IF;

    RETURN COALESCE(v_initials, '?');
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Check if user can manage workspace members
CREATE OR REPLACE FUNCTION can_manage_members(
    p_workspace_id UUID,
    p_user_id UUID
) RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM workspace_members
        WHERE workspace_id = p_workspace_id
          AND user_id = p_user_id
          AND status = 'active'
          AND role IN ('owner', 'admin')
    );
END;
$$ LANGUAGE plpgsql STABLE;

-- Get active member count for a workspace
CREATE OR REPLACE FUNCTION get_active_member_count(
    p_workspace_id UUID
) RETURNS INTEGER AS $$
BEGIN
    RETURN (
        SELECT COUNT(*)::INTEGER
        FROM workspace_members
        WHERE workspace_id = p_workspace_id
          AND status = 'active'
    );
END;
$$ LANGUAGE plpgsql STABLE;

-- Reset monthly word usage (called by scheduled job)
CREATE OR REPLACE FUNCTION reset_monthly_word_usage()
RETURNS INTEGER AS $$
DECLARE
    v_updated INTEGER;
BEGIN
    UPDATE workspaces
    SET words_used = 0,
        billing_reset = NOW() + INTERVAL '1 month'
    WHERE billing_reset <= NOW();

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated;
END;
$$ LANGUAGE plpgsql;
```

---

## Triggers

```sql
-- =============================================================================
-- TRIGGERS
-- =============================================================================

-- Auto-generate initials on member insert/update
CREATE OR REPLACE FUNCTION trigger_generate_member_initials()
RETURNS TRIGGER AS $$
BEGIN
    NEW.initials := generate_initials(NEW.name, NEW.email);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_workspace_members_initials
    BEFORE INSERT OR UPDATE OF name, email
    ON workspace_members
    FOR EACH ROW
    EXECUTE FUNCTION trigger_generate_member_initials();

-- Prevent deleting workspace owner
CREATE OR REPLACE FUNCTION trigger_prevent_owner_deletion()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.role = 'owner' THEN
        RAISE EXCEPTION 'Cannot delete workspace owner'
            USING ERRCODE = 'P0001';
    END IF;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_owner_deletion
    BEFORE DELETE ON workspace_members
    FOR EACH ROW
    EXECUTE FUNCTION trigger_prevent_owner_deletion();

-- Prevent changing owner role
CREATE OR REPLACE FUNCTION trigger_prevent_owner_role_change()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.role = 'owner' AND NEW.role != 'owner' THEN
        RAISE EXCEPTION 'Cannot change owner role'
            USING ERRCODE = 'P0001';
    END IF;
    IF OLD.role != 'owner' AND NEW.role = 'owner' THEN
        RAISE EXCEPTION 'Cannot promote to owner via role change'
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_owner_role_change
    BEFORE UPDATE OF role ON workspace_members
    FOR EACH ROW
    EXECUTE FUNCTION trigger_prevent_owner_role_change();
```

---

## Migrations

### Initial Migration

```sql
-- =============================================================================
-- MIGRATION: 001_initial_schema.sql
-- =============================================================================

BEGIN;

-- Create custom types
CREATE TYPE workspace_plan AS ENUM ('free', 'pro', 'enterprise');
CREATE TYPE member_role AS ENUM ('owner', 'admin', 'member');
CREATE TYPE member_status AS ENUM ('pending', 'active');
CREATE TYPE activity_type AS ENUM (
    'translation_completed', 'translation_approved', 'translation_rejected',
    'decision_created', 'decision_learned', 'decision_updated', 'import_batch_completed',
    'playbook_created', 'playbook_version_created',
    'member_invited', 'member_joined', 'member_removed',
    'member_role_changed', 'member_reviewer_changed'
);

-- Create tables (as defined above)
-- ... (include all CREATE TABLE statements)

-- Create functions
-- ... (include all CREATE FUNCTION statements)

-- Create triggers
-- ... (include all CREATE TRIGGER statements)

COMMIT;
```

### Add Activity Type Migration

```sql
-- =============================================================================
-- MIGRATION: 002_add_activity_type.sql
-- =============================================================================

BEGIN;

-- Add new activity type to enum
ALTER TYPE activity_type ADD VALUE IF NOT EXISTS 'new_activity_type';

COMMIT;
```

---

## Sample Queries

### Get workspace with member count

```sql
SELECT
    w.*,
    COUNT(m.id) FILTER (WHERE m.status = 'active') AS active_member_count,
    COUNT(m.id) FILTER (WHERE m.status = 'pending') AS pending_member_count
FROM workspaces w
LEFT JOIN workspace_members m ON m.workspace_id = w.id
WHERE w.id = $1
GROUP BY w.id;
```

### Get members with language pairs

```sql
SELECT
    m.*,
    COALESCE(
        array_agg(
            jsonb_build_object('source', lp.source_lang, 'target', lp.target_lang)
        ) FILTER (WHERE lp.source_lang IS NOT NULL),
        '{}'
    ) AS reviewer_language_pairs
FROM workspace_members m
LEFT JOIN workspace_member_language_pairs lp ON lp.member_id = m.id
WHERE m.workspace_id = $1
GROUP BY m.id
ORDER BY m.role = 'owner' DESC, m.role = 'admin' DESC, m.name;
```

### Get activities by category

```sql
SELECT *
FROM workspace_activities
WHERE workspace_id = $1
  AND type = ANY(
      CASE $2
          WHEN 'translation' THEN ARRAY['translation_completed', 'translation_approved', 'translation_rejected']::activity_type[]
          WHEN 'decision' THEN ARRAY['decision_created', 'decision_learned', 'decision_updated', 'import_batch_completed']::activity_type[]
          WHEN 'playbook' THEN ARRAY['playbook_created', 'playbook_version_created']::activity_type[]
          WHEN 'team' THEN ARRAY['member_invited', 'member_joined', 'member_removed', 'member_role_changed', 'member_reviewer_changed']::activity_type[]
          ELSE NULL  -- all types
      END
  )
ORDER BY created_at DESC
LIMIT $3 OFFSET $4;
```

### Atomic word count increment

```sql
UPDATE workspaces
SET words_used = words_used + $2
WHERE id = $1
  AND words_used + $2 <= word_limit
RETURNING words_used, word_limit;
```

---

## Performance Considerations

1. **Indexes**: All foreign keys and common query patterns are indexed
2. **JSONB GIN Index**: Enables efficient queries on activity metadata
3. **Partial Indexes**: Reviewer index only includes can_review = true
4. **Connection Pooling**: Use PgBouncer or similar for connection management
5. **Partitioning**: Consider partitioning `workspace_activities` by `created_at` for large deployments
