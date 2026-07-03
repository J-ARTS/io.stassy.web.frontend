import { Injectable, inject } from '@angular/core';
import { sanitizeLlmError } from '../../shared/utils/llm-sanitize.util';
import { AutoGenResult } from './playbook.models';
import { PlaybookAutogenService } from './playbook-autogen.service';
import { PlaybookFormStateService } from './playbook-form-state.service';

/**
 * PlaybookAutogenOrchestratorService — Handles document upload, validation,
 * drag-drop, and applying auto-generated results to the form.
 *
 * Component-scoped: provided alongside PlaybookFormStateService in PlaybookFormComponent.
 * Extracted from PlaybookFormComponent to improve single-responsibility.
 */
@Injectable()
export class PlaybookAutogenOrchestratorService {
    /** Central form state — provides autogen signals and the playbook form */
    private state = inject(PlaybookFormStateService);
    /** Autogen service — handles the actual file upload and LLM/mock generation */
    private autogenService = inject(PlaybookAutogenService);

    // ========================================================================
    // File Validation
    // ========================================================================

    /** Maximum allowed file size for autogen uploads (25 MB) */
    private readonly MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB

    /** Mapping of allowed MIME types to file extensions */
    private readonly ALLOWED_TYPES: Record<string, string[]> = {
        'application/pdf': ['.pdf'],
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
        'text/plain': ['.txt'],
        'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
    };

    /**
     * Validate a file by MIME type and extension.
     * @param file — the File to validate
     * @returns true if the file type or extension is in the allowed list
     */
    private isFileValid(file: File): boolean {
        const allowedExtensions = Object.values(this.ALLOWED_TYPES).flat();
        const ext = '.' + file.name.split('.').pop()?.toLowerCase();
        const mimeAllowed = Object.keys(this.ALLOWED_TYPES).includes(file.type);
        const extAllowed = allowedExtensions.includes(ext);
        return mimeAllowed || extAllowed;
    }

    // ========================================================================
    // File Selection & Drag-Drop
    // ========================================================================

    /**
     * Handle file selection from a file input element.
     * Validates and processes the first selected file.
     * @param event — the input change event
     */
    onFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        if (input.files && input.files.length > 0) {
            this.processFile(input.files[0]);
            input.value = '';
        }
    }

    /**
     * Handle file drop on the autogen upload zone.
     * @param event — the drag event
     */
    onDrop(event: DragEvent): void {
        event.preventDefault();
        this.state.isAutogenDragOver.set(false);
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
            this.processFile(files[0]);
        }
    }

    /**
     * Handle drag-over on the autogen upload zone — sets the copy drop effect.
     * @param event — the drag event
     */
    onDragOver(event: DragEvent): void {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        this.state.isAutogenDragOver.set(true);
    }

    /**
     * Handle drag-leave on the autogen upload zone — clears the visual highlight.
     * @param event — the drag event
     */
    onDragLeave(event: DragEvent): void {
        event.preventDefault();
        this.state.isAutogenDragOver.set(false);
    }

    /** Clear the selected file and reset autogen state to idle */
    clearFile(): void {
        this.state.autogenFile.set(null);
        this.state.autogenState.set('idle');
        this.state.autogenError.set('');
        this.state.autogenSummary.set('');
    }

    /**
     * Validate and store a selected file, updating autogen state signals.
     * @param file — the File to process
     */
    private processFile(file: File): void {
        if (!this.isFileValid(file)) {
            this.state.autogenError.set('Only PDF, DOCX, TXT, and PPTX files are supported');
            this.state.autogenState.set('error');
            return;
        }
        if (file.size > this.MAX_FILE_SIZE) {
            this.state.autogenError.set('File is too large (max 25 MB)');
            this.state.autogenState.set('error');
            return;
        }
        this.state.autogenFile.set(file);
        this.state.autogenState.set('file-selected');
        this.state.autogenError.set('');
    }

    // ========================================================================
    // Auto-Generate Execution
    // ========================================================================

    /**
     * Execute the autogenerate flow: upload file to backend, parse result,
     * apply to form, and set the autogenFullPlaybookApplied guard if confidence is high.
     */
    async runAutogenerate(): Promise<void> {
        const file = this.state.autogenFile();
        if (!file) return;

        this.state.autogenState.set('processing');
        this.state.autogenError.set('');

        try {
            const result = await this.autogenService.parseAndGenerate(file);
            this.applyResult(result);

            // If LLM generated a full playbook (high confidence),
            // set the guard so per-step LLM triggers don't fire redundantly
            if (this.state.llmAvailable() && result.confidence >= 0.5) {
                this.state.autogenFullPlaybookApplied.set(true);
            }

            this.state.autogenState.set('success');
        } catch (err: unknown) {
            this.state.autogenError.set(
                sanitizeLlmError(err) || 'Document analysis is currently unavailable. You can still create your playbook manually.'
            );
            this.state.autogenState.set('error');
        }
    }

    // ========================================================================
    // Apply Auto-Generated Results to Form
    // ========================================================================

    /**
     * Apply the auto-generated result to the form.
     * Delegates to sub-methods for each section (identity, tone, rules, vocabulary, examples).
     * Builds a human-readable summary string for the autogen status bar.
     * @param result — the AutoGenResult from the autogen service
     */
    private applyResult(result: AutoGenResult): void {
        const f = this.state.form();
        const summaryParts: string[] = [];

        // Build updated form immutably via decomposed sub-methods
        let updated = { ...f };

        updated = this.applyIdentity(updated, result, summaryParts);
        updated = this.applyTone(updated, f, result, summaryParts);
        updated = this.applyRules(updated, f, result, summaryParts);
        updated = this.applyVocabulary(updated, f, result, summaryParts);
        updated = this.applyExamples(updated, f, result, summaryParts);

        // Set the entire form at once
        this.state.form.set(updated);

        const confidence = Math.round((result.confidence || 0) * 100);
        this.state.autogenSummary.set(
            `Pre-filled: ${summaryParts.join(', ')} (${confidence}% confidence)`
        );
    }

    /** Apply identity fields from autogen result */
    private applyIdentity(
        updated: ReturnType<typeof this.state.form>,
        result: AutoGenResult,
        summaryParts: string[]
    ): typeof updated {
        if (!result.identity) return updated;
        const f = updated;

        // Text fields: only fill if empty
        if (result.identity.name && !f.name) updated = { ...updated, name: result.identity.name };
        if (result.identity.headline && !f.headline) updated = { ...updated, headline: result.identity.headline };
        if (result.identity.manifesto && !f.manifesto) updated = { ...updated, manifesto: result.identity.manifesto };

        // Content type: ALWAYS apply — LLM detection overrides form default ('marketing')
        if (result.identity.contentType) {
            updated = { ...updated, content: { ...updated.content, type: result.identity.contentType } };
        }
        // Surface: apply if empty
        if (result.identity.surface && !f.content.surface) {
            updated = { ...updated, content: { ...updated.content, surface: result.identity.surface } };
        }
        // Audience: apply if empty
        if (result.identity.audience && !f.content.audience) {
            updated = { ...updated, content: { ...updated.content, audience: result.identity.audience } };
        }

        // Language: override default 'English' with detected document language
        if (result.identity.detectedLanguage) {
            updated = { ...updated, language: result.identity.detectedLanguage };
        }
        // Translation approach: apply LLM recommendation
        if (result.identity.recommendedApproach) {
            updated = { ...updated, translationIntent: { ...updated.translationIntent, mode: result.identity.recommendedApproach } };
        }

        summaryParts.push('identity');
        return updated;
    }

    /** Apply tone fields from autogen result */
    private applyTone(
        updated: ReturnType<typeof this.state.form>,
        original: typeof updated,
        result: AutoGenResult,
        summaryParts: string[]
    ): typeof updated {
        if (!result.tone) return updated;
        let newTone = { ...updated.tone };
        if (result.tone.voiceStatement && !original.tone.voiceStatement) {
            newTone.voiceStatement = result.tone.voiceStatement;
        }
        if (result.tone.voiceCharacteristics && result.tone.voiceCharacteristics.length > 0 &&
            (!original.tone.voiceCharacteristics || original.tone.voiceCharacteristics.length === 0)) {
            newTone.voiceCharacteristics = result.tone.voiceCharacteristics.map(c => ({ ...c }));
        }
        if (result.tone.pillars && result.tone.pillars.length > 0 && original.tone.pillars.length === 0) {
            newTone.pillars = result.tone.pillars.map(p => ({
                name: p.name,
                description: p.description,
                intensity: p.intensity || 'moderate',
                examplePhrases: [...(p.examplePhrases || [])]
            }));
            summaryParts.push(`${result.tone.pillars.length} traits`);
        }
        return { ...updated, tone: newTone };
    }

    /** Apply rules from autogen result */
    private applyRules(
        updated: ReturnType<typeof this.state.form>,
        original: typeof updated,
        result: AutoGenResult,
        summaryParts: string[]
    ): typeof updated {
        if (result.rules && result.rules.length > 0 && original.rules.length === 0) {
            summaryParts.push(`${result.rules.length} guidelines`);
            return { ...updated, rules: result.rules.map(r => ({ ...r })) };
        }
        return updated;
    }

    /** Apply vocabulary from autogen result */
    private applyVocabulary(
        updated: ReturnType<typeof this.state.form>,
        original: typeof updated,
        result: AutoGenResult,
        summaryParts: string[]
    ): typeof updated {
        if (!result.vocabulary) return updated;
        let newVocab = { ...updated.vocabulary };
        let vocabChanged = false;

        if (result.vocabulary.doNotTranslate?.length && original.vocabulary.doNotTranslate.length === 0) {
            newVocab.doNotTranslate = [...result.vocabulary.doNotTranslate];
            summaryParts.push(`${result.vocabulary.doNotTranslate.length} protected terms`);
            vocabChanged = true;
        }
        if (result.vocabulary.recommendedPhrases?.length && original.vocabulary.recommendedPhrases.length === 0) {
            newVocab.recommendedPhrases = result.vocabulary.recommendedPhrases.map(g => ({
                category: g.category, terms: [...g.terms], language: undefined
            }));
            summaryParts.push(`${result.vocabulary.recommendedPhrases.length} word groups`);
            vocabChanged = true;
        }
        if (result.vocabulary.forbiddenTerms?.length && original.vocabulary.forbiddenTerms.length === 0) {
            newVocab.forbiddenTerms = result.vocabulary.forbiddenTerms.map(t => ({ ...t }));
            summaryParts.push(`${result.vocabulary.forbiddenTerms.length} words to avoid`);
            vocabChanged = true;
        }
        if (result.vocabulary.pronounPolicies?.length && original.vocabulary.pronounPolicies.length === 0) {
            newVocab.pronounPolicies = result.vocabulary.pronounPolicies.map(p => ({ ...p }));
            vocabChanged = true;
        }

        return vocabChanged ? { ...updated, vocabulary: newVocab } : updated;
    }

    /** Apply messaging and examples from autogen result */
    private applyExamples(
        updated: ReturnType<typeof this.state.form>,
        original: typeof updated,
        result: AutoGenResult,
        summaryParts: string[]
    ): typeof updated {
        if (result.messaging?.length && original.messaging.length === 0) {
            updated = {
                ...updated,
                messaging: result.messaging.map(m => ({
                    type: m.type,
                    examples: m.examples.map(e => ({ ...e }))
                }))
            };
            summaryParts.push(`${result.messaging.length} phrase categories`);
        }
        if (result.examples?.length && original.examples.length === 0) {
            updated = {
                ...updated,
                examples: result.examples.map(e => ({
                    category: e.category,
                    examples: e.examples.map(ex => ({ ...ex }))
                }))
            };
            summaryParts.push(`${result.examples.length} example categories`);
        }
        return updated;
    }
}
