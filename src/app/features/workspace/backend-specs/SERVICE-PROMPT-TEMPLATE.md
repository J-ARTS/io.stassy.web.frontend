# Service Documentation Prompt Template

Use this prompt template to generate backend documentation for additional STASSY services. Copy and customize for each new service.

---

## Prompt Template

```
I need you to create comprehensive backend documentation for the **{SERVICE_NAME}** service of the STASSY Translation Studio application.

## Context

STASSY is a translation management platform with the following architecture:
- **Frontend**: Angular 17+ with Signals
- **Backend**: Rust microservices
- **Service Mesh**: Istio
- **Message Broker**: Kafka
- **Database**: PostgreSQL 15+
- **Object Storage**: MinIO
- **Cache**: Redis

## Existing Documentation

Review the existing documentation structure in `/backend-specs/`:
- `shared/error-codes.md` - Standard error codes (use these)
- `shared/kafka-topics.md` - Kafka conventions (follow these patterns)
- `workspace/` - Reference implementation for documentation style
- `auth/` - Reference implementation for documentation style

## Source of Truth

Analyze the Angular frontend code to understand the service requirements:
- **Service file**: `/src/app/core/services/{service-name}.service.ts`
- **Models file**: `/src/app/features/{feature}/models/*.ts` or `/src/app/features/{feature}/*.models.ts`
- **Component files**: `/src/app/features/{feature}/*.component.ts`

Extract from the frontend:
1. All data models/interfaces
2. All methods that would require API calls
3. Signal patterns and computed properties
4. Business logic and validation rules

## Deliverables

Create the following files in `/backend-specs/{service-name}/`:

### 1. `{service-name}-api.yaml` (OpenAPI 3.0)

Include:
- All REST endpoints with full request/response schemas
- Query parameters for filtering/pagination
- Error responses using codes from `shared/error-codes.md`
- JWT Bearer authentication
- Examples for each endpoint

Follow this structure:
```yaml
openapi: 3.0.3
info:
  title: STASSY {Service Name} API
  version: 1.0.0
  description: |
    API specification for the {Service Name} of STASSY.

    This API handles:
    - [List main features]

servers:
  - url: https://api.stassy.io/v1
  - url: https://staging-api.stassy.io/v1
  - url: http://localhost:{PORT}/v1

tags:
  - name: {Entity1}
    description: ...
  - name: {Entity2}
    description: ...

paths:
  # Group by entity/resource
  /{resource}:
    get: ...
    post: ...
  /{resource}/{id}:
    get: ...
    put: ...
    delete: ...

components:
  schemas:
    # All request/response types
  parameters:
    # Reusable path/query parameters
  responses:
    # Reusable error responses
  securitySchemes:
    BearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT

security:
  - BearerAuth: []
```

### 2. `{service-name}-events.yaml` (AsyncAPI 2.6)

Include:
- All Kafka topics this service publishes to
- All event types with full schemas
- Event envelope following `shared/kafka-topics.md` conventions
- Partition key strategy
- Topic configuration (partitions, retention)

Follow this structure:
```yaml
asyncapi: 2.6.0
info:
  title: STASSY {Service Name} Events
  version: 1.0.0

servers:
  production:
    url: kafka.stassy.svc.cluster.local:9092
    protocol: kafka

channels:
  stassy.{domain}.{entity}.v1:
    description: ...
    publish:
      message:
        oneOf:
          - $ref: '#/components/messages/{EventType1}'
          - $ref: '#/components/messages/{EventType2}'
    bindings:
      kafka:
        partitions: 6
        replicas: 3
        topicConfiguration:
          retention.ms: 2592000000  # 30 days

components:
  messages:
    {EventType}:
      name: {EventType}
      payload:
        $ref: '#/components/schemas/{EventType}Event'

  schemas:
    EventEnvelope:
      # Standard envelope from shared/kafka-topics.md
    {EventType}Event:
      allOf:
        - $ref: '#/components/schemas/EventEnvelope'
        - type: object
          properties:
            data:
              # Event-specific data
```

### 3. `{service-name}-models.md`

Include:
- Entity relationship diagram (Mermaid)
- All domain models with Rust struct implementations
- Enums and their values
- Request/response types
- Validation logic
- Type mappings (TypeScript → Rust → PostgreSQL)

Follow this structure:
```markdown
# {Service Name} - Domain Models

## Entity Relationship
[Mermaid ERD]

## Core Models

### {Entity}
[Description]

\`\`\`rust
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct {Entity} {
    pub id: Uuid,
    // ... fields
}
\`\`\`

## Type Mappings
| TypeScript | Rust | PostgreSQL |
|------------|------|------------|
| ... | ... | ... |
```

### 4. `{service-name}-flows.md` (if complex workflows exist)

Include:
- Sequence diagrams for key operations
- Service-to-service communication
- Error handling flows
- Event publishing triggers

Use Mermaid sequence diagrams:
```markdown
## {Flow Name}

\`\`\`mermaid
sequenceDiagram
    participant Client
    participant Service
    participant DB
    participant Kafka

    Client->>Service: Request
    Service->>DB: Query
    DB-->>Service: Result
    Service->>Kafka: Publish event
    Service-->>Client: Response
\`\`\`

### Key Points
- Point 1
- Point 2
```

### 5. `DATABASE.md`

Include:
- Mermaid ERD
- All table definitions with constraints
- Indexes for common query patterns
- Custom types (enums)
- Helper functions
- Triggers
- Migration scripts
- Sample queries

Follow this structure:
```markdown
# {Service Name} - Database Schema

## Overview
[Mermaid ERD]

## Custom Types
\`\`\`sql
CREATE TYPE {type_name} AS ENUM (...);
\`\`\`

## Tables

### {table_name}
[Description]

\`\`\`sql
CREATE TABLE {table_name} (
    -- Primary key
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Fields with constraints

    -- Foreign keys
    CONSTRAINT fk_{table}_{ref}
        FOREIGN KEY (ref_id)
        REFERENCES {ref_table}(id)
        ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_{table}_{column} ON {table}({column});
\`\`\`

## Functions
[Helper functions]

## Triggers
[Auto-update triggers]

## Sample Queries
[Common query patterns]
```

## Quality Checklist

Before completing, verify:

- [ ] All endpoints from frontend service are covered
- [ ] All models from frontend are translated to Rust
- [ ] Error codes use `shared/error-codes.md` conventions
- [ ] Kafka topics follow `shared/kafka-topics.md` naming
- [ ] Event envelope matches standard format
- [ ] Database schema includes all necessary indexes
- [ ] Mermaid diagrams render correctly
- [ ] Rust code compiles (syntax check)
- [ ] SQL is valid PostgreSQL 15+

## Output

Create all files in `/backend-specs/{service-name}/` directory.
```

---

## Example Usage

### For Playbook Service

```
I need you to create comprehensive backend documentation for the **playbook** service of the STASSY Translation Studio application.

[... rest of template ...]

Analyze these frontend files:
- `/src/app/core/services/playbook.service.ts`
- `/src/app/features/playbooks/playbook.models.ts`
- `/src/app/features/playbooks/playbook-detail/playbook-detail.component.ts`
- `/src/app/features/playbooks/playbook-form/playbook-form.component.ts`

Focus on:
- Playbook CRUD operations
- Version management (semantic versioning)
- Team collaboration (primary_owner, co_owner, user roles)
- Publishing workflow
- Playbook content structure (content, translationIntent, tone, rules, constraints, etc.)
```

### For Memory Service

```
I need you to create comprehensive backend documentation for the **memory** service of the STASSY Translation Studio application.

[... rest of template ...]

Analyze these frontend files:
- `/src/app/core/services/memory.service.ts`
- `/src/app/features/memories/memory.models.ts`
- `/src/app/features/memories/memories.component.ts`

Focus on:
- Memory CRUD operations
- Scoping (ALL, SELECTED, THIS playbook)
- Origin tracking (CURATED vs LEARNED)
- Import/export functionality (CSV, TMX, XLSX)
- Memory matching for translations
- Bulk operations
```

### For Translate Service

```
I need you to create comprehensive backend documentation for the **translate** service of the STASSY Translation Studio application.

[... rest of template ...]

Analyze these frontend files:
- `/src/app/core/services/translate.service.ts`
- `/src/app/features/translate/translate.component.ts`

Focus on:
- Translation request handling
- Integration with AI/LLM APIs
- Memory matching during translation
- Playbook context application
- Word counting and usage tracking
- Translation persistence
```

---

## Service Port Assignments

| Service | Port |
|---------|------|
| auth | 3001 |
| workspace | 3002 |
| playbook | 3003 |
| memory | 3004 |
| translate | 3005 |
| review | 3006 |
| audit | 3007 |

---

## Kafka Topic Prefix Convention

All topics follow: `stassy.{service}.{entity}.v{version}`

| Service | Topics |
|---------|--------|
| auth | `stassy.auth.sessions.v1`, `stassy.auth.users.v1` |
| workspace | `stassy.workspace.members.v1`, `stassy.workspace.activities.v1`, `stassy.workspace.usage.v1` |
| playbook | `stassy.playbook.versions.v1`, `stassy.playbook.team.v1` |
| memory | `stassy.memory.entries.v1`, `stassy.memory.imports.v1` |
| translate | `stassy.translate.jobs.v1`, `stassy.translate.completions.v1` |
| review | `stassy.review.approvals.v1` |
| audit | (consumer only, no publishing) |
