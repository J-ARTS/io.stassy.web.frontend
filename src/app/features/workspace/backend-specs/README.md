# STASSY Backend Services - Developer Kit

This directory contains comprehensive documentation for backend developers implementing the STASSY microservices architecture.

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           Kubernetes Cluster                                 │
│                                                                             │
│  ┌──────────────┐                                                           │
│  │   Angular    │                                                           │
│  │   Frontend   │                                                           │
│  └──────┬───────┘                                                           │
│         │                                                                   │
│         ▼                                                                   │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                     Istio Service Mesh                                │  │
│  │            - mTLS / Traffic Management / Observability                │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│         │                                                                   │
│         ├──────────────┬──────────────┬──────────────┬──────────────┐      │
│         ▼              ▼              ▼              ▼              ▼      │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌──────────┐ │
│  │    auth    │ │ workspace  │ │  playbook  │ │   memory   │ │translate │ │
│  │  service   │ │  service   │ │  service   │ │  service   │ │ service  │ │
│  │   (Rust)   │ │   (Rust)   │ │   (Rust)   │ │   (Rust)   │ │  (Rust)  │ │
│  └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └────┬─────┘ │
│        │              │              │              │              │       │
│        └──────────────┴──────┬───────┴──────────────┴──────────────┘       │
│                              ▼                                              │
│                    ┌───────────────────┐                                    │
│                    │   Kafka Cluster   │                                    │
│                    │   (Event Bus)     │                                    │
│                    └───────────────────┘                                    │
│                              │                                              │
│         ┌────────────────────┼────────────────────┐                        │
│         ▼                    ▼                    ▼                        │
│  ┌────────────┐       ┌────────────┐       ┌────────────┐                 │
│  │ PostgreSQL │       │   Redis    │       │   MinIO    │                 │
│  │  (Primary) │       │  (Cache)   │       │  (Assets)  │                 │
│  └────────────┘       └────────────┘       └────────────┘                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Services

| Service | Status | Description | Endpoints |
|---------|--------|-------------|-----------|
| **auth** | 📄 Documented | User authentication, sessions, tokens | 12 |
| **workspace** | 📄 Documented | Workspace management, members, activities | 21 |
| **playbook** | 📄 Documented | Translation playbooks, versioning, team management, LLM auto-generation | 18 |
| memory | ⏳ Pending | Translation memory management | ~10 |
| translate | ⏳ Pending | Translation engine integration | ~8 |
| review | ⏳ Pending | Translation review workflow | ~8 |
| audit | ⏳ Pending | Compliance & audit logging | ~9 |

**Total estimated endpoints: ~80**

## Directory Structure

```
backend-specs/
├── README.md                      # This file
├── SERVICE-PROMPT-TEMPLATE.md     # Template for documenting new services
│
├── shared/
│   ├── error-codes.md             # Standardized error codes
│   └── kafka-topics.md            # Kafka topic conventions
│
├── workspace/
│   ├── workspace-api.yaml         # OpenAPI 3.0 specification
│   ├── workspace-events.yaml      # AsyncAPI 2.6 (Kafka events)
│   ├── workspace-models.md        # Domain models + Rust examples
│   ├── workspace-flows.md         # Sequence diagrams
│   └── DATABASE.md                # PostgreSQL schema
│
├── playbook/
│   ├── playbook-api.yaml          # OpenAPI 3.0 specification (18 endpoints)
│   ├── playbook-events.yaml       # AsyncAPI 2.6 (9 event types, 3 channels)
│   ├── playbook-models.md         # Domain models + Rust examples (15+ structs)
│   ├── playbook-flows.md          # Sequence diagrams (7 flows)
│   └── DATABASE.md                # PostgreSQL schema (6 tables)
│
└── auth/
    ├── auth-api.yaml              # OpenAPI 3.0 specification
    ├── auth-events.yaml           # AsyncAPI 2.6 (Kafka events)
    ├── auth-models.md             # Domain models + Rust examples
    └── DATABASE.md                # PostgreSQL schema
```

## Tech Stack

| Layer | Technology | Notes |
|-------|------------|-------|
| Language | **Rust** | Performance, type safety |
| Web Framework | **Axum** or **Actix-web** | Both excellent choices |
| Service Mesh | **Istio** | mTLS, traffic management, observability |
| Database | **PostgreSQL 15+** | JSONB for flexible metadata |
| ORM | **SQLx** or **Diesel** | SQLx for async, Diesel for compile-time checks |
| Message Broker | **Kafka** | Event-driven communication |
| Kafka Client | **rdkafka** | librdkafka bindings |
| Object Storage | **MinIO** | S3-compatible, logos/assets |
| Cache | **Redis** | Session cache, rate limiting |
| Serialization | **serde** | JSON/YAML support |
| Validation | **validator** | Struct validation |
| Auth | **JWT** | jsonwebtoken crate |

## Getting Started

### 1. Read the Shared Documentation

Start with the shared conventions:
- [`shared/error-codes.md`](./shared/error-codes.md) - Error handling patterns
- [`shared/kafka-topics.md`](./shared/kafka-topics.md) - Event messaging patterns

### 2. Pick a Service

Each service directory contains:
- **OpenAPI spec** (`*-api.yaml`) - REST endpoint contracts
- **AsyncAPI spec** (`*-events.yaml`) - Kafka event schemas
- **Models** (`*-models.md`) - Domain models with Rust examples
- **Database** (`DATABASE.md`) - PostgreSQL schema
- **Flows** (`*-flows.md`) - Sequence diagrams (if applicable)

### 3. Validate Specs

```bash
# Validate OpenAPI specs
npm install -g @apidevtools/swagger-cli
swagger-cli validate workspace/workspace-api.yaml

# Validate AsyncAPI specs
npm install -g @asyncapi/cli
asyncapi validate workspace/workspace-events.yaml
```

### 4. Generate Code (Optional)

```bash
# Generate Rust types from OpenAPI
cargo install openapi-generator-cli
openapi-generator generate -i workspace/workspace-api.yaml -g rust -o ./generated

# Generate Rust types from AsyncAPI
asyncapi generate fromTemplate workspace/workspace-events.yaml @asyncapi/rust-template
```

## API Conventions

### Base URLs

| Environment | URL |
|-------------|-----|
| Production | `https://api.stassy.io/v1` |
| Staging | `https://staging-api.stassy.io/v1` |
| Local | `http://localhost:3000/v1` |

### Authentication

All endpoints (except `/auth/login`) require a JWT Bearer token:

```http
Authorization: Bearer <jwt_token>
```

### Response Format

**Success:**
```json
{
  "data": { ... },
  "meta": {
    "requestId": "req_abc123",
    "timestamp": "2024-01-15T10:30:00Z"
  }
}
```

**Error:**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request contains invalid data.",
    "details": {
      "field": "email",
      "reason": "Invalid email format"
    }
  },
  "meta": {
    "requestId": "req_abc123",
    "timestamp": "2024-01-15T10:30:00Z"
  }
}
```

### Pagination

List endpoints support cursor-based pagination:

```http
GET /workspaces/{id}/members?limit=20&offset=0
```

Response includes:
```json
{
  "data": [...],
  "meta": {
    "total": 150,
    "limit": 20,
    "offset": 0,
    "hasMore": true
  }
}
```

## Istio Configuration

Services communicate via Istio service mesh with automatic mTLS:

```yaml
# Example VirtualService for workspace-service
apiVersion: networking.istio.io/v1beta1
kind: VirtualService
metadata:
  name: workspace-service
spec:
  hosts:
    - workspace-service
  http:
    - route:
        - destination:
            host: workspace-service
            port:
              number: 8080
```

### Service Discovery

Internal service-to-service calls use Kubernetes DNS:
```
http://auth-service.stassy.svc.cluster.local:8080/v1/auth/validate
http://workspace-service.stassy.svc.cluster.local:8080/v1/workspaces
```

## Kafka Conventions

See [`shared/kafka-topics.md`](./shared/kafka-topics.md) for detailed conventions.

### Topic Naming

```
stassy.{domain}.{entity}.{version}

Examples:
- stassy.workspace.members.v1
- stassy.workspace.activities.v1
- stassy.auth.sessions.v1
```

### Event Envelope

All events follow this structure:

```json
{
  "eventId": "evt_abc123",
  "eventType": "MemberInvited",
  "eventVersion": "1.0",
  "timestamp": "2024-01-15T10:30:00Z",
  "source": "workspace-service",
  "correlationId": "req_xyz789",
  "data": { ... }
}
```

## MinIO Configuration

MinIO provides S3-compatible object storage for assets:

| Bucket | Purpose |
|--------|---------|
| `stassy-logos` | Workspace logos |
| `stassy-imports` | Import file uploads (TMX, CSV) |
| `stassy-exports` | Generated export files |

```rust
// Rust example with aws-sdk-s3
let config = aws_config::from_env()
    .endpoint_url("http://minio.stassy.svc.cluster.local:9000")
    .load()
    .await;
let client = aws_sdk_s3::Client::new(&config);
```

## Service Dependencies

```mermaid
graph LR
    subgraph "Core Services"
        AUTH[auth-service]
        WS[workspace-service]
    end

    subgraph "Feature Services"
        PB[playbook-service]
        MEM[memory-service]
        TR[translate-service]
        REV[review-service]
        AUD[audit-service]
    end

    AUTH --> WS
    WS --> PB
    WS --> MEM
    PB --> TR
    MEM --> TR
    TR --> REV
    REV --> AUD
    WS --> AUD
```

## Adding a New Service

Use the [`SERVICE-PROMPT-TEMPLATE.md`](./SERVICE-PROMPT-TEMPLATE.md) to generate documentation for additional services. This template guides Claude/AI assistants to create consistent documentation following the same patterns.

## Questions?

Contact the STASSY Development Team or open an issue in the repository.
