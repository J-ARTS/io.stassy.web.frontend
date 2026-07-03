# Playbook Module — Architecture Documentation

> **STASSY Translation Studio** — Playbook & Voice Profile Management Module
>
> This document describes the data structures, signal flows, component architecture,
> and LLM integration pipeline of the playbook module. All diagrams are in Mermaid format.

---

## Table of Contents

1. [Entity Relationship Diagram](#1-entity-relationship-diagram)
2. [Component Hierarchy](#2-component-hierarchy)
3. [Signal Flow — PlaybookFormStateService](#3-signal-flow--playbookformstateservice)
4. [Service Architecture](#4-service-architecture)
5. [LLM Pipeline Flow](#5-llm-pipeline-flow)
6. [Wizard Step Flow](#6-wizard-step-flow)
7. [Data Flow: Create-to-Save](#7-data-flow-create-to-save)
8. [File Structure Reference](#8-file-structure-reference)

---

## 1. Entity Relationship Diagram

Shows the relationships between all data entities in the playbook module.

```mermaid
erDiagram
    Playbook ||--|| PlaybookContent : "targets"
    Playbook ||--|| TranslationIntent : "has"
    Playbook ||--|| ToneConfiguration : "defines voice via"
    Playbook ||--o{ CommunicationRule : "has rules"
    Playbook ||--o{ MessagingCategory : "has messaging"
    Playbook ||--o{ TranslationExample : "has examples"
    Playbook ||--|| VocabularyConfiguration : "constrains via"
    Playbook ||--|| ReferenceConfiguration : "attaches"
    Playbook ||--|| GovernanceConfiguration : "versioned by"
    Playbook ||--o| ReviewConfiguration : "reviewed via"
    Playbook ||--o| PlaybookTeam : "owned by"

    ToneConfiguration ||--o{ TonePillar : "has pillars"
    ToneConfiguration ||--o{ VoiceCharacteristic : "has characteristics"

    VocabularyConfiguration ||--o{ ForbiddenTerm : "forbids"
    VocabularyConfiguration ||--o{ TerminologyEntry : "maps terminology"
    VocabularyConfiguration ||--o{ PronounPolicy : "governs pronouns"
    VocabularyConfiguration ||--o{ RecommendedPhraseGroup : "recommends"

    ReviewConfiguration ||--o{ WorkflowColumn : "has columns"
    WorkflowColumn ||--o{ ReviewStage : "has stages"

    PlaybookTeam ||--o{ PlaybookTeamMember : "has members"

    MessagingCategory ||--o{ MessagingPhrase : "has phrases"
    TranslationExample ||--o{ BeforeAfterExample : "has examples"

    Playbook {
        string playbookKey PK
        string name
        string headline
        string manifesto
        string bgTint "optional"
        string language "optional"
        boolean isSystemDefault "optional"
    }

    PlaybookContent {
        string type "marketing|support|legal|..."
        string surface
        string audience
        string extraNotes "optional"
    }

    TranslationIntent {
        string mode "native|strict|balanced|faithful|transcreation"
        boolean preserveStructure
    }

    ToneConfiguration {
        string voiceStatement "optional"
    }

    VoiceCharacteristic {
        string statement
        ContentOrigin origin "optional (llm|user)"
    }

    TonePillar {
        string name
        string description
        string intensity "optional (subtle|moderate|strong)"
        string tier "optional (core|style)"
        string[] examplePhrases "optional"
        ContentOrigin origin "optional"
    }

    CommunicationRule {
        string category
        string guideline
        string priority "must|should|nice-to-have"
        ContentOrigin origin "optional"
    }

    MessagingCategory {
        string type
    }

    MessagingPhrase {
        string source
        string translated "optional"
    }

    TranslationExample {
        string category
    }

    BeforeAfterExample {
        string source
        string translated "optional"
        string note "optional"
    }

    VocabularyConfiguration {
        string[] doNotTranslate
        string[] alwaysPreserve
        string[] placeholderPatterns
    }

    ForbiddenTerm {
        string term
        string reason
        string category "optional"
        ContentOrigin origin "optional"
    }

    TerminologyEntry {
        string source
        string preferred
        string context "optional"
        string language "optional"
        ContentOrigin origin "optional"
    }

    PronounPolicy {
        string language
        string formality "formal|informal"
        string genderApproach "neutral|masculine-default|inclusive"
        string notes "optional"
        ContentOrigin origin "optional"
    }

    RecommendedPhraseGroup {
        string category
        string[] terms
        string language "optional"
        ContentOrigin origin "optional"
    }

    ReferenceConfiguration {
        string sourceLanguage
        string targetLanguage
        string[] sourceDocs
        string[] targetDocs
        string[] packs "deprecated"
    }

    GovernanceConfiguration {
        string versionId
        string version "semver"
        boolean locked
        string createdByUserId
        string createdAt
        string lastEditedByUserId "optional"
        string lastEditedAt "optional"
        string changeNote
        string status "optional (Active|Draft|Archived)"
    }

    ReviewConfiguration {
        number requiredApprovals
    }

    WorkflowColumn {
        string id PK
    }

    ReviewStage {
        string id PK
        string name
        string type "review|insights|gate"
        string[] reviewerIds
        number requiredApprovals
    }

    PlaybookTeam {
        string primaryOwnerId FK
    }

    PlaybookTeamMember {
        string memberId PK
        string memberName
        string memberInitials
        PlaybookRole role "primary_owner|co_owner|user|reviewer"
        boolean canReview
        string addedAt
        string addedByUserId FK
    }
```

### Key Relationships

| Relationship | Cardinality | Description |
|--------------|-------------|-------------|
| Playbook → ToneConfiguration | 1:1 | Voice DNA: voice statement, characteristics, and pillars |
| Playbook → CommunicationRule | 1:N | Writing guidelines with category and priority |
| Playbook → VocabularyConfiguration | 1:1 | Protected terms, forbidden words, recommended phrases |
| Playbook → ReviewConfiguration | 1:0..1 | Optional multi-reviewer workflow pipeline |
| ReviewConfiguration → WorkflowColumn | 1:N | Pipeline columns (sequential execution) |
| WorkflowColumn → ReviewStage | 1:N | Stages within a column (1 = sequential, 2+ = parallel) |
| Playbook → PlaybookTeam | 1:0..1 | Optional team with role-based permissions |
| PlaybookTeam → PlaybookTeamMember | 1:N | One primary owner + collaborators |
| ToneConfiguration → TonePillar | 1:N | Personality traits with intensity levels |
| ToneConfiguration → VoiceCharacteristic | 1:N | "We sound like..." brand voice statements |
| VocabularyConfiguration → ForbiddenTerm | 1:N | Words/phrases that must never appear |
| VocabularyConfiguration → PronounPolicy | 1:N | Per-language formality and gender policies |
| VocabularyConfiguration → RecommendedPhraseGroup | 1:N | Themed word groups to use |
| VocabularyConfiguration → TerminologyEntry | 1:N | Source-to-preferred-translation mappings |
| MessagingCategory → MessagingPhrase | 1:N | Bilingual key phrase pairs |
| TranslationExample → BeforeAfterExample | 1:N | Before/after translation pairs with notes |

### Content Origin Tracking

| Origin | Meaning | Cascade Behavior |
|--------|---------|------------------|
| `'llm'` | Generated by LLM | CAN be replaced during edit cascade |
| `'user'` | Manually added by user | NEVER replaced (sacred) |
| `undefined` | Legacy data (no origin) | Treated as `'user'` (conservative) |

---

## 2. Component Hierarchy

Shows the parent-child component tree for the playbook module.

```mermaid
graph TD
    subgraph "Routed Components"
        PL["PlaybooksComponent<br/>(Library Page)"]
        PF["PlaybookFormComponent<br/>(7-Step Wizard)"]
        PD["PlaybookDetailComponent<br/>(Read-Only View)"]
        PT["PlaybookTeamComponent<br/>(Team Management)"]
        PVH["PlaybookVersionHistoryComponent<br/>(Version Audit Trail)"]
    end

    subgraph "Wizard Step Components"
        S1["StepIdentityComponent<br/>(Step 1: Brand Identity)"]
        S2["StepVoiceDnaComponent<br/>(Step 2: Voice & Tone)"]
        S3["StepVocabularyComponent<br/>(Step 3: Words & Terms)"]
        S4["StepAddressGenderComponent<br/>(Step 4: Address & Gender)"]
        S5["StepReferencesComponent<br/>(Step 5: References)"]
        S6["StepTeamComponent<br/>(Step 6: Team)"]
        S7["StepReviewComponent<br/>(Step 7: Review)"]
    end

    subgraph "Nested in Step 6"
        WB["WorkflowBuilderComponent<br/>(Pipeline Editor)"]
    end

    subgraph "Modal/Overlay Components"
        SW["SuggestionWizardComponent<br/>(Edit-Cascade Review)"]
        IM["ImportModalComponent<br/>(Playbook Import)"]
        LS["LlmSettingsComponent<br/>(LLM Config Panel)"]
    end

    PF --> S1
    PF --> S2
    PF --> S3
    PF --> S4
    PF --> S5
    PF --> S6
    PF --> S7

    S6 --> WB

    PF --> SW
    PF --> IM
    PF --> LS

    style PL fill:#e1f5fe
    style PF fill:#e1f5fe
    style PD fill:#e1f5fe
    style PT fill:#e1f5fe
    style PVH fill:#e1f5fe
    style SW fill:#fff3e0
    style IM fill:#fff3e0
    style LS fill:#fff3e0
```

### Component Responsibilities

| Component | Purpose | Key Signals/Inputs |
|-----------|---------|-------------------|
| `PlaybooksComponent` | Library listing with search, status/type filters, delete modal | `searchQuery`, `statusFilter`, `contentTypeFilter` |
| `PlaybookFormComponent` | 7-step wizard host; owns component-scoped providers | `state.currentStep`, `state.form` |
| `StepIdentityComponent` | Name, headline, manifesto, content type, audience, surface, language, translation mode | Reads/writes `state.form` |
| `StepVoiceDnaComponent` | Voice statement, characteristics, tone pillars, communication rules | Reads/writes `state.form.tone`, `state.form.rules` |
| `StepVocabularyComponent` | Words to use/avoid, key phrases, translation examples, do-not-translate | Reads/writes `state.form.vocabulary`, `state.form.messaging`, `state.form.examples` |
| `StepAddressGenderComponent` | Pronoun policies (formality, gender approach per language) | Reads/writes `state.form.vocabulary.pronounPolicies` |
| `StepReferencesComponent` | Source/target document uploads, reference extraction | Reads/writes `state.form.references`, `state.form.examples` |
| `StepTeamComponent` | Team member management, role assignment | `state.teamMembers`, `state.workflowColumns` |
| `WorkflowBuilderComponent` | Visual pipeline editor for review workflow (columns, stages, parallel branches) | `state.workflowColumns`, `state.selectedStageId` |
| `StepReviewComponent` | Final summary of all sections, change note input | Reads all `state.form` fields |
| `SuggestionWizardComponent` | Guided review of LLM edit-cascade suggestions (accept/skip per item) | `state.pendingSuggestions` |
| `ImportModalComponent` | Import playbook from JSON file | `state.showImportModal` |
| `LlmSettingsComponent` | LLM provider/model configuration panel | `state.showLlmSettings` |

---

## 3. Signal Flow — PlaybookFormStateService

Shows how Angular Signals flow through the PlaybookFormStateService, from private writable state
to public readonly and computed signals.

```mermaid
flowchart TB
    subgraph "Core Signals"
        FORM[("form<br/>Signal&lt;Omit&lt;Playbook, 'playbookKey' | 'governance'&gt;&gt;")]
        STEP[("currentStep<br/>Signal&lt;PlaybookFormStep&gt;")]
        NOTE[("changeNote<br/>Signal&lt;string&gt;")]
        TOUCH[("touched<br/>Signal&lt;Record&lt;string, boolean&gt;&gt;")]
        HW[("highestReachedStepIdx<br/>Signal&lt;number&gt;")]
        EDIT[("isEditing<br/>Signal&lt;boolean&gt;")]
        SNAP[("originalFormSnapshot<br/>Signal&lt;string | null&gt;")]
    end

    subgraph "UI Micro-State Signals"
        CCT[("customContentType<br/>Signal&lt;string&gt;")]
        DRAG[("isAutogenDragOver<br/>Signal&lt;boolean&gt;")]
        LLM_SHOW[("showLlmSettings<br/>Signal&lt;boolean&gt;")]
        UNSAVED[("showUnsavedModal<br/>Signal&lt;boolean&gt;")]
        IMPORT[("showImportModal<br/>Signal&lt;boolean&gt;")]
    end

    subgraph "Auto-Generate Signals"
        AG_STATE[("autogenState<br/>Signal&lt;idle|file-selected|processing|success|error&gt;")]
        AG_FILE[("autogenFile<br/>Signal&lt;File | null&gt;")]
        AG_SUM[("autogenSummary<br/>Signal&lt;string&gt;")]
        AG_ERR[("autogenError<br/>Signal&lt;string&gt;")]
        AG_APPLIED[("autogenFullPlaybookApplied<br/>Signal&lt;boolean&gt;")]
    end

    subgraph "LLM State Signals"
        LLM2[("llmStep2State<br/>Signal&lt;idle|generating|done|error&gt;")]
        LLM3[("llmStep3State<br/>Signal&lt;idle|generating|done|error&gt;")]
        LLM_DRAFT[("llmDraft<br/>Signal&lt;{step2?, step3?} | null&gt;")]
        LLM_ERR[("llmError<br/>Signal&lt;string&gt;")]
        NEW_KEYS[("newSuggestionKeys<br/>Signal&lt;Set&lt;string&gt;&gt;")]
    end

    subgraph "Suggestion Wizard Signals"
        PEND[("pendingSuggestions<br/>Signal&lt;SuggestionGroup[]&gt;")]
        WIZ_OPEN[("suggestionWizardOpen<br/>Signal&lt;boolean&gt;")]
        APPROACH[("approachRecommendation<br/>Signal&lt;ApproachRecommendation | null&gt;")]
        APPROACH_LOAD[("approachRecommendationLoading<br/>Signal&lt;boolean&gt;")]
    end

    subgraph "Team Signals"
        TM_SEARCH[("teamMemberSearchQuery<br/>Signal&lt;string&gt;")]
        TM_SEL[("selectedNewMemberId<br/>Signal&lt;string | null&gt;")]
        TM_ROLE[("selectedNewMemberRole<br/>Signal&lt;PlaybookRole | null&gt;")]
        TM_REVIEW[("selectedNewMemberCanReview<br/>Signal&lt;boolean&gt;")]
        TM_MEMBERS[("teamMembers<br/>Signal&lt;PlaybookTeamMember[]&gt;")]
        RS[("reviewStages<br/>Signal&lt;ReviewStage[]&gt;")]
    end

    subgraph "Workflow Builder Signals"
        WF_COLS[("workflowColumns<br/>Signal&lt;WorkflowColumn[]&gt;")]
        SEL_STAGE_ID[("selectedStageId<br/>Signal&lt;string | null&gt;")]
        REV_SUGG_LOAD[("reviewerSuggestionsLoading<br/>Signal&lt;boolean&gt;")]
        REV_SUGGS[("reviewerSuggestions<br/>Signal&lt;ReviewerSuggestion[]&gt;")]
        REV_SUGG_ERR[("reviewerSuggestionsError<br/>Signal&lt;string&gt;")]
    end

    subgraph "Computed Signals"
        LLM_STATE["llmState<br/>computed (combined step2+step3)"]
        LLM_AVAIL["llmAvailable<br/>computed"]
        REC_APPROACH["recommendedApproachValue<br/>computed"]
        EFF_CT["effectiveContentType<br/>computed"]
        CT_LABEL["contentTypeLabel<br/>computed"]
        WS_CUSTOM["workspaceCustomTypes<br/>computed"]
        MODE_DESC["selectedModeDesc<br/>computed"]
        REF_LANGS["referenceLanguageOptions<br/>computed"]
        FILT_MEMBERS["filteredWorkspaceMembers<br/>computed"]
        SEL_STAGE["selectedStage<br/>computed"]
        SEL_STAGE_COL["selectedStageColumn<br/>computed"]
    end

    subgraph "External Dependencies"
        LLM_SVC[("LlmPlaybookService<br/>.isAvailable()")]
        PB_SVC[("PlaybookService<br/>.playbooks()")]
        CT_SVC[("ContentTypeService<br/>.customTypes()")]
        WS_SVC[("WorkspaceService<br/>.currentMember()<br/>.members()")]
    end

    LLM2 --> LLM_STATE
    LLM3 --> LLM_STATE

    LLM_SVC --> LLM_AVAIL
    APPROACH --> REC_APPROACH

    FORM --> EFF_CT
    EFF_CT --> CT_LABEL
    CT_SVC --> WS_CUSTOM
    PB_SVC --> WS_CUSTOM

    FORM --> MODE_DESC

    TM_SEARCH --> FILT_MEMBERS
    TM_MEMBERS --> FILT_MEMBERS
    WS_SVC --> FILT_MEMBERS

    WF_COLS --> SEL_STAGE
    SEL_STAGE_ID --> SEL_STAGE
    WF_COLS --> SEL_STAGE_COL
    SEL_STAGE_ID --> SEL_STAGE_COL

    style FORM fill:#e1f5fe
    style STEP fill:#e1f5fe
    style LLM2 fill:#fff3e0
    style LLM3 fill:#fff3e0
    style LLM_DRAFT fill:#fff3e0
    style LLM_SVC fill:#f3e5f5
    style PB_SVC fill:#f3e5f5
    style CT_SVC fill:#f3e5f5
    style WS_SVC fill:#f3e5f5
```

### Signal Types

| Signal | Type | Writable | Description |
|--------|------|----------|-------------|
| `form` | `Signal<Omit<Playbook, 'playbookKey' \| 'governance'>>` | Yes | Master form data — all playbook fields except key and governance |
| `currentStep` | `Signal<PlaybookFormStep>` | Yes | Active wizard step identifier |
| `changeNote` | `Signal<string>` | Yes | User-entered change note for edit-mode versioning |
| `touched` | `Signal<Record<string, boolean>>` | Yes | Per-field touched flags for validation |
| `highestReachedStepIdx` | `Signal<number>` | Yes | Highwater mark for navigation gating |
| `isEditing` | `Signal<boolean>` | Yes | Whether the form is in edit mode (vs create) |
| `originalFormSnapshot` | `Signal<string \| null>` | Yes | JSON snapshot for dirty-checking in edit mode |
| `customContentType` | `Signal<string>` | Yes | Free-text custom content type input value |
| `isAutogenDragOver` | `Signal<boolean>` | Yes | Drag-over state for autogen drop zone |
| `showLlmSettings` | `Signal<boolean>` | Yes | LLM settings panel visibility |
| `showUnsavedModal` | `Signal<boolean>` | Yes | Unsaved changes modal visibility |
| `showImportModal` | `Signal<boolean>` | Yes | Playbook import modal visibility |
| `autogenState` | `Signal<'idle' \| 'file-selected' \| 'processing' \| 'success' \| 'error'>` | Yes | Auto-generate pipeline state |
| `autogenFile` | `Signal<File \| null>` | Yes | Selected document for auto-generation |
| `autogenSummary` | `Signal<string>` | Yes | Success summary from auto-generation |
| `autogenError` | `Signal<string>` | Yes | Error message from auto-generation |
| `autogenFullPlaybookApplied` | `Signal<boolean>` | Yes | Whether autogen result has been applied to form |
| `llmStep2State` | `Signal<'idle' \| 'generating' \| 'done' \| 'error'>` | Yes | LLM generation state for Step 2 |
| `llmStep3State` | `Signal<'idle' \| 'generating' \| 'done' \| 'error'>` | Yes | LLM generation state for Step 3 |
| `llmDraft` | `Signal<{ step2?: Step2Suggestions; step3?: Step3Suggestions } \| null>` | Yes | Cached LLM draft awaiting user review |
| `llmError` | `Signal<string>` | Yes | User-facing error from last LLM failure |
| `newSuggestionKeys` | `Signal<Set<string>>` | Yes | Keys of newly added vocabulary items (for UI badges) |
| `pendingSuggestions` | `Signal<SuggestionGroup[]>` | Yes | Edit-cascade suggestions awaiting wizard review |
| `suggestionWizardOpen` | `Signal<boolean>` | Yes | Suggestion wizard visibility |
| `approachRecommendation` | `Signal<ApproachRecommendation \| null>` | Yes | LLM-recommended translation approach |
| `approachRecommendationLoading` | `Signal<boolean>` | Yes | Approach recommendation loading state |
| `teamMemberSearchQuery` | `Signal<string>` | Yes | Search query for workspace member filtering |
| `selectedNewMemberId` | `Signal<string \| null>` | Yes | Member selected in add-member dropdown |
| `selectedNewMemberRole` | `Signal<PlaybookRole \| null>` | Yes | Role for member about to be added |
| `selectedNewMemberCanReview` | `Signal<boolean>` | Yes | Reviewer flag for member about to be added |
| `teamMembers` | `Signal<PlaybookTeamMember[]>` | Yes | Non-owner team members assigned to this playbook |
| `reviewStages` | `Signal<ReviewStage[]>` | Yes | Legacy flat list of review stages |
| `workflowColumns` | `Signal<WorkflowColumn[]>` | Yes | Column-based workflow pipeline data |
| `selectedStageId` | `Signal<string \| null>` | Yes | Currently selected stage in pipeline builder |
| `reviewerSuggestionsLoading` | `Signal<boolean>` | Yes | LLM reviewer suggestion loading state |
| `reviewerSuggestions` | `Signal<ReviewerSuggestion[]>` | Yes | LLM-generated reviewer suggestions |
| `reviewerSuggestionsError` | `Signal<string>` | Yes | Error from reviewer suggestion call |
| `llmState` | `Computed<string>` | No | Combined step2+step3 states into single value |
| `llmAvailable` | `Computed<boolean>` | No | Whether LLM features are available |
| `recommendedApproachValue` | `Computed<string \| null>` | No | The recommended approach value or null |
| `effectiveContentType` | `Computed<string>` | No | Current content type from form |
| `contentTypeLabel` | `Computed<string>` | No | Human-readable content type label |
| `workspaceCustomTypes` | `Computed<{ value: string; label: string }[]>` | No | Merged workspace custom content types |
| `selectedModeDesc` | `Computed<string>` | No | Description of selected translation mode |
| `referenceLanguageOptions` | `Computed<...>` | No | Language options for reference selectors |
| `filteredWorkspaceMembers` | `Computed<...>` | No | Workspace members filtered by search, excluding already-assigned |
| `selectedStage` | `Computed<ReviewStage \| null>` | No | Resolved stage object for selected stage ID |
| `selectedStageColumn` | `Computed<WorkflowColumn \| null>` | No | Column containing the selected stage |

---

## 4. Service Architecture

Shows singleton vs component-scoped services and their dependency relationships.

```mermaid
graph LR
    subgraph "Singleton Services (providedIn: 'root')"
        PBS["PlaybookService<br/>(CRUD + Team)"]
        PVS["PlaybookVersionService<br/>(Versioning + Diff)"]
        CTS["ContentTypeService<br/>(Custom Types)"]
        PSS["PlaybookSuggestionService<br/>(Static Fallback)"]
        LPS["LlmPlaybookService<br/>(LLM Prompt Builder)"]
        LPX["LlmProxyService<br/>(HTTP to LLM API)"]
        LRP["LlmResponseParser<br/>(JSON Extraction)"]
        LCS["LlmConfigService<br/>(API Key + Model)"]
        PAS["PlaybookAutogenService<br/>(Document Upload)"]
    end

    subgraph "Component-Scoped Services (per PlaybookFormComponent)"
        PFSS["PlaybookFormStateService<br/>(Central State)"]
        PFVS["PlaybookFormValidationService<br/>(Step Validation)"]
        PPS["PlaybookPersistenceService<br/>(Load/Save)"]
        PLOS["PlaybookLlmOrchestrationService<br/>(Edit Cascade)"]
        EOS["EnrichmentOrchestratorService<br/>(Auto-fill Fields)"]
        PAOS["PlaybookAutogenOrchestratorService<br/>(Document Autogen)"]
        RES["ReferenceExtractionService<br/>(Doc Extraction)"]
    end

    PLOS --> PFSS
    PLOS --> LPS
    EOS --> PFSS
    EOS --> LPS
    PPS --> PFSS
    PPS --> PFVS
    PPS --> PBS
    PFVS --> PFSS
    PAOS --> PFSS
    PAOS --> PAS
    RES --> PFSS
    RES --> LPS

    LPS --> LPX
    LPS --> LRP
    LPS --> PSS
    LPX --> LCS
    PBS --> PVS

    PFSS --> LPS
    PFSS --> PBS
    PFSS --> CTS

    style PFSS fill:#e1f5fe
    style PBS fill:#e8f5e9
    style LPS fill:#fff3e0
    style PLOS fill:#fff3e0
```

### Service Responsibilities

| Service | Scope | Purpose |
|---------|-------|---------|
| `PlaybookService` | Singleton | Master playbook list, CRUD, team management (add/remove/role/transfer), permission checks |
| `PlaybookVersionService` | Singleton | Diff-based semantic versioning (Major/Minor/Patch), version history, restore |
| `ContentTypeService` | Singleton | Custom content type persistence and caching |
| `PlaybookSuggestionService` | Singleton | Static fallback suggestions when LLM is unavailable |
| `LlmPlaybookService` | Singleton | Prompt building, LLM API calls, response parsing, caching, all 13 prompts |
| `LlmProxyService` | Singleton | HTTP POST to backend LLM proxy (`/v1/llm/complete`) |
| `LlmResponseParser` | Singleton | JSON extraction from markdown-wrapped LLM responses, schema validation |
| `LlmConfigService` | Singleton | API key and model configuration from backend |
| `PlaybookAutogenService` | Singleton | Document upload to backend for extraction + LLM analysis |
| `PlaybookFormStateService` | Component | Central signal container: 40+ signals for form, LLM, team, workflow state |
| `PlaybookFormValidationService` | Component | Step-level validation (`isStepValid`), dirty-checking (`hasUnsavedChanges`) |
| `PlaybookPersistenceService` | Component | Load playbook for edit, build team, build review config, save (create/update) |
| `PlaybookLlmOrchestrationService` | Component | Context fingerprinting, create/edit mode LLM generation, suggestion building |
| `EnrichmentOrchestratorService` | Component | Fire-and-forget LLM enrichment for traits, guidelines, word themes, pronouns |
| `PlaybookAutogenOrchestratorService` | Component | File validation, drag-drop handling, applying autogen results to form |
| `ReferenceExtractionService` | Component | Upload source+target docs, extract structured translation examples |

---

## 5. LLM Pipeline Flow

### a) Create Mode — Step-Level Generation

```mermaid
sequenceDiagram
    participant User
    participant PFC as PlaybookFormComponent
    participant PLOS as LlmOrchestrationService
    participant LPS as LlmPlaybookService
    participant Proxy as LlmProxyService
    participant Backend as Express Backend
    participant LLM as Mistral AI

    Note over User,LLM: === Step 1 → Step 2 (P1: Identity → Voice) ===
    User->>PFC: Fills Step 1 (name, manifesto, content type, audience)
    User->>PFC: Clicks "Continue"
    PFC->>PLOS: triggerLlmStep2(customContentType?)
    PLOS->>PLOS: Build IdentityContext, check fingerprint cache
    PLOS->>LPS: generateFromIdentity(context)
    LPS->>LPS: Build system prompt + user message (P1)
    LPS->>Proxy: complete(LlmChatRequest)
    Proxy->>Backend: POST /v1/llm/complete
    Backend->>LLM: Chat Completions API
    LLM-->>Backend: JSON response
    Backend-->>Proxy: Raw content
    Proxy-->>LPS: Raw text
    LPS->>LPS: extractJsonFromLlmResponse() + validateStep2Response()
    LPS-->>PLOS: SuggestionResult { step2 }
    PLOS->>PLOS: preFillStep2FromDraft() — fills empty voice fields
    PLOS-->>PFC: llmStep2State → 'done'

    Note over User,LLM: === Step 2 → Step 3 (P2: Voice → Vocabulary) ===
    User->>PFC: Reviews/edits Voice DNA
    User->>PFC: Clicks "Continue"
    PFC->>PLOS: triggerLlmStep3(customContentType?)
    PLOS->>PLOS: Build VoiceContext, check fingerprint cache
    PLOS->>LPS: generateFromVoice(context)
    LPS->>LPS: Build system prompt + user message (P2)
    LPS->>Proxy: completeMistral(LlmChatRequest)
    Proxy->>Backend: POST /v1/llm/complete
    Backend->>LLM: Chat Completions API
    LLM-->>Backend: JSON response
    Backend-->>Proxy: Raw content
    LPS->>LPS: extractJsonFromLlmResponse() + validateStep3Response()
    LPS-->>PLOS: SuggestionResult { step3 }
    PLOS->>PLOS: preFillStep3FromDraft() — fills empty vocabulary fields
    PLOS-->>PFC: llmStep3State → 'done'
```

### b) Edit Mode — Cascade Flow

```mermaid
sequenceDiagram
    participant User
    participant PFC as PlaybookFormComponent
    participant PLOS as LlmOrchestrationService
    participant LPS as LlmPlaybookService
    participant SW as SuggestionWizard

    Note over User,SW: === Step 1 → Step 2 Edit Cascade (P12: Edit Review) ===
    User->>PFC: Edits Step 1 fields (headline, manifesto, contentType...)
    User->>PFC: Clicks "Continue"
    PFC->>PLOS: triggerEditStep2(customContentType?)
    PLOS->>PLOS: shouldCascadeStep2() — checks delta vs step1Snapshot
    PLOS->>LPS: reviewForEdit(EditReviewContext)
    LPS-->>PLOS: EditReviewResponse (keep/update/remove per item + new suggestions)
    PLOS->>PLOS: buildStep2SuggestionsFromReview() — converts to SuggestionGroup[]
    PLOS->>PFC: pendingSuggestions.set(), suggestionWizardOpen.set(true)
    PFC->>SW: Renders SuggestionWizard with groups
    User->>SW: Reviews each suggestion (accept/skip)
    SW->>PFC: applied event with accepted suggestions
    PFC->>PLOS: applyAcceptedSuggestions(groups)
    PLOS->>PLOS: Merges accepted changes into form (respects origin)

    Note over User,SW: === Step 2 → Step 3 Edit Cascade (P13: Vocabulary Review) ===
    User->>PFC: Clicks "Continue" from Step 2
    PFC->>PLOS: triggerVocabularyReview(customContentType?)
    PLOS->>LPS: reviewVocabulary(VocabularyReviewContext)
    LPS-->>PLOS: VocabularyReviewResponse (keep/update/remove per vocab item)
    PLOS->>PLOS: buildVocabularyReviewSuggestions() — converts to SuggestionGroup[]
    PLOS->>PFC: pendingSuggestions.set(), suggestionWizardOpen.set(true)
    PFC->>SW: Renders SuggestionWizard
    User->>SW: Reviews each vocabulary suggestion
    SW->>PFC: applied event
    PFC->>PLOS: applyAcceptedSuggestions(groups)
```

### c) Enrichment — Background Auto-Fill

```mermaid
sequenceDiagram
    participant User
    participant Step as StepComponent
    participant EOS as EnrichmentOrchestrator
    participant LPS as LlmPlaybookService
    participant State as PlaybookFormStateService

    User->>Step: Adds trait name "Bold" (empty description/examples)
    Step->>EOS: enrich('trait', 'Bold')
    EOS->>EOS: Tracks in enrichingTraitNames signal
    EOS->>State: buildEnrichmentContext()
    EOS->>LPS: enrichCustomTrait('Bold', context)
    LPS-->>EOS: TraitEnrichment { description, intensity, examplePhrases }
    EOS->>State: form.update() — fills description, intensity, examplePhrases
    EOS->>EOS: Removes from enrichingTraitNames
    Note over EOS: Same pattern for guideline, wordTheme,<br/>forbidden, example, pronoun enrichment
```

### Prompt Lookup Table

| # | Prompt ID | Module | Input | Output |
|---|-----------|--------|-------|--------|
| P1 | `PROMPT_IDENTITY_TO_VOICE` | voice-dna.prompts | IdentityContext (name, manifesto, contentType, audience, surface, language) | Step2Suggestions (voiceStatement, voiceCharacteristics, suggestedTraits, guidelines) |
| P2 | `PROMPT_VOICE_TO_VOCABULARY` | voice-dna.prompts | VoiceContext (traits, guidelines, voiceStatement, contentType) | Step3Suggestions (wordsToUse, wordsToAvoid, keepInOriginal, keyPhrases, translationExamples) |
| P3 | `PROMPT_VOICE_DELTA_TO_VOCABULARY` | voice-dna.prompts | DeltaVocabularyContext (addedTraits, addedGuidelines, existingVocab) | Step3Suggestions (delta additions only) |
| P4 | `PROMPT_DOCUMENT_TO_PLAYBOOK` | document-approach.prompts | DocumentContext (documentText, contentType, language) | FullPlaybookResult (identity + step2 + step3) |
| P5 | `PROMPT_CONTENT_TYPE_TO_APPROACH` | document-approach.prompts | Content type string | ApproachRecommendation (recommended mode + reason) |
| P6 | `PROMPT_ENRICH_TRAIT` | enrichment.prompts | Trait name + EnrichmentContext | TraitEnrichment (description, intensity, examplePhrases) |
| P7 | `PROMPT_ENRICH_GUIDELINE` | enrichment.prompts | Guideline category + EnrichmentContext | GuidelineEnrichment (guideline text, priority) |
| P8 | `PROMPT_ENRICH_WORD_THEME` | enrichment.prompts | Category/term + EnrichmentContext | WordThemeEnrichment (terms[]) or ForbiddenReasonEnrichment (reason) |
| P9 | `PROMPT_ENRICH_PHRASE_THEME` | enrichment.prompts | Theme + EnrichmentContext | PhraseExampleEnrichment (source/translated/note pairs) |
| P10 | `PROMPT_ENRICH_PRONOUN_POLICY` | enrichment.prompts | Language + EnrichmentContext | PronounPolicyEnrichment (formality, genderApproach, notes) |
| P11 | `PROMPT_ANALYZE_CUSTOM_TYPE` | document-approach.prompts | Custom type description + brand context | CustomTypeAnalysis (entityLabel, voiceContext, dimensionExamples...) |
| P12 | `PROMPT_EDIT_REVIEW` | review.prompts | EditReviewContext (existing items with origin, previous identity) | EditReviewResponse (keep/update/remove per item + new suggestions) |
| P13 | `PROMPT_VOCABULARY_REVIEW` | review.prompts | VocabularyReviewContext (existing vocab with origin, voice profile) | VocabularyReviewResponse (keep/update/remove per vocab item + new suggestions) |

---

## 6. Wizard Step Flow

Shows the 7-step wizard navigation with validation gates and LLM triggers.

```mermaid
stateDiagram-v2
    [*] --> BrandIdentity

    BrandIdentity: Step 1: Brand Identity
    BrandIdentity: name, headline, manifesto
    BrandIdentity: contentType, surface, audience
    BrandIdentity: language, translationMode

    VoiceDNA: Step 2: Voice & Tone
    VoiceDNA: voiceStatement, voiceCharacteristics
    VoiceDNA: tonePillars, communicationRules

    Vocabulary: Step 3: Words & Terms
    Vocabulary: recommendedPhrases, forbiddenTerms
    Vocabulary: doNotTranslate, messaging, examples

    AddressGender: Step 4: Address & Gender
    AddressGender: pronounPolicies (per language)
    AddressGender: formality, genderApproach

    References: Step 5: References
    References: sourceDocs, targetDocs
    References: reference extraction

    Team: Step 6: Team
    Team: teamMembers, roles
    Team: workflowColumns, reviewStages

    Review: Step 7: Review
    Review: summary, changeNote
    Review: save button

    BrandIdentity --> VoiceDNA: Validation passes\n+ P1 (Identity→Voice) fires\n[Edit: P12 cascade if delta]
    VoiceDNA --> Vocabulary: P2 (Voice→Vocabulary) fires\n[Edit: P13 vocab review if delta]
    Vocabulary --> AddressGender: No LLM trigger
    AddressGender --> References: No LLM trigger
    References --> Team: No LLM trigger
    Team --> Review: No LLM trigger
    Review --> [*]: Save (create or update)

    note right of BrandIdentity
        Required: name, manifesto,
        surface, audience.
        Validation blocks "Continue"
        until all filled.
    end note

    note right of VoiceDNA
        P1 pre-fills empty fields.
        User can edit/add/remove.
        Snapshot captured on entry
        for delta detection.
    end note

    note right of Review
        Edit mode requires changeNote.
        Highwater mark allows
        revisiting completed steps.
    end note
```

### Navigation Rules

| Rule | Description |
|------|-------------|
| **Highwater Mark** | Users can only advance one step at a time but can freely revisit any completed step. `highestReachedStepIdx` tracks the furthest step reached. |
| **Validation Gate** | Step 1 requires `name`, `manifesto`, `surface`, and `audience`. Custom content type must have a name if selected. |
| **LLM Trigger 1→2** | Create mode: `triggerLlmStep2()` fires P1. Edit mode: `triggerEditStep2()` fires P12 if cascade fields changed. |
| **LLM Trigger 2→3** | Create mode: `triggerLlmStep3()` fires P2. Edit mode: `triggerVocabularyReview()` fires P13 if voice delta detected. |
| **Context Fingerprinting** | Fingerprints (JSON hash) prevent redundant LLM calls when navigating back and forth without changing data. |
| **Stale Response Protection** | Monotonic generation counters (`step2OrchGenId`, `step3OrchGenId`) discard results from superseded LLM calls. |
| **beforeunload** | Browser tab close/refresh triggers an unsaved-changes warning when dirty. |

---

## 7. Data Flow: Create-to-Save

Shows the full data flow from user input through form state to backend persistence.

```mermaid
sequenceDiagram
    participant User
    participant StepComp as StepComponent
    participant PFSS as PlaybookFormStateService
    participant PFVS as PlaybookFormValidationService
    participant PPS as PlaybookPersistenceService
    participant PBS as PlaybookService
    participant PVS as PlaybookVersionService
    participant WS as WorkspaceService
    participant API as ApiService
    participant Backend as Express Backend

    Note over User,Backend: === Create Mode ===
    User->>StepComp: Fills form fields across 7 steps
    StepComp->>PFSS: form.update(), teamMembers.set(), workflowColumns.set()

    User->>StepComp: Clicks "Create Playbook" on Step 7
    StepComp->>PPS: save()
    PPS->>PFVS: markStepTouched() + isStepValid()
    PFVS-->>PPS: true

    PPS->>PPS: Resolve custom content type
    PPS->>PPS: buildTeam() — current user as primary_owner
    PPS->>PPS: buildReviewConfig() — columns → stages
    PPS->>PPS: Build full Playbook with governance v1.0.0

    PPS->>PBS: savePlaybook(playbook, changeSummary)
    PBS->>API: POST /playbooks (full playbook JSON)
    API->>Backend: HTTP POST
    Backend-->>API: Playbook (with server-generated playbookKey)
    API-->>PBS: Playbook response

    PBS->>PBS: playbooksState.update(add new playbook)
    PBS->>PVS: createVersion(playbook, null, changeSummary)
    PBS->>WS: logActivity('playbook_created', metadata)
    PBS-->>PPS: Server-assigned playbookKey

    PPS->>PFSS: resetDirtyState()
    PPS->>PPS: router.navigate(['/playbooks'])

    Note over User,Backend: === Edit Mode ===
    User->>StepComp: Modifies fields, enters change note
    StepComp->>PPS: save()

    PPS->>PPS: buildTeamForEdit(existingPlaybook) — preserves primary owner
    PPS->>PBS: updatePlaybook(key, partial, changeSummary)
    PBS->>PVS: computePlaybookDiff() + classifyAndIncrement()
    PBS->>API: PUT /playbooks/:id (updated fields)
    API->>Backend: HTTP PUT
    Backend-->>API: Success
    PBS->>PBS: playbooksState.update(replace playbook)
    PBS->>PVS: createVersion(updated, previous, changeSummary)
```

### Version Classification

| Change Category | Version Bump | Example Fields |
|----------------|-------------|----------------|
| **Major** (X+1.0.0) | Brand identity | name, headline, manifesto, contentType, audience |
| **Minor** (X.Y+1.0) | Structural content | tone.pillars, rules, vocabulary, messaging, examples |
| **Patch** (X.Y.Z+1) | Cosmetic/metadata | bgTint, changeNote, team changes |

---

## 8. File Structure Reference

```
src/app/features/playbooks/
│
├── Core Models
│   ├── playbook.models.ts                    # All interfaces, types, constants re-exports
│   ├── playbook-data.constants.ts            # Static data: content types, languages, modes, patterns
│   ├── playbook-suggestion.models.ts         # SuggestionGroup, EditSuggestion, SuggestionAction
│   └── index.ts                              # Public API barrel export
│
├── Main Components
│   ├── playbooks.component.ts                # Library listing page (search, filters, cards, delete)
│   ├── playbooks.component.css               # Library page styles
│   ├── playbook-form.component.ts            # 7-step wizard host (component-scoped providers)
│   ├── playbook-form.component.css           # Wizard styles
│   ├── playbook-detail.component.ts          # Read-only playbook view
│   ├── playbook-team.component.ts            # Team management page
│   └── playbook-version-history.component.ts # Version audit trail page
│
├── Step Components
│   ├── steps/step-identity/
│   │   └── step-identity.component.ts        # Step 1: Brand Identity
│   ├── steps/step-voice-dna/
│   │   └── step-voice-dna.component.ts       # Step 2: Voice & Tone
│   ├── steps/step-vocabulary/
│   │   └── step-vocabulary.component.ts      # Step 3: Words & Terms
│   ├── steps/step-address-gender/
│   │   └── step-address-gender.component.ts  # Step 4: Address & Gender
│   ├── steps/step-references/
│   │   └── step-references.component.ts      # Step 5: References
│   ├── steps/step-team/
│   │   ├── step-team.component.ts            # Step 6: Team
│   │   └── workflow-builder/
│   │       └── workflow-builder.component.ts # Pipeline editor (columns, stages, parallel)
│   └── steps/step-review/
│       └── step-review.component.ts          # Step 7: Review & Save
│
├── Singleton Services
│   ├── playbook.service.ts                   # CRUD, team ops, permission checks (root)
│   ├── playbook-version.service.ts           # Semantic versioning, diff, restore (root)
│   ├── playbook-suggestion.service.ts        # Static fallback suggestions (root)
│   ├── playbook-autogen.service.ts           # Document upload for autogen (root)
│   └── content-type.service.ts               # Custom content type management (root)
│
├── Component-Scoped Services
│   ├── playbook-form-state.service.ts        # Central state container (40+ signals)
│   ├── playbook-form-validation.service.ts   # Step validation + dirty checking
│   ├── playbook-persistence.service.ts       # Load/save + team/review building
│   ├── playbook-llm-orchestration.service.ts # LLM draft lifecycle + edit cascade
│   ├── enrichment-orchestrator.service.ts    # Fire-and-forget LLM enrichment
│   ├── playbook-autogen-orchestrator.service.ts # Document autogen orchestration
│   └── reference-extraction.service.ts       # Upload + extract translation examples
│
├── LLM Services
│   ├── llm/llm-playbook.service.ts           # Prompt builder + API caller (13 prompts)
│   ├── llm/llm-proxy.service.ts              # HTTP proxy to backend LLM endpoint
│   ├── llm/llm-response.parser.ts            # JSON extraction + schema validation
│   ├── llm/llm-response.parser.spec.ts       # Unit tests for response parser
│   ├── llm/llm-config.service.ts             # API key + model configuration
│   ├── llm/llm.models.ts                     # LLM interfaces (Config, Request, Response, Enrichment)
│   └── llm/translation-insights.service.ts   # Stassy Analysis integration
│
├── LLM Prompts
│   ├── llm/llm-prompt.registry.ts            # Barrel re-export for all prompts
│   ├── llm/llm-prompt-context.ts             # Shared types, constants, few-shot helpers
│   └── llm/llm-prompts/
│       ├── voice-dna.prompts.ts              # P1 (Identity→Voice), P2 (Voice→Vocab), P3 (Delta)
│       ├── enrichment.prompts.ts             # P6–P10 (Trait, Guideline, WordTheme, Phrase, Pronoun)
│       ├── document-approach.prompts.ts      # P4 (Doc→Playbook), P5 (Approach), P11 (CustomType)
│       └── review.prompts.ts                 # P12 (Edit Review), P13 (Vocabulary Review)
│
├── Modal Components
│   ├── suggestion-wizard/
│   │   └── suggestion-wizard.component.ts    # Edit-cascade review wizard
│   ├── import-modal/
│   │   └── import-modal.component.ts         # Playbook JSON import
│   └── llm/llm-settings.component.ts        # LLM settings panel
│
└── Guards
    ├── playbook-edit.guard.ts                # Route guard: edit permission + SSR check
    └── playbook-form-can-deactivate.guard.ts # Route guard: unsaved changes warning
```

---

## Appendix: Quick Reference

### PlaybookService Methods

| Method | Purpose | Persistence | Logs Activity |
|--------|---------|-------------|---------------|
| `loadPlaybooks()` | Load all playbooks from backend | Read | No |
| `getPlaybook(id)` | Look up playbook by key | Local | No |
| `savePlaybook(playbook, changeSummary)` | Create new playbook | POST /playbooks | Yes |
| `updatePlaybook(id, partial, changeSummary)` | Update existing playbook | PUT /playbooks/:id | No |
| `deletePlaybook(playbookKey)` | Delete playbook | DELETE /playbooks/:id | No |
| `addTeamMember(key, id, name, initials, role)` | Add team member (optimistic) | POST /playbooks/:id/team | No |
| `removeTeamMember(key, id)` | Remove team member (optimistic) | DELETE /playbooks/:id/team/:id | No |
| `updateTeamMemberRole(key, id, role)` | Change member role (optimistic) | PUT /playbooks/:id/team/:id | No |
| `transferOwnership(key, newOwnerId)` | Atomic ownership transfer | PUT /playbooks/:id/transfer-ownership | No |
| `canEditPlaybook(key, memberId)` | Check edit permission | Local | No |
| `isPrimaryOwner(key, memberId)` | Check ownership | Local | No |
| `canManageTeam(key, userId)` | Check team management permission | Local | No |
| `canDeletePlaybook(key)` | Check delete permission | Local | No |

### PlaybookFormStateService Immutable Update Helpers

| Method | Updates |
|--------|---------|
| `updateVocabulary(updater)` | `form.vocabulary` sub-object |
| `updateTone(updater)` | `form.tone` sub-object |
| `updateContent(updater)` | `form.content` sub-object |
| `updateRules(updater)` | `form.rules` array |
| `buildEnrichmentContext()` | Builds `EnrichmentContext` snapshot from current form |

### Edit-Mode Meta-Rules (Architecture Contract)

| Rule | Description |
|------|-------------|
| **User Data Is Sacred** | `origin:'user'` items are NEVER replaced. `origin:'llm'` items CAN be replaced. Missing origin defaults to `'user'`. |
| **Edit Impact Is Proportional** | Cascade fields: headline, manifesto, contentType, audience, surface, language. No-cascade: name, translationMode. |
| **Origin Tracking Is The Gatekeeper** | LLM items tagged `origin:'llm'`. User items tagged `origin:'user'`. Suggestion Wizard enforces the boundary. |
| **No Blind Cascade** | User items survive every cascade. Max one step at a time. Step 1→2 cascade feeds Step 2→3 delta via snapshot comparison. |

### PlaybookRole Permissions

| Role | Edit Content | Manage Team | Delete | Transfer Ownership |
|------|-------------|-------------|--------|-------------------|
| `primary_owner` | Yes | Yes | Yes | Yes |
| `co_owner` | Yes | Yes | No | No |
| `user` | No | No | No | No |
| `reviewer` | No | No | No | No |

---

*Last updated: March 2026*
