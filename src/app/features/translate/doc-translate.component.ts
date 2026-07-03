import { Component, inject, computed, ChangeDetectionStrategy, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateService } from './translate.service';
import { UIStateService } from './ui-state.service';
import { DocumentQueueService } from './document-queue.service';
import { PlaybookService } from '../playbooks/playbook.service';
import { LanguageSelectorComponent } from './components/language-selector/language-selector.component';
import { VoiceSelectorComponent } from './components/voice-selector/voice-selector.component';
import { DocumentQueuePanelComponent } from './components/document-queue-panel/document-queue-panel.component';
import { Language, BrandVoice } from './translate.models';

@Component({
  selector: 'app-doc-translate',
  standalone: true,
  imports: [CommonModule, LanguageSelectorComponent, VoiceSelectorComponent, DocumentQueuePanelComponent],
  providers: [UIStateService],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="translate-page animate-fade-in">
      <!-- Page Header -->
      <header class="page-header">
        <div class="header-left">
          <div class="header-titles">
            <h1 class="page-title">Document Translation</h1>
            <p class="page-subtitle">Upload and translate entire documents</p>
          </div>
        </div>
      </header>

      <!-- Pills Row -->
      <div class="pills-row" style="margin-bottom: var(--space-4);">
        <div class="pills-left-group">
          <app-language-selector
            [selectedLanguage]="ts.sourceLanguage()"
            [languages]="ts.languages()"
            variant="source"
            (languageSelected)="selectSourceLanguage($event)"
          />
          <app-language-selector
            [selectedLanguage]="ts.targetLanguage()"
            [languages]="ts.languages()"
            [disabledCode]="ts.sourceLanguage()?.code || null"
            variant="target"
            defaultCode="DE"
            defaultName="German"
            (languageSelected)="selectTargetLanguage($event)"
          />
          <app-voice-selector
            [selectedVoice]="ts.selectedVoice()"
            [systemVoices]="systemVoices()"
            [userVoices]="userVoices()"
            (voiceSelected)="selectVoice($event)"
          />
        </div>
      </div>

      <!-- Document Queue -->
      <app-document-queue-panel
        [queueService]="queueService"
        [isDraggingFile]="ui.isDraggingFile()"
        (dragStateChanged)="ui.isDraggingFile.set($event)">
      </app-document-queue-panel>
    </div>
  `,
  styleUrl: './translate.component.scss'
})
export class DocTranslateComponent {
  readonly ts = inject(TranslateService);
  readonly ui = inject(UIStateService);
  readonly queueService = inject(DocumentQueueService);
  private playbookService = inject(PlaybookService);

  systemVoices = computed(() => this.ts.voiceOptions().filter(v => v.isDefault));
  userVoices = computed(() => this.ts.voiceOptions().filter(v => v.isCustom));

  selectSourceLanguage(lang: Language): void {
    this.ts.sourceLanguage.set(lang);
  }

  selectTargetLanguage(lang: Language): void {
    this.ts.targetLanguage.set(lang);
  }

  selectVoice(voice: BrandVoice): void {
    this.ts.selectedVoice.set(voice);
  }
}
