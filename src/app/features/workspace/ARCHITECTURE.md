# Workspace Module - Architecture Documentation

> **STASSY Translation Studio** - Workspace & Team Management Module
>
> This document describes the data structures, signal flows, and component architecture
> of the workspace module. All diagrams are in Mermaid format for easy rendering.

---

## Table of Contents

1. [Entity Relationship Diagram](#1-entity-relationship-diagram)
2. [Signal Flow - WorkspaceService](#2-signal-flow---workspaceservice)
3. [Component Data Flow](#3-component-data-flow)
4. [Activity Type System](#4-activity-type-system)
5. [Member Management Sequence](#5-member-management-sequence)
6. [Data Structure Reference](#6-data-structure-reference)
7. [File Structure](#7-file-structure)

---

## 1. Entity Relationship Diagram

Shows the relationships between core data entities in the workspace module.

```mermaid
erDiagram
    Workspace ||--o{ WorkspaceMember : "has members"
    Workspace ||--o{ WorkspaceActivity : "logs activities"
    WorkspaceMember ||--o{ LanguagePair : "can review"
    WorkspaceMember }o--|| User : "belongs to"
    WorkspaceActivity }o--|| WorkspaceMember : "performed by"

    Workspace {
        string id PK
        string name
        string slug
        string logoUrl "optional"
        WorkspacePlan plan "free|pro|enterprise"
        number wordLimit
        number wordsUsedThisMonth
        string createdAt
        string createdByUserId FK
    }

    WorkspaceMember {
        string id PK
        string userId FK
        string workspaceId FK
        string name
        string email
        string avatarUrl "optional"
        string initials
        MemberRole role "owner|admin|member"
        MemberStatus status "pending|active"
        boolean canReview
        string[] reviewerPlaybooks "playbook keys"
        string invitedAt
        string invitedByUserId FK
        string joinedAt "optional"
    }

    LanguagePair {
        string source "EN, DE, FR..."
        string target "EN, DE, FR..."
    }

    WorkspaceActivity {
        string id PK
        string workspaceId FK
        ActivityType type
        string actorUserId FK
        string actorName
        string actorInitials
        ActivityMetadata metadata "type-specific"
        string createdAt
    }

    User {
        string id PK
        string name
        string email
        string initials
    }
```

### Key Relationships

| Relationship | Cardinality | Description |
|--------------|-------------|-------------|
| Workspace → Member | 1:N | One workspace has many members |
| Workspace → Activity | 1:N | All actions are logged as activities |
| Member → LanguagePair | 1:N | Reviewers can have multiple language pairs |
| Member → User | N:1 | Members reference a user account |

---

## 2. Signal Flow - WorkspaceService

Shows how Angular Signals flow through the WorkspaceService, from private writable state
to public readonly and computed signals.

```mermaid
flowchart TB
    subgraph "Private Writable Signals"
        WS[("workspaceState<br/>Signal&lt;Workspace&gt;")]
        MS[("membersState<br/>Signal&lt;WorkspaceMember[]&gt;")]
        AS[("activitiesState<br/>Signal&lt;WorkspaceActivity[]&gt;")]
    end

    subgraph "Public Readonly Signals"
        W[["workspace<br/>(readonly)"]]
        M[["members<br/>(readonly)"]]
        A[["activities<br/>(readonly)"]]
    end

    subgraph "Computed Signals"
        AM["activeMembers<br/>computed"]
        PI["pendingInvitations<br/>computed"]
        CM["currentMember<br/>computed"]
        REV["reviewers<br/>computed"]
        TMC["totalMemberCount<br/>computed"]
        TRC["totalReviewerCount<br/>computed"]
        US["usageStats<br/>computed"]
        RA["recentActivities<br/>computed"]
    end

    subgraph "External Dependencies"
        AUTH[("AuthService<br/>currentUserId")]
    end

    WS --> W
    MS --> M
    AS --> A

    WS --> US

    MS --> AM
    MS --> PI
    MS --> REV
    MS --> TMC

    MS --> CM
    AUTH --> CM

    REV --> TRC

    AS --> RA

    style WS fill:#e1f5fe
    style MS fill:#e1f5fe
    style AS fill:#e1f5fe
    style AUTH fill:#fff3e0
```

### Signal Types

| Signal | Type | Writable | Description |
|--------|------|----------|-------------|
| `workspaceState` | `Signal<Workspace>` | Yes | Core workspace data |
| `membersState` | `Signal<WorkspaceMember[]>` | Yes | All members (active + pending) |
| `activitiesState` | `Signal<WorkspaceActivity[]>` | Yes | Activity log |
| `activeMembers` | `Computed<WorkspaceMember[]>` | No | Filters `status === 'active'` |
| `pendingInvitations` | `Computed<WorkspaceMember[]>` | No | Filters `status === 'pending'` |
| `currentMember` | `Computed<WorkspaceMember>` | No | Joins with AuthService |
| `reviewers` | `Computed<WorkspaceMember[]>` | No | Filters `canReview === true` |
| `usageStats` | `Computed<UsageStats>` | No | Derives usage percentages |
| `recentActivities` | `Computed<WorkspaceActivity[]>` | No | Last 10, sorted by date |

---

## 3. Component Data Flow

Shows how data flows from services through WorkspaceComponent to the template.

```mermaid
flowchart LR
    subgraph "Services Layer"
        WServ["WorkspaceService"]
        AServ["AuthService"]
        MServ["MemoryService"]
        PServ["PlaybookService"]
        TServ["ToastService"]
        ModServ["ModalService"]
    end

    subgraph "WorkspaceComponent State"
        direction TB

        subgraph "From Services"
            workspace["workspace()"]
            activeMembers["activeMembers()"]
            pendingInvitations["pendingInvitations()"]
            usageStats["usageStats()"]
            recentActivities["recentActivities()"]
            currentUserId["currentUserId()"]
        end

        subgraph "Local UI Signals"
            activityFilter["activityFilter<br/>signal"]
            memberSearchQuery["memberSearchQuery<br/>signal"]
            showSettings["showSettings<br/>signal"]
            activeMemberMenu["activeMemberMenu<br/>signal"]
        end

        subgraph "Local Computed"
            filteredActivities["filteredActivities<br/>computed"]
            displayedMembers["displayedMembers<br/>computed"]
            workspaceInitials["workspaceInitials<br/>computed"]
            planName["planName<br/>computed"]
        end
    end

    subgraph "Template Sections"
        Header["Header Section"]
        Usage["Usage Banner"]
        Activity["Activity Feed"]
        Team["Team Grid"]
        Settings["Settings Panel"]
        Modals["Modal Templates"]
    end

    WServ --> workspace
    WServ --> activeMembers
    WServ --> pendingInvitations
    WServ --> usageStats
    WServ --> recentActivities
    AServ --> currentUserId
    MServ -.->|memoryCount| Usage
    PServ -.->|playbookCount| Usage

    activityFilter --> filteredActivities
    recentActivities --> filteredActivities

    memberSearchQuery --> displayedMembers
    activeMembers --> displayedMembers

    workspace --> workspaceInitials
    workspace --> planName

    workspaceInitials --> Header
    planName --> Header
    usageStats --> Usage
    filteredActivities --> Activity
    displayedMembers --> Team

    TServ <--> Modals
    ModServ <--> Modals
```

### Data Flow Pattern

```
User Action (click, input)
    ↓
Component Method (event handler)
    ↓
Service Method (state mutation)
    ↓
Signal.update() / Signal.set()
    ↓
Computed Signals auto-recompute
    ↓
Template re-renders (Angular change detection)
```

---

## 4. Activity Type System

The activity system uses a **discriminated union** pattern for type-safe metadata handling.

```mermaid
flowchart TB
    subgraph "ActivityType - 15 Variants"
        direction LR

        subgraph "Translation"
            TC["translation_completed"]
            TA["translation_approved"]
            TR["translation_rejected"]
        end

        subgraph "Memory"
            MC["memory_created"]
            ML["memory_learned"]
            MU["memory_updated"]
            IBC["import_batch_completed"]
        end

        subgraph "Playbook"
            PC["playbook_created"]
            PV["playbook_version_created"]
        end

        subgraph "Team"
            MI["member_invited"]
            MJ["member_joined"]
            MR["member_removed"]
            MRC["member_role_changed"]
            MREV["member_reviewer_changed"]
        end
    end

    subgraph "Metadata Variants"
        TAD["TranslationActivityData<br/>sourceText, targetText,<br/>playbookKey, langPair"]
        TAAD["TranslationApprovalActivityData<br/>+approved, comment"]
        MAD["MemoryActivityData<br/>memoryId, memoryName,<br/>scope, langPair"]
        MCAD["MemoryChangeActivityData<br/>+changes[]"]
        PAD["PlaybookActivityData<br/>playbookKey, playbookName"]
        PVAD["PlaybookVersionActivityData<br/>+version"]
        IBAD["ImportBatchActivityData<br/>entriesImported, memoryName"]
        MEMAD["MemberActivityData<br/>memberId, memberName,<br/>memberEmail, role"]
    end

    TC --> TAD
    TA --> TAAD
    TR --> TAAD

    MC --> MAD
    ML --> MAD
    MU --> MCAD
    IBC --> IBAD

    PC --> PAD
    PV --> PVAD

    MI --> MEMAD
    MJ --> MEMAD
    MR --> MEMAD
    MRC --> MEMAD
    MREV --> MEMAD
```

### Activity Categories (for filtering)

| Category | Activity Types |
|----------|---------------|
| `translation` | `translation_completed`, `translation_approved`, `translation_rejected` |
| `memory` | `memory_created`, `memory_learned`, `memory_updated`, `import_batch_completed` |
| `playbook` | `playbook_created`, `playbook_version_created` |
| `team` | `member_invited`, `member_joined`, `member_removed`, `member_role_changed`, `member_reviewer_changed` |

---

## 5. Member Management Sequence

Shows the sequence of operations for common member management actions.

```mermaid
sequenceDiagram
    participant UI as WorkspaceComponent
    participant WS as WorkspaceService
    participant MS as membersState
    participant AS as activitiesState
    participant Toast as ToastService

    Note over UI,Toast: === Invite Member Flow ===
    UI->>UI: openInviteModal()
    UI->>UI: User enters email, role
    UI->>WS: inviteMember({email, role, canReview})
    WS->>MS: membersState.update(add pending member)
    WS->>AS: logActivity('member_invited', metadata)
    WS-->>UI: (signal triggers re-render)
    UI->>Toast: show("Invitation sent")

    Note over UI,Toast: === Change Role Flow ===
    UI->>UI: openRoleChangeModal(member)
    UI->>WS: updateMemberRole(memberId, newRole)
    WS->>MS: membersState.update(update role)
    WS->>AS: logActivity('member_role_changed', metadata)
    WS-->>UI: (computed signals update)

    Note over UI,Toast: === Toggle Reviewer Flow ===
    UI->>WS: toggleReviewerStatus(memberId)
    WS->>MS: membersState.update(toggle canReview)
    WS->>AS: logActivity('member_reviewer_changed', metadata)
    WS-->>UI: reviewers() recomputes
```

---

## 6. Data Structure Reference

### Core Interfaces

#### `Workspace`

```typescript
interface Workspace {
  id: string;                 // Unique identifier
  name: string;               // Display name ("VOLTEX Sports")
  slug: string;               // URL-safe identifier
  logoUrl?: string;           // Optional logo image
  plan: WorkspacePlan;        // 'free' | 'pro' | 'enterprise'
  wordLimit: number;          // Max words per billing cycle
  wordsUsedThisMonth: number; // Current usage
  createdAt: string;          // ISO timestamp
  createdByUserId: string;    // Creator's user ID
}
```

#### `WorkspaceMember`

```typescript
interface WorkspaceMember {
  // Identity
  id: string;
  userId: string;
  workspaceId: string;

  // User info (denormalized)
  name: string;
  email: string;
  avatarUrl?: string;
  initials: string;

  // Role & Status
  role: MemberRole;           // 'owner' | 'admin' | 'member'
  status: MemberStatus;       // 'pending' | 'active'

  // Reviewer capabilities (INDEPENDENT DIMENSIONS)
  canReview: boolean;
  reviewerPlaybooks: string[];      // Playbook keys
  reviewerLanguagePairs: LanguagePair[];

  // Timestamps
  invitedAt: string;
  invitedByUserId: string;
  joinedAt?: string;
}
```

#### `WorkspaceActivity`

```typescript
interface WorkspaceActivity {
  id: string;
  workspaceId: string;
  type: ActivityType;         // 15 possible values
  actorUserId: string;
  actorName: string;
  actorInitials: string;
  metadata: ActivityMetadata; // Discriminated union
  createdAt: string;
}
```

### Type Definitions

| Type | Values | Purpose |
|------|--------|---------|
| `MemberRole` | `'owner'` \| `'admin'` \| `'member'` | Permission level |
| `MemberStatus` | `'pending'` \| `'active'` | Invitation status |
| `WorkspacePlan` | `'free'` \| `'pro'` \| `'enterprise'` | Subscription tier |
| `ActivityType` | 15 variants | Activity classification |

### Constants

| Constant | Type | Description |
|----------|------|-------------|
| `PLAN_LIMITS` | `Record<Plan, {words, members, playbooks}>` | Limits per plan |
| `PLAN_DISPLAY_NAMES` | `Record<Plan, string>` | UI display names |
| `ROLE_DISPLAY_NAMES` | `Record<Role, string>` | UI display names |
| `ROLE_DESCRIPTIONS` | `Record<Role, string>` | Role explanations |
| `AVAILABLE_LANGUAGES` | `Array<{code, name}>` | 18 supported languages |

### Plan Limits

| Plan | Words | Members | Playbooks |
|------|-------|---------|-----------|
| Free | 10,000 | 2 | 1 |
| Professional | 100,000 | 10 | 10 |
| Enterprise | Unlimited | Unlimited | Unlimited |

---

## 7. File Structure

```
src/app/features/workspace/
├── workspace.component.ts      # Main dashboard component (~7000 lines)
├── workspace.service.ts        # State management & business logic
├── workspace.models.ts         # Interfaces, types, constants
├── workspace.routes.ts         # Route definitions
├── activity.component.ts       # Full activity page
├── team.component.ts           # Full team page
└── ARCHITECTURE.md             # This documentation

src/app/shared/
├── member-card/
│   └── member-card.component.ts    # Reusable member card
├── activity-item/
│   └── activity-item.component.ts  # Reusable activity item
├── modal/
│   ├── modal.service.ts            # Global modal management
│   └── modal-container.component.ts
├── toast/
│   └── toast.service.ts            # Notification system
└── utils/
    ├── formatting.utils.ts         # Date formatting, validation
    └── timing.constants.ts         # Animation/timeout constants
```

---

## Appendix: Quick Reference

### Service Methods

| Method | Purpose | Logs Activity |
|--------|---------|---------------|
| `inviteMember()` | Create pending invitation | Yes |
| `updateMemberRole()` | Change member role | Yes |
| `removeMember()` | Delete member | Yes |
| `toggleReviewerStatus()` | Toggle canReview | Yes |
| `updateMemberAssignments()` | Update playbooks/languages | No |
| `logTranslation()` | Record translation + increment words | Yes |

### Component Signals

| Signal | Type | UI Purpose |
|--------|------|------------|
| `activityFilter` | `'all'` \| category | Filter chips |
| `memberSearchQuery` | `string` | Team search |
| `showSettings` | `boolean` | Settings panel toggle |
| `activeMemberMenu` | `string \| null` | Open dropdown ID |
| `inviteStep` | `1 \| 2` | Invite modal step |
| `inviteEmails` | `string[]` | Email chips |

---

*Last updated: January 2025*
