import { Component, ChangeDetectionStrategy, input } from '@angular/core';

@Component({
    selector: 'app-section-header',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="editorial-section-opener">
            <div class="editorial-section-marker">
                <span class="editorial-section-number">{{ number() }}</span>
                <span class="editorial-section-rule"></span>
            </div>
            <div class="editorial-section-meta">
                <h3 class="editorial-section-title">{{ title() }}</h3>
                <p class="editorial-section-subtitle">{{ subtitle() }}</p>
            </div>
        </div>
    `,
    styles: [`
        .editorial-section-opener {
            display: flex;
            align-items: flex-start;
            gap: var(--space-4);
            margin-bottom: var(--space-6);
            padding-bottom: var(--space-4);
        }
        .editorial-section-marker {
            display: flex;
            align-items: center;
            gap: var(--space-3);
            flex-shrink: 0;
            padding-top: 2px;
        }
        .editorial-section-number {
            font-size: 2rem;
            font-weight: 300;
            color: rgba(184, 115, 51, 0.18);
            line-height: 1;
            font-family: var(--font-body);
            letter-spacing: -0.02em;
        }
        .editorial-section-rule {
            display: block;
            width: 40px;
            height: 1px;
            background: linear-gradient(90deg, rgba(184, 115, 51, 0.3), transparent);
        }
        .editorial-section-meta {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .editorial-section-title {
            font-family: var(--font-body);
            font-size: var(--text-xl);
            font-weight: 500;
            color: var(--charcoal);
            margin: 0;
            line-height: 1.2;
        }
        .editorial-section-subtitle {
            font-size: var(--text-sm);
            color: var(--stone);
            margin: 0;
            line-height: 1.4;
        }
    `],
})
export class SectionHeaderComponent {
    number = input.required<string>();
    title = input.required<string>();
    subtitle = input.required<string>();
}
