import { Component, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { DomSanitizer } from '@angular/platform-browser';
import { WorkspaceActivity } from '../workspace.models';
import { getLanguageName, getActivityIcon, getActivityDescription } from '../workspace.models';
import { formatRelativeTime, getAvatarGradient, getActivityCategory as getActivityCategoryUtil } from '../../../shared/utils/formatting.utils';
import { isSafeSvg } from '../../../shared/utils/safe-html.utils';
import { ModalService } from '../../../shared/modal/modal.service';

@Component({
    selector: 'app-activity-detail-modal',
    standalone: true,
    template: `
        <div class="activity-detail">
            <div class="activity-detail-header">
                <div class="activity-detail-avatar" [style.background]="getActivityAvatarGradient(activity().actorInitials)">
                    {{ activity().actorInitials }}
                </div>
                <div class="activity-detail-info">
                    <span class="activity-detail-actor">{{ activity().actorName }}</span>
                    <span class="activity-detail-time">{{ formatTime(activity().createdAt) }}</span>
                </div>
                <div class="activity-detail-type" [class]="'type-' + getActivityCategory(activity().type)">
                    <span [innerHTML]="safeIcon(getIcon(activity().type))"></span>
                    @switch (activity().type) {
                        @case ('translation_completed') { <span>Completed</span> }
                        @case ('translation_approved') { <span>Approved</span> }
                        @case ('translation_rejected') { <span>Rejected</span> }
                    }
                </div>
            </div>

            @if (getTranslationData(activity()); as data) {
                <div class="translation-detail-content">
                    <div class="translation-languages">
                        <span class="lang-badge">{{ getLanguageFullName(data.sourceLang) }}</span>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M5 12h14m-7-7l7 7-7 7"/>
                        </svg>
                        <span class="lang-badge">{{ getLanguageFullName(data.targetLang) }}</span>
                    </div>

                    @if (data.playbook) {
                        <div class="translation-playbook">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                <path d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343"/>
                            </svg>
                            <span>{{ data.playbook }}</span>
                        </div>
                    }

                    <div class="translation-text-box source">
                        <div class="text-label">Source Text</div>
                        <div class="text-content">{{ data.source }}</div>
                    </div>

                    @if (data.wordCount) {
                        <div class="translation-stats">
                            <span class="stat">{{ data.wordCount }} words translated</span>
                        </div>
                    }

                    @if (data.reason) {
                        <div class="rejection-reason">
                            <div class="reason-label">Rejection Reason</div>
                            <div class="reason-content">{{ data.reason }}</div>
                        </div>
                    }
                </div>
            }

            <div class="modal-footer-inline">
                <button class="btn-secondary" (click)="closeModal()">Close</button>
                <button class="btn-primary" (click)="openTranslator()">
                    Open Translator
                </button>
            </div>
        </div>
    `,
    styleUrl: './activity-detail-modal.component.css'
})
export class ActivityDetailModalComponent {
    private router = inject(Router);
    private sanitizer = inject(DomSanitizer);
    private modalService = inject(ModalService);

    activity = input.required<WorkspaceActivity>();
    close = output<void>();

    getLanguageFullName(code: string): string {
        return getLanguageName(code);
    }

    formatTime(timestamp: string): string {
        return formatRelativeTime(timestamp);
    }

    getIcon(type: string): string {
        return getActivityIcon(type as WorkspaceActivity['type']);
    }

    /**
     * Sanitizes SVG HTML for safe rendering via [innerHTML].
     *
     * SECURITY: Uses isSafeSvg() to validate against XSS vectors before
     * calling bypassSecurityTrustHtml(). Currently SVGs come from hardcoded
     * getActivityIcon() strings, but this guard protects against future
     * changes where SVG data might come from backend/user input.
     */
    safeIcon(html: string) {
        if (!isSafeSvg(html)) return '';
        return this.sanitizer.bypassSecurityTrustHtml(html);
    }

    getActivityCategory(type: WorkspaceActivity['type']): string {
        return getActivityCategoryUtil(type);
    }

    getActivityAvatarGradient(initials: string): string {
        return getAvatarGradient(initials);
    }

    getTranslationData(activity: WorkspaceActivity): { source: string; target?: string; sourceLang: string; targetLang: string; playbook?: string; wordCount?: number; reason?: string } | null {
        const meta = activity.metadata;
        if (meta.type === 'translation_completed') {
            return {
                source: meta.sourceText,
                sourceLang: meta.languagePair.source,
                targetLang: meta.languagePair.target,
                playbook: meta.playbookKey,
                wordCount: meta.wordCount
            };
        }
        if (meta.type === 'translation_approved' || meta.type === 'translation_rejected') {
            return {
                source: meta.sourceText,
                sourceLang: meta.languagePair.source,
                targetLang: meta.languagePair.target,
                playbook: meta.playbookKey,
                reason: meta.reason
            };
        }
        return null;
    }

    closeModal(): void {
        this.close.emit();
    }

    openTranslator(): void {
        this.close.emit();
        this.router.navigate(['/translate']);
    }
}
