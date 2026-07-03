// ============================================================================
// AI Workspace P&L Component — Revenue, costs, and profit per workspace
// ============================================================================
// Shows a cross-workspace P&L overview for a selected month, with drill-down
// into per-workspace revenue detail and manual revenue overrides.

import {
    Component,
    ChangeDetectionStrategy,
    computed,
    inject,
    signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { AiAdminService } from './ai-admin.service.js';
import type { WorkspacePnlRow, WorkspaceRevenue, WorkspacePricing } from './ai-admin.models.js';

@Component({
    selector: 'app-ai-workspace-pnl',
    standalone: true,
    imports: [DecimalPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <!-- All values in USD. Currency conversion not yet implemented. -->
    <div class="ai-workspace-pnl">
      <!-- Header: Month Picker -->
      <div class="flex items-center justify-between mb-6">
        <h3 class="text-lg font-semibold text-[#1A1512]">Workspace P&L</h3>
        <input type="month" [value]="selectedMonth()"
               (change)="selectedMonth.set($any($event.target).value); loadAllPnl()"
               class="text-sm border border-[#E8E0D8] rounded px-3 py-1.5">
      </div>

      <!-- All Workspaces P&L Table -->
      <div class="mb-8">
        <h4 class="text-sm font-semibold uppercase tracking-wider text-[#B87333] mb-3">All Workspaces — {{ selectedMonth() }}</h4>
        <table class="w-full text-sm">
          <thead>
            <tr class="border-b border-[#E8E0D8] text-left text-xs text-[#6B5E54] uppercase tracking-wider">
              <th class="py-2 px-3">Workspace</th>
              <th class="py-2 px-3 text-right">W\u00f6rter</th>
              <th class="py-2 px-3 text-right">Einnahmen</th>
              <th class="py-2 px-3 text-right">Kosten</th>
              <th class="py-2 px-3 text-right">Profit</th>
              <th class="py-2 px-3 text-right">Marge</th>
            </tr>
          </thead>
          <tbody>
            @for (row of allWsPnl(); track row.workspaceId) {
              <tr class="border-b border-[#F0EBE4] hover:bg-[#FAFAF8] cursor-pointer"
                  (click)="selectedWsId.set(row.workspaceId); loadWorkspaceDetail()">
                <td class="py-2.5 px-3 font-medium">{{ row.workspaceId }}</td>
                <td class="py-2.5 px-3 text-right">{{ row.wordsTotal | number }}</td>
                <td class="py-2.5 px-3 text-right text-green-700">\${{ row.revenueTotal.toFixed(2) }}</td>
                <td class="py-2.5 px-3 text-right text-red-600">\${{ row.costTotal.toFixed(2) }}</td>
                <td class="py-2.5 px-3 text-right font-medium"
                    [class.text-green-700]="row.profit >= 0"
                    [class.text-red-600]="row.profit < 0">
                  \${{ row.profit.toFixed(2) }}
                </td>
                <td class="py-2.5 px-3 text-right">{{ row.marginPct }}%</td>
              </tr>
            }
            <!-- Totals row -->
            @if (allWsPnl().length > 0) {
              <tr class="border-t-2 border-[#1A1512] font-semibold">
                <td class="py-2.5 px-3">GESAMT</td>
                <td class="py-2.5 px-3 text-right">{{ totalWords() | number }}</td>
                <td class="py-2.5 px-3 text-right text-green-700">\${{ totalRevenue().toFixed(2) }}</td>
                <td class="py-2.5 px-3 text-right text-red-600">\${{ totalCost().toFixed(2) }}</td>
                <td class="py-2.5 px-3 text-right"
                    [class.text-green-700]="totalProfit() >= 0"
                    [class.text-red-600]="totalProfit() < 0">
                  \${{ totalProfit().toFixed(2) }}
                </td>
                <td class="py-2.5 px-3 text-right">{{ totalMargin() }}%</td>
              </tr>
            }
          </tbody>
        </table>

        @if (allWsPnl().length === 0 && !loading()) {
          <p class="text-sm text-[#6B5E54] text-center py-8">No P&L data for {{ selectedMonth() }}.</p>
        }
      </div>

      <!-- Workspace Detail (when selectedWsId is set) -->
      @if (selectedWsId()) {
        <div class="border-t border-[#E8E0D8] pt-6">
          <div class="flex items-center justify-between mb-4">
            <h4 class="text-sm font-semibold uppercase tracking-wider text-[#B87333]">
              Detail: {{ selectedWsId() }}
            </h4>
            <div class="flex items-center gap-3">
              <button class="text-xs text-[#B87333] underline" (click)="onCalculateRevenue()">
                Recalculate Revenue
              </button>
              <button class="text-xs text-[#6B5E54] underline" (click)="selectedWsId.set('')">
                Close
              </button>
            </div>
          </div>

          <!-- Pricing Config (BUG-06) -->
          <div class="mb-6 p-4 bg-[#FAFAF8] border border-[#E8E0D8] rounded-lg">
            <h5 class="text-xs font-semibold uppercase tracking-wider text-[#6B5E54] mb-3">Pricing</h5>
            <div class="grid grid-cols-2 gap-3">
              <label class="text-xs text-[#6B5E54]">
                USD / Word
                <input type="number" step="0.00001" class="w-full mt-1 text-sm border border-[#E8E0D8] rounded px-2 py-1"
                       [value]="editPricePerWord()" (input)="editPricePerWord.set(+$any($event.target).value)">
              </label>
              <label class="text-xs text-[#6B5E54]">
                USD / Record Import
                <input type="number" step="0.00001" class="w-full mt-1 text-sm border border-[#E8E0D8] rounded px-2 py-1"
                       [value]="editPricePerRecordImport()" (input)="editPricePerRecordImport.set(+$any($event.target).value)">
              </label>
              <label class="text-xs text-[#6B5E54]">
                USD / Record Health Scan
                <input type="number" step="0.00001" class="w-full mt-1 text-sm border border-[#E8E0D8] rounded px-2 py-1"
                       [value]="editPricePerRecordHealthScan()" (input)="editPricePerRecordHealthScan.set(+$any($event.target).value)">
              </label>
              <label class="text-xs text-[#6B5E54]">
                USD / Record Curation
                <input type="number" step="0.00001" class="w-full mt-1 text-sm border border-[#E8E0D8] rounded px-2 py-1"
                       [value]="editPricePerRecordCuration()" (input)="editPricePerRecordCuration.set(+$any($event.target).value)">
              </label>
            </div>
            <button class="mt-3 px-3 py-1.5 text-xs font-medium text-white bg-[#B87333] rounded hover:bg-[#9A6030] disabled:opacity-50"
                    [disabled]="savingPricing()"
                    (click)="savePricing()">
              {{ savingPricing() ? 'Saving...' : 'Save Pricing' }}
            </button>
          </div>

          <!-- P&L Summary for selected workspace -->
          @if (selectedPnl(); as pnl) {
            <div class="grid grid-cols-4 gap-4 mb-6">
              <div class="bg-white border border-[#E8E0D8] rounded-lg p-3">
                <div class="text-xs text-[#6B5E54] uppercase tracking-wider">Words Revenue</div>
                <div class="text-lg font-semibold text-green-700 mt-1">\${{ pnl.revenueWords.toFixed(2) }}</div>
              </div>
              <div class="bg-white border border-[#E8E0D8] rounded-lg p-3">
                <div class="text-xs text-[#6B5E54] uppercase tracking-wider">Records Revenue</div>
                <div class="text-lg font-semibold text-green-700 mt-1">\${{ pnl.revenueRecords.toFixed(2) }}</div>
              </div>
              <div class="bg-white border border-[#E8E0D8] rounded-lg p-3">
                <div class="text-xs text-[#6B5E54] uppercase tracking-wider">AI Costs</div>
                <div class="text-lg font-semibold text-red-600 mt-1">\${{ pnl.costTotal.toFixed(2) }}</div>
              </div>
              <div class="bg-white border border-[#E8E0D8] rounded-lg p-3">
                <div class="text-xs text-[#6B5E54] uppercase tracking-wider">Profit</div>
                <div class="text-lg font-semibold mt-1"
                     [class.text-green-700]="pnl.profit >= 0"
                     [class.text-red-600]="pnl.profit < 0">
                  \${{ pnl.profit.toFixed(2) }}
                </div>
              </div>
            </div>
          }

          <!-- Revenue Detail Table with Inline Edit -->
          <table class="w-full text-sm mb-6">
            <thead>
              <tr class="border-b border-[#E8E0D8] text-xs text-[#6B5E54] uppercase tracking-wider">
                <th class="py-2 px-3 text-left">Kategorie</th>
                <th class="py-2 px-3 text-right">Units</th>
                <th class="py-2 px-3 text-right">Preis/Unit</th>
                <th class="py-2 px-3 text-right">Auto</th>
                <th class="py-2 px-3 text-right">Manuell Override</th>
                <th class="py-2 px-3 text-right">Effektiv</th>
              </tr>
            </thead>
            <tbody>
              @for (rev of revenue(); track rev.category) {
                <tr class="border-b border-[#F0EBE4]">
                  <td class="py-2.5 px-3 font-medium">{{ rev.category === 'words' ? 'W\u00f6rter' : 'Records' }}</td>
                  <td class="py-2.5 px-3 text-right">{{ rev.units | number }}</td>
                  <td class="py-2.5 px-3 text-right">\${{ rev.unitPrice }}</td>
                  <td class="py-2.5 px-3 text-right text-[#6B5E54]">\${{ rev.autoRevenue.toFixed(2) }}</td>
                  <td class="py-2.5 px-3 text-right">
                    <input type="number" step="0.01"
                           class="w-24 text-right text-sm border border-[#E8E0D8] rounded px-2 py-0.5 focus:outline-none focus:border-[#B87333]"
                           [value]="rev.manualRevenue ?? ''"
                           (blur)="saveManualRevenue(rev.category, $any($event.target).value, '')"
                           placeholder="&#x2014;">
                  </td>
                  <td class="py-2.5 px-3 text-right font-semibold text-green-700">\${{ rev.effectiveRevenue.toFixed(2) }}</td>
                </tr>
              }
            </tbody>
          </table>

          @if (revenue().length === 0 && !loading()) {
            <p class="text-sm text-[#6B5E54] text-center py-4">No revenue data yet. Click "Recalculate Revenue" to generate.</p>
          }
        </div>
      }
    </div>
    `,
})
export class AiWorkspacePnlComponent {
    private service = inject(AiAdminService);

    // ── State ──────────────────────────────────────────────────────────────

    selectedWsId = signal<string>('');
    selectedMonth = signal(new Date().toISOString().substring(0, 7));
    pnlData = signal<WorkspacePnlRow[]>([]);
    revenue = signal<WorkspaceRevenue[]>([]);
    pricing = signal<WorkspacePricing | null>(null);
    loading = signal(false);
    allWsPnl = signal<WorkspacePnlRow[]>([]);

    // Pricing editor signals (BUG-06)
    editPricePerWord = signal<number>(0.01);
    editPricePerRecordImport = signal<number>(0.0001);
    editPricePerRecordHealthScan = signal<number>(0.0005);
    editPricePerRecordCuration = signal<number>(0.00005);
    savingPricing = signal(false);

    // ── Computed ────────────────────────────────────────────────────────────

    selectedPnl = computed(() =>
        this.pnlData().find(p => p.month === this.selectedMonth()) ?? null,
    );

    totalRevenue = computed(() =>
        this.allWsPnl().reduce((s, r) => s + r.revenueTotal, 0),
    );

    totalCost = computed(() =>
        this.allWsPnl().reduce((s, r) => s + r.costTotal, 0),
    );

    totalProfit = computed(() => this.totalRevenue() - this.totalCost());

    totalMargin = computed(() =>
        this.totalRevenue() > 0
            ? ((this.totalProfit() / this.totalRevenue()) * 100).toFixed(1)
            : '0.0',
    );

    totalWords = computed(() =>
        this.allWsPnl().reduce((s, r) => s + r.wordsTotal, 0),
    );

    // ── Lifecycle ──────────────────────────────────────────────────────────

    ngOnInit(): void {
        this.loadAllPnl();
    }

    // ── Data Loading ───────────────────────────────────────────────────────

    /** Fetch P&L data for all workspaces in the selected month. */
    loadAllPnl(): void {
        this.loading.set(true);
        this.service.getPnlAll(this.selectedMonth()).subscribe({
            next: (rows) => {
                this.allWsPnl.set(rows);
                this.loading.set(false);
            },
            error: () => this.loading.set(false),
        });
    }

    /** Load detail P&L + revenue for the selected workspace. */
    loadWorkspaceDetail(): void {
        const wsId = this.selectedWsId();
        if (!wsId) return;

        this.loading.set(true);

        this.service.getPnl(wsId).subscribe({
            next: (rows) => this.pnlData.set(rows),
            error: () => { /* swallowed: detail load failure is non-critical */ },
        });

        this.service.getRevenue(wsId, this.selectedMonth()).subscribe({
            next: (rows) => {
                this.revenue.set(rows);
                this.loading.set(false);
            },
            error: () => this.loading.set(false),
        });

        this.service.getPricing(wsId).subscribe({
            next: (p) => {
                this.pricing.set(p);
                if (p) {
                    this.editPricePerWord.set(p.pricePerWord);
                    this.editPricePerRecordImport.set(p.pricePerRecordImport);
                    this.editPricePerRecordHealthScan.set(p.pricePerRecordHealthScan);
                    this.editPricePerRecordCuration.set(p.pricePerRecordCuration);
                }
            },
            error: () => { /* swallowed: pricing load failure is non-critical */ },
        });
    }

    /** Trigger server-side revenue recalculation, then reload detail. */
    onCalculateRevenue(): void {
        const wsId = this.selectedWsId();
        if (!wsId) return;

        this.loading.set(true);
        this.service.calculateRevenue(wsId, this.selectedMonth()).subscribe({
            next: () => {
                this.loadWorkspaceDetail();
                this.loadAllPnl();
            },
            error: () => this.loading.set(false),
        });
    }

    /** Save workspace pricing configuration, then reload detail. */
    savePricing(): void {
        const wsId = this.selectedWsId();
        if (!wsId) return;

        this.savingPricing.set(true);
        this.service.updatePricing(wsId, {
            pricePerWord: this.editPricePerWord(),
            pricePerRecordImport: this.editPricePerRecordImport(),
            pricePerRecordHealthScan: this.editPricePerRecordHealthScan(),
            pricePerRecordCuration: this.editPricePerRecordCuration(),
        }).subscribe({
            next: () => { this.savingPricing.set(false); this.loadWorkspaceDetail(); },
            error: () => this.savingPricing.set(false),
        });
    }

    /** Save a manual revenue override, then reload detail. */
    saveManualRevenue(category: string, rawValue: string, note: string): void {
        const wsId = this.selectedWsId();
        if (!wsId) return;

        const manualRevenue = rawValue.trim() === '' ? null : parseFloat(rawValue);

        this.service.setManualRevenue(wsId, {
            month: this.selectedMonth(),
            category,
            manualRevenue,
            manualNote: note || undefined,
        }).subscribe({
            next: () => {
                this.loadWorkspaceDetail();
                this.loadAllPnl();
            },
            error: () => { /* swallowed: save failure handled by HTTP interceptor toast */ },
        });
    }
}
