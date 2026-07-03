import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { WorkspaceService } from './workspace.service';
import { AuthService } from '../auth/auth.service';

describe('WorkspaceService', () => {
    let service: WorkspaceService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                WorkspaceService,
                AuthService,
                provideHttpClient(),
                provideHttpClientTesting(),
            ],
        });
        service = TestBed.inject(WorkspaceService);
    });

    // ================================================================
    // Initial state
    // ================================================================

    describe('initial state', () => {
        it('should have a workspace', () => {
            expect(service.workspace()).toBeTruthy();
            expect(service.workspace().name).toBe('VOLTEX Sports');
        });

        it('should have a workspace with expected properties', () => {
            const ws = service.workspace();
            expect(ws.id).toBe('ws-1');
            expect(ws.slug).toBe('voltex-sports');
            expect(ws.plan).toBe('pro');
            expect(ws.wordLimit).toBe(100000);
        });

        it('should have members', () => {
            expect(service.members().length).toBeGreaterThan(0);
        });

        it('should have activities', () => {
            expect(service.activities().length).toBeGreaterThan(0);
        });

        it('should have no error initially', () => {
            expect(service.error()).toBeNull();
        });

        it('should not be loading initially', () => {
            expect(service.isLoading()).toBe(false);
        });
    });

    // ================================================================
    // Computed signals
    // ================================================================

    describe('computed signals', () => {
        it('should compute activeMembers', () => {
            const active = service.activeMembers();
            expect(active.length).toBeGreaterThan(0);
            expect(active.every(m => m.status === 'active')).toBe(true);
        });

        it('should compute pendingInvitations', () => {
            const pending = service.pendingInvitations();
            expect(pending.every(m => m.status === 'pending')).toBe(true);
        });

        it('should compute reviewers', () => {
            const reviewers = service.reviewers();
            expect(reviewers.length).toBeGreaterThan(0);
            expect(reviewers.every(m => m.canReview && m.status === 'active')).toBe(true);
        });

        it('should compute totalMemberCount as count of active members', () => {
            expect(service.totalMemberCount()).toBe(service.activeMembers().length);
        });

        it('should compute totalReviewerCount', () => {
            expect(service.totalReviewerCount()).toBe(service.reviewers().length);
        });

        it('should compute recentActivities sorted by date (newest first)', () => {
            const recent = service.recentActivities();
            expect(recent.length).toBeGreaterThan(0);
            for (let i = 1; i < recent.length; i++) {
                expect(new Date(recent[i - 1].createdAt).getTime())
                    .toBeGreaterThanOrEqual(new Date(recent[i].createdAt).getTime());
            }
        });

        it('should limit recentActivities to 10', () => {
            const recent = service.recentActivities();
            expect(recent.length).toBeLessThanOrEqual(10);
        });

        it('should compute usageStats', () => {
            const stats = service.usageStats();
            expect(stats.wordsUsed).toBe(service.workspace().wordsUsedThisMonth);
            expect(stats.wordLimit).toBe(100000); // pro plan
            expect(stats.wordsPercentage).toBeGreaterThanOrEqual(0);
            expect(stats.isUnlimited).toBe(false);
        });
    });

    // ================================================================
    // inviteMember
    // ================================================================

    describe('inviteMember', () => {
        it('should add a pending member', () => {
            const before = service.members().length;
            const result = service.inviteMember({ email: 'new@test.com', role: 'member' });

            expect(result).not.toBeNull();
            expect(service.members().length).toBe(before + 1);

            const newMember = service.members().find(m => m.email === 'new@test.com');
            expect(newMember).toBeTruthy();
            expect(newMember!.status).toBe('pending');
            expect(newMember!.role).toBe('member');
        });

        it('should return a ServiceResult with data on success', () => {
            const result = service.inviteMember({ email: 'new2@test.com', role: 'admin' });
            expect(result).toBeTruthy();
            expect(result.success).toBe(true);
            if (result.success) {
                expect(typeof result.data).toBe('string');
            }
        });

        it('should reject invalid email', () => {
            const before = service.members().length;
            const result = service.inviteMember({ email: 'not-an-email', role: 'member' });

            expect(result.success).toBe(false);
            expect(service.members().length).toBe(before);
            if (!result.success) {
                expect(result.error.code).toBe('INVALID_EMAIL');
            }
        });

        it('should reject empty email', () => {
            const result = service.inviteMember({ email: '', role: 'member' });
            expect(result.success).toBe(false);
        });

        it('should set new member initials', () => {
            service.inviteMember({ email: 'john.doe@test.com', role: 'member' });
            const newMember = service.members().find(m => m.email === 'john.doe@test.com');
            expect(newMember).toBeTruthy();
            expect(newMember!.initials).toBeTruthy();
            expect(newMember!.initials.length).toBeGreaterThan(0);
        });

        it('should log an activity when inviting', () => {
            const activitiesBefore = service.activities().length;
            service.inviteMember({ email: 'activity-test@test.com', role: 'member' });
            expect(service.activities().length).toBe(activitiesBefore + 1);

            const latest = service.activities()[0];
            expect(latest.type).toBe('member_invited');
        });

        it('should set canReview when specified in invitation', () => {
            service.inviteMember({ email: 'reviewer@test.com', role: 'member', canReview: true });
            const newMember = service.members().find(m => m.email === 'reviewer@test.com');
            expect(newMember!.canReview).toBe(true);
        });
    });

    // ================================================================
    // updateMemberRole
    // ================================================================

    describe('updateMemberRole', () => {
        it('should change member role', () => {
            const member = service.activeMembers().find(m => m.role === 'member');
            if (!member) {
                return;
            }
            const result = service.updateMemberRole(member.id, 'admin');
            expect(result.success).toBe(true);
            const updated = service.members().find(m => m.id === member.id);
            expect(updated!.role).toBe('admin');
        });

        it('should log an activity when changing role', () => {
            const member = service.activeMembers().find(m => m.role === 'member');
            if (!member) {
                return;
            }
            const activitiesBefore = service.activities().length;
            service.updateMemberRole(member.id, 'admin');
            expect(service.activities().length).toBe(activitiesBefore + 1);
            expect(service.activities()[0].type).toBe('member_role_changed');
        });

        it('should return error when member does not exist', () => {
            const result = service.updateMemberRole('nonexistent', 'admin');
            expect(result.success).toBe(false);
        });
    });

    // ================================================================
    // removeMember
    // ================================================================

    describe('removeMember', () => {
        it('should remove member from list', () => {
            const member = service.activeMembers().find(m => m.role === 'member');
            if (!member) {
                return;
            }
            const before = service.members().length;
            const result = service.removeMember(member.id);
            expect(result.success).toBe(true);
            expect(service.members().length).toBe(before - 1);
            expect(service.members().find(m => m.id === member.id)).toBeUndefined();
        });

        it('should log an activity when removing', () => {
            const member = service.activeMembers().find(m => m.role === 'member');
            if (!member) {
                return;
            }
            const activitiesBefore = service.activities().length;
            service.removeMember(member.id);
            expect(service.activities().length).toBe(activitiesBefore + 1);
            expect(service.activities()[0].type).toBe('member_removed');
        });

        it('should not fail when member does not exist', () => {
            service.removeMember('nonexistent');
            // No error thrown
        });
    });

    // ================================================================
    // toggleReviewerStatus
    // ================================================================

    describe('toggleReviewerStatus', () => {
        it('should toggle canReview flag from false to true', () => {
            const member = service.activeMembers().find(m => !m.canReview);
            if (!member) {
                return;
            }
            service.toggleReviewerStatus(member.id);
            expect(service.members().find(m => m.id === member.id)!.canReview).toBe(true);
        });

        it('should toggle canReview flag from true to false', () => {
            const member = service.activeMembers().find(m => m.canReview);
            if (!member) {
                return;
            }
            service.toggleReviewerStatus(member.id);
            expect(service.members().find(m => m.id === member.id)!.canReview).toBe(false);
        });

        it('should log an activity when toggling', () => {
            const member = service.activeMembers().find(m => !m.canReview);
            if (!member) {
                return;
            }
            const activitiesBefore = service.activities().length;
            service.toggleReviewerStatus(member.id);
            expect(service.activities().length).toBe(activitiesBefore + 1);
            expect(service.activities()[0].type).toBe('member_reviewer_changed');
        });
    });

    // ================================================================
    // updateWorkspace
    // ================================================================

    describe('updateWorkspace', () => {
        it('should update workspace name', () => {
            service.updateWorkspace({ name: 'New Name' });
            expect(service.workspace().name).toBe('New Name');
        });

        it('should partially update workspace', () => {
            const originalId = service.workspace().id;
            service.updateWorkspace({ name: 'Updated' });
            expect(service.workspace().id).toBe(originalId);
            expect(service.workspace().name).toBe('Updated');
        });
    });

    // ================================================================
    // incrementWordsUsed
    // ================================================================

    describe('incrementWordsUsed', () => {
        it('should increment words used', () => {
            const before = service.workspace().wordsUsedThisMonth;
            const result = service.incrementWordsUsed(100);
            expect(result).toBe(true);
            expect(service.workspace().wordsUsedThisMonth).toBe(before + 100);
        });

        it('should return false when exceeding word limit', () => {
            // Pro plan has 100000 word limit. Current usage is 24850.
            const result = service.incrementWordsUsed(200000);
            expect(result).toBe(false);
            expect(service.error()).toBeTruthy();
            expect(service.error()!.code).toBe('WORD_LIMIT_EXCEEDED');
        });
    });

    // ================================================================
    // clearError
    // ================================================================

    describe('clearError', () => {
        it('should clear the error state', () => {
            // Trigger an error by exceeding word limit
            service.incrementWordsUsed(200000);
            expect(service.error()).toBeTruthy();

            service.clearError();
            expect(service.error()).toBeNull();
        });
    });

    // ================================================================
    // searchMembers
    // ================================================================

    describe('searchMembers', () => {
        it('should return all members when query is empty', () => {
            const results = service.searchMembers('');
            expect(results.length).toBeGreaterThan(0);
        });

        it('should find members by name', () => {
            const results = service.searchMembers('Sarah');
            expect(results.length).toBeGreaterThan(0);
            expect(results[0].name).toContain('Sarah');
        });

        it('should find members by email', () => {
            const results = service.searchMembers('voltex.com');
            expect(results.length).toBeGreaterThan(0);
        });

        it('should be case-insensitive', () => {
            const results = service.searchMembers('sarah');
            expect(results.length).toBeGreaterThan(0);
        });

        it('should return empty for no matches', () => {
            const results = service.searchMembers('zzz_nonexistent_query');
            expect(results.length).toBe(0);
        });
    });

    // ================================================================
    // getMemberById
    // ================================================================

    describe('getMemberById', () => {
        it('should return member by id', () => {
            const member = service.getMemberById('member-1');
            expect(member).toBeTruthy();
            expect(member!.name).toBe('Sarah Chen');
        });

        it('should return undefined for non-existent id', () => {
            expect(service.getMemberById('nonexistent')).toBeUndefined();
        });
    });

    // ================================================================
    // resendInvitation
    // ================================================================

    describe('resendInvitation', () => {
        it('should update invitedAt for pending member', () => {
            const pending = service.pendingInvitations()[0];
            if (!pending) {
                return;
            }
            const oldInvitedAt = pending.invitedAt;
            const result = service.resendInvitation(pending.id);
            expect(result.success).toBe(true);
            const updated = service.members().find(m => m.id === pending.id);
            expect(updated!.invitedAt).not.toBe(oldInvitedAt);
        });

        it('should return error for non-existent member', () => {
            const result = service.resendInvitation('non-existent-id');
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.code).toBe('MEMBER_NOT_FOUND');
            }
        });
    });

    // ================================================================
    // cancelInvitation
    // ================================================================

    describe('cancelInvitation', () => {
        it('should remove the pending member', () => {
            const pending = service.pendingInvitations()[0];
            if (!pending) {
                return;
            }
            const before = service.members().length;
            service.cancelInvitation(pending.id);
            expect(service.members().length).toBe(before - 1);
        });
    });

    // ================================================================
    // logTranslation
    // ================================================================

    describe('logTranslation', () => {
        it('should log activity and increment words', () => {
            const activitiesBefore = service.activities().length;
            const wordsBefore = service.workspace().wordsUsedThisMonth;

            service.logTranslation({
                sourceText: 'Test translation',
                sourceLang: 'EN',
                targetLang: 'DE',
                wordCount: 50,
            });

            expect(service.activities().length).toBe(activitiesBefore + 1);
            expect(service.activities()[0].type).toBe('translation_completed');
            expect(service.workspace().wordsUsedThisMonth).toBe(wordsBefore + 50);
        });
    });

    // ================================================================
    // load methods
    // ================================================================

    describe('load methods', () => {
        it('loadWorkspace should reset workspace state', () => {
            service.updateWorkspace({ name: 'Changed' });
            service.loadWorkspace();
            expect(service.workspace().name).toBe('VOLTEX Sports');
        });

        it('loadMembers should reset members state', () => {
            service.removeMember('member-2');
            const countAfterRemoval = service.members().length;
            service.loadMembers();
            expect(service.members().length).toBeGreaterThan(countAfterRemoval);
        });

        it('loadActivities should reset activities state', () => {
            service.loadActivities();
            expect(service.activities().length).toBeGreaterThan(0);
        });
    });
});
