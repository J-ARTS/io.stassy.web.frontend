// ============================================================================
// AI Audit Log — Unified workspace audit timeline viewer
// ============================================================================
import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AiAdminService } from './ai-admin.service';
import { WorkspaceContextService } from '../../../core/services/workspace-context.service';
import type { AuditEvent, AuditStats } from './ai-admin.models';

@Component({
    selector: 'app-ai-audit-log',
    standalone: true,
    imports: [DatePipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="ai-audit-log">
      <div class="flex items-center justify-between mb-6">
        <div>
          <h3 class="text-lg font-semibold text-[#1A1512]">Audit Log</h3>
          <p class="text-sm text-[#6B5E54] mt-1">Unified timeline of all workspace activity.</p>
        </div>
        <a [href]="exportUrl" class="text-xs px-3 py-1.5 bg-white border border-[#E8E0D8] rounded-lg text-[#6B5E54] hover:border-[#B87333] transition-colors" download>
          Export CSV
        </a>
      </div>

      <!-- Stats Row -->
      @if (stats()) {
        <div class="grid grid-cols-3 md:grid-cols-6 gap-3 mb-6">
          @for (stat of statEntries(); track stat.label) {
            <button class="bg-white border rounded-lg p-3 text-center transition-colors"
                    [class.border-[#B87333]]="activeSource() === stat.source"
                    [class.border-[#E8E0D8]]="activeSource() !== stat.source"
                    (click)="filterBySource(stat.source)">
              <div class="text-xl font-bold text-[#1A1512]">{{ stat.count }}</div>
              <div class="text-xs text-[#6B5E54]">{{ stat.label }}</div>
            </button>
          }
        </div>
      }

      <!-- Search -->
      <div class="flex gap-3 mb-4">
        <input type="text" placeholder="Search events..."
               class="flex-1 px-3 py-2 text-sm border border-[#E8E0D8] rounded-lg focus:outline-none focus:border-[#B87333]"
               [value]="searchQuery()"
               (input)="onSearch($event)">
        @if (activeSource()) {
          <button class="text-xs px-3 py-2 bg-[#B87333] text-white rounded-lg" (click)="clearFilters()">
            {{ activeSource() }} &times;
          </button>
        }
      </div>

      <!-- Events -->
      @if (loading()) {
        <div class="text-sm text-[#9B8E82] py-8 text-center">Loading audit events...</div>
      } @else if (events().length === 0) {
        <div class="text-sm text-[#9B8E82] py-8 text-center">No audit events found.</div>
      } @else {
        <div class="space-y-1">
          @for (event of events(); track event.id) {
            <div class="flex items-start gap-3 py-3 px-4 bg-white border border-[#E8E0D8] rounded-lg hover:border-[#B87333]/30 transition-colors">
              <!-- Source Icon -->
              <div class="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-semibold"
                   [class.bg-blue-100]="event.source === 'record'"
                   [class.text-blue-700]="event.source === 'record'"
                   [class.bg-purple-100]="event.source === 'workflow'"
                   [class.text-purple-700]="event.source === 'workflow'"
                   [class.bg-green-100]="event.source === 'document'"
                   [class.text-green-700]="event.source === 'document'"
                   [class.bg-amber-100]="event.source === 'approval'"
                   [class.text-amber-700]="event.source === 'approval'"
                   [class.bg-[#F5F0EB]]="event.source === 'playbook_version' || event.source === 'playbook_team'"
                   [class.text-[#6B5E54]]="event.source === 'playbook_version' || event.source === 'playbook_team'">
                {{ sourceIcon(event.source) }}
              </div>

              <!-- Content -->
              <div class="flex-1 min-w-0">
                <div class="text-sm text-[#1A1512]">{{ event.summary }}</div>
                <div class="flex items-center gap-2 mt-1">
                  <span class="text-xs text-[#9B8E82]">{{ event.occurred_at | date:'medium' }}</span>
                  @if (event.actor_name) {
                    <span class="text-xs text-[#6B5E54]">by {{ event.actor_name }}</span>
                  }
                  <span class="text-xs px-1.5 py-0.5 bg-[#F5F0EB] rounded text-[#6B5E54]">{{ event.source }}</span>
                </div>
              </div>
            </div>
          }
        </div>

        <!-- Load More -->
        @if (hasMore()) {
          <div class="mt-4 text-center">
            <button class="text-sm px-4 py-2 border border-[#E8E0D8] rounded-lg text-[#6B5E54] hover:border-[#B87333] transition-colors"
                    [disabled]="loadingMore()"
                    (click)="loadMore()">
              {{ loadingMore() ? 'Loading...' : 'Load More' }}
            </button>
          </div>
        }

        <div class="text-xs text-[#9B8E82] mt-3 text-center">
          Showing {{ events().length }} of {{ total() }} events
        </div>
      }
    </div>
    `,
})
export class AiAuditLogComponent {
    private service = inject(AiAdminService);
    private wsContext = inject(WorkspaceContextService);

    stats = signal<AuditStats | null>(null);
    events = signal<AuditEvent[]>([]);
    total = signal(0);
    nextCursor = signal<string | null>(null);
    loading = signal(true);
    loadingMore = signal(false);
    activeSource = signal<string>('');
    searchQuery = signal('');
    exportUrl = '';

    hasMore = computed(() => this.events().length < this.total());

    statEntries = computed(() => {
        const s = this.stats();
        if (!s) return [];
        return [
            { label: 'All', count: s.total, source: '' },
            { label: 'Records', count: s.records, source: 'record' },
            { label: 'Workflow', count: s.workflow, source: 'workflow' },
            { label: 'Documents', count: s.documents, source: 'document' },
            { label: 'Approvals', count: s.approvals, source: 'approval' },
            { label: 'Playbooks', count: s.playbookVersions, source: 'playbook_version' },
        ];
    });

    ngOnInit(): void {
        const wsId = this.wsContext.workspace().id;
        this.exportUrl = this.service.getAuditExportUrl(wsId);

        this.service.getAuditStats(wsId).subscribe({
            next: (data) => this.stats.set(data),
        });

        this.loadEvents();
    }

    sourceIcon(source: string): string {
        const icons: Record<string, string> = {
            record: 'R',
            workflow: 'W',
            document: 'D',
            approval: 'A',
            playbook_version: 'P',
            playbook_team: 'T',
        };
        return icons[source] ?? '?';
    }

    filterBySource(source: string): void {
        this.activeSource.set(source === this.activeSource() ? '' : source);
        this.events.set([]);
        this.nextCursor.set(null);
        this.loadEvents();
    }

    onSearch(event: Event): void {
        const value = (event.target as HTMLInputElement).value;
        this.searchQuery.set(value);
        // Debounce search
        clearTimeout(this._searchTimeout);
        this._searchTimeout = window.setTimeout(() => {
            this.events.set([]);
            this.nextCursor.set(null);
            this.loadEvents();
        }, 300);
    }

    clearFilters(): void {
        this.activeSource.set('');
        this.searchQuery.set('');
        this.events.set([]);
        this.nextCursor.set(null);
        this.loadEvents();
    }

    loadMore(): void {
        if (!this.nextCursor()) return;
        this.loadingMore.set(true);
        this.loadEvents(true);
    }

    private _searchTimeout = 0;

    private loadEvents(append = false): void {
        if (!append) this.loading.set(true);
        const wsId = this.wsContext.workspace().id;
        const source = this.activeSource() || undefined;
        const search = this.searchQuery() || undefined;
        const cursor = append ? this.nextCursor() ?? undefined : undefined;

        this.service.getAuditLog(wsId, { limit: 50, source, search, cursor }).subscribe({
            next: (res) => {
                if (append) {
                    this.events.update(prev => [...prev, ...res.data]);
                } else {
                    this.events.set(res.data);
                }
                this.total.set(res.total);
                this.nextCursor.set(res.nextCursor);
                this.loading.set(false);
                this.loadingMore.set(false);
            },
            error: () => {
                this.loading.set(false);
                this.loadingMore.set(false);
            },
        });
    }
}
