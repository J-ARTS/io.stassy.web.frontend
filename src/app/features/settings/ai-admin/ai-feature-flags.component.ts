// ============================================================================
// AI Feature Flags — View plan-based feature availability
// ============================================================================
import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { AiAdminService } from './ai-admin.service';
import { WorkspaceContextService } from '../../../core/services/workspace-context.service';

@Component({
    selector: 'app-ai-feature-flags',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="ai-feature-flags">
      <div class="mb-6">
        <h3 class="text-lg font-semibold text-[#1A1512]">Feature Availability</h3>
        <p class="text-sm text-[#6B5E54] mt-1">Features available on your current plan. Upgrade to unlock more.</p>
      </div>

      @if (flags()) {
        <div class="space-y-1.5">
          @for (entry of flagEntries(); track entry.key) {
            <div class="flex items-center gap-3 py-2.5 px-4 bg-white border border-[#E8E0D8] rounded-lg">
              <span class="text-lg" [class.opacity-30]="!entry.enabled">
                {{ entry.enabled ? '&#10003;' : '&#10007;' }}
              </span>
              <span class="flex-1 text-sm" [class.text-[#1A1512]]="entry.enabled" [class.text-[#9B8E82]]="!entry.enabled">
                {{ formatFeatureName(entry.key) }}
              </span>
              <span class="text-xs px-2 py-0.5 rounded"
                    [class.bg-green-100]="entry.enabled" [class.text-green-700]="entry.enabled"
                    [class.bg-[#F5F0EB]]="!entry.enabled" [class.text-[#9B8E82]]="!entry.enabled">
                {{ entry.enabled ? 'Available' : 'Upgrade Required' }}
              </span>
            </div>
          }
        </div>
      } @else {
        <div class="text-sm text-[#9B8E82]">Loading features...</div>
      }
    </div>
    `,
})
export class AiFeatureFlagsComponent {
    private service = inject(AiAdminService);
    private wsContext = inject(WorkspaceContextService);

    flags = signal<Record<string, boolean> | null>(null);

    flagEntries = signal<{ key: string; enabled: boolean }[]>([]);

    ngOnInit(): void {
        const wsId = this.wsContext.workspace().id;
        this.service.getFeatureFlags(wsId).subscribe({
            next: (data) => {
                this.flags.set(data);
                this.flagEntries.set(
                    Object.entries(data)
                        .map(([key, enabled]) => ({ key, enabled }))
                        .sort((a, b) => (a.enabled === b.enabled ? a.key.localeCompare(b.key) : a.enabled ? -1 : 1)),
                );
            },
        });
    }

    formatFeatureName(key: string): string {
        return key
            .replace(/\./g, ' — ')
            .replace(/-/g, ' ')
            .replace(/\b\w/g, c => c.toUpperCase());
    }
}
