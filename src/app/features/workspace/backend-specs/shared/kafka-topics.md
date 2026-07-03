# Kafka Topic Conventions

This document defines Kafka topic naming conventions and event patterns for all STASSY microservices.

## Topic Naming Convention

```
stassy.{domain}.{entity}.{version}
```

| Part | Description | Example |
|------|-------------|---------|
| `stassy` | Namespace prefix | `stassy` |
| `domain` | Service domain | `workspace`, `auth`, `playbook` |
| `entity` | Entity/aggregate type | `members`, `activities`, `sessions` |
| `version` | Schema version | `v1`, `v2` |

### Examples

```
stassy.workspace.members.v1
stassy.workspace.activities.v1
stassy.workspace.usage.v1
stassy.auth.sessions.v1
stassy.auth.users.v1
stassy.playbook.versions.v1
stassy.memory.entries.v1
stassy.translate.jobs.v1
stassy.review.approvals.v1
```

---

## Topic Registry

### Auth Service

| Topic | Description | Partitions | Retention |
|-------|-------------|------------|-----------|
| `stassy.auth.sessions.v1` | Login/logout events | 6 | 7 days |
| `stassy.auth.users.v1` | User lifecycle events | 6 | 30 days |

### Workspace Service

| Topic | Description | Partitions | Retention |
|-------|-------------|------------|-----------|
| `stassy.workspace.members.v1` | Member lifecycle events | 6 | 30 days |
| `stassy.workspace.activities.v1` | Activity feed events | 12 | 90 days |
| `stassy.workspace.usage.v1` | Usage tracking events | 6 | 30 days |

### Future Services

| Topic | Description | Partitions | Retention |
|-------|-------------|------------|-----------|
| `stassy.playbook.versions.v1` | Playbook version events | 6 | 90 days |
| `stassy.memory.entries.v1` | Memory CRUD events | 12 | 90 days |
| `stassy.translate.jobs.v1` | Translation job events | 12 | 30 days |
| `stassy.review.approvals.v1` | Review approval events | 6 | 90 days |

---

## Event Envelope

All events MUST follow this envelope structure:

```json
{
  "eventId": "evt_01HQGXK5V7Y8Z9ABC123DEF456",
  "eventType": "MemberInvited",
  "eventVersion": "1.0",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "source": "workspace-service",
  "correlationId": "req_xyz789",
  "causationId": "evt_previous123",
  "data": {
    // Event-specific payload
  },
  "metadata": {
    "userId": "usr_abc123",
    "workspaceId": "ws_def456",
    "traceId": "trace_ghi789"
  }
}
```

### Envelope Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `eventId` | string | Yes | Unique event identifier (ULID recommended) |
| `eventType` | string | Yes | Event type name (PascalCase) |
| `eventVersion` | string | Yes | Schema version (semver) |
| `timestamp` | string | Yes | ISO 8601 timestamp with milliseconds |
| `source` | string | Yes | Producing service name |
| `correlationId` | string | No | Request ID that triggered this event |
| `causationId` | string | No | ID of the event that caused this event |
| `data` | object | Yes | Event-specific payload |
| `metadata` | object | No | Additional context (user, workspace, trace) |

---

## Partitioning Strategy

### Key Selection

Events should be partitioned by their aggregate root ID:

| Topic | Partition Key | Rationale |
|-------|---------------|-----------|
| `workspace.members` | `workspaceId` | All member events for a workspace go to same partition |
| `workspace.activities` | `workspaceId` | Preserves activity order per workspace |
| `workspace.usage` | `workspaceId` | Usage aggregation per workspace |
| `auth.sessions` | `userId` | All sessions for a user in order |
| `auth.users` | `userId` | User events in order |

### Rust Example

```rust
use rdkafka::producer::{FutureProducer, FutureRecord};

async fn publish_event<T: Serialize>(
    producer: &FutureProducer,
    topic: &str,
    partition_key: &str,
    event: &Event<T>,
) -> Result<(), KafkaError> {
    let payload = serde_json::to_string(event)?;

    let record = FutureRecord::to(topic)
        .key(partition_key)
        .payload(&payload);

    producer.send(record, Duration::from_secs(5)).await?;
    Ok(())
}

// Usage
publish_event(
    &producer,
    "stassy.workspace.members.v1",
    &event.metadata.workspace_id,  // Partition by workspace
    &member_invited_event,
).await?;
```

---

## Event Types by Topic

### `stassy.auth.sessions.v1`

| Event Type | Description | Trigger |
|------------|-------------|---------|
| `UserLoggedIn` | User successfully logged in | POST /auth/login |
| `UserLoggedOut` | User logged out | POST /auth/logout |
| `TokenRefreshed` | Access token refreshed | POST /auth/refresh |
| `SessionExpired` | Session timed out | Automatic |

### `stassy.auth.users.v1`

| Event Type | Description | Trigger |
|------------|-------------|---------|
| `UserCreated` | New user registered | First login |
| `UserUpdated` | User profile changed | PUT /auth/me |
| `UserDisabled` | User account disabled | Admin action |

### `stassy.workspace.members.v1`

| Event Type | Description | Trigger |
|------------|-------------|---------|
| `MemberInvited` | Member invitation sent | POST /members/invite |
| `MemberJoined` | Member accepted invitation | POST /invitations/{token}/accept |
| `MemberRemoved` | Member removed from workspace | DELETE /members/{id} |
| `MemberRoleChanged` | Member role updated | PUT /members/{id}/role |
| `ReviewerStatusChanged` | Reviewer status toggled | PUT /members/{id}/reviewer-status |
| `PlaybookAssigned` | Playbook assigned to reviewer | POST /members/{id}/playbooks/{key} |
| `PlaybookUnassigned` | Playbook removed from reviewer | DELETE /members/{id}/playbooks/{key} |
| `LanguagePairAssigned` | Language pair assigned | POST /members/{id}/language-pairs |
| `LanguagePairUnassigned` | Language pair removed | DELETE /members/{id}/language-pairs |

### `stassy.workspace.activities.v1`

| Event Type | Description | Trigger |
|------------|-------------|---------|
| `ActivityLogged` | Generic activity logged | Any loggable action |

### `stassy.workspace.usage.v1`

| Event Type | Description | Trigger |
|------------|-------------|---------|
| `WordsConsumed` | Words used in translation | POST /usage/words |
| `BillingPeriodReset` | Monthly counters reset | Scheduled job |

---

## Consumer Groups

### Naming Convention

```
{service-name}-{purpose}
```

### Examples

| Consumer Group | Service | Purpose |
|----------------|---------|---------|
| `workspace-activity-logger` | workspace-service | Log activities to database |
| `audit-event-archiver` | audit-service | Archive events for compliance |
| `notification-sender` | notification-service | Send email/push notifications |
| `analytics-aggregator` | analytics-service | Aggregate metrics |

---

## Rust Event Types

```rust
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use ulid::Ulid;

/// Event envelope wrapper
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event<T> {
    pub event_id: String,
    pub event_type: String,
    pub event_version: String,
    pub timestamp: DateTime<Utc>,
    pub source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub correlation_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub causation_id: Option<String>,
    pub data: T,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub metadata: Option<EventMetadata>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventMetadata {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workspace_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trace_id: Option<String>,
}

impl<T> Event<T> {
    pub fn new(event_type: &str, data: T) -> Self {
        Self {
            event_id: format!("evt_{}", Ulid::new()),
            event_type: event_type.to_string(),
            event_version: "1.0".to_string(),
            timestamp: Utc::now(),
            source: std::env::var("SERVICE_NAME").unwrap_or_else(|_| "unknown".to_string()),
            correlation_id: None,
            causation_id: None,
            data,
            metadata: None,
        }
    }

    pub fn with_correlation(mut self, correlation_id: &str) -> Self {
        self.correlation_id = Some(correlation_id.to_string());
        self
    }

    pub fn with_metadata(mut self, metadata: EventMetadata) -> Self {
        self.metadata = Some(metadata);
        self
    }
}

// Example event data types
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemberInvitedData {
    pub member_id: String,
    pub workspace_id: String,
    pub email: String,
    pub role: String,
    pub invited_by_user_id: String,
    pub can_review: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordsConsumedData {
    pub workspace_id: String,
    pub word_count: u32,
    pub translation_id: Option<String>,
    pub user_id: String,
}
```

---

## Idempotency

### Producer Side

- Use `eventId` as idempotency key
- Enable Kafka producer idempotence: `enable.idempotence=true`

### Consumer Side

- Store processed `eventId` values
- Check before processing (deduplication)

```rust
async fn process_event(&self, event: &Event<MemberInvitedData>) -> Result<()> {
    // Check if already processed
    if self.event_store.is_processed(&event.event_id).await? {
        tracing::info!(event_id = %event.event_id, "Event already processed, skipping");
        return Ok(());
    }

    // Process event
    self.handle_member_invited(&event.data).await?;

    // Mark as processed
    self.event_store.mark_processed(&event.event_id).await?;

    Ok(())
}
```

---

## Schema Evolution

### Rules

1. **Add fields** - Always optional with defaults
2. **Remove fields** - Deprecate first, remove after 2 versions
3. **Rename fields** - Add new, deprecate old, migrate
4. **Type changes** - Never change types, add new field

### Versioning

- Bump `eventVersion` for breaking changes
- Create new topic version for incompatible changes

```
stassy.workspace.members.v1  → Original schema
stassy.workspace.members.v2  → Breaking change, new topic
```

---

## Monitoring

### Key Metrics

| Metric | Description |
|--------|-------------|
| `kafka_producer_messages_total` | Total messages produced |
| `kafka_producer_errors_total` | Producer errors |
| `kafka_consumer_messages_total` | Total messages consumed |
| `kafka_consumer_lag` | Consumer lag per partition |
| `kafka_consumer_errors_total` | Consumer errors |

### Alerts

- Consumer lag > 10,000 messages
- Producer error rate > 1%
- Consumer error rate > 1%
