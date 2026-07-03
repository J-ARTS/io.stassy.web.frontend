# Auth Service - Database Schema

PostgreSQL 15+ database schema for the Auth Service.

## Overview

```mermaid
erDiagram
    users ||--o{ sessions : "has"
    users ||--o{ refresh_tokens : "has"
    sessions ||--o{ refresh_tokens : "has"

    users {
        uuid id PK
        varchar email UK
        varchar name
        text avatar_url
        varchar initials
        text password_hash
        bool is_disabled
        int failed_login_attempts
        timestamptz locked_until
        timestamptz created_at
        timestamptz updated_at
    }

    sessions {
        uuid id PK
        uuid user_id FK
        varchar ip_address
        text user_agent
        timestamptz created_at
        timestamptz expires_at
        timestamptz last_activity_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        varchar token_hash UK
        timestamptz created_at
        timestamptz expires_at
        bool is_revoked
    }
```

---

## Tables

### users

User account information.

```sql
-- =============================================================================
-- USERS TABLE
-- =============================================================================

CREATE TABLE users (
    -- Primary key
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Identity
    email                   VARCHAR(255) NOT NULL,
    name                    VARCHAR(100) NOT NULL,
    avatar_url              TEXT,
    initials                VARCHAR(5) NOT NULL,

    -- Authentication
    password_hash           TEXT,  -- NULL for OAuth-only users

    -- Account status
    is_disabled             BOOLEAN NOT NULL DEFAULT false,
    failed_login_attempts   INTEGER NOT NULL DEFAULT 0,
    locked_until            TIMESTAMP WITH TIME ZONE,

    -- Timestamps
    created_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    -- Constraints
    CONSTRAINT users_email_unique UNIQUE (email),
    CONSTRAINT users_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    CONSTRAINT users_name_length CHECK (char_length(name) >= 2),
    CONSTRAINT users_failed_attempts_positive CHECK (failed_login_attempts >= 0)
);

-- Indexes
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_created_at ON users(created_at);

-- Comments
COMMENT ON TABLE users IS 'User accounts';
COMMENT ON COLUMN users.password_hash IS 'Argon2id hash, NULL for OAuth-only users';
COMMENT ON COLUMN users.locked_until IS 'Account locked until this time after failed login attempts';
```

---

### sessions

Active user sessions.

```sql
-- =============================================================================
-- SESSIONS TABLE
-- =============================================================================

CREATE TABLE sessions (
    -- Primary key
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Foreign key
    user_id             UUID NOT NULL,

    -- Session info
    ip_address          VARCHAR(45),  -- IPv6 max length
    user_agent          TEXT,

    -- Timestamps
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMP WITH TIME ZONE NOT NULL,
    last_activity_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    -- Foreign key constraint
    CONSTRAINT fk_sessions_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

-- Comments
COMMENT ON TABLE sessions IS 'Active user sessions';
COMMENT ON COLUMN sessions.last_activity_at IS 'Last API activity timestamp for session timeout';
```

---

### refresh_tokens

Refresh tokens for session renewal.

```sql
-- =============================================================================
-- REFRESH TOKENS TABLE
-- =============================================================================

CREATE TABLE refresh_tokens (
    -- Primary key
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Foreign keys
    user_id         UUID NOT NULL,
    session_id      UUID NOT NULL,

    -- Token
    token_hash      VARCHAR(64) NOT NULL,  -- SHA-256 hash

    -- Status
    is_revoked      BOOLEAN NOT NULL DEFAULT false,

    -- Timestamps
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMP WITH TIME ZONE NOT NULL,

    -- Constraints
    CONSTRAINT refresh_tokens_hash_unique UNIQUE (token_hash),

    CONSTRAINT fk_refresh_tokens_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_refresh_tokens_session
        FOREIGN KEY (session_id)
        REFERENCES sessions(id)
        ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_session ON refresh_tokens(session_id);
CREATE INDEX idx_refresh_tokens_hash ON refresh_tokens(token_hash);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens(expires_at) WHERE NOT is_revoked;

-- Comments
COMMENT ON TABLE refresh_tokens IS 'Refresh tokens for obtaining new access tokens';
COMMENT ON COLUMN refresh_tokens.token_hash IS 'SHA-256 hash of the actual token';
```

---

## Functions

```sql
-- =============================================================================
-- HELPER FUNCTIONS
-- =============================================================================

-- Generate initials from name
CREATE OR REPLACE FUNCTION generate_user_initials(p_name TEXT)
RETURNS VARCHAR(5) AS $$
DECLARE
    v_initials TEXT;
BEGIN
    SELECT string_agg(upper(left(word, 1)), '')
    INTO v_initials
    FROM (
        SELECT unnest(string_to_array(p_name, ' ')) AS word
        LIMIT 2
    ) words;

    RETURN COALESCE(v_initials, '?');
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Check if account is locked
CREATE OR REPLACE FUNCTION is_account_locked(p_user_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM users
        WHERE id = p_user_id
          AND locked_until IS NOT NULL
          AND locked_until > NOW()
    );
END;
$$ LANGUAGE plpgsql STABLE;

-- Record failed login attempt
CREATE OR REPLACE FUNCTION record_failed_login(
    p_user_id UUID,
    p_max_attempts INTEGER DEFAULT 5,
    p_lockout_minutes INTEGER DEFAULT 15
) RETURNS BOOLEAN AS $$
DECLARE
    v_attempts INTEGER;
    v_locked BOOLEAN := false;
BEGIN
    UPDATE users
    SET failed_login_attempts = failed_login_attempts + 1,
        locked_until = CASE
            WHEN failed_login_attempts + 1 >= p_max_attempts
            THEN NOW() + (p_lockout_minutes || ' minutes')::INTERVAL
            ELSE locked_until
        END
    WHERE id = p_user_id
    RETURNING failed_login_attempts >= p_max_attempts INTO v_locked;

    RETURN v_locked;
END;
$$ LANGUAGE plpgsql;

-- Reset failed login attempts on successful login
CREATE OR REPLACE FUNCTION reset_failed_login_attempts(p_user_id UUID)
RETURNS VOID AS $$
BEGIN
    UPDATE users
    SET failed_login_attempts = 0,
        locked_until = NULL
    WHERE id = p_user_id;
END;
$$ LANGUAGE plpgsql;

-- Cleanup expired sessions and tokens
CREATE OR REPLACE FUNCTION cleanup_expired_sessions()
RETURNS INTEGER AS $$
DECLARE
    v_deleted INTEGER;
BEGIN
    -- Delete expired sessions (cascade deletes refresh tokens)
    DELETE FROM sessions
    WHERE expires_at < NOW();

    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    -- Also delete revoked refresh tokens older than 30 days
    DELETE FROM refresh_tokens
    WHERE is_revoked = true
      AND created_at < NOW() - INTERVAL '30 days';

    RETURN v_deleted;
END;
$$ LANGUAGE plpgsql;

-- Revoke all tokens for a session
CREATE OR REPLACE FUNCTION revoke_session_tokens(p_session_id UUID)
RETURNS VOID AS $$
BEGIN
    UPDATE refresh_tokens
    SET is_revoked = true
    WHERE session_id = p_session_id;
END;
$$ LANGUAGE plpgsql;

-- Revoke all tokens for a user (logout from all devices)
CREATE OR REPLACE FUNCTION revoke_all_user_tokens(p_user_id UUID)
RETURNS INTEGER AS $$
DECLARE
    v_revoked INTEGER;
BEGIN
    UPDATE refresh_tokens
    SET is_revoked = true
    WHERE user_id = p_user_id
      AND is_revoked = false;

    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    -- Also delete all sessions
    DELETE FROM sessions WHERE user_id = p_user_id;

    RETURN v_revoked;
END;
$$ LANGUAGE plpgsql;
```

---

## Triggers

```sql
-- =============================================================================
-- TRIGGERS
-- =============================================================================

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION trigger_update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION trigger_update_timestamp();

-- Auto-generate initials on user insert/update
CREATE OR REPLACE FUNCTION trigger_generate_user_initials()
RETURNS TRIGGER AS $$
BEGIN
    NEW.initials := generate_user_initials(NEW.name);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_initials
    BEFORE INSERT OR UPDATE OF name
    ON users
    FOR EACH ROW
    EXECUTE FUNCTION trigger_generate_user_initials();
```

---

## Migrations

### Initial Migration

```sql
-- =============================================================================
-- MIGRATION: 001_initial_auth_schema.sql
-- =============================================================================

BEGIN;

-- Create tables
CREATE TABLE users (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email                   VARCHAR(255) NOT NULL UNIQUE,
    name                    VARCHAR(100) NOT NULL,
    avatar_url              TEXT,
    initials                VARCHAR(5) NOT NULL,
    password_hash           TEXT,
    is_disabled             BOOLEAN NOT NULL DEFAULT false,
    failed_login_attempts   INTEGER NOT NULL DEFAULT 0,
    locked_until            TIMESTAMP WITH TIME ZONE,
    created_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE sessions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ip_address          VARCHAR(45),
    user_agent          TEXT,
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMP WITH TIME ZONE NOT NULL,
    last_activity_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE refresh_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id      UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    token_hash      VARCHAR(64) NOT NULL UNIQUE,
    is_revoked      BOOLEAN NOT NULL DEFAULT false,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMP WITH TIME ZONE NOT NULL
);

-- Create indexes
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_session ON refresh_tokens(session_id);
CREATE INDEX idx_refresh_tokens_hash ON refresh_tokens(token_hash);

-- Create functions and triggers (as defined above)

COMMIT;
```

---

## Sample Queries

### Authenticate user

```sql
-- Get user for authentication (check not locked/disabled)
SELECT
    id,
    email,
    name,
    password_hash,
    is_disabled,
    failed_login_attempts,
    locked_until
FROM users
WHERE email = $1
  AND is_disabled = false
  AND (locked_until IS NULL OR locked_until < NOW());
```

### Create session with refresh token

```sql
-- Create session
WITH new_session AS (
    INSERT INTO sessions (user_id, ip_address, user_agent, expires_at)
    VALUES ($1, $2, $3, NOW() + INTERVAL '7 days')
    RETURNING id, user_id, created_at, expires_at
)
-- Create refresh token
INSERT INTO refresh_tokens (user_id, session_id, token_hash, expires_at)
SELECT
    user_id,
    id,
    $4,  -- token_hash
    NOW() + INTERVAL '7 days'
FROM new_session
RETURNING
    (SELECT id FROM new_session) AS session_id;
```

### Validate refresh token

```sql
SELECT
    rt.id,
    rt.user_id,
    rt.session_id,
    u.email,
    u.name,
    u.is_disabled
FROM refresh_tokens rt
JOIN users u ON u.id = rt.user_id
JOIN sessions s ON s.id = rt.session_id
WHERE rt.token_hash = $1
  AND rt.is_revoked = false
  AND rt.expires_at > NOW()
  AND s.expires_at > NOW()
  AND u.is_disabled = false;
```

### Get active sessions for user

```sql
SELECT
    s.id,
    s.ip_address,
    s.user_agent,
    s.created_at,
    s.last_activity_at,
    s.expires_at
FROM sessions s
WHERE s.user_id = $1
  AND s.expires_at > NOW()
ORDER BY s.last_activity_at DESC;
```

---

## Scheduled Jobs

### Cleanup expired sessions (run hourly)

```sql
-- Cron job or pg_cron
SELECT cleanup_expired_sessions();
```

### Unlock expired lockouts (run every 5 minutes)

```sql
UPDATE users
SET locked_until = NULL,
    failed_login_attempts = 0
WHERE locked_until IS NOT NULL
  AND locked_until < NOW();
```

---

## Security Considerations

1. **Password Storage**: Use Argon2id with secure parameters
2. **Token Storage**: Store only hashed refresh tokens
3. **Session Expiry**: Enforce both absolute and idle timeouts
4. **Rate Limiting**: Implement at API gateway level (Istio)
5. **Audit Logging**: Log all authentication events to Kafka
6. **Connection Security**: Use SSL/TLS for all database connections
