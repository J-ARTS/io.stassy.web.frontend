import {
    canManageMembers,
    canManageSettings,
    getActivityIcon,
    getActivityDescription,
    getLanguageName,
    formatLanguagePair,
    WorkspaceActivity,
    ActivityType,
    MemberRole,
    PLAN_LIMITS,
    PLAN_DISPLAY_NAMES,
    ROLE_DISPLAY_NAMES,
    ROLE_DESCRIPTIONS,
    ROLE_HIERARCHY,
    AVAILABLE_LANGUAGES
} from './workspace.models';

describe('workspace.models', () => {

    // ================================================================
    // canManageMembers
    // ================================================================

    describe('canManageMembers', () => {
        it('should return true for owner', () => {
            expect(canManageMembers('owner')).toBe(true);
        });

        it('should return true for admin', () => {
            expect(canManageMembers('admin')).toBe(true);
        });

        it('should return false for member', () => {
            expect(canManageMembers('member')).toBe(false);
        });
    });

    // ================================================================
    // canManageSettings
    // ================================================================

    describe('canManageSettings', () => {
        it('should return true for owner', () => {
            expect(canManageSettings('owner')).toBe(true);
        });

        it('should return true for admin', () => {
            expect(canManageSettings('admin')).toBe(true);
        });

        it('should return false for member', () => {
            expect(canManageSettings('member')).toBe(false);
        });
    });

    // ================================================================
    // getActivityIcon
    // ================================================================

    describe('getActivityIcon', () => {
        const allActivityTypes: ActivityType[] = [
            'translation_completed',
            'translation_approved',
            'translation_rejected',
            'memory_created',
            'memory_learned',
            'memory_updated',
            'playbook_created',
            'playbook_version_created',
            'import_batch_completed',
            'member_invited',
            'member_joined',
            'member_removed',
            'member_role_changed',
            'member_reviewer_changed',
        ];

        it('should return SVG string for all activity types', () => {
            for (const type of allActivityTypes) {
                const icon = getActivityIcon(type);
                expect(icon).toContain('<svg');
                expect(icon).toContain('</svg>');
            }
        });

        it('should return a default SVG for unknown type', () => {
            const icon = getActivityIcon('unknown_type' as ActivityType);
            expect(icon).toContain('<svg');
            expect(icon).toContain('</svg>');
            expect(icon).toContain('<circle');
        });

        it('should return translation icon for translation_completed', () => {
            const icon = getActivityIcon('translation_completed');
            expect(icon).toContain('viewBox');
            expect(icon).toContain('stroke');
        });

        it('should return same icon for memory_created and memory_learned', () => {
            const createdIcon = getActivityIcon('memory_created');
            const learnedIcon = getActivityIcon('memory_learned');
            expect(createdIcon).toBe(learnedIcon);
        });

        it('should return same icon for all member activity types', () => {
            const memberTypes: ActivityType[] = [
                'member_invited',
                'member_joined',
                'member_removed',
                'member_role_changed',
                'member_reviewer_changed',
            ];
            const icons = memberTypes.map(t => getActivityIcon(t));
            const firstIcon = icons[0];
            for (const icon of icons) {
                expect(icon).toBe(firstIcon);
            }
        });
    });

    // ================================================================
    // getLanguageName
    // ================================================================

    describe('getLanguageName', () => {
        it('should return full name for known codes', () => {
            expect(getLanguageName('EN')).toBe('English');
            expect(getLanguageName('DE')).toBe('German');
            expect(getLanguageName('FR')).toBe('French');
            expect(getLanguageName('ES')).toBe('Spanish');
            expect(getLanguageName('IT')).toBe('Italian');
            expect(getLanguageName('PT')).toBe('Portuguese');
            expect(getLanguageName('NL')).toBe('Dutch');
            expect(getLanguageName('PL')).toBe('Polish');
            expect(getLanguageName('RU')).toBe('Russian');
            expect(getLanguageName('JA')).toBe('Japanese');
            expect(getLanguageName('ZH')).toBe('Chinese');
        });

        it('should return code for unknown languages', () => {
            expect(getLanguageName('XX')).toBe('XX');
            expect(getLanguageName('UNKNOWN')).toBe('UNKNOWN');
        });
    });

    // ================================================================
    // formatLanguagePair
    // ================================================================

    describe('formatLanguagePair', () => {
        it('should format pair with arrow', () => {
            expect(formatLanguagePair({ source: 'EN', target: 'DE' })).toBe('EN \u2192 DE');
        });

        it('should work with any language codes', () => {
            expect(formatLanguagePair({ source: 'FR', target: 'ES' })).toBe('FR \u2192 ES');
        });
    });

    // ================================================================
    // getActivityDescription
    // ================================================================

    describe('getActivityDescription', () => {
        function makeActivity(overrides: Partial<WorkspaceActivity>): WorkspaceActivity {
            return {
                id: 'act-test',
                workspaceId: 'ws-1',
                type: 'translation_completed',
                actorUserId: 'u1',
                actorName: 'Test User',
                actorInitials: 'TU',
                metadata: {
                    type: 'translation_completed',
                    sourceText: 'Hello World',
                    languagePair: { source: 'EN', target: 'DE' },
                    wordCount: 10,
                },
                createdAt: new Date().toISOString(),
                ...overrides,
            };
        }

        it('should describe translation_completed', () => {
            const activity = makeActivity({
                type: 'translation_completed',
                metadata: {
                    type: 'translation_completed',
                    sourceText: 'Hello World',
                    languagePair: { source: 'EN', target: 'DE' },
                    wordCount: 10,
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('translated');
            expect(desc).toContain('EN \u2192 DE');
            expect(desc).toContain('Hello World');
        });

        it('should describe translation_approved', () => {
            const activity = makeActivity({
                type: 'translation_approved',
                metadata: {
                    type: 'translation_approved',
                    translationId: 'tr-1',
                    sourceText: 'Test text',
                    languagePair: { source: 'EN', target: 'FR' },
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('approved');
            expect(desc).toContain('EN \u2192 FR');
        });

        it('should describe translation_rejected', () => {
            const activity = makeActivity({
                type: 'translation_rejected',
                metadata: {
                    type: 'translation_rejected',
                    translationId: 'tr-2',
                    sourceText: 'Bad text',
                    languagePair: { source: 'DE', target: 'EN' },
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('rejected');
            expect(desc).toContain('DE \u2192 EN');
        });

        it('should describe memory_created', () => {
            const activity = makeActivity({
                type: 'memory_created',
                metadata: {
                    type: 'memory_created',
                    sourceText: 'hello',
                    targetText: 'hallo',
                    languagePair: { source: 'EN', target: 'DE' },
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('added memory');
            expect(desc).toContain('hello');
            expect(desc).toContain('hallo');
        });

        it('should describe memory_learned', () => {
            const activity = makeActivity({
                type: 'memory_learned',
                metadata: {
                    type: 'memory_learned',
                    sourceText: 'correction',
                    targetText: 'Korrektur',
                    languagePair: { source: 'EN', target: 'DE' },
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('learned memory');
            expect(desc).toContain('correction');
        });

        it('should describe memory_updated', () => {
            const activity = makeActivity({
                type: 'memory_updated',
                metadata: {
                    type: 'memory_updated',
                    memoryId: 'mem-1',
                    sourceText: 'updated text',
                    changeType: 'edit',
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('updated memory');
            expect(desc).toContain('updated text');
        });

        it('should describe playbook_created', () => {
            const activity = makeActivity({
                type: 'playbook_created',
                metadata: {
                    type: 'playbook_created',
                    playbookName: 'Marketing',
                    playbookKey: 'marketing',
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('created playbook');
            expect(desc).toContain('Marketing');
        });

        it('should describe playbook_version_created', () => {
            const activity = makeActivity({
                type: 'playbook_version_created',
                metadata: {
                    type: 'playbook_version_created',
                    playbookName: 'Marketing',
                    playbookKey: 'marketing',
                    version: '1.2',
                    changeSummary: 'Updated tone',
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('version 1.2');
            expect(desc).toContain('Marketing');
        });

        it('should describe import_batch_completed', () => {
            const activity = makeActivity({
                type: 'import_batch_completed',
                metadata: {
                    type: 'import_batch_completed',
                    fileName: 'data.csv',
                    importedCount: 50,
                    updatedCount: 10,
                    skippedCount: 5,
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('imported');
            expect(desc).toContain('50');
            expect(desc).toContain('data.csv');
        });

        it('should describe member_invited', () => {
            const activity = makeActivity({
                type: 'member_invited',
                metadata: {
                    type: 'member_invited',
                    memberName: 'John Doe',
                    memberEmail: 'john@test.com',
                    role: 'member',
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('invited');
            expect(desc).toContain('John Doe');
            expect(desc).toContain('Member');
        });

        it('should describe member_joined', () => {
            const activity = makeActivity({
                type: 'member_joined',
                metadata: {
                    type: 'member_joined',
                    memberName: 'Jane Smith',
                    memberEmail: 'jane@test.com',
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('Jane Smith');
            expect(desc).toContain('joined');
        });

        it('should describe member_removed', () => {
            const activity = makeActivity({
                type: 'member_removed',
                metadata: {
                    type: 'member_removed',
                    memberName: 'Old User',
                    memberEmail: 'old@test.com',
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('removed');
            expect(desc).toContain('Old User');
        });

        it('should describe member_role_changed', () => {
            const activity = makeActivity({
                type: 'member_role_changed',
                metadata: {
                    type: 'member_role_changed',
                    memberName: 'Bob',
                    memberEmail: 'bob@test.com',
                    role: 'admin',
                    previousRole: 'member',
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('changed');
            expect(desc).toContain('Bob');
            expect(desc).toContain('Admin');
        });

        it('should describe member_reviewer_changed (added)', () => {
            const activity = makeActivity({
                type: 'member_reviewer_changed',
                metadata: {
                    type: 'member_reviewer_changed',
                    memberName: 'Alice',
                    memberEmail: 'alice@test.com',
                    canReview: true,
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('marked');
            expect(desc).toContain('Alice');
            expect(desc).toContain('reviewer');
        });

        it('should describe member_reviewer_changed (removed)', () => {
            const activity = makeActivity({
                type: 'member_reviewer_changed',
                metadata: {
                    type: 'member_reviewer_changed',
                    memberName: 'Alice',
                    memberEmail: 'alice@test.com',
                    canReview: false,
                },
            });
            const desc = getActivityDescription(activity);
            expect(desc).toContain('removed reviewer status');
            expect(desc).toContain('Alice');
        });

        it('should truncate long source text', () => {
            const longText = 'A'.repeat(100);
            const activity = makeActivity({
                type: 'translation_completed',
                metadata: {
                    type: 'translation_completed',
                    sourceText: longText,
                    languagePair: { source: 'EN', target: 'DE' },
                    wordCount: 100,
                },
            });
            const desc = getActivityDescription(activity);
            // The text should be truncated (30 chars max in translation_completed)
            expect(desc.length).toBeLessThan(longText.length + 50);
            expect(desc).toContain('\u2026'); // ellipsis character
        });
    });

    // ================================================================
    // Constants
    // ================================================================

    describe('PLAN_LIMITS', () => {
        it('should define free plan limits', () => {
            expect(PLAN_LIMITS['free'].words).toBe(10000);
            expect(PLAN_LIMITS['free'].members).toBe(2);
            expect(PLAN_LIMITS['free'].playbooks).toBe(1);
        });

        it('should define pro plan limits', () => {
            expect(PLAN_LIMITS['pro'].words).toBe(100000);
            expect(PLAN_LIMITS['pro'].members).toBe(10);
            expect(PLAN_LIMITS['pro'].playbooks).toBe(10);
        });

        it('should define enterprise plan as unlimited (-1)', () => {
            expect(PLAN_LIMITS['enterprise'].words).toBe(-1);
            expect(PLAN_LIMITS['enterprise'].members).toBe(-1);
            expect(PLAN_LIMITS['enterprise'].playbooks).toBe(-1);
        });
    });

    describe('ROLE_HIERARCHY', () => {
        it('should have owner first (highest permission)', () => {
            expect(ROLE_HIERARCHY[0]).toBe('owner');
        });

        it('should have admin second', () => {
            expect(ROLE_HIERARCHY[1]).toBe('admin');
        });

        it('should have member last', () => {
            expect(ROLE_HIERARCHY[2]).toBe('member');
        });
    });

    describe('AVAILABLE_LANGUAGES', () => {
        it('should contain at least EN, DE, FR', () => {
            const codes = AVAILABLE_LANGUAGES.map(l => l.code);
            expect(codes).toContain('EN');
            expect(codes).toContain('DE');
            expect(codes).toContain('FR');
        });
    });
});
