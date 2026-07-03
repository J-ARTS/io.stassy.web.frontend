// ============================================================================
// N6: Barrel exports for the Playbook feature module
// ============================================================================
// Public API surface — consumers outside the feature should import from here.
// Component-scoped services (FormState, Persistence, Validation, Suggestions,
// Enrichment, LLM orchestration, Autogen) are intentional implementation
// details of PlaybookFormComponent and are NOT exported.

// Models — Types & Interfaces (must use `export type` with isolatedModules)
export type {
    Playbook,
    PlaybookTeam,
    PlaybookTeamMember,
    PlaybookRole,
    PlaybookEditRole,
    ReviewConfiguration,
    GovernanceConfiguration,
    PlaybookContent,
    TranslationIntent,
    ToneConfiguration,
    VoiceCharacteristic,
    TonePillar,
    CommunicationRule,
    MessagingCategory,
    TranslationExample,
    VocabularyConfiguration,
    ReferenceConfiguration,
    PlaybookFormStep,
} from './playbook.models';

// Models — Runtime constants
export {
    PLAYBOOK_ROLE_DISPLAY,
    PLAYBOOK_ROLE_DESCRIPTIONS,
} from './playbook.models';

// Services (singleton, providedIn: 'root')
export { PlaybookService } from './playbook.service';
export { PlaybookVersionService } from './playbook-version.service';

// Components (public, referenced in routing)
export { PlaybooksComponent } from './playbooks.component';
export { PlaybookDetailComponent } from './playbook-detail.component';
export { PlaybookFormComponent } from './playbook-form.component';
export { PlaybookTeamComponent } from './playbook-team.component';
export { PlaybookVersionHistoryComponent } from './playbook-version-history.component';

// Guards
export { playbookEditGuard } from './playbook-edit.guard';
export { playbookFormCanDeactivateGuard } from './playbook-form-can-deactivate.guard';
