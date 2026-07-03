// ============================================================================
// AI Workspace Settings — Per-workspace configuration editor
// ============================================================================
import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { AiAdminService } from './ai-admin.service';
import { WorkspaceContextService } from '../../../core/services/workspace-context.service';
import { ToastService } from '../../../shared/toast/toast.service';

interface SettingEntry {
    key: string;
    value: unknown;
    isDefault: boolean;
    editValue: string;
    category: string;
    label: string;
    type: 'boolean' | 'number' | 'string';
}

const SETTING_LABELS: Record<string, { label: string; category: string }> = {
    'auto-curation.enabled': { label: 'Auto-Curation Enabled', category: 'Auto-Curation' },
    'auto-curation.neverUsedDays': { label: 'Never Used Threshold (days)', category: 'Auto-Curation' },
    'auto-curation.staleDays': { label: 'Stale Threshold (days)', category: 'Auto-Curation' },
    'auto-curation.bronzeTrackingMinMatches': { label: 'Bronze Min Matches', category: 'Auto-Curation' },
    'auto-curation.bronzeUnnecessaryRate': { label: 'Bronze Unnecessary Rate', category: 'Auto-Curation' },
    'health-scan.qualityOkThreshold': { label: 'Quality OK Threshold', category: 'Health Scan' },
    'health-scan.qualityReviewThreshold': { label: 'Quality Review Threshold', category: 'Health Scan' },
    'health-scan.valueUnnecessaryThreshold': { label: 'Unnecessary Value Threshold', category: 'Health Scan' },
    'health-scan.inactiveDays': { label: 'Inactive Days', category: 'Health Scan' },
    'translation.shortTextWordLimit': { label: 'Short Text Word Limit', category: 'Translation' },
    'suggestions.minOccurrences': { label: 'Min Occurrences for Suggestions', category: 'Suggestions' },
    'suggestions.jaccardThreshold': { label: 'Jaccard Threshold', category: 'Suggestions' },
    'rate-limit.translationRpm': { label: 'Translation RPM Override', category: 'Rate Limits' },
    'rate-limit.importRpm': { label: 'Import RPM Override', category: 'Rate Limits' },
    'rate-limit.exportRpm': { label: 'Export RPM Override', category: 'Rate Limits' },
    'plan.tier': { label: 'Plan Tier', category: 'Plan' },
    'plan.wordsPerMonth': { label: 'Words Per Month', category: 'Plan' },
    'plan.maxMembers': { label: 'Max Members', category: 'Plan' },
    'plan.maxPlaybooks': { label: 'Max Playbooks', category: 'Plan' },
};

@Component({
    selector: 'app-ai-workspace-settings',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="ai-workspace-settings">
      <div class="flex items-center justify-between mb-6">
        <div>
          <h3 class="text-lg font-semibold text-[#1A1512]">Workspace Settings</h3>
          <p class="text-sm text-[#6B5E54] mt-1">Configure thresholds, limits, and plan parameters.</p>
        </div>
        @if (hasChanges()) {
          <div class="flex items-center gap-2">
            <button class="text-xs px-3 py-1.5 border border-[#E8E0D8] rounded-lg text-[#6B5E54] hover:bg-[#F5F0EB]"
                    (click)="resetChanges()">
              Reset
            </button>
            <button class="text-xs px-4 py-1.5 bg-[#B87333] text-white rounded-lg hover:bg-[#A06528] transition-colors"
                    [disabled]="saving()"
                    (click)="saveChanges()">
              {{ saving() ? 'Saving...' : 'Save Changes' }}
            </button>
          </div>
        }
      </div>

      @if (loading()) {
        <div class="text-sm text-[#9B8E82] py-8 text-center">Loading settings...</div>
      } @else {
        @for (category of categories(); track category) {
          <div class="mb-6">
            <h4 class="text-sm font-semibold text-[#1A1512] mb-3 pb-2 border-b border-[#E8E0D8]">{{ category }}</h4>
            <div class="space-y-3">
              @for (setting of settingsByCategory()[category]; track setting.key) {
                <div class="flex items-center justify-between py-2 px-4 bg-white border border-[#E8E0D8] rounded-lg"
                     [class.border-[#B87333]]="setting.editValue !== String(setting.value)">
                  <div class="flex-1 min-w-0">
                    <div class="text-sm text-[#1A1512]">{{ setting.label }}</div>
                    <div class="text-xs text-[#9B8E82] font-mono">{{ setting.key }}</div>
                  </div>

                  <div class="flex items-center gap-2">
                    @if (setting.isDefault && setting.editValue === String(setting.value)) {
                      <span class="text-xs text-[#9B8E82]">default</span>
                    }

                    @if (setting.type === 'boolean') {
                      <button class="w-10 h-5 rounded-full relative transition-colors"
                              [class.bg-[#B87333]]="setting.editValue === 'true'"
                              [class.bg-[#E8E0D8]]="setting.editValue !== 'true'"
                              (click)="toggleBoolean(setting)">
                        <div class="w-4 h-4 bg-white rounded-full absolute top-0.5 transition-all"
                             [class.left-0.5]="setting.editValue !== 'true'"
                             [class.left-5]="setting.editValue === 'true'"></div>
                      </button>
                    } @else if (setting.type === 'string' && setting.key === 'plan.tier') {
                      <select class="text-sm border border-[#E8E0D8] rounded px-2 py-1 focus:outline-none focus:border-[#B87333]"
                              [value]="setting.editValue"
                              (change)="onSelectChange(setting, $event)">
                        <option value="free">Free</option>
                        <option value="starter">Starter</option>
                        <option value="pro">Pro</option>
                        <option value="enterprise">Enterprise</option>
                      </select>
                    } @else {
                      <input type="number" class="w-28 text-sm text-right border border-[#E8E0D8] rounded px-2 py-1 focus:outline-none focus:border-[#B87333]"
                             [value]="setting.editValue"
                             (input)="onInputChange(setting, $event)">
                    }
                  </div>
                </div>
              }
            </div>
          </div>
        }
      }
    </div>
    `,
})
export class AiWorkspaceSettingsComponent {
    private service = inject(AiAdminService);
    private wsContext = inject(WorkspaceContextService);
    private toast = inject(ToastService);

    String = String;

    loading = signal(true);
    saving = signal(false);
    entries = signal<SettingEntry[]>([]);

    categories = computed(() => {
        const cats = new Set(this.entries().map(e => e.category));
        return [...cats];
    });

    settingsByCategory = computed(() => {
        const grouped: Record<string, SettingEntry[]> = {};
        for (const entry of this.entries()) {
            (grouped[entry.category] ??= []).push(entry);
        }
        return grouped;
    });

    hasChanges = computed(() =>
        this.entries().some(e => e.editValue !== String(e.value)),
    );

    ngOnInit(): void {
        const wsId = this.wsContext.workspace().id;
        this.service.getWorkspaceSettings(wsId).subscribe({
            next: (data) => {
                const entries: SettingEntry[] = Object.entries(data).map(([key, { value, isDefault }]) => {
                    const meta = SETTING_LABELS[key] ?? { label: key, category: 'Other' };
                    const type = typeof value === 'boolean' ? 'boolean' as const
                        : typeof value === 'number' ? 'number' as const
                        : 'string' as const;
                    return {
                        key,
                        value,
                        isDefault,
                        editValue: String(value),
                        category: meta.category,
                        label: meta.label,
                        type,
                    };
                });
                this.entries.set(entries);
                this.loading.set(false);
            },
        });
    }

    toggleBoolean(setting: SettingEntry): void {
        setting.editValue = setting.editValue === 'true' ? 'false' : 'true';
        this.entries.update(e => [...e]);
    }

    onInputChange(setting: SettingEntry, event: Event): void {
        setting.editValue = (event.target as HTMLInputElement).value;
        this.entries.update(e => [...e]);
    }

    onSelectChange(setting: SettingEntry, event: Event): void {
        setting.editValue = (event.target as HTMLSelectElement).value;
        this.entries.update(e => [...e]);
    }

    resetChanges(): void {
        this.entries.update(entries =>
            entries.map(e => ({ ...e, editValue: String(e.value) })),
        );
    }

    saveChanges(): void {
        const wsId = this.wsContext.workspace().id;
        const changed: Record<string, unknown> = {};

        for (const entry of this.entries()) {
            if (entry.editValue !== String(entry.value)) {
                if (entry.type === 'boolean') changed[entry.key] = entry.editValue === 'true';
                else if (entry.type === 'number') changed[entry.key] = Number(entry.editValue);
                else changed[entry.key] = entry.editValue;
            }
        }

        if (Object.keys(changed).length === 0) return;

        this.saving.set(true);
        this.service.updateWorkspaceSettings(wsId, changed).subscribe({
            next: () => {
                this.entries.update(entries =>
                    entries.map(e => {
                        if (e.key in changed) {
                            return { ...e, value: changed[e.key], isDefault: false };
                        }
                        return e;
                    }),
                );
                this.saving.set(false);
                this.toast.success(`Updated ${Object.keys(changed).length} setting(s)`);
            },
            error: () => {
                this.saving.set(false);
                this.toast.error('Failed to save settings');
            },
        });
    }
}
