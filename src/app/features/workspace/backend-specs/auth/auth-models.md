# Auth Service - Domain Models

This document defines the domain models for the Auth Service with Rust implementation examples.

## Entity Relationship

```mermaid
erDiagram
    User ||--o{ Session : "has"
    User ||--o{ RefreshToken : "has"

    User {
        uuid id PK
        string email UK
        string name
        string avatar_url
        string initials
        string password_hash
        bool is_disabled
        int failed_login_attempts
        timestamp locked_until
        timestamp created_at
        timestamp updated_at
    }

    Session {
        uuid id PK
        uuid user_id FK
        string ip_address
        string user_agent
        timestamp created_at
        timestamp expires_at
        timestamp last_activity_at
    }

    RefreshToken {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        string token_hash UK
        timestamp created_at
        timestamp expires_at
        bool is_revoked
    }
```

---

## Core Models

### User

The user account entity.

```rust
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

/// User entity (database representation)
#[derive(Debug, Clone, FromRow)]
pub struct UserEntity {
    pub id: Uuid,
    pub email: String,
    pub name: String,
    pub avatar_url: Option<String>,
    pub initials: String,
    pub password_hash: Option<String>,
    pub is_disabled: bool,
    pub failed_login_attempts: i32,
    pub locked_until: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// User response (API representation - no sensitive data)
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct User {
    pub id: Uuid,
    pub email: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avatar_url: Option<String>,
    pub initials: String,
    pub created_at: DateTime<Utc>,
}

impl From<UserEntity> for User {
    fn from(entity: UserEntity) -> Self {
        Self {
            id: entity.id,
            email: entity.email,
            name: entity.name,
            avatar_url: entity.avatar_url,
            initials: entity.initials,
            created_at: entity.created_at,
        }
    }
}

/// Request to update user profile
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateUserRequest {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avatar_url: Option<String>,
}

impl UserEntity {
    /// Check if account is currently locked
    pub fn is_locked(&self) -> bool {
        self.locked_until
            .map(|until| until > Utc::now())
            .unwrap_or(false)
    }

    /// Calculate initials from name
    pub fn calculate_initials(name: &str) -> String {
        name.split_whitespace()
            .filter_map(|word| word.chars().next())
            .take(2)
            .collect::<String>()
            .to_uppercase()
    }
}
```

---

### Session

Active user session tracking.

```rust
use chrono::{DateTime, Duration, Utc};
use serde::Serialize;
use sqlx::FromRow;
use uuid::Uuid;

/// User session entity
#[derive(Debug, Clone, FromRow)]
pub struct Session {
    pub id: Uuid,
    pub user_id: Uuid,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub last_activity_at: DateTime<Utc>,
}

impl Session {
    /// Default session duration (7 days)
    pub const DEFAULT_DURATION: Duration = Duration::days(7);

    /// Create a new session
    pub fn new(user_id: Uuid, ip_address: Option<String>, user_agent: Option<String>) -> Self {
        let now = Utc::now();
        Self {
            id: Uuid::new_v4(),
            user_id,
            ip_address,
            user_agent,
            created_at: now,
            expires_at: now + Self::DEFAULT_DURATION,
            last_activity_at: now,
        }
    }

    /// Check if session is expired
    pub fn is_expired(&self) -> bool {
        Utc::now() > self.expires_at
    }

    /// Check if session is inactive (no activity for 30 minutes)
    pub fn is_inactive(&self) -> bool {
        Utc::now() > self.last_activity_at + Duration::minutes(30)
    }
}
```

---

### Tokens

Access and refresh token handling.

```rust
use chrono::{DateTime, Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

/// JWT Claims for access token
#[derive(Debug, Serialize, Deserialize)]
pub struct AccessTokenClaims {
    /// Subject (user ID)
    pub sub: String,
    /// Email
    pub email: String,
    /// Name
    pub name: String,
    /// Session ID
    pub sid: String,
    /// Issued at
    pub iat: i64,
    /// Expiration
    pub exp: i64,
    /// Issuer
    pub iss: String,
}

impl AccessTokenClaims {
    /// Default access token duration (15 minutes)
    pub const DEFAULT_DURATION: Duration = Duration::minutes(15);

    pub fn new(user_id: Uuid, email: &str, name: &str, session_id: Uuid) -> Self {
        let now = Utc::now();
        Self {
            sub: user_id.to_string(),
            email: email.to_string(),
            name: name.to_string(),
            sid: session_id.to_string(),
            iat: now.timestamp(),
            exp: (now + Self::DEFAULT_DURATION).timestamp(),
            iss: "stassy-auth".to_string(),
        }
    }
}

/// Refresh token entity (stored in database)
#[derive(Debug, Clone, FromRow)]
pub struct RefreshToken {
    pub id: Uuid,
    pub user_id: Uuid,
    pub session_id: Uuid,
    pub token_hash: String,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub is_revoked: bool,
}

impl RefreshToken {
    /// Default refresh token duration (7 days)
    pub const DEFAULT_DURATION: Duration = Duration::days(7);

    pub fn new(user_id: Uuid, session_id: Uuid, token_hash: String) -> Self {
        let now = Utc::now();
        Self {
            id: Uuid::new_v4(),
            user_id,
            session_id,
            token_hash,
            created_at: now,
            expires_at: now + Self::DEFAULT_DURATION,
            is_revoked: false,
        }
    }

    pub fn is_valid(&self) -> bool {
        !self.is_revoked && Utc::now() < self.expires_at
    }
}

/// Token service for encoding/decoding JWTs
pub struct TokenService {
    encoding_key: EncodingKey,
    decoding_key: DecodingKey,
}

impl TokenService {
    pub fn new(secret: &[u8]) -> Self {
        Self {
            encoding_key: EncodingKey::from_secret(secret),
            decoding_key: DecodingKey::from_secret(secret),
        }
    }

    /// Generate access token
    pub fn generate_access_token(&self, claims: &AccessTokenClaims) -> Result<String, Error> {
        encode(&Header::default(), claims, &self.encoding_key)
            .map_err(|e| Error::TokenGeneration(e.to_string()))
    }

    /// Validate and decode access token
    pub fn validate_access_token(&self, token: &str) -> Result<AccessTokenClaims, Error> {
        let mut validation = Validation::default();
        validation.set_issuer(&["stassy-auth"]);

        decode::<AccessTokenClaims>(token, &self.decoding_key, &validation)
            .map(|data| data.claims)
            .map_err(|e| match e.kind() {
                jsonwebtoken::errors::ErrorKind::ExpiredSignature => Error::TokenExpired,
                _ => Error::TokenInvalid(e.to_string()),
            })
    }

    /// Generate refresh token (random string, not JWT)
    pub fn generate_refresh_token() -> String {
        use rand::Rng;
        let bytes: [u8; 32] = rand::thread_rng().gen();
        base64::encode_config(bytes, base64::URL_SAFE_NO_PAD)
    }

    /// Hash refresh token for storage
    pub fn hash_refresh_token(token: &str) -> String {
        use sha2::{Sha256, Digest};
        let mut hasher = Sha256::new();
        hasher.update(token.as_bytes());
        hex::encode(hasher.finalize())
    }
}

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("Token generation failed: {0}")]
    TokenGeneration(String),
    #[error("Token has expired")]
    TokenExpired,
    #[error("Token is invalid: {0}")]
    TokenInvalid(String),
}
```

---

### Login/Logout

Authentication request/response types.

```rust
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Login request
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

/// Login response
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginResponse {
    pub user: User,
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workspaces: Option<Vec<UserWorkspace>>,
}

/// Workspace summary for login response
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserWorkspace {
    pub id: Uuid,
    pub name: String,
    pub slug: String,
    pub role: String,
}

/// Token refresh request
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RefreshRequest {
    pub refresh_token: String,
}

/// Token refresh response
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenResponse {
    pub access_token: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refresh_token: Option<String>,
    pub expires_in: i64,
}

/// Login method enum
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LoginMethod {
    Password,
    OauthGoogle,
    OauthMicrosoft,
    Sso,
}
```

---

### Permissions

Workspace permission checking.

```rust
use serde::Serialize;
use uuid::Uuid;

/// Workspace permissions response
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspacePermissions {
    pub member_id: Uuid,
    pub role: String,
    pub can_manage_members: bool,
    pub can_manage_workspace: bool,
    pub can_delete_workspace: bool,
    pub can_review: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub reviewer_playbooks: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub reviewer_language_pairs: Vec<LanguagePair>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanguagePair {
    pub source: String,
    pub target: String,
}

impl WorkspacePermissions {
    pub fn from_member(member: &WorkspaceMember) -> Self {
        let (can_manage_members, can_manage_workspace, can_delete_workspace) = match member.role.as_str() {
            "owner" => (true, true, true),
            "admin" => (true, true, false),
            _ => (false, false, false),
        };

        Self {
            member_id: member.id,
            role: member.role.clone(),
            can_manage_members,
            can_manage_workspace,
            can_delete_workspace,
            can_review: member.can_review,
            reviewer_playbooks: member.reviewer_playbooks.clone(),
            reviewer_language_pairs: member.reviewer_language_pairs.clone(),
        }
    }
}
```

---

### Invitations

Invitation token handling.

```rust
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Invitation token claims (JWT)
#[derive(Debug, Serialize, Deserialize)]
pub struct InvitationClaims {
    /// Member ID
    pub sub: String,
    /// Workspace ID
    pub wid: String,
    /// Email
    pub email: String,
    /// Role
    pub role: String,
    /// Issued at
    pub iat: i64,
    /// Expiration (7 days)
    pub exp: i64,
    /// Issuer
    pub iss: String,
}

impl InvitationClaims {
    pub const DEFAULT_DURATION: Duration = Duration::days(7);

    pub fn new(member_id: Uuid, workspace_id: Uuid, email: &str, role: &str) -> Self {
        let now = Utc::now();
        Self {
            sub: member_id.to_string(),
            wid: workspace_id.to_string(),
            email: email.to_string(),
            role: role.to_string(),
            iat: now.timestamp(),
            exp: (now + Self::DEFAULT_DURATION).timestamp(),
            iss: "stassy-auth".to_string(),
        }
    }
}

/// Invitation details response
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InvitationDetails {
    pub workspace_id: Uuid,
    pub workspace_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workspace_logo: Option<String>,
    pub email: String,
    pub role: String,
    pub invited_by: String,
    pub expires_at: DateTime<Utc>,
}

/// Accept invitation response
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AcceptInvitationResponse {
    pub workspace: WorkspaceSummary,
    pub member: MemberSummary,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSummary {
    pub id: Uuid,
    pub name: String,
    pub slug: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemberSummary {
    pub id: Uuid,
    pub role: String,
}
```

---

## Password Handling

```rust
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};

pub struct PasswordService;

impl PasswordService {
    /// Hash a password using Argon2id
    pub fn hash_password(password: &str) -> Result<String, PasswordError> {
        let salt = SaltString::generate(&mut OsRng);
        let argon2 = Argon2::default();

        argon2
            .hash_password(password.as_bytes(), &salt)
            .map(|hash| hash.to_string())
            .map_err(|e| PasswordError::HashingFailed(e.to_string()))
    }

    /// Verify a password against a hash
    pub fn verify_password(password: &str, hash: &str) -> Result<bool, PasswordError> {
        let parsed_hash = PasswordHash::new(hash)
            .map_err(|e| PasswordError::InvalidHash(e.to_string()))?;

        Ok(Argon2::default()
            .verify_password(password.as_bytes(), &parsed_hash)
            .is_ok())
    }

    /// Validate password strength
    pub fn validate_password_strength(password: &str) -> Result<(), PasswordError> {
        if password.len() < 8 {
            return Err(PasswordError::TooShort);
        }
        if !password.chars().any(|c| c.is_uppercase()) {
            return Err(PasswordError::MissingUppercase);
        }
        if !password.chars().any(|c| c.is_lowercase()) {
            return Err(PasswordError::MissingLowercase);
        }
        if !password.chars().any(|c| c.is_numeric()) {
            return Err(PasswordError::MissingNumber);
        }
        Ok(())
    }
}

#[derive(Debug, thiserror::Error)]
pub enum PasswordError {
    #[error("Password hashing failed: {0}")]
    HashingFailed(String),
    #[error("Invalid password hash: {0}")]
    InvalidHash(String),
    #[error("Password must be at least 8 characters")]
    TooShort,
    #[error("Password must contain at least one uppercase letter")]
    MissingUppercase,
    #[error("Password must contain at least one lowercase letter")]
    MissingLowercase,
    #[error("Password must contain at least one number")]
    MissingNumber,
}
```

---

## Account Lockout

```rust
use chrono::{DateTime, Duration, Utc};

/// Account lockout configuration
pub struct LockoutConfig {
    /// Number of failed attempts before lockout
    pub max_failed_attempts: i32,
    /// Duration of lockout
    pub lockout_duration: Duration,
}

impl Default for LockoutConfig {
    fn default() -> Self {
        Self {
            max_failed_attempts: 5,
            lockout_duration: Duration::minutes(15),
        }
    }
}

impl LockoutConfig {
    /// Check if account should be locked after a failed attempt
    pub fn should_lock(&self, failed_attempts: i32) -> bool {
        failed_attempts >= self.max_failed_attempts
    }

    /// Calculate lockout end time
    pub fn lockout_until(&self) -> DateTime<Utc> {
        Utc::now() + self.lockout_duration
    }
}
```

---

## Type Mappings

| TypeScript | Rust | PostgreSQL |
|------------|------|------------|
| `string` | `String` | `VARCHAR` / `TEXT` |
| `string` (uuid) | `Uuid` | `UUID` |
| `string` (jwt) | `String` | - |
| `number` | `i32` / `i64` | `INTEGER` / `BIGINT` |
| `boolean` | `bool` | `BOOLEAN` |
| `Date` | `DateTime<Utc>` | `TIMESTAMP WITH TIME ZONE` |
