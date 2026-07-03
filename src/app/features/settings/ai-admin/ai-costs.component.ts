// ============================================================================
// AI Costs Component — Monthly AI cost dashboard
// ============================================================================
// Shows monthly AI costs aggregated by feature and provider with summary cards
// (total cost, API calls, tokens) and a detailed cost breakdown table sorted
// by cost descending.

import {
    Component,
    ChangeDetectionStrategy,
    computed,
    inject,
    signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { AiAdminService } from './ai-admin.service.js';
import type { MonthlyCostRow } from './ai-admin.models.js';

@Component({
    selector: 'app-ai-costs',
    standalone: true,
    imports: [DecimalPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="ai-costs">
      <div class="flex items-center justify-between mb-6">
        <h3 class="text-lg font-semibold text-[#1A1512]">AI Costs</h3>
        <input type="month" [value]="selectedMonth()"
               (change)="selectedMonth.set($any($event.target).value); loadCosts()"
               class="text-sm border border-[#E8E0D8] rounded px-3 py-1.5">
      </div>

      <!-- Summary Cards -->
      <div class="grid grid-cols-3 gap-4 mb-6">
        <div class="bg-white border border-[#E8E0D8] rounded-lg p-4">
          <div class="text-xs text-[#6B5E54] uppercase tracking-wider">Total Cost</div>
          <div class="text-2xl font-semibold text-[#1A1512] mt-1">\${{ totalCost().toFixed(2) }}</div>
        </div>
        <div class="bg-white border border-[#E8E0D8] rounded-lg p-4">
          <div class="text-xs text-[#6B5E54] uppercase tracking-wider">API Calls</div>
          <div class="text-2xl font-semibold text-[#1A1512] mt-1">{{ totalCalls() | number }}</div>
        </div>
        <div class="bg-white border border-[#E8E0D8] rounded-lg p-4">
          <div class="text-xs text-[#6B5E54] uppercase tracking-wider">Total Tokens</div>
          <div class="text-2xl font-semibold text-[#1A1512] mt-1">{{ totalTokens() | number }}</div>
        </div>
      </div>

      <!-- Cost Table -->
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b border-[#E8E0D8] text-left text-xs text-[#6B5E54] uppercase tracking-wider">
            <th class="py-2 px-3">Feature</th>
            <th class="py-2 px-3">Provider</th>
            <th class="py-2 px-3">Model</th>
            <th class="py-2 px-3 text-right">Calls</th>
            <th class="py-2 px-3 text-right">Input Tokens</th>
            <th class="py-2 px-3 text-right">Output Tokens</th>
            <th class="py-2 px-3 text-right">Cost</th>
          </tr>
        </thead>
        <tbody>
          @for (c of sortedCosts(); track c.feature + c.model) {
            <tr class="border-b border-[#F0EBE4] hover:bg-[#FAFAF8]">
              <td class="py-2.5 px-3 font-medium">{{ c.feature }}</td>
              <td class="py-2.5 px-3 text-[#6B5E54]">{{ c.provider }}</td>
              <td class="py-2.5 px-3 text-[#6B5E54]">{{ c.model }}</td>
              <td class="py-2.5 px-3 text-right">{{ c.callCount | number }}</td>
              <td class="py-2.5 px-3 text-right">{{ c.totalInputTokens | number }}</td>
              <td class="py-2.5 px-3 text-right">{{ c.totalOutputTokens | number }}</td>
              <td class="py-2.5 px-3 text-right font-medium">\${{ c.totalCostUsd.toFixed(4) }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    `,
})
export class AiCostsComponent {
    private service = inject(AiAdminService);

    // ── State ──────────────────────────────────────────────────────────────

    costs = signal<MonthlyCostRow[]>([]);
    loading = signal(false);
    selectedMonth = signal(new Date().toISOString().substring(0, 7));

    // ── Computed ────────────────────────────────────────────────────────────

    totalCost = computed(() => this.costs().reduce((sum, c) => sum + c.totalCostUsd, 0));
    totalCalls = computed(() => this.costs().reduce((sum, c) => sum + c.callCount, 0));
    totalTokens = computed(() => this.costs().reduce((sum, c) => sum + c.totalInputTokens + c.totalOutputTokens, 0));
    sortedCosts = computed(() => [...this.costs()].sort((a, b) => b.totalCostUsd - a.totalCostUsd));

    // ── Lifecycle ──────────────────────────────────────────────────────────

    ngOnInit(): void {
        this.loadCosts();
    }

    // ── Data Loading ───────────────────────────────────────────────────────

    /** Fetch cost data for the selected month. */
    loadCosts(): void {
        this.loading.set(true);
        this.service.getCosts(this.selectedMonth()).subscribe({
            next: (costs) => {
                this.costs.set(costs);
                this.loading.set(false);
            },
            error: () => this.loading.set(false),
        });
    }
}
