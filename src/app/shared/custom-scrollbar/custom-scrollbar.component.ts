import { Component, ElementRef, ViewChild, AfterViewInit, OnDestroy, signal, inject, PLATFORM_ID, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';

@Component({
    selector: 'app-custom-scrollbar',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule],
    template: `
    <div class="scroll-container" #container>
      <div class="scroll-content" #content (scroll)="onScroll()">
        <ng-content></ng-content>
      </div>
      <div 
        class="scroll-track" 
        [class.visible]="showScrollbar()"
        (mousedown)="onTrackClick($event)">
        <div 
          class="scroll-thumb"
          [style.height.px]="thumbHeight()"
          [style.top.px]="thumbPosition()"
          (mousedown)="onThumbMouseDown($event)">
        </div>
      </div>
    </div>
  `,
    styles: [`
    .scroll-container {
      position: relative;
      width: 100%;
      height: 100%;
    }
    
    .scroll-content {
      width: 100%;
      height: 100%;
      overflow-y: auto;
      overflow-x: hidden;
      padding-right: 16px;
      
      /* Hide native scrollbar */
      scrollbar-width: none;
      -ms-overflow-style: none;
    }
    
    .scroll-content::-webkit-scrollbar {
      display: none;
    }
    
    .scroll-track {
      position: absolute;
      top: 4px;
      right: 4px;
      bottom: 4px;
      width: 8px;
      background: rgba(184, 115, 51, 0.08);
      border-radius: 4px;
      opacity: 1;
      transition: opacity 0.2s ease;
    }
    
    .scroll-track:not(.visible) {
      opacity: 0.3;
    }
    
    .scroll-track:hover {
      background: rgba(184, 115, 51, 0.12);
    }
    
    .scroll-thumb {
      position: absolute;
      left: 0;
      right: 0;
      min-height: 30px;
      background: rgba(184, 115, 51, 0.35);
      border-radius: 4px;
      cursor: pointer;
      transition: background 0.15s ease;
    }
    
    .scroll-thumb:hover,
    .scroll-thumb:active {
      background: rgba(184, 115, 51, 0.55);
    }
  `]
})
export class CustomScrollbarComponent implements AfterViewInit, OnDestroy {
    private platformId = inject(PLATFORM_ID);

    @ViewChild('container') containerRef!: ElementRef<HTMLDivElement>;
    @ViewChild('content') contentRef!: ElementRef<HTMLDivElement>;

    readonly showScrollbar = signal(false);
    readonly thumbHeight = signal(50);
    readonly thumbPosition = signal(0);

    private isDragging = false;
    private dragStartY = 0;
    private dragStartScrollTop = 0;
    private resizeObserver?: ResizeObserver;

    // Store bound references to ensure proper cleanup
    private readonly boundMouseMove = this.onMouseMove.bind(this);
    private readonly boundMouseUp = this.onMouseUp.bind(this);

    ngAfterViewInit(): void {
        if (!isPlatformBrowser(this.platformId)) return;

        this.updateScrollbar();

        // Watch for content size changes
        this.resizeObserver = new ResizeObserver(() => {
            this.updateScrollbar();
        });

        this.resizeObserver.observe(this.contentRef.nativeElement);

        // Add mouse event listeners for dragging
        document.addEventListener('mousemove', this.boundMouseMove);
        document.addEventListener('mouseup', this.boundMouseUp);
    }

    ngOnDestroy(): void {
        this.resizeObserver?.disconnect();
        document.removeEventListener('mousemove', this.boundMouseMove);
        document.removeEventListener('mouseup', this.boundMouseUp);
    }

    onScroll(): void {
        this.updateThumbPosition();
    }

    private updateScrollbar(): void {
        const content = this.contentRef?.nativeElement;
        if (!content) return;

        const { scrollHeight, clientHeight } = content;
        const hasScroll = scrollHeight > clientHeight;

        this.showScrollbar.set(hasScroll);

        if (hasScroll) {
            // Calculate thumb height proportional to visible content
            const trackHeight = clientHeight - 8; // Account for track padding
            const ratio = clientHeight / scrollHeight;
            const height = Math.max(30, trackHeight * ratio);
            this.thumbHeight.set(height);
        }

        this.updateThumbPosition();
    }

    private updateThumbPosition(): void {
        const content = this.contentRef?.nativeElement;
        if (!content) return;

        const { scrollTop, scrollHeight, clientHeight } = content;
        const trackHeight = clientHeight - 8 - this.thumbHeight();
        const scrollRatio = scrollTop / (scrollHeight - clientHeight);

        this.thumbPosition.set(scrollRatio * trackHeight);
    }

    onTrackClick(event: MouseEvent): void {
        if (event.target !== event.currentTarget) return;

        const content = this.contentRef.nativeElement;
        const track = event.currentTarget as HTMLElement;
        const rect = track.getBoundingClientRect();
        const clickY = event.clientY - rect.top;
        const trackHeight = rect.height;

        const scrollRatio = clickY / trackHeight;
        const targetScroll = scrollRatio * (content.scrollHeight - content.clientHeight);

        content.scrollTo({ top: targetScroll, behavior: 'smooth' });
    }

    onThumbMouseDown(event: MouseEvent): void {
        event.preventDefault();
        event.stopPropagation();

        this.isDragging = true;
        this.dragStartY = event.clientY;
        this.dragStartScrollTop = this.contentRef.nativeElement.scrollTop;
    }

    private onMouseMove(event: MouseEvent): void {
        if (!this.isDragging) return;

        const content = this.contentRef.nativeElement;
        const deltaY = event.clientY - this.dragStartY;

        const { scrollHeight, clientHeight } = content;
        const trackHeight = clientHeight - 8 - this.thumbHeight();
        const scrollRange = scrollHeight - clientHeight;

        const scrollDelta = (deltaY / trackHeight) * scrollRange;
        content.scrollTop = this.dragStartScrollTop + scrollDelta;
    }

    private onMouseUp(): void {
        this.isDragging = false;
    }
}
