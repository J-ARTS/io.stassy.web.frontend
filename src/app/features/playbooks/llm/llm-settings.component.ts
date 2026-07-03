/**
 * LlmSettingsComponent -- Modal dialog for configuring LLM AI features.
 *
 * Provides a user-facing UI for:
 * - Enabling/disabling AI-assisted playbook generation
 * - Viewing provider availability (configured on the backend)
 * - Setting the preferred LLM model name
 * - Testing the connection to the active provider
 * - Resetting all settings to defaults
 *
 * After Phase 5: API keys are managed entirely on the backend. This component
 * only stores user preferences (enabled, model name) client-side via
 * LlmConfigService. Provider availability is queried from the backend.
 *
 * The dialog uses local signal copies of the config. Changes are only persisted
 * when the user clicks "Save". Clicking "Cancel" discards any modifications.
 */

import { Component, ChangeDetectionStrategy, inject, signal, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LlmConfigService, LLM_PROVIDERS, LlmProvider } from './llm-config.service';
import { LlmConfig } from './llm.models';

@Component({
    selector: 'app-llm-settings',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CommonModule, FormsModule],
    template: `
    <div class="llm-settings-backdrop" (click)="cancel()">
      <div class="llm-settings-dialog" (click)="$event.stopPropagation()" role="dialog" aria-labelledby="llm-settings-title">

        <!-- Header -->
        <div class="llm-settings-header">
          <div class="llm-settings-header-left">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
            <h3 id="llm-settings-title">AI Settings</h3>
          </div>
          <button type="button" class="llm-close-btn" (click)="cancel()" aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <!-- Body -->
        <div class="llm-settings-body">

          <!-- Enable Toggle -->
          <div class="llm-field llm-field-toggle">
            <label class="llm-field-label">AI Features</label>
            <button type="button" class="llm-toggle" [class.active]="localEnabled()"
                    (click)="toggleEnabled()">
              <span class="llm-toggle-track">
                <span class="llm-toggle-thumb"></span>
              </span>
              <span class="llm-toggle-label">{{ localEnabled() ? 'Enabled' : 'Disabled' }}</span>
            </button>
          </div>

          @if (localEnabled()) {
            <!-- Backend Provider Status -->
            <div class="llm-field">
              <label class="llm-field-label">Provider Status</label>
              <div class="llm-provider-cards">
                @for (provider of providers; track provider.id) {
                  <div class="llm-provider-card"
                       [class.selected]="selectedProviderId() === provider.id"
                       [class.available]="isProviderAvailable(provider.id)"
                       [class.unavailable]="!isProviderAvailable(provider.id)">
                    <span class="llm-provider-name">{{ provider.name }}</span>
                    <span class="llm-provider-status">
                      @if (isProviderAvailable(provider.id)) {
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                        Available
                      } @else {
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                        Not configured
                      }
                    </span>
                  </div>
                }
              </div>
              <p class="llm-hint">API keys are managed on the server. Contact your admin to add or change providers.</p>
            </div>

            <!-- Model -->
            <div class="llm-field">
              <label class="llm-field-label" for="llm-model">Model</label>
              <input id="llm-model" type="text" class="llm-input"
                     [ngModel]="localModel()"
                     (ngModelChange)="updateModel($event)"
                     placeholder="e.g., mistral-large-latest">
            </div>

            <!-- Test Connection -->
            <div class="llm-field">
              <div class="llm-test-row">
                <button type="button" class="llm-test-btn"
                        [disabled]="testState() === 'testing' || !hasAnyProvider()"
                        (click)="testConnection()">
                  @if (testState() === 'testing') {
                    <span class="llm-test-spinner"></span>
                    Testing...
                  } @else {
                    Test Connection
                  }
                </button>
                @if (testState() === 'success') {
                  <span class="llm-test-result success">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                    {{ testMessage() }}
                  </span>
                }
                @if (testState() === 'error') {
                  <span class="llm-test-result error">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                    {{ testMessage() }}
                  </span>
                }
              </div>
            </div>
          }
        </div>

        <!-- Footer -->
        <div class="llm-settings-footer">
          <button type="button" class="llm-btn-reset" (click)="resetDefaults()">Reset to Defaults</button>
          <div class="llm-footer-right">
            <button type="button" class="llm-btn-cancel" (click)="cancel()">Cancel</button>
            <button type="button" class="llm-btn-save" (click)="saveAndClose()">Save</button>
          </div>
        </div>

      </div>
    </div>
    `,
    styles: [`
    .llm-settings-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.4);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      backdrop-filter: blur(2px);
    }
    .llm-settings-dialog {
      background: var(--white, #fff);
      border-radius: 1rem;
      width: 100%;
      max-width: 520px;
      max-height: 90vh;
      overflow-y: auto;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
    }
    .llm-settings-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: var(--space-5, 20px) var(--space-6, 24px);
      border-bottom: 1px solid var(--border-subtle, #eee);
    }
    .llm-settings-header-left {
      display: flex;
      align-items: center;
      gap: var(--space-2, 8px);
      color: var(--copper, #B87333);
    }
    .llm-settings-header-left h3 {
      margin: 0;
      font-size: var(--text-lg, 18px);
      font-weight: 600;
      color: var(--charcoal, #1A1512);
    }
    .llm-close-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      flex: 0 0 48px;
      border: 1px solid rgba(26, 21, 18, 0.09);
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.72);
      color: #1f232b;
      cursor: pointer;
      box-shadow: 0 8px 22px rgba(31, 26, 20, 0.06);
      transition: background-color var(--duration-fast, 150ms) ease, border-color var(--duration-fast, 150ms) ease, transform var(--duration-fast, 150ms) ease;
    }
    .llm-close-btn svg {
      width: 22px;
      height: 22px;
    }
    .llm-close-btn:hover {
      background: var(--white, #fff);
      border-color: rgba(26, 21, 18, 0.16);
      transform: translateY(-1px);
    }
    .llm-settings-body {
      padding: var(--space-5, 20px) var(--space-6, 24px);
      display: flex;
      flex-direction: column;
      gap: var(--space-4, 16px);
    }
    .llm-field { display: flex; flex-direction: column; gap: var(--space-2, 8px); }
    .llm-field-toggle {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
    }
    .llm-field-label {
      font-size: var(--text-xs, 12px);
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--stone, #888);
    }
    .llm-toggle {
      display: flex;
      align-items: center;
      gap: var(--space-2, 8px);
      border: none;
      background: transparent;
      cursor: pointer;
      padding: 0;
    }
    .llm-toggle-track {
      width: 40px;
      height: 22px;
      border-radius: 11px;
      background: var(--warm-200, #ddd);
      position: relative;
      transition: background 0.2s;
    }
    .llm-toggle.active .llm-toggle-track {
      background: var(--copper, #B87333);
    }
    .llm-toggle-thumb {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: white;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
      transition: transform 0.2s;
    }
    .llm-toggle.active .llm-toggle-thumb {
      transform: translateX(18px);
    }
    .llm-toggle-label {
      font-size: var(--text-sm, 14px);
      color: var(--charcoal, #1A1512);
      font-weight: 500;
    }
    .llm-provider-cards {
      display: flex;
      gap: var(--space-2, 8px);
    }
    .llm-provider-card {
      flex: 1;
      padding: var(--space-3, 12px);
      border: 1px solid var(--border-subtle, #eee);
      border-radius: 0.5rem;
      background: var(--white, #fff);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }
    .llm-provider-card.available {
      border-color: var(--status-success, #22c55e);
      background: rgba(34, 197, 94, 0.04);
    }
    .llm-provider-card.unavailable {
      opacity: 0.6;
    }
    .llm-provider-name {
      font-size: var(--text-sm, 14px);
      font-weight: 600;
      color: var(--charcoal, #1A1512);
    }
    .llm-provider-status {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: var(--text-xs, 12px);
      color: var(--stone, #888);
    }
    .llm-provider-card.available .llm-provider-status {
      color: var(--status-success, #22c55e);
    }
    .llm-hint {
      margin: 0;
      font-size: var(--text-xs, 12px);
      color: var(--stone, #888);
      line-height: 1.4;
    }
    .llm-input {
      width: 100%;
      padding: var(--space-3, 12px);
      border: 1px solid var(--border-subtle, #eee);
      border-radius: 0.5rem;
      font-size: var(--text-sm, 14px);
      color: var(--charcoal, #1A1512);
      background: var(--white, #fff);
      transition: border-color 0.15s;
      box-sizing: border-box;
    }
    .llm-input:focus {
      outline: none;
      border-color: var(--copper, #B87333);
    }
    .llm-input::placeholder {
      color: var(--warm-300, #bbb);
    }
    .llm-test-row {
      display: flex;
      align-items: center;
      gap: var(--space-3, 12px);
    }
    .llm-test-btn {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2, 8px);
      padding: var(--space-2, 8px) var(--space-4, 16px);
      border: 1px solid var(--copper, #B87333);
      border-radius: 0.5rem;
      background: transparent;
      color: var(--copper, #B87333);
      font-size: var(--text-sm, 14px);
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s;
      white-space: nowrap;
    }
    .llm-test-btn:hover:not(:disabled) {
      background: rgba(184, 115, 51, 0.06);
    }
    .llm-test-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .llm-test-spinner {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(184, 115, 51, 0.2);
      border-top-color: var(--copper, #B87333);
      border-radius: 50%;
      animation: llm-spin 0.8s linear infinite;
    }
    @keyframes llm-spin {
      to { transform: rotate(360deg); }
    }
    .llm-test-result {
      display: flex;
      align-items: center;
      gap: var(--space-1, 4px);
      font-size: var(--text-xs, 12px);
      font-weight: 500;
    }
    .llm-test-result.success { color: var(--status-success, #22c55e); }
    .llm-test-result.error { color: var(--status-error, #ef4444); }
    .llm-settings-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: var(--space-4, 16px) var(--space-6, 24px);
      border-top: 1px solid var(--border-subtle, #eee);
    }
    .llm-footer-right { display: flex; gap: var(--space-2, 8px); }
    .llm-btn-reset {
      border: none;
      background: transparent;
      color: var(--stone, #888);
      font-size: var(--text-xs, 12px);
      cursor: pointer;
      padding: var(--space-2, 8px) var(--space-3, 12px);
      border-radius: 0.375rem;
      transition: all 0.15s;
    }
    .llm-btn-reset:hover { color: var(--status-error, #ef4444); background: rgba(239, 68, 68, 0.06); }
    .llm-btn-cancel {
      padding: var(--space-2, 8px) var(--space-4, 16px);
      border: 1px solid var(--border-subtle, #eee);
      border-radius: 0.5rem;
      background: var(--white, #fff);
      color: var(--stone, #888);
      font-size: var(--text-sm, 14px);
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s;
    }
    .llm-btn-cancel:hover { border-color: var(--charcoal, #1A1512); color: var(--charcoal, #1A1512); }
    .llm-btn-save {
      padding: var(--space-2, 8px) var(--space-5, 20px);
      border: none;
      border-radius: 0.5rem;
      background: var(--copper, #B87333);
      color: white;
      font-size: var(--text-sm, 14px);
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s;
    }
    .llm-btn-save:hover { background: var(--copper-dark, #9A5F2A); }
    `]
})
export class LlmSettingsComponent {

    // ============================================================
    // Injected Services
    // ============================================================

    private configService = inject(LlmConfigService);

    // ============================================================
    // Outputs
    // ============================================================

    /** Emitted when the dialog should close (save or cancel) */
    readonly closed = output<void>();

    // ============================================================
    // Signals -- Local Dialog State
    // ============================================================

    /** Static list of known LLM providers for the provider cards */
    readonly providers = LLM_PROVIDERS;

    /** Current state of the connection test lifecycle */
    readonly testState = signal<'idle' | 'testing' | 'success' | 'error'>('idle');

    /** Human-readable message from the most recent connection test */
    readonly testMessage = signal('');

    /** Local copy of the AI-enabled preference (only persisted on Save) */
    readonly localEnabled = signal(this.configService.getConfig().enabled);

    /** Local copy of the model name preference (only persisted on Save) */
    readonly localModel = signal(this.configService.getConfig().model);

    /** Currently highlighted provider card (for future multi-provider selection) */
    readonly selectedProviderId = signal('mistral');

    // ============================================================
    // Methods -- Provider Status
    // ============================================================

    /**
     * Check if a specific LLM provider is available on the backend.
     * @param providerId - Provider identifier (e.g., 'mistral')
     * @returns True if the provider's API key is configured server-side
     */
    isProviderAvailable(providerId: string): boolean {
        if (providerId === 'mistral') return this.configService.mistralAvailable();
        return false;
    }

    /**
     * Check if at least one LLM provider is available.
     * Used to enable/disable the "Test Connection" button.
     * @returns True if any provider has a configured API key
     */
    hasAnyProvider(): boolean {
        return this.configService.mistralAvailable();
    }

    // ============================================================
    // Methods -- Form Actions
    // ============================================================

    /** Toggle the AI features enabled/disabled state */
    toggleEnabled(): void {
        this.localEnabled.set(!this.localEnabled());
    }

    /**
     * Update the local model name and reset the test state.
     * @param value - New model name string
     */
    updateModel(value: string): void {
        this.localModel.set(value);
        this.testState.set('idle');
        this.testMessage.set('');
    }

    /** Send a test request to the backend LLM endpoint and display the result */
    async testConnection(): Promise<void> {
        this.testState.set('testing');
        this.testMessage.set('');

        const result = await this.configService.testConnection();

        if (result.success) {
            this.testState.set('success');
            this.testMessage.set(result.message);
        } else {
            this.testState.set('error');
            this.testMessage.set(result.message);
        }
    }

    /** Persist the local preferences to LlmConfigService and close the dialog */
    saveAndClose(): void {
        this.configService.setConfig({
            enabled: this.localEnabled(),
            model: this.localModel(),
            apiUrl: '',
            apiKey: '',
        });
        this.closed.emit();
    }

    /** Close the dialog without saving any changes */
    cancel(): void {
        this.closed.emit();
    }

    /** Reset all settings to factory defaults and update local signals to match */
    resetDefaults(): void {
        this.configService.resetToDefaults();
        const fresh = this.configService.getConfig();
        this.localEnabled.set(fresh.enabled);
        this.localModel.set(fresh.model);
        this.testState.set('idle');
        this.testMessage.set('');
    }
}
