# Workspace Service - Flow Diagrams

This document contains sequence diagrams for key operations in the Workspace Service.

## Table of Contents

1. [Invite Member Flow](#1-invite-member-flow)
2. [Accept Invitation Flow](#2-accept-invitation-flow)
3. [Change Member Role Flow](#3-change-member-role-flow)
4. [Toggle Reviewer Status Flow](#4-toggle-reviewer-status-flow)
5. [Assign Playbook to Reviewer Flow](#5-assign-playbook-to-reviewer-flow)
6. [Increment Word Count Flow](#6-increment-word-count-flow)
7. [Get Activities Flow](#7-get-activities-flow)

---

## 1. Invite Member Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant Gateway as Istio Gateway
    participant WS as Workspace Service
    participant Auth as Auth Service
    participant DB as PostgreSQL
    participant Kafka as Kafka
    participant Email as Email Service

    Client->>Gateway: POST /workspaces/{id}/members/invite
    Gateway->>WS: Forward request (JWT validated)

    WS->>WS: Validate request body

    WS->>Auth: GET /auth/workspaces/{id}/permissions
    Auth-->>WS: { role: "admin", canManageMembers: true }

    WS->>DB: Check member limit
    DB-->>WS: Current: 5, Limit: 10

    loop For each email
        WS->>DB: Check if email already member
        DB-->>WS: Not found

        WS->>DB: INSERT workspace_member (status: pending)
        DB-->>WS: member_id

        WS->>Kafka: Publish MemberInvited event
        Note over Kafka: Topic: stassy.workspace.members.v1

        WS->>DB: INSERT workspace_activity
    end

    WS-->>Client: 201 Created { invitedMembers: [...] }

    Kafka-->>Email: Consume MemberInvited
    Email->>Email: Send invitation email
```

### Key Points

- **Authorization**: Only admins and owners can invite members
- **Limit Check**: Enforces plan-based member limits
- **Duplicate Check**: Prevents inviting existing members
- **Event Sourcing**: MemberInvited event triggers email notification

---

## 2. Accept Invitation Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant Gateway as Istio Gateway
    participant Auth as Auth Service
    participant WS as Workspace Service
    participant DB as PostgreSQL
    participant Kafka as Kafka

    Client->>Gateway: POST /auth/invitations/{token}/accept
    Gateway->>Auth: Forward request

    Auth->>Auth: Validate invitation token
    Auth->>Auth: Decode token (memberId, workspaceId, email)

    Auth->>WS: POST /internal/members/{memberId}/activate
    Note over Auth,WS: Internal service-to-service call

    WS->>DB: SELECT member WHERE id = memberId
    DB-->>WS: Member (status: pending)

    WS->>DB: UPDATE member SET status = 'active', user_id = ?, joined_at = NOW()
    DB-->>WS: Updated

    WS->>Kafka: Publish MemberJoined event
    Note over Kafka: Topic: stassy.workspace.members.v1

    WS->>DB: INSERT workspace_activity (member_joined)

    WS-->>Auth: { success: true, member: {...} }

    Auth-->>Client: 200 OK { workspace: {...}, member: {...} }
```

### Key Points

- **Token Validation**: JWT contains memberId, workspaceId, email, expiry
- **Status Transition**: pending → active
- **User Linking**: Associates member record with authenticated user
- **Internal API**: Workspace service exposes internal endpoint for auth service

---

## 3. Change Member Role Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant Gateway as Istio Gateway
    participant WS as Workspace Service
    participant Auth as Auth Service
    participant DB as PostgreSQL
    participant Kafka as Kafka

    Client->>Gateway: PUT /workspaces/{id}/members/{memberId}/role
    Gateway->>WS: Forward request

    WS->>Auth: GET /auth/workspaces/{id}/permissions
    Auth-->>WS: { role: "admin", canManageMembers: true }

    WS->>DB: SELECT member WHERE id = memberId
    DB-->>WS: Member { role: "member" }

    WS->>WS: Validate role change
    Note over WS: Cannot change owner role<br/>Cannot promote to owner

    alt Invalid role change
        WS-->>Client: 400 Bad Request { code: "CANNOT_CHANGE_OWNER_ROLE" }
    else Valid role change
        WS->>DB: UPDATE member SET role = 'admin'
        DB-->>WS: Updated

        WS->>Kafka: Publish MemberRoleChanged event

        WS->>DB: INSERT workspace_activity (member_role_changed)

        WS-->>Client: 200 OK { member: {...} }
    end
```

### Key Points

- **Owner Protection**: Owner role cannot be changed or transferred via this endpoint
- **Previous Role**: Stored in activity metadata for audit trail
- **Event Data**: Includes previousRole and newRole for consumers

---

## 4. Toggle Reviewer Status Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant Gateway as Istio Gateway
    participant WS as Workspace Service
    participant DB as PostgreSQL
    participant Kafka as Kafka

    Client->>Gateway: PUT /workspaces/{id}/members/{memberId}/reviewer-status
    Gateway->>WS: Forward request { canReview: true }

    WS->>WS: Validate permissions (admin/owner)

    WS->>DB: SELECT member WHERE id = memberId
    DB-->>WS: Member { canReview: false }

    WS->>DB: UPDATE member SET can_review = true
    DB-->>WS: Updated

    WS->>Kafka: Publish ReviewerStatusChanged event
    Note over Kafka: { memberId, canReview: true, previousCanReview: false }

    WS->>DB: INSERT workspace_activity (member_reviewer_changed)

    WS-->>Client: 200 OK { member: {...} }
```

### Key Points

- **Toggle Operation**: Enables/disables reviewer capabilities
- **Independent Dimensions**: canReview is independent of playbook/language assignments
- **Audit Trail**: Tracks previous and new status

---

## 5. Assign Playbook to Reviewer Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant Gateway as Istio Gateway
    participant WS as Workspace Service
    participant PB as Playbook Service
    participant DB as PostgreSQL
    participant Kafka as Kafka

    Client->>Gateway: POST /workspaces/{id}/members/{memberId}/playbooks/{playbookKey}
    Gateway->>WS: Forward request

    WS->>WS: Validate permissions

    WS->>DB: SELECT member WHERE id = memberId
    DB-->>WS: Member { canReview: true, reviewerPlaybooks: ["pb1"] }

    alt Not a reviewer
        WS-->>Client: 400 Bad Request { code: "NOT_A_REVIEWER" }
    else Already assigned
        WS-->>Client: 409 Conflict { code: "PLAYBOOK_ALREADY_ASSIGNED" }
    else Valid assignment
        WS->>PB: GET /playbooks/{playbookKey}
        Note over WS,PB: Validate playbook exists

        alt Playbook not found
            WS-->>Client: 404 Not Found { code: "PLAYBOOK_NOT_FOUND" }
        else Playbook found
            WS->>DB: UPDATE member SET reviewer_playbooks = array_append(reviewer_playbooks, 'pb2')
            DB-->>WS: Updated

            WS->>Kafka: Publish PlaybookAssigned event

            WS-->>Client: 200 OK { member: {...} }
        end
    end
```

### Key Points

- **Prerequisite**: Member must have canReview = true
- **Cross-Service Validation**: Validates playbook exists via Playbook Service
- **Array Operation**: Uses PostgreSQL array_append for playbook list

---

## 6. Increment Word Count Flow

```mermaid
sequenceDiagram
    autonumber
    participant TS as Translate Service
    participant WS as Workspace Service
    participant DB as PostgreSQL
    participant Kafka as Kafka
    participant Redis as Redis (Cache)

    Note over TS: Translation completed with 150 words

    TS->>WS: POST /workspaces/{id}/usage/words { wordCount: 150 }

    WS->>Redis: GET workspace:{id}:words_used
    Redis-->>WS: 45000 (cached value)

    WS->>WS: Check limit: 45000 + 150 = 45150 < 100000

    alt Limit exceeded
        WS-->>TS: 429 Too Many Requests { code: "WORD_LIMIT_REACHED" }
    else Within limit
        WS->>DB: UPDATE workspaces SET words_used = words_used + 150 WHERE id = ?
        DB-->>WS: words_used: 45150

        WS->>Redis: SET workspace:{id}:words_used 45150 EX 300
        Note over Redis: Cache for 5 minutes

        WS->>Kafka: Publish WordsConsumed event
        Note over Kafka: Topic: stassy.workspace.usage.v1

        WS-->>TS: 200 OK { wordsUsedThisMonth: 45150, wordLimit: 100000, percentageUsed: 45.15 }
    end

    Kafka-->>Kafka: Analytics consumer aggregates usage
```

### Key Points

- **Atomic Update**: Uses SQL increment to prevent race conditions
- **Caching**: Redis cache reduces database load for frequent checks
- **Rate Limiting**: Returns 429 when limit exceeded
- **Event Publishing**: Enables real-time analytics and alerting

---

## 7. Get Activities Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant Gateway as Istio Gateway
    participant WS as Workspace Service
    participant DB as PostgreSQL

    Client->>Gateway: GET /workspaces/{id}/activities?category=team&limit=20
    Gateway->>WS: Forward request

    WS->>WS: Validate workspace access

    WS->>DB: SELECT * FROM workspace_activities<br/>WHERE workspace_id = ?<br/>AND type IN ('member_invited', 'member_joined', ...)<br/>ORDER BY created_at DESC<br/>LIMIT 21 OFFSET 0
    Note over DB: Fetch limit + 1 to determine hasMore

    DB-->>WS: 21 activities

    WS->>WS: Slice to limit (20)<br/>Set hasMore = true

    WS-->>Client: 200 OK { activities: [...], total: 150, hasMore: true }
```

### Key Points

- **Category Filter**: Maps category to activity types
- **Pagination**: Offset-based with hasMore indicator
- **N+1 Query**: Fetches limit + 1 to efficiently determine hasMore
- **Sorted**: Always returns newest first

---

## Error Handling Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant Gateway as Istio Gateway
    participant WS as Workspace Service
    participant DB as PostgreSQL

    Client->>Gateway: PUT /workspaces/{id}/members/{memberId}/role
    Gateway->>WS: Forward request

    alt Member not found
        WS->>DB: SELECT member
        DB-->>WS: Not found
        WS-->>Client: 404 Not Found<br/>{ code: "MEMBER_NOT_FOUND", message: "..." }
    else Cannot change owner role
        WS->>DB: SELECT member
        DB-->>WS: { role: "owner" }
        WS-->>Client: 400 Bad Request<br/>{ code: "CANNOT_CHANGE_OWNER_ROLE", message: "..." }
    else Database error
        WS->>DB: UPDATE member
        DB-->>WS: Connection error
        WS-->>Client: 500 Internal Server Error<br/>{ code: "DATABASE_ERROR", message: "..." }
    end
```

### Key Points

- **Consistent Error Format**: All errors follow the same structure
- **Specific Codes**: Enable programmatic error handling
- **Request ID**: Included for log correlation

---

## Service Communication Matrix

| Source | Target | Protocol | Purpose |
|--------|--------|----------|---------|
| Frontend | Workspace Service | HTTP/REST | All workspace operations |
| Workspace Service | Auth Service | HTTP/REST | Permission checks |
| Workspace Service | Playbook Service | HTTP/REST | Playbook validation |
| Auth Service | Workspace Service | HTTP/REST (internal) | Member activation |
| Workspace Service | Kafka | Kafka | Event publishing |
| Email Service | Kafka | Kafka | Consume member events |
| Analytics Service | Kafka | Kafka | Consume usage events |
