// ============================================================================
// STATS PANEL COMPONENT — Text statistics and translation estimates
// ============================================================================

import {
  Component,
  Input,
  Output,
  EventEmitter,
  ViewEncapsulation,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * Shape of the text statistics object produced by TranslateService.textStats.
 *
 * Covers counts (words, characters, sentences, paragraphs), reading time,
 * target-language expansion estimates, and CJK-aware primary metrics.
 */
export interface TextStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  sentences: number;
  paragraphs: number;
  readingTimeMinutes: number;
  formattedWordCount: string;
  formattedCharCount: string;
  formattedReadingTime: string;
  estimatedTargetWords: number;
  formattedTargetWords: string;
  expansionRatio: number;
  expansionString: string;
  estimatedCost: number;
  formattedCost: string;
  isSourceCJK: boolean;
  isTargetCJK: boolean;
  primaryCount: number;
  primaryLabel: string;
  formattedPrimary: string;
}

@Component({
  selector: 'app-stats-panel',
  standalone: true,
  imports: [CommonModule],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stats-panel.component.html',
  styleUrl: './stats-panel.component.scss'
})

/**
 * StatsPanelComponent — Displays word count, character count, reading time, and translation estimates.
 *
 * - Compact bar shows primary metric (words or characters depending on CJK)
 * - Expandable detail panel reveals full statistics and cost estimate
 */
export class StatsPanelComponent {
  /** Computed text statistics from the parent TranslateComponent. */
  @Input() textStats!: TextStats;

  /** Whether the detail panel is currently expanded. */
  @Input() expanded = false;

  /** Two-way binding output -- emits the new expanded state on toggle. */
  @Output() expandedChange = new EventEmitter<boolean>();

  /** Toggles the expanded state and emits the new value. */
  toggle(): void {
    this.expandedChange.emit(!this.expanded);
  }
}
