// ============================================================================
// VOICE SELECTOR COMPONENT — Brand voice / playbook dropdown
// ============================================================================

import {
  Component,
  Input,
  Output,
  EventEmitter,
  signal,
  ViewEncapsulation,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { BrandVoice } from '../../translate.models';
import { ClickOutsideDirective } from '../../../../shared/directives/click-outside.directive';

@Component({
  selector: 'app-voice-selector',
  standalone: true,
  imports: [CommonModule, ClickOutsideDirective],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './voice-selector.component.html',
  styleUrl: './voice-selector.component.scss'
})

/**
 * VoiceSelectorComponent — Dropdown for selecting a brand voice or custom playbook tone.
 *
 * - Separates system-provided voices (Formal, Casual, etc.) from user-created playbooks
 * - Emits the selected BrandVoice for the parent to apply to translations
 */
export class VoiceSelectorComponent {

  // ---- Inputs ----

  /** Currently active brand voice (shown on the trigger button). */
  @Input() selectedVoice: BrandVoice | null = null;

  /** Built-in system voice options (e.g. Formal, Casual, Technical). */
  @Input() systemVoices: BrandVoice[] = [];

  /** User-created playbook voices. */
  @Input() userVoices: BrandVoice[] = [];

  // ---- Outputs ----

  /** Emits the BrandVoice the user selected from the dropdown. */
  @Output() voiceSelected = new EventEmitter<BrandVoice>();

  // ---- Internal State ----

  /** Whether the dropdown panel is currently visible. */
  isOpen = signal(false);

  /** Toggles the dropdown open/closed. */
  toggle(): void {
    this.isOpen.update(v => !v);
  }

  /** Closes the dropdown. */
  close(): void {
    this.isOpen.set(false);
  }

  /**
   * Emits the selected voice and closes the dropdown.
   *
   * @param voice — The BrandVoice the user clicked
   */
  selectVoice(voice: BrandVoice): void {
    this.voiceSelected.emit(voice);
    this.close();
  }
}
