import { DecisionEvent } from '../models';
import {
    describeDecisionEvent,
    getEventIconType,
    getEventTypeClass,
    EventDescription
} from './event-descriptions';

function makeEvent(overrides: Partial<DecisionEvent>): DecisionEvent {
    return {
        id: 'evt-1',
        decisionId: 'dec-1',
        workspaceId: 'ws-1',
        type: 'CREATED',
        actorUserId: 'user-1',
        occurredAt: '2024-01-01T00:00:00Z',
        ...overrides
    };
}

describe('event-descriptions', () => {

    // ================================================================
    // describeDecisionEvent - CREATED
    // ================================================================

    describe('describeDecisionEvent - CREATED', () => {
        it('should describe a basic creation', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'CREATED',
                actorName: 'Alice'
            }));
            expect(result.headline).toBe('Decision created');
            expect(result.narrative).toContain('Alice');
            expect(result.narrative).toContain('created this decision');
        });

        it('should describe batch import', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'CREATED',
                actorName: 'Bob',
                batchId: 'batch-123'
            }));
            expect(result.narrative).toContain('imported from a batch upload');
        });

        it('should describe learned from translation', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'CREATED',
                actorName: 'Carol',
                translationId: 'trans-1'
            }));
            expect(result.narrative).toContain('learned from a translation');
        });

        it('should describe learned from origin LEARNED', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'CREATED',
                actorName: 'Carol',
                after: { origin: 'LEARNED' }
            }));
            expect(result.narrative).toContain('learned from a translation');
        });

        it('should include language context when available', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'CREATED',
                actorName: 'Dave',
                after: { sourceLang: 'EN', targetLang: 'DE' }
            }));
            expect(result.narrative).toContain('English');
            expect(result.narrative).toContain('German');
        });

        it('should fallback to Someone when no actor name', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'CREATED'
            }));
            expect(result.narrative).toContain('Someone');
        });
    });

    // ================================================================
    // describeDecisionEvent - UPDATED
    // ================================================================

    describe('describeDecisionEvent - UPDATED', () => {
        it('should detect source text update', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'UPDATED',
                actorName: 'Alice',
                before: { sourceText: 'old' },
                after: { sourceText: 'new' }
            }));
            expect(result.headline).toBe('Source text updated');
        });

        it('should detect translation update', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'UPDATED',
                actorName: 'Alice',
                before: { targetText: 'old' },
                after: { targetText: 'new' }
            }));
            expect(result.headline).toBe('Translation updated');
        });

        it('should detect reason added', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'UPDATED',
                actorName: 'Alice',
                before: {},
                after: { reason: 'Brand guidelines' }
            }));
            expect(result.headline).toBe('Reason added');
        });

        it('should detect reason removed', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'UPDATED',
                actorName: 'Alice',
                before: { reason: 'Old reason' },
                after: {}
            }));
            expect(result.headline).toBe('Reason removed');
        });

        it('should detect reason updated', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'UPDATED',
                actorName: 'Alice',
                before: { reason: 'Old reason' },
                after: { reason: 'New reason' }
            }));
            expect(result.headline).toBe('Reason updated');
        });

        it('should detect multiple changes', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'UPDATED',
                actorName: 'Alice',
                before: { sourceText: 'old', targetText: 'old' },
                after: { sourceText: 'new', targetText: 'new' }
            }));
            expect(result.headline).toBe('2 fields updated');
            expect(result.details).toBeDefined();
            expect(result.details?.length).toBe(2);
        });

        it('should return generic headline when no specific changes detected', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'UPDATED',
                actorName: 'Alice',
                before: { scope: 'THIS' },
                after: { scope: 'ALL' }
            }));
            expect(result.headline).toBe('Decision updated');
        });

        it('should handle missing before/after gracefully', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'UPDATED',
                actorName: 'Alice'
            }));
            expect(result.headline).toBe('Decision updated');
            expect(result.narrative).toContain('Alice');
        });
    });

    // ================================================================
    // describeDecisionEvent - SCOPE_CHANGED
    // ================================================================

    describe('describeDecisionEvent - SCOPE_CHANGED', () => {
        it('should describe expansion to all playbooks', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'SCOPE_CHANGED',
                actorName: 'Alice',
                before: { scope: 'THIS' },
                after: { scope: 'ALL' }
            }));
            expect(result.headline).toBe('Scope expanded to all playbooks');
            expect(result.narrative).toContain('all playbooks');
        });

        it('should describe restriction from ALL to THIS with playbooks', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'SCOPE_CHANGED',
                actorName: 'Alice',
                before: { scope: 'ALL' },
                after: { scope: 'THIS', playbookKeys: ['marketing', 'support'] }
            }));
            expect(result.headline).toBe('Scope restricted');
            expect(result.narrative).toContain('marketing');
            expect(result.narrative).toContain('support');
        });

        it('should describe restriction from ALL to THIS without playbooks', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'SCOPE_CHANGED',
                actorName: 'Alice',
                before: { scope: 'ALL' },
                after: { scope: 'THIS' }
            }));
            expect(result.headline).toBe('Scope restricted');
            expect(result.narrative).toContain('limited');
        });

        it('should describe adding playbooks', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'SCOPE_CHANGED',
                actorName: 'Alice',
                before: { scope: 'THIS', playbookKeys: ['marketing'] },
                after: { scope: 'THIS', playbookKeys: ['marketing', 'support'] }
            }));
            expect(result.headline).toContain('Added to 1 playbook');
            expect(result.narrative).toContain('expanded');
        });

        it('should describe removing playbooks', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'SCOPE_CHANGED',
                actorName: 'Alice',
                before: { scope: 'THIS', playbookKeys: ['marketing', 'support'] },
                after: { scope: 'THIS', playbookKeys: ['marketing'] }
            }));
            expect(result.headline).toContain('Removed from 1 playbook');
            expect(result.narrative).toContain('restricted');
        });

        it('should describe playbook assignment swap (same count)', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'SCOPE_CHANGED',
                actorName: 'Alice',
                before: { scope: 'THIS', playbookKeys: ['marketing'] },
                after: { scope: 'THIS', playbookKeys: ['support'] }
            }));
            expect(result.headline).toBe('Playbook assignment changed');
        });

        it('should handle defaults when scopes are missing', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'SCOPE_CHANGED',
                actorName: 'Alice'
            }));
            // Both default to 'THIS', same count (0) → falls through to last else
            expect(result.headline).toBe('Playbook assignment changed');
        });
    });

    // ================================================================
    // describeDecisionEvent - DISABLED
    // ================================================================

    describe('describeDecisionEvent - DISABLED', () => {
        it('should describe archiving', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'DISABLED',
                actorName: 'Alice'
            }));
            expect(result.headline).toBe('Memory archived');
            expect(result.narrative).toContain('Alice');
            expect(result.narrative).toContain('archived');
        });
    });

    // ================================================================
    // describeDecisionEvent - unknown type
    // ================================================================

    describe('describeDecisionEvent - unknown type', () => {
        it('should return fallback for unknown event type', () => {
            const result = describeDecisionEvent(makeEvent({
                type: 'SOME_FUTURE_TYPE' as any
            }));
            expect(result.headline).toBe('Decision changed');
            expect(result.narrative).toBe('A change was made to this decision.');
        });
    });

    // ================================================================
    // getEventIconType
    // ================================================================

    describe('getEventIconType', () => {
        it('should return plus for CREATED', () => {
            expect(getEventIconType('CREATED')).toBe('plus');
        });

        it('should return edit for UPDATED', () => {
            expect(getEventIconType('UPDATED')).toBe('edit');
        });

        it('should return globe for SCOPE_CHANGED', () => {
            expect(getEventIconType('SCOPE_CHANGED')).toBe('globe');
        });

        it('should return archive for DISABLED', () => {
            expect(getEventIconType('DISABLED')).toBe('archive');
        });

        it('should return unknown for unrecognized type', () => {
            expect(getEventIconType('SOMETHING_ELSE')).toBe('unknown');
        });
    });

    // ================================================================
    // getEventTypeClass
    // ================================================================

    describe('getEventTypeClass', () => {
        it('should return event-created for CREATED', () => {
            expect(getEventTypeClass('CREATED')).toBe('event-created');
        });

        it('should return event-updated for UPDATED', () => {
            expect(getEventTypeClass('UPDATED')).toBe('event-updated');
        });

        it('should return event-scope for SCOPE_CHANGED', () => {
            expect(getEventTypeClass('SCOPE_CHANGED')).toBe('event-scope');
        });

        it('should return event-disabled for DISABLED', () => {
            expect(getEventTypeClass('DISABLED')).toBe('event-disabled');
        });

        it('should return event-unknown for unrecognized type', () => {
            expect(getEventTypeClass('SOMETHING_ELSE')).toBe('event-unknown');
        });
    });
});
