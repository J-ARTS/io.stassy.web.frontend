// ============================================================================
// AI Usage Dashboard — Per-workspace translation usage overview
// ============================================================================
import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { AiAdminService } from './ai-admin.service';
import { WorkspaceContextService } from '../../../core/services/workspace-context.service';

@Component({
    selector: 'app-ai-usage-dashboard',
    standalone: true,
    imports: [DecimalPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="ai-usage-dashboard">
      <div class="mb-6">
        <h3 class="text-lg font-semibold text-[#1A1512]">Usage Dashboard</h3>
        <p class="text-sm text-[#6B5E54] mt-1">Monthly translation usage for this workspace.</p>
      </div>

      @if (usage()) {
        <!-- Current Month Summary -->
        <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div class="bg-white border border-[#E8E0D8] rounded-lg p-4">
            <div class="text-xs text-[#6B5E54] uppercase tracking-wider">Words Translated</div>
            <div class="text-2xl font-bold text-[#1A1512] mt-1">{{ usage().wordsTranslated | number }}</div>
            @if (usage().wordsLimit > 0) {
              <div class="mt-2 bg-[#F5F0EB] rounded-full h-2">
                <div class="h-2 rounded-full transition-all"
                     [class.bg-[#B87333]]="usage().wordsPercentage < 80"
                     [class.bg-yellow-500]="usage().wordsPercentage >= 80 && usage().wordsPercentage < 100"
                     [class.bg-red-500]="usage().wordsPercentage >= 100"
                     [style.width.%]="Math.min(usage().wordsPercentage, 100)"></div>
              </div>
              <div class="text-xs text-[#9B8E82] mt-1">{{ usage().wordsPercentage }}% of {{ usage().wordsLimit | number }} limit</div>
            }
          </div>
          <div class="bg-white border border-[#E8E0D8] rounded-lg p-4">
            <div class="text-xs text-[#6B5E54] uppercase tracking-wider">Documents</div>
            <div class="text-2xl font-bold text-[#1A1512] mt-1">{{ usage().documentsTranslated | number }}</div>
          </div>
          <div class="bg-white border border-[#E8E0D8] rounded-lg p-4">
            <div class="text-xs text-[#6B5E54] uppercase tracking-wider">API Calls</div>
            <div class="text-2xl font-bold text-[#1A1512] mt-1">{{ usage().translationCalls | number }}</div>
          </div>
          <div class="bg-white border border-[#E8E0D8] rounded-lg p-4">
            <div class="text-xs text-[#6B5E54] uppercase tracking-wider">Plan</div>
            <div class="text-2xl font-bold text-[#B87333] mt-1 capitalize">{{ usage().planTier }}</div>
          </div>
        </div>

        <!-- History -->
        @if (history().length > 0) {
          <h4 class="text-sm font-semibold text-[#1A1512] mb-3">Monthly History</h4>
          <div class="space-y-2">
            @for (month of history(); track month.month) {
              <div class="flex items-center gap-4 py-2 px-4 bg-white border border-[#E8E0D8] rounded-lg">
                <span class="text-sm font-medium text-[#1A1512] min-w-[80px]">{{ month.month }}</span>
                <span class="text-sm text-[#6B5E54]">{{ month.wordsTranslated | number }} words</span>
                <span class="text-sm text-[#6B5E54]">{{ month.documentsTranslated }} docs</span>
                <span class="text-sm text-[#9B8E82] ml-auto">\${{ month.totalCostUsd.toFixed(2) }}</span>
              </div>
            }
          </div>
        }
      } @else {
        <div class="text-sm text-[#9B8E82]">Loading usage data...</div>
      }
    </div>
    `,
})
export class AiUsageDashboardComponent {
    private service = inject(AiAdminService);
    private wsContext = inject(WorkspaceContextService);
    Math = Math;

    usage = signal<any>(null);
    history = signal<any[]>([]);

    ngOnInit(): void {
        const wsId = this.wsContext.workspace().id;
        this.service.getWorkspaceUsage(wsId).subscribe({
            next: (data) => this.usage.set(data),
        });
        this.service.getWorkspaceUsageHistory(wsId).subscribe({
            next: (data) => this.history.set(data as any[]),
        });
    }
}
