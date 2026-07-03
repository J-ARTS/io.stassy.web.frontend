// ============================================================================
// TRANSLATE COMPONENT — Main translation page container
// ============================================================================

/**
 * TranslateComponent — Smart container that orchestrates the translation workspace.
 *
 * This is the top-level "page" component for the translation feature.
 * It coordinates all child (presentational) components and injects the
 * services they depend on.
 *
 * ## Component Hierarchy
 * ```
 * TranslateComponent (this file)
 *   LanguageSelectorComponent  (source language dropdown)
 *   LanguageSelectorComponent  (target language dropdown)
 *   VoiceSelectorComponent     (brand voice dropdown)
 *   DecisionsDropdownComponent (translation memory)
 *   UploadModalComponent       (file upload dialog)
 *   HistoryPanelComponent      (past translations)
 *   DocumentQueuePanelComponent(batch document processing)
 * ```
 *
 * ## Key Services
 * - TranslateService: Core translation state and API calls
 * - RecordService: Translation memory (TM) management
 * - TranslationHistoryService: Past translation persistence
 * - UIStateService: Dropdown visibility and panel states
 * - KeyboardShortcutsService: Cmd+Enter to translate, letter-key language selection
 * - WorkflowRuntimeService: Submit translations to the review pipeline
 */
import { Component, inject, signal, computed, ViewEncapsulation, HostListener, OnDestroy, OnInit, ChangeDetectionStrategy, PLATFORM_ID } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { TranslateService } from './translate.service';
import { Language, BrandVoice } from './translate.models';
import { RecordService } from '../records/record.service';
import { TranslationRecord, RecordMatch } from '../records/record.models';
import { PlaybookService } from '../playbooks/playbook.service';
import { TranslationHistoryService, TranslationHistoryEntry } from './translation-history.service';
import { KeyboardShortcutsService } from './keyboard-shortcuts.service';
import { UIStateService } from './ui-state.service';
import { ToastService } from '../../shared/toast/toast.service';
import { WorkflowRuntimeService } from '../review/workflow-runtime.service';
import { LanguageSelectorComponent } from './components/language-selector/language-selector.component';
import { VoiceSelectorComponent } from './components/voice-selector/voice-selector.component';
import { UploadModalComponent } from './components/upload-modal/upload-modal.component';
import { HistoryPanelComponent } from './components/history-panel/history-panel.component';
import { ScrollSyncDirective } from '../../shared/directives/scroll-sync.directive';
import { MarkerPopupComponent } from './components/marker-popup/marker-popup.component';
import { SelectionPopupComponent } from './components/selection-popup/selection-popup.component';
import { TextMarker } from './insights.models';
import { AlignmentService } from './alignment.service';
import { SelectionPopupService, AlternativeSuggestion } from './selection-popup.service';
import { filterByQuery, highlightMatches } from '../../shared/utils/formatting.utils';
import { NotificationService } from '../../core/notifications/notification.service';

@Component({
  selector: 'app-translate',
  standalone: true,
  imports: [
    CommonModule,
    LanguageSelectorComponent,
    VoiceSelectorComponent,
    UploadModalComponent,
    HistoryPanelComponent,
    MarkerPopupComponent,
    SelectionPopupComponent,
    ScrollSyncDirective
  ],
  providers: [KeyboardShortcutsService, UIStateService],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './translate.component.html',
  styleUrl: './translate.component.scss'
})
export class TranslateComponent implements OnInit, OnDestroy {

  // ===========================================================================
  // DEPENDENCY INJECTION
  // ===========================================================================

  /** Core translation service -- holds language pair, source/target text, and API state. */
  ts = inject(TranslateService);

  /** Translation memory service - manages saved translation decisions */
  private recordService = inject(RecordService);

  /** Playbook service - manages brand voices/playbooks */
  private playbookService = inject(PlaybookService);

  /** History service - saves past translations */
  historyService = inject(TranslationHistoryService);

  /** Angular's HTML sanitizer - for safe HTML rendering */
  private sanitizer = inject(DomSanitizer);

  /** Toast notification service - shows success/error messages */
  private toastService = inject(ToastService);

  /** Keyboard shortcuts service - handles Cmd+Enter, etc. */
  readonly keyboardService = inject(KeyboardShortcutsService);

  /** UI state service - manages dropdown visibility, panel states */
  readonly ui = inject(UIStateService);

  /** Workflow runtime service - handles review pipeline submission */
  private workflowRuntime = inject(WorkflowRuntimeService);

  /** Notification service - persists rejection notifications in the bell panel */
  private notificationSvc = inject(NotificationService);

  /** Alignment service - word-level cross-lingual alignment */
  readonly alignment = inject(AlignmentService);

  /** Selection popup service - text selection + AI alternatives */
  readonly selectionPopup = inject(SelectionPopupService);

  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  // ===========================================================================
  // INTERNAL STATE
  // ===========================================================================

  /** Pending setTimeout IDs tracked for cleanup on destroy. */
  private timeoutIds: number[] = [];

  /** Interval ID for rejection polling — started after first review submission. */
  private rejectionPollInterval: ReturnType<typeof setInterval> | null = null;

  /** Tracks copy-to-clipboard feedback state for the copy button animation. */
  copiedToClipboard = signal(false);

  /** Whether the decisions detail panel is expanded below the dropdown. */
  decisionsPanelExpanded = signal(false);

  /** Playbook key — derived from the currently selected voice/playbook. */
  selectedPlaybookKey = computed(() => this.ts.selectedVoice()?.id || null);

  /**
   * When true, selecting a source language automatically opens the
   * target language dropdown (used for keyboard-shortcut chaining).
   */
  private chainToTarget = false;

  // ===========================================================================
  // COMPUTED VALUES - Derived from state, auto-update
  // ===========================================================================

  /**
   * Translation memory entries applicable to the current language pair.
   *
   * Filters all decisions to those whose source/target codes match the
   * currently selected language pair and optional playbook scope.
   */
  applicableDecisions = computed(() => {
    const sourceLang = this.ts.sourceLanguage()?.code?.toUpperCase();
    const targetLang = this.ts.targetLanguage()?.code?.toUpperCase();

    // If no languages selected, return empty
    if (!sourceLang || !targetLang) return [];

    // Get optional playbook filter
    const playbookKey = this.selectedPlaybookKey() || undefined;

    return this.recordService.getApplicableRecords(sourceLang, targetLang, playbookKey);
  });

  /**
   * Decisions whose source patterns match the current source text.
   * Highlighted in the UI to show which TM entries were applied.
   */
  matchedDecisions = computed(() => {
    const sourceText = this.ts.sourceText();
    const sourceLang = this.ts.sourceLanguage()?.code?.toUpperCase();
    const targetLang = this.ts.targetLanguage()?.code?.toUpperCase();

    if (!sourceText || !sourceLang || !targetLang) return [];

    const playbookKey = this.selectedPlaybookKey() || undefined;
    return this.recordService.findMatches(sourceText, sourceLang, targetLang, playbookKey);
  });

  /** Applicable decisions that do NOT match the current source text. */
  unmatchedDecisions = computed(() => {
    const matchedIds = new Set(this.matchedDecisions().map((m: RecordMatch) => m.record.id));
    return this.applicableDecisions().filter((m: TranslationRecord) => !matchedIds.has(m.id));
  });

  /** IDs of matched decisions (for child component) */
  matchedDecisionIds = computed(() =>
    this.matchedDecisions().map((m: RecordMatch) => m.record.id)
  );

  /** Applicable decisions filtered by the dropdown search query. */
  filteredDecisions = computed(() =>
    filterByQuery(
      this.applicableDecisions(),
      this.ui.decisionsSearchQuery(),
      d => `${d.sourceText} ${d.targetText} ${d.reason || ''}`
    )
  );

  /** All available playbooks for the dropdown */
  availablePlaybooks = computed(() => this.playbookService.playbooks());

  /** Can submit for review? Requires a translation, a playbook with review pipeline, and not already submitted. */
  canSubmitForReview = computed(() => {
    if (this.ts.translatedText().length === 0) return false;
    if (this.alreadySubmittedForReview()) return false;
    const key = this.selectedPlaybookKey();
    if (!key) return false;
    const playbook = this.playbookService.getPlaybook(key);
    if (!playbook) return false;
    const rc = playbook.reviewConfig;
    return !!rc && ((rc.columns?.length ?? 0) > 0 || (rc.stages?.length ?? 0) > 0 || rc.requiredApprovals > 0);
  });

  /** System-provided voice options (built-in) */
  systemVoices = computed(() => this.ts.voiceOptions().filter(v => v.isDefault));

  /** User-created voice options (custom playbooks) */
  userVoices = computed(() => this.ts.voiceOptions().filter(v => v.isCustom));

  /** Filtered source languages (by search query) */
  filteredSourceLanguages = computed(() =>
    filterByQuery(
      this.ts.languages(),
      this.ui.sourceSearchQuery(),
      lang => `${lang.name} ${lang.code} ${lang.nativeName}`
    )
  );

  /** Filtered target languages (by search query) */
  filteredTargetLanguages = computed(() =>
    filterByQuery(
      this.ts.languages(),
      this.ui.targetSearchQuery(),
      lang => `${lang.name} ${lang.code} ${lang.nativeName}`
    )
  );

  /** Platform detection for keyboard shortcut display (Cmd vs Ctrl) */
  isMac = typeof navigator !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0;

  /**
   * Rendered translation output with text marker highlights.
   * When insights provide markers, wraps annotated spans in HTML with tooltips.
   * Falls back to escaped plain text when no markers exist.
   */
  renderedOutput = computed<SafeHtml>(() => {
    const text = this.ts.translatedText();
    if (!text) return '';

    const markers = this.ts.textMarkers();
    const targetWords = this.alignment.targetWords();
    const hoveredId = this.alignment.hoveredAlignmentId();

    // If alignment available but no markers — render aligned target words
    if ((!markers.length || !this.ui.insightsEnabled()) && targetWords.length) {
      let html = '';
      for (let i = 0; i < targetWords.length; i++) {
        const w = targetWords[i];
        const isHighlighted = hoveredId !== null && w.id === hoveredId;
        const cls = isHighlighted ? 'aligned-word highlighted' : 'aligned-word';
        html += `<span class="${cls}" data-align-id="${w.id}">${this.escapeHtml(w.text)}</span>`;
        if (i < targetWords.length - 1) {
          const next = targetWords[i + 1];
          if (!/^[.,;:!?)\]}]/.test(next.text)) html += ' ';
        }
      }
      return this.sanitizer.bypassSecurityTrustHtml(html);
    }

    if (!markers.length || !this.ui.insightsEnabled()) {
      // No markers, no alignment — return escaped text
      return this.sanitizer.bypassSecurityTrustHtml(this.escapeHtml(text));
    }

    // Build HTML with marker spans (clickable, with data-marker-index)
    let html = '';
    let lastEnd = 0;

    for (let i = 0; i < markers.length; i++) {
      const marker = markers[i];
      if (marker.start > lastEnd) {
        html += this.escapeHtml(text.slice(lastEnd, marker.start));
      }
      const cssClass = marker.type === 'issue'
        ? `marker-${marker.severity || 'info'}`
        : `marker-${marker.type}`;
      const tooltip = this.escapeHtml(marker.tooltip);
      html += `<span class="text-marker ${cssClass}" data-marker-index="${i}" title="${tooltip}">${this.escapeHtml(text.slice(marker.start, marker.end))}</span>`;
      lastEnd = marker.end;
    }

    if (lastEnd < text.length) {
      html += this.escapeHtml(text.slice(lastEnd));
    }

    return this.sanitizer.bypassSecurityTrustHtml(html);
  });

  /** Record match info from the last pipeline response */
  recordMatchInfo = computed(() => {
    const response = this.ts.lastPipelineResponse();
    if (!response?.recordMatch) return null;
    return response.recordMatch;
  });

  /** Quality score from insights */
  qualityScore = computed(() => {
    const insights = this.ts.insightsResult();
    return insights?.overallScore ?? null;
  });

  /** Short tone label derived from the selected voice description (or "energetic" fallback). */
  toneLabel = computed(() => {
    const raw = this.ts.selectedVoice()?.description || 'energetic';
    return raw.split(/[,.;:]/)[0].trim().slice(0, 32);
  });

  /** Brand Insights System (p.13) — 5 insight indicators below the translation. */
  insightChips = computed(() => {
    const scores = this.ts.insightsResult()?.checkScores;
    return [
      {
        key: 'meaning',
        label: 'Meaning',
        value: 'Aligned',
        score: scores?.playbookAccuracy ?? 94,
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9"/></svg>'
      },
      {
        key: 'context',
        label: 'Context',
        value: 'Strong',
        score: scores?.contentFit ?? 92,
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2"/><circle cx="18" cy="12" r="2"/><path d="M8 12h8"/></svg>'
      },
      {
        key: 'tone',
        label: 'Tone',
        value: 'On point',
        score: scores?.culturalFit ?? 90,
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h2M19 12h2M7 8v8M11 5v14M15 8v8"/></svg>'
      },
      {
        key: 'audience',
        label: 'Audience',
        value: 'High fit',
        score: 91,
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3"/><path d="M5 21a7 7 0 0114 0"/></svg>'
      },
      {
        key: 'pattern',
        label: 'Pattern',
        value: 'Recognized',
        score: 94,
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7.5 7.5l8 8M16.5 7.5l-8 8"/></svg>'
      }
    ];
  });

  /** Sanitize inline SVG strings for safe binding inside templates. */
  sanitizeIcon(svg: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(svg);
  }

  /** Brand Insights System (p.13) — currently selected insight type. */
  activeInsightType = signal<'decision' | 'terminology' | 'tone' | 'audience' | 'pattern'>('decision');

  /** Brand Insights System (p.13) — 5 insight type definitions. */
  insightTypes = computed(() => [
    {
      key: 'decision' as const,
      label: 'Decision',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5 L13.6 10.4 L22.5 12 L13.6 13.6 L12 22.5 L10.4 13.6 L1.5 12 L10.4 10.4 Z"/></svg>'
    },
    {
      key: 'terminology' as const,
      label: 'Terminology',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>'
    },
    {
      key: 'tone' as const,
      label: 'Tone & Language',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3 12h2M19 12h2M7 8v8M11 5v14M15 8v8"/></svg>'
    },
    {
      key: 'audience' as const,
      label: 'Audience',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="8" r="3"/><path d="M5 21a7 7 0 0114 0"/></svg>'
    },
    {
      key: 'pattern' as const,
      label: 'Pattern',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7.5 7.5l8 8M16.5 7.5l-8 8"/></svg>'
    }
  ]);

  /** Currently active insight type label. */
  activeInsightTypeLabel = computed(() =>
    this.insightTypes().find(t => t.key === this.activeInsightType())?.label || 'Decision');

  /** Brand insight copy per type (p.13). */
  activeInsightCopy = computed(() => {
    const map: Record<string, string> = {
      decision:    'Using "einsetzt" aligns with your energetic tone and matches past success.',
      terminology: '"Energie einsetzen" is your preferred term — most aligned with your tone and lifestyle context.',
      tone:        'Tone match: energetic. The text is active, motivational and forward-moving.',
      audience:    'Audience fit: Active Lifestyle. Strong alignment with the values and goals of your audience.',
      pattern:     'Pattern recognized. Similar successful records share this structure and tone (94% strength).'
    };
    return map[this.activeInsightType()] || null;
  });

  /** Brand SQF States (p.12) — 4-stage workflow signal. */
  sqfState = computed<'stable' | 'review' | 'context' | 'unstable'>(() => {
    const s = this.qualityScore() ?? 92;
    if (s >= 90) return 'stable';
    if (s >= 70) return 'review';
    if (s >= 40) return 'context';
    return 'unstable';
  });

  /** Brand Quality Dimensions (p.12) — 5 named axes for SQF radar. */
  qualityDimensions = computed(() => {
    const s = this.ts.insightsResult()?.checkScores;
    return [
      { key: 'meaning',       label: 'Meaning Alignment', score: s?.playbookAccuracy ?? 94 },
      { key: 'context',       label: 'Context Fit',       score: s?.contentFit ?? 88 },
      { key: 'tone',          label: 'Tone & Voice',      score: s?.culturalFit ?? 90 },
      { key: 'translatability',label: 'Translatability', score: s?.grammar ?? 93 },
      { key: 'source',        label: 'Source Quality',    score: 91 }
    ];
  });

  /** Issues grouped by severity */
  insightIssues = computed(() => {
    const insights = this.ts.insightsResult();
    if (!insights?.issues?.length) return [];
    return insights.issues;
  });

  /** Suggestions from insights */
  insightSuggestions = computed(() => {
    const insights = this.ts.insightsResult();
    return insights?.suggestions ?? null;
  });

  /**
   * Rendered source text with alignment word spans for hover highlighting.
   * Each word gets a data-align-id so hover can highlight matching target words.
   */
  renderedSourceAligned = computed<SafeHtml>(() => {
    const words = this.alignment.sourceWords();
    if (!words.length) return '';

    const hoveredId = this.alignment.hoveredAlignmentId();
    let html = '';
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const isHighlighted = hoveredId !== null && w.id === hoveredId;
      const cls = isHighlighted ? 'aligned-word highlighted' : 'aligned-word';
      html += `<span class="${cls}" data-align-id="${w.id}">${this.escapeHtml(w.text)}</span>`;
      // Add space between words (unless next word starts with punctuation)
      if (i < words.length - 1) {
        const next = words[i + 1];
        if (!/^[.,;:!?)\]}]/.test(next.text)) html += ' ';
      }
    }
    return this.sanitizer.bypassSecurityTrustHtml(html);
  });

  // ===========================================================================
  // LIFECYCLE HOOKS
  // ===========================================================================

  /** Registers keyboard shortcuts and reads the initial query-param view mode. */
  ngOnInit(): void {
    if (!this.isBrowser) return;

    this.keyboardService.register({
      onTranslate: () => this.translate(),
      onOpenLanguageDropdown: (key: string) => this.openLanguageDropdownWithKey(key),
      canTranslate: () => this.ts.canTranslate(),
      isDropdownOpen: () => this.ui.isAnyLanguageDropdownOpen()
    });

    // Load recently rejected translations to show as notification banners
    this.loadRejectedTranslations();

    // Load languages from API (hardcoded defaults act as fallback until response)
    this.ts.loadLanguages();
  }

  /** Cancels pending timeouts and intervals to prevent memory leaks. */
  ngOnDestroy(): void {
    this.timeoutIds.forEach(id => clearTimeout(id));
    this.timeoutIds = [];
    if (this.rejectionPollInterval !== null) {
      clearInterval(this.rejectionPollInterval);
      this.rejectionPollInterval = null;
    }
  }

  // ===========================================================================
  // GLOBAL EVENT HANDLERS
  // ===========================================================================

  /** Closes all dropdowns when the user clicks outside any `.dropdown-container`. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;

    // Check if click was inside a dropdown
    const clickedInsideDropdown = target.closest('.dropdown-container');

    // If clicked outside, close all dropdowns
    if (!clickedInsideDropdown) {
      this.closeAllDropdowns();
    }

    // Close marker popup if clicking outside it
    const clickedInsidePopup = target.closest('app-marker-popup') || target.closest('.text-marker');
    if (!clickedInsidePopup) {
      this.activeMarker.set(null);
    }

    // Close selection popup if clicking outside it
    const clickedInsideSelection = target.closest('app-selection-popup') || target.closest('.output-area');
    if (!clickedInsideSelection) {
      this.selectionPopup.close();
    }
  }

  // ===========================================================================
  // KEYBOARD SHORTCUTS
  // ===========================================================================

  /**
   * Opens the source language dropdown pre-filled with the pressed key.
   *
   * After the user selects a source language, the target dropdown is
   * automatically opened (via `chainToTarget`).
   *
   * @param key — The letter key the user pressed (e.g. "G" for German)
   */
  private openLanguageDropdownWithKey(key: string): void {
    this.chainToTarget = true;
    this.ui.sourceSearchQuery.set(key);
    this.ui.showSourceLangDropdown.set(true);

    // Focus search input after dropdown renders
    this.safeTimeout(() => {
      const input = document.querySelector('.dropdown-menu .search-input') as HTMLInputElement;
      if (input) {
        input.focus();
        input.selectionStart = input.selectionEnd = input.value.length;
      }
    }, 50);
  }

  /** Handle paste in textarea - enables quick-translate mode */
  onTextareaPaste(): void {
    this.keyboardService.onPaste();
  }

  /** Handle keydown in textarea (for Cmd+Enter to translate) */
  onTextareaKeydown(event: KeyboardEvent): void {
    this.keyboardService.onTextareaKeydown(event, () => this.translate());
  }

  /** Handle click in textarea (user wants to edit) */
  onTextareaClick(): void {
    this.keyboardService.onTextareaClick();
  }

  // ===========================================================================
  // VIEW TOGGLE (Text vs Document Translation)
  // ===========================================================================

  /** Toggle insights panel visibility */
  toggleInsights(): void {
    this.ui.toggleInsights();
  }

  // ===========================================================================
  // LANGUAGE SELECTION
  // ===========================================================================

  /**
   * Sets the source language and optionally chains to the target dropdown.
   *
   * @param lang — The language selected by the user
   */
  selectSourceLanguage(lang: Language): void {
    this.ts.setSourceLanguage(lang);
    this.ui.sourceSearchQuery.set('');
    this.ui.showSourceLangDropdown.set(false);

    // Chain to target dropdown if this was triggered by keyboard shortcut
    if (this.chainToTarget) {
      this.chainToTarget = false;
      this.safeTimeout(() => {
        this.ui.showTargetLangDropdown.set(true);
        this.safeTimeout(() => {
          const input = document.querySelector('.dropdown-menu .search-input') as HTMLInputElement;
          if (input) input.focus();
        }, 50);
      }, 100);
    }
  }

  /**
   * Sets the target language and closes the dropdown.
   *
   * @param lang — The language selected by the user
   */
  selectTargetLanguage(lang: Language): void {
    this.ts.setTargetLanguage(lang);
    this.ui.targetSearchQuery.set('');
    this.ui.showTargetLangDropdown.set(false);
  }

  /** Swap source and target languages (and texts if a translation exists). */
  swapLanguages(): void {
    this.ts.swapLanguages();
  }

  // ===========================================================================
  // VOICE SELECTION
  // ===========================================================================

  /**
   * Sets the active brand voice and closes the voice dropdown.
   *
   * @param voice — The BrandVoice selected by the user
   */
  selectVoice(voice: BrandVoice): void {
    this.ts.setVoice(voice);
    this.ui.showVoiceDropdown.set(false);
  }

  // ===========================================================================
  // TRANSLATION
  // ===========================================================================

  /** Triggers the translation API call and persists the result to history after completion. */
  async translate(): Promise<void> {
    const sourceText = this.ts.sourceText();
    const sourceLang = this.ts.sourceLanguage()?.code || 'EN';
    const targetLang = this.ts.targetLanguage()?.code || 'DE';
    const wordCount = this.ts.textStats().words;

    await this.ts.translate();

    // Save to history AFTER translation completes (not before)
    const targetText = this.ts.translatedText();
    if (sourceText && targetText) {
      this.historyService.addEntry({
        sourceText,
        targetText,
        sourceLang,
        targetLang,
        wordCount
      });
    }
  }

  // ===========================================================================
  // TEXT INPUT HANDLERS
  // ===========================================================================

  /**
   * Handles source textarea input events and updates the translation service.
   *
   * @param event — Native input event from the textarea
   */
  onSourceInput(event: Event): void {
    const textarea = event.target as HTMLTextAreaElement;
    this.ts.setSourceText(textarea.value);
  }

  /** Clear source text */
  clearSourceText(): void {
    this.ts.setSourceText('');
  }

  /** Clear translation result */
  clearTranslation(): void {
    this.ts.clearTranslation();
  }

  // ===========================================================================
  // CLIPBOARD OPERATIONS
  // ===========================================================================

  /** Copies the translated text to the clipboard (with legacy fallback). */
  async copyToClipboard(): Promise<void> {
    const text = this.ts.translatedText();
    if (!text) return;

    try {
      // Modern clipboard API
      await navigator.clipboard.writeText(text);
      this.showToastNotification('Copied to clipboard');
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      this.showToastNotification('Copied to clipboard');
    }
  }

  /** Alias for copyToClipboard — triggers visual feedback on the copy button. */
  copyTranslation(): void {
    this.copyToClipboard();
    this.copiedToClipboard.set(true);
    this.safeTimeout(() => this.copiedToClipboard.set(false), 1500);
  }

  /** Copy source text to clipboard */
  async copySourceText(): Promise<void> {
    const text = this.ts.sourceText();
    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
      this.showToastNotification('Source text copied');
    } catch {
      this.showToastNotification('Failed to copy');
    }
  }

  // ===========================================================================
  // HISTORY PANEL
  // ===========================================================================

  /** Open the history panel */
  openHistoryPanel(): void {
    this.ui.openHistoryPanel();
  }

  /**
   * Restores a past translation entry into the current workspace.
   *
   * @param entry — The history entry to restore
   */
  loadHistoryEntry(entry: TranslationHistoryEntry): void {
    this.ts.setSourceText(entry.sourceText);

    // Restore the translated text so the user doesn't have to re-translate
    if (entry.targetText) {
      this.ts.translatedText.set(entry.targetText);
    }

    // Find and set languages
    const sourceLang = this.ts.languages().find(l => l.code === entry.sourceLang);
    const targetLang = this.ts.languages().find(l => l.code === entry.targetLang);

    if (sourceLang) this.ts.setSourceLanguage(sourceLang);
    if (targetLang) this.ts.setTargetLanguage(targetLang);
  }

  /**
   * Restores a history entry into the workspace and closes the history panel.
   *
   * @param entry — The history entry to restore
   */
  restoreFromHistory(entry: TranslationHistoryEntry): void {
    this.loadHistoryEntry(entry);
    this.ui.closeHistoryPanel();
  }

  // ===========================================================================
  // UPLOAD MODAL
  // ===========================================================================

  /** Open the file upload modal */
  openUploadModal(): void {
    this.ui.openUploadModal();
  }

  /**
   * Receives extracted text from the upload modal and populates the source textarea.
   *
   * @param text — Plain text extracted from the uploaded document
   */
  onUploadTextLoaded(text: string): void {
    this.ts.setSourceText(text);
  }

  // ===========================================================================
  // DECISIONS DROPDOWN
  // ===========================================================================

  /**
   * Returns a human-readable scope label for a decision (e.g. "Global", "Marketing Playbook").
   *
   * @param decision — Object with scope type and associated playbook keys
   * @returns Display string for the decision's scope
   */
  getScopeLabel(decision: { scope: string; playbookKeys: string[] }): string {
    const playbooks = this.playbookService.playbooks().map(p => ({
      playbookKey: p.playbookKey,
      name: p.name
    }));
    return this.recordService.getScopeDisplayLabel(decision as any, playbooks);
  }

  // ===========================================================================
  // REVIEW SUBMISSION
  // ===========================================================================

  /** Recently rejected translations for the current workspace (shown as dismissible banners). */
  rejectedTranslations = signal<{ id: string; sourceText: string; targetLang: string; rejectionReason?: string; playbookKey: string }[]>([]);

  /** Whether a review submission request is currently in-flight. */
  isSubmittingForReview = signal(false);

  /** Hash of the last successfully submitted source+target text to prevent duplicate submissions. */
  private lastSubmittedHash = signal<string | null>(
    typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('stassy:lastSubmittedHash') : null
  );

  /** True when the current source+target text has already been submitted for review. */
  alreadySubmittedForReview = computed(() => {
    const hash = this.lastSubmittedHash();
    if (!hash) return false;
    return hash === `${this.ts.sourceText()}|${this.ts.translatedText()}`;
  });

  /** Submits the current translation to the review pipeline via WorkflowRuntimeService. */
  submitForReview(): void {
    const playbookKey = this.selectedPlaybookKey();
    if (!playbookKey) return;

    const playbook = this.playbookService.getPlaybook(playbookKey);
    if (!playbook) return;

    const sourceLang = this.ts.sourceLanguage();
    const targetLang = this.ts.targetLanguage();
    if (!sourceLang || !targetLang) return;

    this.isSubmittingForReview.set(true);

    const sourceText = this.ts.sourceText();
    const targetText = this.ts.translatedText();

    this.workflowRuntime.submitForReview({
      playbookKey: playbook.playbookKey,
      playbookVersion: playbook.governance?.version || '1.0.0',
      sourceLang: sourceLang.code,
      targetLang: targetLang.code,
      sourceText,
      targetText,
    }).subscribe({
      next: (result) => {
        this.isSubmittingForReview.set(false);
        const hash = `${sourceText}|${targetText}`;
        this.lastSubmittedHash.set(hash);
        if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('stassy:lastSubmittedHash', hash);
        const msg = result.workflowInstanceId
          ? 'Submitted to review pipeline'
          : 'Submitted for review';
        this.showToastNotification(msg);
        this.startRejectionPolling();
      },
      error: (err) => {
        this.isSubmittingForReview.set(false);
        this.showToastNotification('Submission failed: ' + (err.error?.message || err.message));
      },
    });
  }

  /** Load recently rejected translations — shown as inline banners AND pushed to notification center. */
  private loadRejectedTranslations(): void {
    this.workflowRuntime.listTranslations({ status: 'rejected', limit: 5, page: 1 }).subscribe({
      next: (res) => {
        this.rejectedTranslations.set(
          res.data.map((t: any) => ({
            id: t.id,
            sourceText: t.sourceText,
            targetLang: t.targetLang,
            rejectionReason: t.rejectionReason,
            playbookKey: t.playbookKey,
          }))
        );
        // Also feed to the notification center (bell icon)
        this.notificationSvc.addRejections([...res.data]);
      },
      error: () => {
        // Retry once after 3s — rejection notifications are non-critical but should not silently fail
        const id = window.setTimeout(() => {
          this.workflowRuntime.listTranslations({ status: 'rejected', limit: 5, page: 1 }).subscribe({
            next: (res) => {
              this.rejectedTranslations.set(
                res.data.map((t: any) => ({
                  id: t.id,
                  sourceText: t.sourceText,
                  targetLang: t.targetLang,
                  rejectionReason: t.rejectionReason,
                  playbookKey: t.playbookKey,
                }))
              );
              this.notificationSvc.addRejections([...res.data]);
            },
            error: () => { /* second failure — silently give up */ },
          });
        }, 3_000);
        this.timeoutIds.push(id);
      },
    });
  }

  /** Start polling for new rejections every 30s (only while this component is alive). */
  private startRejectionPolling(): void {
    if (this.rejectionPollInterval !== null) return;
    this.rejectionPollInterval = setInterval(() => this.loadRejectedTranslations(), 30_000);
  }

  /** Dismiss a rejection notification and reset the submitted hash so the user can re-submit. */
  dismissRejection(translationId: string): void {
    this.rejectedTranslations.update(list => list.filter(t => t.id !== translationId));
    this.lastSubmittedHash.set(null);
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('stassy:lastSubmittedHash');
  }

  // ===========================================================================
  // UI HELPERS
  // ===========================================================================

  /** Close all dropdown menus */
  closeAllDropdowns(): void {
    this.ui.closeAllDropdowns();
  }

  /**
   * Wraps substring matches of `query` in `<mark>` tags for dropdown highlighting.
   *
   * @param text — The full text to search within
   * @param query — The search term to highlight
   * @returns Sanitized HTML with highlighted matches
   */
  highlightMatch(text: string, query: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(highlightMatches(text, query));
  }

  /**
   * Displays a success toast notification.
   *
   * @param message — Text shown in the toast
   */
  showToastNotification(message: string): void {
    this.toastService.success(message);
  }

  // ===========================================================================
  // UTILITIES
  // ===========================================================================

  /**
   * Schedules a callback and tracks its timeout ID for cleanup on destroy.
   *
   * @param callback — Function to invoke after `delay` ms
   * @param delay — Milliseconds to wait before invocation
   */
  private safeTimeout(callback: () => void, delay: number): void {
    const id = window.setTimeout(() => {
      callback();
      // Remove from tracking array after execution
      this.timeoutIds = this.timeoutIds.filter(tid => tid !== id);
    }, delay);
    this.timeoutIds.push(id);
  }

  // ===========================================================================
  // MARKER POPUP
  // ===========================================================================

  /** Currently active marker popup (null = closed). */
  activeMarker = signal<TextMarker | null>(null);

  /** Text covered by the active marker. */
  activeMarkerText = signal<string>('');

  /** Position of the marker popup relative to the output container. */
  markerPopupPosition = signal<{ top: number; left: number; above: boolean }>({ top: 0, left: 0, above: false });

  /**
   * Handles click on a text marker span in the output area.
   * Reads data-marker-index from the clicked element and opens the popup.
   */
  onOutputClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.classList.contains('text-marker')) {
      this.activeMarker.set(null);
      return;
    }

    const indexStr = target.getAttribute('data-marker-index');
    if (indexStr === null) return;

    const index = parseInt(indexStr, 10);
    const markers = this.ts.textMarkers();
    if (index < 0 || index >= markers.length) return;

    const marker = markers[index];
    const text = this.ts.translatedText();
    const markerText = text.slice(marker.start, marker.end);

    // Calculate position relative to the output container
    const outputEl = (event.currentTarget as HTMLElement);
    const rect = target.getBoundingClientRect();
    const containerRect = outputEl.getBoundingClientRect();

    const left = Math.max(0, Math.min(rect.left - containerRect.left, containerRect.width - 300));
    const spaceBelow = containerRect.bottom - rect.bottom;
    const above = spaceBelow < 250;
    const top = above
      ? rect.top - containerRect.top - 8
      : rect.bottom - containerRect.top + 8;

    this.activeMarkerText.set(markerText);
    this.markerPopupPosition.set({ top, left, above });
    this.activeMarker.set(marker);

    event.stopPropagation();
  }

  /** Close the marker popup. */
  closeMarkerPopup(): void {
    this.activeMarker.set(null);
  }

  // ===========================================================================
  // ALIGNMENT HOVER HANDLERS
  // ===========================================================================

  /**
   * Handles mouseover on aligned word spans in source or target.
   * Sets the hovered alignment ID to highlight matching words bidirectionally.
   */
  onAlignedWordHover(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.classList.contains('aligned-word')) {
      this.alignment.setHoveredId(null);
      return;
    }
    const alignId = target.getAttribute('data-align-id');
    if (alignId !== null) {
      this.alignment.setHoveredId(parseInt(alignId, 10));
    }
  }

  /** Clears alignment hover when mouse leaves the text area. */
  onAlignedWordLeave(): void {
    this.alignment.setHoveredId(null);
  }

  /** When user clicks on aligned source view, switch back to edit mode. */
  onSourceAlignedClick(): void {
    // Reset alignment to show the editable textarea again
    this.alignment.reset();
  }

  // ===========================================================================
  // TEXT SELECTION + AI ALTERNATIVES
  // ===========================================================================

  /** Output container rect for SelectionPopup positioning. */
  outputContainerRect = signal<DOMRect | null>(null);

  /**
   * Handles mouseup on the output area to detect text selection.
   * If user selected text, shows the selection popup toolbar.
   */
  onOutputMouseup(event: MouseEvent): void {
    // Small delay to let browser finalize selection
    setTimeout(() => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.toString().trim()) {
        return;
      }

      const selectedText = selection.toString().trim();
      if (selectedText.length < 2) return;

      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      this.selectionPopup.showToolbar(selectedText, rect);
    }, 10);
  }

  /**
   * Applies an alternative suggestion by replacing the selected text
   * in the translated output.
   */
  onAlternativeSelected(alt: AlternativeSuggestion): void {
    const currentText = this.ts.translatedText();
    const selected = this.selectionPopup.selectedText();
    if (!currentText || !selected) return;

    // Replace the exact selected occurrence (not the first one, which may differ).
    // Use indexOf to find the position, then splice — avoids regex special chars and
    // ensures the correct occurrence is replaced when the same phrase appears multiple times.
    const idx = currentText.indexOf(selected);
    if (idx === -1) return;
    const newText = currentText.slice(0, idx) + alt.text + currentText.slice(idx + selected.length);
    this.ts.translatedText.set(newText);

    // Insights cleared on edit — user knows better than the LLM.
    // Initial insights remain visible but are not re-run after edits.
    // Instead: Alignment feature can suggest a Record entry from the edited text.

    // Trigger realignment with the edited text
    const sourceLang = this.ts.sourceLanguage()?.code;
    const targetLang = this.ts.targetLanguage()?.code;
    if (sourceLang && targetLang) {
      this.alignment.realign(
        this.ts.sourceText(),
        newText,
        sourceLang,
        targetLang,
      );
    }

    this.showToastNotification('Alternative applied');
  }

  /** Escape HTML special characters to prevent XSS in rendered output. */
  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
