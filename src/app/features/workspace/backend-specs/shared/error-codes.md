# Standardized Error Codes

All STASSY microservices use consistent error codes for programmatic error handling.

## Error Response Format

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable description",
    "details": { ... }
  },
  "meta": {
    "requestId": "req_abc123",
    "timestamp": "2024-01-15T10:30:00Z"
  }
}
```

## HTTP Status Code Mapping

| HTTP Status | Category | Description |
|-------------|----------|-------------|
| 400 | Client Error | Invalid request data |
| 401 | Authentication | Missing or invalid credentials |
| 403 | Authorization | Insufficient permissions |
| 404 | Not Found | Resource does not exist |
| 409 | Conflict | Resource state conflict |
| 422 | Validation | Business rule violation |
| 429 | Rate Limit | Too many requests |
| 500 | Server Error | Internal server error |
| 503 | Unavailable | Service temporarily unavailable |

---

## Global Error Codes (All Services)

### Authentication (401)

| Code | Message | Details |
|------|---------|---------|
| `UNAUTHORIZED` | Authentication required | - |
| `TOKEN_EXPIRED` | Access token has expired | `expiresAt` |
| `TOKEN_INVALID` | Access token is invalid | - |
| `TOKEN_REVOKED` | Access token has been revoked | - |

### Authorization (403)

| Code | Message | Details |
|------|---------|---------|
| `FORBIDDEN` | You do not have permission for this action | `requiredRole` |
| `WORKSPACE_ACCESS_DENIED` | You are not a member of this workspace | `workspaceId` |
| `OWNER_REQUIRED` | Only the workspace owner can perform this action | - |
| `ADMIN_REQUIRED` | Admin privileges required | - |

### Validation (400)

| Code | Message | Details |
|------|---------|---------|
| `VALIDATION_ERROR` | The request contains invalid data | `field`, `reason` |
| `INVALID_JSON` | Request body is not valid JSON | `parseError` |
| `MISSING_FIELD` | Required field is missing | `field` |
| `INVALID_FORMAT` | Field format is invalid | `field`, `expected` |

### Not Found (404)

| Code | Message | Details |
|------|---------|---------|
| `NOT_FOUND` | The requested resource was not found | `resourceType`, `id` |
| `WORKSPACE_NOT_FOUND` | Workspace not found | `workspaceId` |
| `MEMBER_NOT_FOUND` | Member not found | `memberId` |
| `USER_NOT_FOUND` | User not found | `userId` |

### Server (500)

| Code | Message | Details |
|------|---------|---------|
| `INTERNAL_ERROR` | An unexpected error occurred | `requestId` |
| `DATABASE_ERROR` | Database operation failed | `requestId` |
| `KAFKA_ERROR` | Event publishing failed | `requestId` |

---

## Auth Service Error Codes

### Login/Session (401, 400)

| Code | Message | Details |
|------|---------|---------|
| `INVALID_CREDENTIALS` | Email or password is incorrect | - |
| `ACCOUNT_LOCKED` | Account has been locked due to too many failed attempts | `unlockAt` |
| `ACCOUNT_DISABLED` | Account has been disabled | - |
| `SESSION_EXPIRED` | Session has expired, please login again | - |

### Token (400, 401)

| Code | Message | Details |
|------|---------|---------|
| `REFRESH_TOKEN_INVALID` | Refresh token is invalid | - |
| `REFRESH_TOKEN_EXPIRED` | Refresh token has expired | - |

### Invitation (400, 404, 409)

| Code | Message | Details |
|------|---------|---------|
| `INVITATION_NOT_FOUND` | Invitation not found or expired | `token` |
| `INVITATION_EXPIRED` | Invitation has expired | `expiredAt` |
| `INVITATION_ALREADY_ACCEPTED` | Invitation has already been accepted | - |

---

## Workspace Service Error Codes

### Workspace (400, 403, 409)

| Code | Message | Details |
|------|---------|---------|
| `WORKSPACE_LIMIT_REACHED` | You have reached the maximum number of workspaces | `limit` |
| `SLUG_ALREADY_EXISTS` | Workspace slug is already taken | `slug` |

### Members (400, 403, 409)

| Code | Message | Details |
|------|---------|---------|
| `MEMBER_ALREADY_EXISTS` | User is already a member of this workspace | `email` |
| `MEMBER_LIMIT_REACHED` | Workspace has reached the member limit | `limit`, `plan` |
| `INVITATION_ALREADY_SENT` | An invitation has already been sent to this email | `email` |
| `CANNOT_REMOVE_OWNER` | Cannot remove the workspace owner | - |
| `CANNOT_CHANGE_OWNER_ROLE` | Cannot change the owner's role | - |
| `CANNOT_REMOVE_SELF` | Cannot remove yourself from the workspace | - |
| `MEMBER_NOT_PENDING` | Member is not in pending status | `status` |

### Reviewers (400, 403)

| Code | Message | Details |
|------|---------|---------|
| `PLAYBOOK_NOT_FOUND` | Playbook not found | `playbookKey` |
| `PLAYBOOK_ALREADY_ASSIGNED` | Playbook is already assigned to this reviewer | `playbookKey` |
| `LANGUAGE_PAIR_ALREADY_ASSIGNED` | Language pair is already assigned | `source`, `target` |
| `INVALID_LANGUAGE_CODE` | Invalid language code | `code` |

### Usage (429)

| Code | Message | Details |
|------|---------|---------|
| `WORD_LIMIT_REACHED` | Monthly word limit reached | `used`, `limit`, `resetAt` |
| `RATE_LIMIT_EXCEEDED` | Too many requests, please try again later | `retryAfter` |

---

## Rust Implementation Example

```rust
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    // Global
    Unauthorized,
    TokenExpired,
    TokenInvalid,
    Forbidden,
    ValidationError,
    NotFound,
    InternalError,

    // Auth
    InvalidCredentials,
    AccountLocked,
    RefreshTokenExpired,
    InvitationNotFound,
    InvitationExpired,

    // Workspace
    WorkspaceNotFound,
    MemberNotFound,
    MemberAlreadyExists,
    MemberLimitReached,
    CannotRemoveOwner,
    WordLimitReached,
    PlaybookNotFound,
    PlaybookAlreadyAssigned,
}

#[derive(Debug, Serialize)]
pub struct ApiError {
    pub code: ErrorCode,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<serde_json::Value>,
}

#[derive(Debug, Serialize)]
pub struct ErrorResponse {
    pub error: ApiError,
    pub meta: ResponseMeta,
}

#[derive(Debug, Serialize)]
pub struct ResponseMeta {
    #[serde(rename = "requestId")]
    pub request_id: String,
    pub timestamp: String,
}

impl ApiError {
    pub fn unauthorized() -> Self {
        Self {
            code: ErrorCode::Unauthorized,
            message: "Authentication required".to_string(),
            details: None,
        }
    }

    pub fn not_found(resource_type: &str, id: &str) -> Self {
        Self {
            code: ErrorCode::NotFound,
            message: format!("{} not found", resource_type),
            details: Some(serde_json::json!({
                "resourceType": resource_type,
                "id": id
            })),
        }
    }

    pub fn member_limit_reached(limit: u32, plan: &str) -> Self {
        Self {
            code: ErrorCode::MemberLimitReached,
            message: "Workspace has reached the member limit".to_string(),
            details: Some(serde_json::json!({
                "limit": limit,
                "plan": plan
            })),
        }
    }
}
```

## Error Handling Best Practices

1. **Always include `requestId`** - Enables log correlation for debugging
2. **Use specific codes** - `MEMBER_NOT_FOUND` over generic `NOT_FOUND` when possible
3. **Provide actionable messages** - Help users understand what went wrong
4. **Include relevant details** - IDs, limits, timestamps help debugging
5. **Log internal details** - Full stack traces in logs, not in responses
6. **Consistent casing** - Error codes in `SCREAMING_SNAKE_CASE`
