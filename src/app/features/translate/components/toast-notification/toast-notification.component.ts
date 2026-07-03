// ============================================================================
// TOAST NOTIFICATION COMPONENT — Ephemeral feedback messages
// ============================================================================

import {
  Component,
  Input,
  Output,
  EventEmitter,
  ViewEncapsulation,
  ChangeDetectionStrategy,
  OnChanges,
  SimpleChanges,
  OnDestroy
} from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-toast-notification',
  standalone: true,
  imports: [CommonModule],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './toast-notification.component.html',
  styleUrl: './toast-notification.component.scss'
})

/**
 * ToastNotificationComponent — Displays a brief, auto-dismissing feedback message.
 *
 * - Visibility is controlled via the `show` input
 * - Auto-dismisses after `autoDismissMs` milliseconds
 * - Emits `dismissed` so the parent can reset its visibility state
 */
export class ToastNotificationComponent implements OnChanges, OnDestroy {
  /** Text content displayed in the toast. */
  @Input() message = '';

  /** Whether the toast is currently visible. */
  @Input() show = false;

  /** Duration in milliseconds before the toast auto-dismisses. */
  @Input() autoDismissMs = 2000;

  /** Emits when the toast is dismissed (either auto or manual). */
  @Output() dismissed = new EventEmitter<void>();

  /** Timeout ID for the auto-dismiss timer (tracked for cleanup). */
  private timeoutId: ReturnType<typeof setTimeout> | null = null;

  /** Schedules auto-dismiss whenever `show` transitions to true. */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['show'] && this.show) {
      this.scheduleAutoDismiss();
    }
  }

  /** Clears the auto-dismiss timeout on component teardown. */
  ngOnDestroy(): void {
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
    }
  }

  /** Resets and starts the auto-dismiss countdown timer. */
  private scheduleAutoDismiss(): void {
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
    }

    this.timeoutId = setTimeout(() => {
      this.dismissed.emit();
    }, this.autoDismissMs);
  }
}
