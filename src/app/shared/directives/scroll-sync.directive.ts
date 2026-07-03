/**
 * Scroll Sync Directive
 *
 * Synchronizes scrolling between two elements (e.g., source and target panels).
 *
 * ## For Backend Developers:
 * - Apply to the source element
 * - Pass the target element reference via input
 * - Scrolling in either direction syncs proportionally
 *
 * ## Usage:
 * ```html
 * <textarea #source [appScrollSync]="target"></textarea>
 * <div #target [appScrollSync]="source"></div>
 * ```
 */
import {
  Directive,
  ElementRef,
  OnDestroy,
  AfterViewInit,
  inject,
  input,
  PLATFORM_ID
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

@Directive({
  selector: '[appScrollSync]',
  standalone: true
})
export class ScrollSyncDirective implements AfterViewInit, OnDestroy {
  private elementRef = inject(ElementRef);
  private platformId = inject(PLATFORM_ID);

  /** Target element to sync scroll with */
  readonly targetElement = input<HTMLElement | null>(null, { alias: 'appScrollSync' });

  private isScrollSyncing = false;
  private scrollHandler: ((e: Event) => void) | null = null;
  private animationFrameId: number | null = null;

  ngAfterViewInit(): void {
    this.setupScrollListener();
  }

  ngOnDestroy(): void {
    this.removeScrollListener();
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }
  }

  private setupScrollListener(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.scrollHandler = (event: Event) => this.onScroll(event);
    this.elementRef.nativeElement.addEventListener('scroll', this.scrollHandler, { passive: true });
  }

  private removeScrollListener(): void {
    if (this.scrollHandler) {
      this.elementRef.nativeElement.removeEventListener('scroll', this.scrollHandler);
    }
  }

  private onScroll(event: Event): void {
    if (this.isScrollSyncing) return;

    // Cancel any pending frame to avoid stacking
    if (this.animationFrameId) cancelAnimationFrame(this.animationFrameId);

    this.animationFrameId = requestAnimationFrame(() => {
      const target = this.targetElement();
      if (!target) return;

      this.isScrollSyncing = true;

      const source = event.target as HTMLElement;

      // Calculate proportional scroll ratio and apply to target
      const sourceMaxScroll = source.scrollHeight - source.clientHeight;
      const scrollRatio = sourceMaxScroll > 0 ? source.scrollTop / sourceMaxScroll : 0;

      const targetMaxScroll = target.scrollHeight - target.clientHeight;
      target.scrollTop = scrollRatio * targetMaxScroll;

      // Release lock on next frame to prevent single-frame recursion
      requestAnimationFrame(() => { this.isScrollSyncing = false; });
    });
  }
}
