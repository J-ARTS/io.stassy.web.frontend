# Playbook Service - Sequence Diagrams

This document contains sequence diagrams for key operations in the Playbook Service. All diagrams are in Mermaid format.

## Table of Contents

1. [Create Playbook Flow](#1-create-playbook-flow)
2. [Update Playbook Flow](#2-update-playbook-flow)
3. [Team Management Flow](#3-team-management-flow)
4. [Auto-Generate from Document Flow](#4-auto-generate-from-document-flow)
5. [Technique Generation Flow](#5-technique-generation-flow)
6. [Translation Prompt Compilation Flow](#6-translation-prompt-compilation-flow)
7. [Version Management Flow](#7-version-management-flow)

---

## 1. Create Playbook Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant Gateway as Istio Gateway
    participant PB as Playbook Service
    participant Zod as Zod Validator
    participant CV as ContentProfile Validator
    participant Repo as PlaybookRepository
    participant DB as SQLite (WAL)
    participant AutoGen as DecisionAutoGenService
    participant TGen as TechniqueGenerator
    participant LLM as Mistral LLM

    Client->>Gateway: POST /v1/workspaces/{wsId}/playbooks
    Gateway->>PB: Forward request (JWT validated)

    PB->>PB: Rate limit check (playbookRateLimiter)

    PB->>Zod: CreatePlaybookSchema.safeParse(body)
    Zod-->>PB: Validated data (or 400 error)

    PB->>CV: validateContentProfile(type, surface, audience)
    CV-->>PB: [] (valid) or error array

    PB->>PB: Generate playbookKey = "playbook-{uuid}"
    PB->>PB: Force team.primaryOwnerId = req.user.userId
    PB->>PB: Build Playbook object with governance v1.0.0

    alt reviewConfig.columns provided
        PB->>Zod: validateWorkflowStages(columns, teamMembers)
        Zod-->>PB: Stage validation errors (or empty)
    end

    PB->>Repo: createPlaybook(playbook, userId)

    Note over Repo,DB: Transaction BEGIN

    Repo->>DB: INSERT playbooks (playbook_key, name, data, ...)
    Repo->>DB: INSERT playbook_versions (version_id, version "1.0.0", content_json)
    Repo->>Repo: compileTranslationPrompt(playbook)
    Repo->>DB: INSERT translation_prompts (playbook_key, version, system_prompt, blocks_json)
    Repo->>DB: INSERT pronoun_policy_blocks (per language)

    Note over Repo,DB: Transaction COMMIT

    Repo-->>PB: playbook

    PB->>AutoGen: syncForPlaybook(wsId, playbook, userId)
    AutoGen->>DB: Get existing AUTO decisions
    AutoGen->>DB: Bulk create/delete decisions (doNotTranslate x targetLangs)
    AutoGen-->>PB: { created, deleted }

    PB->>TGen: generateTechniqueBlock(playbook)
    TGen->>TGen: Build 4-axis context + reference block
    TGen->>LLM: POST /chat/completions (technique meta-prompt)
    LLM-->>TGen: Technique guidance text
    TGen->>TGen: Extract content-fit criteria
    TGen-->>PB: TechniqueGenerationResult

    PB->>Repo: saveTechniqueAndUpdatePrompt(technique, promptUpdate)

    Note over Repo,DB: Transaction: INSERT technique + UPDATE prompt

    PB-->>Client: 201 Created { data: playbook }
```

### Key Points

- **Server-generated key**: `playbookKey` is always `playbook-{uuid}` — client values are ignored
- **Forced ownership**: `primaryOwnerId` is forced to the creating user's ID
- **Atomic transaction**: Playbook + version snapshot + compiled prompt are created together
- **Auto-decisions**: `doNotTranslate` terms are synced to the decisions table
- **Technique generation**: Async LLM call generates content-type technique block, then atomically saved with prompt update

---

## 2. Update Playbook Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant Gateway as Istio Gateway
    participant PB as Playbook Service
    participant Zod as Zod Validator
    participant CV as ContentProfile Validator
    participant Repo as PlaybookRepository
    participant DB as SQLite (WAL)
    participant AutoGen as DecisionAutoGenService
    participant TGen as TechniqueGenerator
    participant LLM as Mistral LLM

    Client->>Gateway: PUT /v1/workspaces/{wsId}/playbooks/{id}
    Gateway->>PB: Forward request (JWT validated)

    PB->>PB: Rate limit check
    PB->>Repo: getPlaybook(id)
    Repo-->>PB: existing playbook (or 404)

    PB->>PB: Check: not isSystemDefault (403)
    PB->>PB: Check: not governance.locked (403)
    PB->>PB: requireEditRole(existing, userId)

    PB->>Zod: UpdatePlaybookSchema.safeParse(body)
    Zod-->>PB: Validated data (or 400 error)

    alt content changed
        PB->>CV: validateContentProfile(type, surface, audience)
        CV-->>PB: [] or errors
    end

    alt reviewConfig.requiredApprovals provided
        PB->>PB: Check requiredApprovals <= reviewer count
    end

    alt reviewConfig.columns provided
        PB->>Zod: validateWorkflowStages(columns, teamMembers)
    end

    PB->>PB: Compute newVersion (frontend semver or minor bump)
    PB->>PB: Merge validated fields into existing playbook
    Note over PB: Preserve: playbookKey, isSystemDefault, team,<br/>governance.createdByUserId, governance.createdAt

    PB->>Repo: updatePlaybook(id, updated, userId)

    Note over Repo,DB: Transaction BEGIN

    Repo->>DB: UPDATE playbooks SET data = @data, ...
    Repo->>DB: INSERT playbook_versions (new version, content_json)
    Repo->>Repo: compileTranslationPrompt(updatedPlaybook)
    Repo->>DB: INSERT OR REPLACE translation_prompts
    Repo->>DB: INSERT OR REPLACE pronoun_policy_blocks

    Note over Repo,DB: Transaction COMMIT

    PB->>AutoGen: syncForPlaybook(wsId, updated, userId)

    alt shouldRegenerateTechnique(existing, updated)
        Note over PB: 4 axes or reference hash changed
        PB->>TGen: generateTechniqueBlock(updated)
        TGen->>LLM: POST /chat/completions
        LLM-->>TGen: Technique guidance
        TGen-->>PB: TechniqueGenerationResult

        PB->>Repo: saveTechniqueAndUpdatePrompt(technique, promptUpdate)
    end

    PB-->>Client: 200 OK { data: updated }
```

### Key Points

- **Edit role check**: Only `primary_owner`, `co_owner`, and `user` roles can edit
- **Immutable fields**: `playbookKey`, `isSystemDefault`, `team`, `createdByUserId`, `createdAt` are preserved
- **Version bump**: Uses frontend-provided semver if available, otherwise auto-increments minor (1.0.0 -> 1.1.0)
- **Selective technique regen**: Only regenerates if content type, surface, audience, translation mode, or reference hash changed (`needsRegeneration()`)
- **Team preserved**: Team changes go through dedicated team endpoints, not the PUT handler

---

## 3. Team Management Flow

### 3a. Add Team Member

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant PB as Playbook Service
    participant Zod as Zod Validator
    participant Repo as PlaybookRepository
    participant DB as SQLite

    Client->>PB: POST /v1/workspaces/{wsId}/playbooks/{id}/team
    PB->>PB: Rate limit + requireAuth
    PB->>Repo: getPlaybook(id)
    Repo-->>PB: playbook (or 404)

    PB->>PB: Check: not isSystemDefault, not locked
    PB->>PB: requireTeamRole(playbook, userId)
    Note over PB: Caller must be primary_owner or co_owner

    PB->>Zod: AddTeamMemberSchema.safeParse(body)
    Zod-->>PB: { memberId, memberName, memberInitials, role, canReview }

    alt role is co_owner or primary_owner
        PB->>PB: Check caller is primary_owner (403)
    end

    PB->>PB: Check no duplicate memberId (409)

    PB->>PB: Build updatedTeam (immutable append)
    PB->>Repo: updatePlaybookData(id, updatedPlaybook)
    Note over Repo: No new version created
    Repo->>DB: UPDATE playbooks SET data = @data

    PB-->>Client: 200 OK { data: updatedTeam }
```

### 3b. Update Team Member Role

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant PB as Playbook Service
    participant Repo as PlaybookRepository
    participant DB as SQLite

    Client->>PB: PUT /v1/workspaces/{wsId}/playbooks/{id}/team/{memberId}
    PB->>Repo: getPlaybook(id)
    PB->>PB: requireTeamRole + find member

    PB->>PB: Validate: cannot change primary_owner role (403)

    alt new role is co_owner or primary_owner
        PB->>PB: Check caller is primary_owner (403)
    end

    PB->>PB: Immutable map update of member role
    PB->>Repo: updatePlaybookData(id, updatedPlaybook)
    PB-->>Client: 200 OK { data: updatedTeam }
```

### 3c. Remove Team Member

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant PB as Playbook Service
    participant Repo as PlaybookRepository
    participant DB as SQLite

    Client->>PB: DELETE /v1/workspaces/{wsId}/playbooks/{id}/team/{memberId}
    PB->>Repo: getPlaybook(id)
    PB->>PB: requireTeamRole + find member

    PB->>PB: Cannot remove primary_owner (403)

    PB->>PB: Immutable filter (remove member)
    PB->>Repo: updatePlaybookData(id, updatedPlaybook)
    PB-->>Client: 204 No Content
```

### 3d. Transfer Ownership

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant PB as Playbook Service
    participant Repo as PlaybookRepository
    participant DB as SQLite

    Client->>PB: PUT /v1/workspaces/{wsId}/playbooks/{id}/transfer-ownership
    Note over Client: { newOwnerId: "user-xyz" }

    PB->>Repo: getPlaybook(id)
    PB->>PB: Verify caller IS primary_owner (403)
    PB->>PB: Validate newOwnerId format (alphanumeric + hyphens)
    PB->>PB: Verify newOwnerId is existing team member (404)
    PB->>PB: Verify newOwnerId is not already primary_owner (400)

    PB->>PB: Atomic swap:<br/>old owner -> co_owner<br/>new owner -> primary_owner<br/>update primaryOwnerId

    PB->>Repo: updatePlaybookData(id, updatedPlaybook)
    PB-->>Client: 200 OK { data: updatedTeam }
```

### Key Points

- **Team changes do not create versions**: Uses `updatePlaybookData()` instead of `updatePlaybook()`
- **Role hierarchy**: Only `primary_owner` can assign `co_owner` or `primary_owner` roles
- **Immutable updates**: All team mutations use spread/map/filter instead of direct mutation
- **Ownership transfer**: Atomic swap prevents orphaned playbooks (old owner becomes `co_owner`)

---

## 4. Auto-Generate from Document Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant PB as Playbook Service
    participant Multer as Multer (File Upload)
    participant Extract as Document Extraction
    participant Prompt as Autogen Prompt Builder
    participant LLM as Mistral LLM

    Client->>PB: POST /v1/workspaces/{wsId}/playbooks/auto-generate
    Note over Client: Multipart form data with file

    PB->>PB: autogenRateLimiter.check(userId)
    Note over PB: 10 requests per 60s

    PB->>Multer: Validate upload
    Note over Multer: Allowed: .pdf, .docx, .pptx,<br/>.xlsx, .xls, .txt, .csv<br/>Max size: 25 MB, 1 file only

    alt Invalid file type
        Multer-->>Client: 400 "File type not supported"
    end

    PB->>Extract: extractText(buffer, filename)
    Note over Extract: OOXML parser / PDF parser / plain text
    Extract-->>PB: Raw text content

    alt Empty document
        PB-->>Client: 422 "Document appears empty"
    end

    PB->>PB: Truncate to 15,000 chars (if needed)

    PB->>Prompt: buildPlaybookAutogenSystemPrompt()
    PB->>Prompt: buildPlaybookAutogenUserMessage(documentText)

    PB->>LLM: POST /chat/completions
    Note over LLM: model: mistralDefaultModel<br/>temperature: 0.3<br/>max_tokens: 4096<br/>response_format: json_object

    alt Timeout
        LLM-->>PB: AbortError
        PB-->>Client: 504 "Document analysis timed out"
    else LLM Error
        LLM-->>PB: HTTP error
        PB-->>Client: 502 "LLM provider returned an error"
    else Success
        LLM-->>PB: JSON response
    end

    PB->>PB: JSON.parse(llmContent)
    PB->>PB: Validate structure: identity, voice, vocabulary, confidence

    alt Incomplete structure
        PB-->>Client: 502 "AI response was incomplete"
    end

    PB-->>Client: 200 OK { data: { identity, voice, vocabulary, confidence, documentChars, warnings } }
```

### Key Points

- **File validation**: Extension whitelist + 25 MB size limit enforced by Multer
- **Text extraction**: Supports OOXML (docx/pptx/xlsx), PDF, TXT, and CSV via backend pipeline
- **Truncation**: Document text is truncated to 15,000 characters to respect LLM context limits
- **Structured output**: LLM returns JSON with `identity`, `voice`, `vocabulary`, and `confidence` fields
- **Non-destructive**: Returns suggested values for the playbook form; does not create a playbook

---

## 5. Technique Generation Flow

```mermaid
sequenceDiagram
    autonumber
    participant Route as Playbook Route
    participant TGen as TechniqueGenerator
    participant TVal as TechniqueValidator
    participant Repo as PlaybookRepository
    participant DB as SQLite
    participant LLM as Mistral LLM

    Route->>TGen: generateTechniqueBlock(playbook)

    TGen->>TGen: Extract 4 axes:<br/>contentType, surface, audience, mode

    TGen->>TGen: buildReferenceBlock(playbook)
    Note over TGen: Translation Examples + Messaging pairs

    TGen->>TGen: summarizeTonePillars(playbook)
    TGen->>TGen: summarizeRules(playbook)
    TGen->>TGen: getFewShotExamplesForType(contentType)
    Note over TGen: Load from technique-few-shots.json

    TGen->>TGen: buildMetaPrompt(input)
    Note over TGen: System: expert translator prompt<br/>User: 4 axes + references + context + examples

    TGen->>LLM: POST /chat/completions
    Note over LLM: model: mistralDefaultModel<br/>temperature: 0.4<br/>max_tokens: 2048

    LLM-->>TGen: Technique guidance text (plain text, not JSON)

    TGen->>TGen: extractContentFitCriteria(output)
    Note over TGen: Parse "Content-Fit-Kriterien:" section

    TGen->>TGen: computeReferenceHash(playbook)
    TGen->>TGen: countReferences(playbook)

    TGen-->>Route: TechniqueGenerationResult

    Route->>TVal: validateTechniqueBlock(guidance, hasReferences)
    Note over TVal: Check: length (100-3000 chars),<br/>bullet points (>= 3),<br/>segment-specific instructions,<br/>content-fit criteria,<br/>no tone/voice leakage,<br/>no vocabulary leakage,<br/>reference extraction evidence

    alt Valid
        Route->>Repo: saveTechniqueAndUpdatePrompt(techniqueParams, promptUpdate)
        Note over Repo,DB: Transaction BEGIN
        Repo->>DB: INSERT OR REPLACE content_type_techniques
        Repo->>DB: UPDATE translation_prompts SET blocks_json, system_prompt
        Note over Repo: Inject technique after separator,<br/>idempotent (strips old technique first)
        Note over Repo,DB: Transaction COMMIT
    else Invalid
        Route->>Route: Log validation issues (non-fatal)
    end
```

### Key Points

- **4 axes**: Content type, surface, audience, and translation mode define the generation context
- **Reference analysis**: Translation examples and messaging pairs are fed to the LLM for pattern extraction
- **Business secret**: Technique blocks are invisible to users, stored in `content_type_techniques`
- **Validation**: Structural checks prevent tone/vocabulary leakage and ensure actionable content
- **Idempotent injection**: Old technique block is stripped before new one is injected into the prompt
- **Change detection**: `needsRegeneration()` compares 4 axes + reference hash between old and new playbook

---

## 6. Translation Prompt Compilation Flow

```mermaid
sequenceDiagram
    autonumber
    participant Repo as PlaybookRepository
    participant Compiler as TranslationPromptCompiler
    participant DB as SQLite

    Note over Repo: Called inside createPlaybook() or updatePlaybook() transaction

    Repo->>Compiler: compileTranslationPrompt(playbook)
    Note over Compiler: Pure function — deterministic, no LLM

    Compiler->>Compiler: buildIdentityBlock(playbook)
    Note over Compiler: Brand intro + headline + manifesto +<br/>voice statement + voice characteristics

    Compiler->>Compiler: buildCoreTraitsBlock(playbook)
    Note over Compiler: Core pillars (intensity, examples) +<br/>Style pillars (separate section)

    Compiler->>Compiler: buildApproachBlock(playbook)
    Note over Compiler: MODE_INSTRUCTIONS[mode] +<br/>preserveStructure flag

    Compiler->>Compiler: buildCommunicationRulesBlock(playbook)
    Note over Compiler: Filter out separate categories,<br/>sort by priority (must > should > nice-to-have)

    Compiler->>Compiler: buildWordsToUseBlock(playbook)
    Note over Compiler: recommendedPhrases by category

    Compiler->>Compiler: buildWordsToAvoidBlock(playbook)
    Note over Compiler: forbiddenTerms + "Words to Avoid" rules

    Compiler->>Compiler: buildTerminologyBlock(playbook)
    Note over Compiler: preferredTerminology + "Product Naming" rules

    Compiler->>Compiler: buildPerLanguagePronounBlocks(playbook)
    Note over Compiler: One block per target language<br/>(formality + genderApproach + notes)

    Compiler->>Compiler: buildBrandNameInstructions(playbook)
    Note over Compiler: doNotTranslate + alwaysPreserve +<br/>placeholderPatterns + naming rules

    Compiler->>Compiler: buildBrandSteps(playbook)
    Compiler->>Compiler: buildBrandNotes(playbook)
    Compiler->>Compiler: buildExamplesBlock(playbook)
    Compiler->>Compiler: buildBrandExampleBlock(playbook)
    Note over Compiler: Key phrases with source -> target

    Compiler->>Compiler: Assemble systemPrompt (legacy combined)
    Compiler->>Compiler: Build metadata (name, contentType, mode, counts)

    Compiler-->>Repo: CompiledTranslationPrompt

    Note over Repo: Inside transaction:

    Repo->>DB: INSERT translation_prompts<br/>(playbookKey, version, systemPrompt, blocksJson, metadataJson)

    Repo->>DB: INSERT pronoun_policy_blocks<br/>(per language: blockText, formality, genderApproach, notes)

    Note over Repo: contentTypeGuidance and contentFitCriteria<br/>are '' here — set later by TechniqueGenerator
```

### Key Points

- **Pure function**: `compileTranslationPrompt()` is deterministic with no side effects or LLM calls
- **Injection blocks**: Separate blocks (`{instructions}`, `{brand-name-instructions}`, etc.) plug into the refinement template
- **Per-language pronouns**: Stored in dedicated `pronoun_policy_blocks` table, not in `blocks_json`
- **Legacy compatibility**: Combined `systemPrompt` field maintained for backward compatibility
- **Two-phase prompt**: Technique block (`contentTypeGuidance`) is empty at compile time, injected later after async LLM generation

---

## 7. Version Management Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant PB as Playbook Service
    participant Repo as PlaybookRepository
    participant DB as SQLite

    Note over Client,DB: === On Create (POST) ===

    Client->>PB: POST /v1/workspaces/{wsId}/playbooks
    PB->>PB: Set version = "1.0.0"
    PB->>PB: Set versionId = "{playbookKey}-1.0.0"

    PB->>Repo: createPlaybook(playbook, userId)
    Repo->>DB: INSERT playbook_versions<br/>(versionId, version "1.0.0", contentJson = full snapshot,<br/>diffJson = "{}", changeNote = "Initial version")

    Note over Client,DB: === On Update (PUT) ===

    Client->>PB: PUT /v1/workspaces/{wsId}/playbooks/{id}
    Note over Client: Optionally includes governance.version<br/>(frontend-computed semver)

    PB->>Repo: getPlaybook(id)
    Repo-->>PB: existing (version "1.0.0")

    alt Frontend provided version
        PB->>PB: Use frontend version (e.g., "2.0.0")
    else No version provided
        PB->>PB: incrementVersion("1.0.0") -> "1.1.0"
    end

    PB->>Repo: updatePlaybook(id, updated, userId)
    Repo->>DB: INSERT playbook_versions<br/>(versionId, version "1.1.0", contentJson = full snapshot,<br/>diffJson = "{}", changeNote = changeSummary or "Updated")

    Note over Client,DB: === Get Versions ===

    Client->>PB: GET /v1/workspaces/{wsId}/playbooks/{id}/versions
    PB->>PB: Verify read access
    PB->>Repo: getVersions(id)
    Repo->>DB: SELECT * FROM playbook_versions<br/>WHERE playbook_key = ?<br/>ORDER BY created_at DESC
    DB-->>Repo: version records
    Repo-->>PB: VersionRecord[]
    PB-->>Client: 200 OK { data: versions }

    Note over Client,DB: === On Copy (POST /:id/copy) ===

    Client->>PB: POST /v1/workspaces/{wsId}/playbooks/{id}/copy
    PB->>PB: Deep clone existing playbook
    PB->>PB: New key, version "1.0.0", status "Draft"
    PB->>PB: Creator becomes primary_owner
    PB->>Repo: createPlaybook(copy, userId)
```

### Key Points

- **Full snapshot**: Every version stores the complete playbook JSON in `content_json`
- **Version format**: Semantic versioning `{major}.{minor}.{patch}`, auto-incremented as minor bumps
- **Frontend override**: Frontend can provide a computed version (e.g., major bump for breaking changes)
- **Append-only**: Version records are never updated or deleted (except via CASCADE on playbook delete)
- **Copy creates new lineage**: Copied playbooks start at version 1.0.0 with status `Draft`

---

## Error Handling Flow

```mermaid
sequenceDiagram
    autonumber
    participant Client as Angular Frontend
    participant PB as Playbook Service
    participant Repo as PlaybookRepository

    Client->>PB: PUT /v1/workspaces/{wsId}/playbooks/{id}

    alt Playbook not found
        PB->>Repo: getPlaybook(id)
        Repo-->>PB: null
        PB-->>Client: 404 { message: "Playbook not found" }
    else System default
        PB-->>Client: 403 { message: "Cannot modify system default playbooks" }
    else Locked
        PB-->>Client: 403 { message: "Playbook is locked" }
    else No edit role
        PB-->>Client: 403 { message: "You do not have edit access" }
    else Zod validation failure
        PB-->>Client: 400 { message: "field: error description" }
    else requiredApprovals exceeds reviewers
        PB-->>Client: 400 { message: "requiredApprovals (3) exceeds reviewer count (2)" }
    else Rate limited
        PB-->>Client: 429 { message: "Too many requests" }
    end
```

---

## Service Communication Matrix

| Source | Target | Protocol | Purpose |
|--------|--------|----------|---------|
| Frontend | Playbook Service | HTTP/REST | All playbook CRUD, team, auto-generate |
| Playbook Service | Mistral LLM | HTTP/REST | Technique generation, auto-generate from document |
| Playbook Service | SQLite | better-sqlite3 (sync) | Playbook, version, prompt, technique, pronoun storage |
| Playbook Service | DecisionAutoGenService | In-process | Sync doNotTranslate terms to decisions table |
| Playbook Service | TechniqueGenerator | In-process | Generate content-type technique blocks |
| Playbook Service | TranslationPromptCompiler | In-process | Compile playbook into injection blocks |
| Playbook Service | TechniqueValidator | In-process | Validate generated technique quality |
