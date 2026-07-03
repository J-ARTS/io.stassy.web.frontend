/**
 * Event Description Utilities
 *
 * Generates human-readable descriptions for decision events.
 * Transforms technical event data into editorial-style narratives.
 *
 * Instead of: "Type: SCOPE_CHANGED, Before: {scope: 'THIS'}, After: {scope: 'ALL'}"
 * We show: "Scope expanded to all playbooks"
 *          "Sarah Chen changed this decision to apply across all playbooks."
 */

import { DecisionEvent } from '../models';
import { formatLanguageName } from './language-display';

export interface EventDescription {
    /** Short headline summarizing the change */
    headline: string;
    /** Full narrative sentence describing what happened */
    narrative: string;
    /** Optional bullet points for complex changes with multiple fields */
    details?: string[];
}

/**
 * Generate a human-readable description for a decision event.
 */
export function describeDecisionEvent(event: DecisionEvent): EventDescription {
    switch (event.type) {
        case 'CREATED':
            return describeCreatedEvent(event);
        case 'UPDATED':
            return describeUpdatedEvent(event);
        case 'SCOPE_CHANGED':
            return describeScopeChangedEvent(event);
        case 'DISABLED':
            return describeDisabledEvent(event);
        default:
            return {
                headline: 'Decision changed',
                narrative: 'A change was made to this decision.'
            };
    }
}

function describeCreatedEvent(event: DecisionEvent): EventDescription {
    const actor = event.actorName || 'Someone';
    const origin = event.after?.origin;
    const sourceLang = event.after?.sourceLang;
    const targetLang = event.after?.targetLang;

    let originText: string;
    if (event.batchId) {
        originText = 'imported from a batch upload';
    } else if (event.translationId || origin === 'LEARNED') {
        originText = 'learned from a translation';
    } else {
        originText = 'created this decision';
    }

    let languageContext = '';
    if (sourceLang && targetLang) {
        languageContext = ` for ${formatLanguageName(sourceLang)} → ${formatLanguageName(targetLang)}`;
    }

    return {
        headline: 'Decision created',
        narrative: `${actor} ${originText}${languageContext}.`
    };
}

function describeUpdatedEvent(event: DecisionEvent): EventDescription {
    const actor = event.actorName || 'Someone';
    const changes: string[] = [];
    const before = event.before || {};
    const after = event.after || {};

    // Check what changed
    if (before.sourceText !== after.sourceText && after.sourceText) {
        changes.push('Source text updated');
    }
    if (before.targetText !== after.targetText && after.targetText) {
        changes.push('Translation updated');
    }
    if (before.reason !== after.reason) {
        if (!before.reason && after.reason) {
            changes.push('Reason added');
        } else if (before.reason && !after.reason) {
            changes.push('Reason removed');
        } else {
            changes.push('Reason updated');
        }
    }

    // Generate headline based on changes
    let headline: string;
    if (changes.length === 0) {
        headline = 'Decision updated';
    } else if (changes.length === 1) {
        headline = changes[0];
    } else {
        headline = `${changes.length} fields updated`;
    }

    return {
        headline,
        narrative: `${actor} edited this memory.`,
        details: changes.length > 1 ? changes : undefined
    };
}

function describeScopeChangedEvent(event: DecisionEvent): EventDescription {
    const actor = event.actorName || 'Someone';
    const beforeScope = event.before?.scope || 'THIS';
    const afterScope = event.after?.scope || 'THIS';
    const beforeBooks = event.before?.playbookKeys || [];
    const afterBooks = event.after?.playbookKeys || [];

    let headline: string;
    let narrative: string;

    if (beforeScope === 'THIS' && afterScope === 'ALL') {
        headline = 'Scope expanded to all playbooks';
        narrative = `${actor} changed this decision to apply across all playbooks.`;
    } else if (beforeScope === 'ALL' && afterScope === 'THIS') {
        headline = 'Scope restricted';
        if (afterBooks.length > 0) {
            narrative = `${actor} limited this memory to specific playbooks: ${afterBooks.join(', ')}.`;
        } else {
            narrative = `${actor} limited this memory to specific playbooks.`;
        }
    } else if (afterBooks.length > beforeBooks.length) {
        const added = afterBooks.filter((b: string) => !beforeBooks.includes(b));
        headline = `Added to ${added.length} playbook${added.length > 1 ? 's' : ''}`;
        narrative = `${actor} expanded which playbooks use this memory.`;
    } else if (afterBooks.length < beforeBooks.length) {
        const removed = beforeBooks.filter((b: string) => !afterBooks.includes(b));
        headline = `Removed from ${removed.length} playbook${removed.length > 1 ? 's' : ''}`;
        narrative = `${actor} restricted which playbooks use this memory.`;
    } else {
        headline = 'Playbook assignment changed';
        narrative = `${actor} updated which playbooks use this memory.`;
    }

    return { headline, narrative };
}

function describeDisabledEvent(event: DecisionEvent): EventDescription {
    const actor = event.actorName || 'Someone';

    return {
        headline: 'Memory archived',
        narrative: `${actor} archived this memory. It will no longer be used in translations.`
    };
}

/**
 * Get the display icon type for an event.
 * Returns a semantic name that can be mapped to an SVG icon.
 */
export function getEventIconType(eventType: string): 'plus' | 'edit' | 'globe' | 'archive' | 'unknown' {
    switch (eventType) {
        case 'CREATED':
            return 'plus';
        case 'UPDATED':
            return 'edit';
        case 'SCOPE_CHANGED':
            return 'globe';
        case 'DISABLED':
            return 'archive';
        default:
            return 'unknown';
    }
}

/**
 * Get CSS class for event type styling.
 */
export function getEventTypeClass(eventType: string): string {
    switch (eventType) {
        case 'CREATED':
            return 'event-created';
        case 'UPDATED':
            return 'event-updated';
        case 'SCOPE_CHANGED':
            return 'event-scope';
        case 'DISABLED':
            return 'event-disabled';
        default:
            return 'event-unknown';
    }
}
