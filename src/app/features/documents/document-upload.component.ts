// ============================================================================
// DOCUMENT UPLOAD — Upload modal with drag-and-drop + batch support
// ============================================================================

import { Component, ElementRef, HostListener, OnInit, inject, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { DocumentService } from './document.service';
import {
    DOCUMENT_UPLOAD_EXTENSIONS,
    GOTENBERG_PDF_UPLOAD_FORMAT_COUNT,
    isDocumentUploadSupported,
} from './gotenberg-upload-formats';
import type { Playbook } from '../playbooks/playbook.models';

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB
type UploadDropdownKey = 'source' | 'target' | 'playbook' | 'translationType';

interface UploadOption {
    value: string;
    label: string;
    description?: string;
}

interface DropdownPosition {
    left: number;
    top: number;
    width: number;
    maxHeight: number;
}

@Component({
    selector: 'app-document-upload',
    standalone: true,
    imports: [CommonModule],
    template: `
        <div class="backdrop" (click)="close.emit()"></div>
        <div class="upload-modal">
            <header class="modal-header">
                <div class="modal-heading">
                    <span class="modal-heading-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7Z"></path>
                            <path d="M14 2v5h5"></path>
                            <path d="M12 18v-7"></path>
                            <path d="m9 14 3-3 3 3"></path>
                        </svg>
                    </span>
                    <div>
                        <h3>Upload Documents</h3>
                        <p>Import source files and assign translation settings.</p>
                    </div>
                </div>
                <button class="btn-icon" type="button" (click)="close.emit()" title="Close" aria-label="Close upload dialog">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            </header>

            <div class="modal-body" (scroll)="updateDropdownPosition()">
                <div class="drop-zone"
                    [class.active]="isDragOver()"
                    (dragover)="onDragOver($event)"
                    (dragleave)="isDragOver.set(false)"
                    (drop)="onDrop($event)"
                    (click)="fileInput.click()">
                    <span class="drop-icon" aria-hidden="true">
                        <svg width="58" height="58" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M38 8H20a6 6 0 0 0-6 6v36a6 6 0 0 0 6 6h24a6 6 0 0 0 6-6V20z"></path>
                            <path d="M38 8v12h12"></path>
                            <path d="M32 27v18"></path>
                            <path d="M23 36h18"></path>
                        </svg>
                    </span>
                    <p class="drop-title">Drag & drop files here or click to browse</p>
                    <p class="hint">{{ uploadHint }} &middot; Max 20MB per file &middot; Up to 10 files</p>
                    <input #fileInput type="file" [accept]="acceptString" multiple hidden
                        (change)="onFileSelect($event)">
                </div>

                @if (selectedFiles().length > 0) {
                    <div class="file-list">
                        <h4>Uploaded Documents ({{ selectedFiles().length }})</h4>
                        @for (file of selectedFiles(); track file.name) {
                            <div class="file-item">
                                <span class="file-preview" aria-hidden="true">
                                    <span class="file-badge">{{ fileExtension(file.name) }}</span>
                                    <span class="file-line file-line--short"></span>
                                    <span class="file-line"></span>
                                    <span class="file-line file-line--mid"></span>
                                    <span class="file-line"></span>
                                    <span class="file-line file-line--short"></span>
                                </span>
                                <span class="file-copy">
                                    <span class="file-name">{{ file.name }}</span>
                                    <span class="file-size">{{ formatSize(file.size) }} &middot; Uploaded just now</span>
                                </span>
                                <button class="btn-remove" type="button" aria-label="Remove file" title="Remove file" (click)="removeFile(file); $event.stopPropagation()">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
                                        <path d="M6 6l12 12"></path>
                                        <path d="M18 6 6 18"></path>
                                    </svg>
                                </button>
                            </div>
                        }
                    </div>
                }

                <div class="settings-grid">
                    <div class="field-block field-block--language-pair">
                        <div
                            class="language-pair-select"
                            [class.language-pair-select--open]="openDropdown() === 'source' || openDropdown() === 'target'"
                            [class.language-pair-select--source-open]="openDropdown() === 'source'"
                            [class.language-pair-select--target-open]="openDropdown() === 'target'"
                            (click)="$event.stopPropagation()">
                            <button
                                class="language-pair__trigger language-pair__trigger--source"
                                type="button"
                                data-dropdown-trigger="source"
                                aria-haspopup="listbox"
                                aria-label="Source language"
                                [attr.aria-expanded]="openDropdown() === 'source'"
                                (click)="toggleDropdown('source', $event)"
                                (keydown.escape)="closeDropdowns()">
                                <span class="language-pair__icon" aria-hidden="true">
                                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M2 5h12"></path>
                                        <path d="M7 2h1"></path>
                                        <path d="m4 14 6-6 2-3"></path>
                                        <path d="m5 8 6 6"></path>
                                        <path d="m22 22-5-10-5 10"></path>
                                        <path d="M14 18h6"></path>
                                    </svg>
                                </span>
                                <span class="language-pair__label">{{ optionLabel(languageOptions, sourceLanguage) }}</span>
                                <span class="language-pair__chevron" aria-hidden="true">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M6 9l6 6 6-6"></path>
                                    </svg>
                                </span>
                            </button>

                            <span class="language-pair__arrow" aria-hidden="true">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M5 12h14"></path>
                                    <path d="M13 6l6 6-6 6"></path>
                                </svg>
                            </span>

                            <button
                                class="language-pair__trigger language-pair__trigger--target"
                                type="button"
                                data-dropdown-trigger="target"
                                aria-haspopup="listbox"
                                aria-label="Target language"
                                [attr.aria-expanded]="openDropdown() === 'target'"
                                (click)="toggleDropdown('target', $event)"
                                (keydown.escape)="closeDropdowns()">
                                <span class="language-pair__icon" aria-hidden="true">
                                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M2 5h12"></path>
                                        <path d="M7 2h1"></path>
                                        <path d="m4 14 6-6 2-3"></path>
                                        <path d="m5 8 6 6"></path>
                                        <path d="m22 22-5-10-5 10"></path>
                                        <path d="M14 18h6"></path>
                                    </svg>
                                </span>
                                <span class="language-pair__label">{{ optionLabel(languageOptions, targetLanguage) }}</span>
                                <span class="language-pair__chevron" aria-hidden="true">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M6 9l6 6 6-6"></path>
                                    </svg>
                                </span>
                            </button>
                        </div>
                    </div>

                    <div class="field-block">
                        <label>Playbook</label>
                        <div class="custom-select" [class.custom-select--open]="openDropdown() === 'playbook'" (click)="$event.stopPropagation()">
                            <button
                                class="custom-select__trigger"
                                type="button"
                                data-dropdown-trigger="playbook"
                                aria-haspopup="listbox"
                                [attr.aria-expanded]="openDropdown() === 'playbook'"
                                (click)="toggleDropdown('playbook', $event)"
                                (keydown.escape)="closeDropdowns()">
                                <span class="select-icon" aria-hidden="true">
                                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                                        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                                    </svg>
                                </span>
                                <span>{{ optionLabel(playbookOptions(), selectedPlaybookKey) }}</span>
                                <span class="select-chevron" aria-hidden="true">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M6 9l6 6 6-6"></path>
                                    </svg>
                                </span>
                            </button>
                        </div>
                    </div>

                    <div class="field-block">
                        <label>Translation Type</label>
                        <div class="custom-select" [class.custom-select--open]="openDropdown() === 'translationType'" (click)="$event.stopPropagation()">
                            <button
                                class="custom-select__trigger"
                                type="button"
                                data-dropdown-trigger="translationType"
                                aria-haspopup="listbox"
                                [attr.aria-expanded]="openDropdown() === 'translationType'"
                                (click)="toggleDropdown('translationType', $event)"
                                (keydown.escape)="closeDropdowns()">
                                <span class="select-icon" aria-hidden="true">
                                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"></path>
                                        <circle cx="7.5" cy="7.5" r="1.5"></circle>
                                    </svg>
                                </span>
                                <span>{{ optionLabel(translationTypeOptions, translationType) }}</span>
                                <span class="select-chevron" aria-hidden="true">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M6 9l6 6 6-6"></path>
                                    </svg>
                                </span>
                            </button>
                        </div>
                    </div>
                </div>

                @if (errorMsg()) {
                    <div class="error-msg">{{ errorMsg() }}</div>
                }
            </div>

            <footer class="modal-footer">
                <button class="btn btn-secondary" type="button" (click)="close.emit()">Cancel</button>
                <button class="btn btn-primary"
                    type="button"
                    [disabled]="selectedFiles().length === 0 || isUploading()"
                    (click)="onUpload()">
                    @if (isUploading()) {
                        Uploading...
                    } @else {
                        Upload {{ selectedFiles().length }} file(s)
                    }
                </button>
            </footer>

            @if (openDropdown()) {
                <div
                    class="custom-select__menu"
                    role="listbox"
                    [attr.aria-label]="dropdownAriaLabel()"
                    [style.left.px]="dropdownPosition().left"
                    [style.top.px]="dropdownPosition().top"
                    [style.width.px]="dropdownPosition().width"
                    [style.max-height.px]="dropdownPosition().maxHeight"
                    (click)="$event.stopPropagation()">
                    <label class="custom-select__search">
                        <svg class="custom-select__search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="11" cy="11" r="7"></circle>
                            <path d="M20 20l-3.5-3.5"></path>
                        </svg>
                        <input
                            type="search"
                            placeholder="Search"
                            [attr.aria-label]="'Search ' + dropdownAriaLabel()"
                            [value]="dropdownSearch()"
                            (click)="$event.stopPropagation()"
                            (input)="onDropdownSearchInput($event)">
                    </label>
                    @for (option of filteredOptions(currentDropdownOptions()); track option.value) {
                        <button
                            class="custom-select__option"
                            [class.custom-select__option--active]="isDropdownOptionActive(option.value)"
                            type="button"
                            role="option"
                            [attr.aria-selected]="isDropdownOptionActive(option.value)"
                            (click)="selectCurrentDropdownValue(option.value, $event)">
                            <span>{{ option.label }}</span>
                            <svg class="custom-select__checkmark" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M20 6 9 17l-5-5"></path>
                            </svg>
                        </button>
                    } @empty {
                        <div class="custom-select__empty">No results</div>
                    }
                </div>
            }
        </div>
    `,
    styles: [`
        :host {
            --doc-control-font: 12px;
            position: fixed;
            inset: 0;
            z-index: 1000;
            display: block;
            box-sizing: border-box;
            padding: 0;
        }

        .backdrop {
            position: fixed;
            inset: 0;
            z-index: 0;
            background: rgba(30, 28, 24, 0.18);
            -webkit-backdrop-filter: blur(14px);
            backdrop-filter: blur(14px);
        }

        .upload-modal {
            position: fixed;
            top: 10px;
            right: 20px;
            bottom: 10px;
            z-index: 1;
            display: flex;
            width: min(690px, calc(100vw - 40px));
            max-width: none;
            max-height: none;
            flex-direction: column;
            overflow: hidden;
            border: 1px solid rgba(255, 255, 255, 0.76);
            border-radius: 28px;
            background: rgba(255, 255, 255, 0.93);
            color: #30343a;
            box-shadow: 0 24px 70px rgba(31, 26, 20, 0.14), 0 4px 18px rgba(31, 26, 20, 0.08);
            -webkit-backdrop-filter: blur(22px);
            backdrop-filter: blur(22px);
            animation: uploadDrawerIn var(--duration-base, 0.32s) cubic-bezier(0.16, 1, 0.3, 1) both;
            will-change: transform;
        }

        @keyframes uploadDrawerIn {
            from {
                transform: translateX(calc(100% + var(--space-5, 1.25rem)));
            }

            to {
                transform: translateX(0);
            }
        }

        .modal-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 20px;
            padding: 26px 26px 24px;
            border-bottom: 1px solid rgba(26, 21, 18, 0.08);
            flex: 0 0 auto;
        }

        .modal-heading {
            display: flex;
            align-items: center;
            min-width: 0;
            gap: 16px;
        }

        .modal-heading-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 44px;
            height: 44px;
            flex: 0 0 44px;
            border-radius: 22px;
            background: rgba(184, 115, 51, 0.1);
            color: var(--copper, #B87333);
        }

        .modal-heading-icon svg {
            width: 21px;
            height: 21px;
        }

        .modal-header h3 {
            margin: 0;
            color: #30343a;
            font-family: var(--font-display, 'DM Sans', sans-serif);
            font-size: 18px;
            font-weight: 700;
            line-height: 1.18;
            letter-spacing: 0;
        }

        .modal-header p {
            margin: 7px 0 0;
            color: #6b7078;
            font-size: var(--doc-control-font);
            font-weight: 600;
            line-height: 1.35;
        }

        .btn-icon {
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

        .btn-icon svg {
            width: 22px;
            height: 22px;
        }

        .btn-icon:hover {
            background: var(--white, #fff);
            border-color: rgba(26, 21, 18, 0.16);
            transform: translateY(-1px);
        }

        .modal-body {
            display: flex;
            flex: 1 1 auto;
            flex-direction: column;
            gap: clamp(1rem, 2vh, 1.35rem);
            min-height: 0;
            padding: 24px 26px;
            overflow: auto;
        }

        .drop-zone {
            display: flex;
            min-height: clamp(11.5rem, 24vh, 15.25rem);
            flex-direction: column;
            align-items: center;
            justify-content: center;
            border: 1px solid rgba(184, 115, 51, 0.14);
            border-radius: 22px;
            background:
                radial-gradient(circle at 50% 42%, rgba(184, 115, 51, 0.11), transparent 42%),
                rgba(255, 255, 255, 0.54);
            color: var(--copper, #B87333);
            text-align: center;
            cursor: pointer;
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72);
            transition: border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
        }

        .drop-zone:hover,
        .drop-zone.active {
            border-color: rgba(184, 115, 51, 0.24);
            background:
                radial-gradient(circle at 50% 42%, rgba(184, 115, 51, 0.15), transparent 42%),
                rgba(255, 255, 255, 0.68);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.82), 0 18px 44px -38px rgba(31, 26, 20, 0.18);
            transform: translateY(-1px);
        }

        .drop-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 88px;
            height: 88px;
            margin-bottom: 1.15rem;
            border-radius: 44px;
            background: linear-gradient(145deg, rgba(184, 115, 51, 0.08), rgba(184, 115, 51, 0.16));
            color: var(--copper, #B87333);
        }

        .drop-icon svg {
            width: 2.65rem;
            height: 2.65rem;
        }

        .drop-title {
            margin: 0;
            color: #30343a;
            font-size: 1.02rem;
            font-weight: 500;
            line-height: 1.35;
        }

        .hint {
            margin: 0.55rem 0 0;
            color: #6b7078;
            font-size: 0.88rem;
            font-weight: 500;
            line-height: 1.35;
        }

        .file-list {
            display: flex;
            flex-direction: column;
            gap: 0.9rem;
        }

        .file-list h4 {
            margin: 0;
            color: #1f232b;
            font-size: 1.02rem;
            font-weight: 800;
            line-height: 1.2;
            letter-spacing: 0;
        }

        .file-item {
            display: grid;
            grid-template-columns: auto minmax(0, 1fr) auto;
            align-items: center;
            gap: 1.2rem;
            min-height: 6.75rem;
            padding: 1rem 1.35rem 1rem 1rem;
            border: 1px solid rgba(26, 21, 18, 0.08);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.58);
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.66) inset,
                0 18px 44px -38px rgba(11, 13, 16, 0.2);
        }

        .file-preview {
            display: flex;
            width: 5.2rem;
            height: 5.2rem;
            flex-direction: column;
            justify-content: flex-start;
            padding: 0.75rem;
            border: 1px solid rgba(184, 115, 51, 0.12);
            border-radius: 12px;
            background: rgba(184, 115, 51, 0.06);
            box-shadow: 0 10px 28px -28px rgba(11, 13, 16, 0.32);
        }

        .file-badge {
            align-self: flex-start;
            margin-bottom: 0.55rem;
            padding: 0.18rem 0.36rem;
            border-radius: 5px;
            background: var(--copper, #B87333);
            color: #fff;
            font-size: 0.65rem;
            font-weight: 700;
            line-height: 1;
            letter-spacing: 0;
        }

        .file-line {
            display: block;
            width: 76%;
            height: 0.22rem;
            margin-bottom: 0.34rem;
            border-radius: 999px;
            background: rgba(11, 13, 16, 0.08);
        }

        .file-line--short {
            width: 45%;
        }

        .file-line--mid {
            width: 58%;
        }

        .file-copy {
            display: flex;
            min-width: 0;
            flex-direction: column;
            gap: 0.5rem;
        }

        .file-name {
            overflow: hidden;
            color: #30343a;
            font-size: 1rem;
            font-weight: 500;
            line-height: 1.3;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .file-size {
            color: #6b7078;
            font-size: 0.88rem;
            font-weight: 500;
            line-height: 1.3;
        }

        .btn-remove {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 2rem;
            height: 2rem;
            border: 0;
            border-radius: 12px;
            background: transparent;
            color: #1f232b;
            cursor: pointer;
        }

        .btn-remove:hover {
            background: rgba(184, 115, 51, 0.08);
            color: var(--copper, #B87333);
        }

        .btn-remove svg {
            display: block;
        }

        .settings-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 1rem 1.15rem;
            position: relative;
            z-index: 5;
            padding: 1.1rem;
            border: 1px solid rgba(26, 21, 18, 0.06);
            border-radius: 18px;
            background: rgba(255, 255, 255, 0.42);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72);
        }

        .field-block {
            display: flex;
            min-width: 0;
            flex-direction: column;
            gap: 0.55rem;
        }

        .field-block label {
            color: #30343a;
            font-size: 0.88rem;
            font-weight: 800;
            line-height: 1.2;
            letter-spacing: 0;
        }

        .field-block--language-pair {
            grid-column: 1 / -1;
            align-items: flex-start;
        }

        .language-pair-select {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 2.75rem minmax(0, 1fr);
            align-items: center;
            width: min(100%, 640px);
            height: 3.55rem;
            padding: 0 10px;
            border: 1px solid rgba(26, 21, 18, 0.08);
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.72);
            color: #6b7078;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.68) inset;
            transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
        }

        .language-pair-select:hover,
        .language-pair-select--open {
            border-color: rgba(107, 112, 120, 0.2);
            background: rgba(255, 255, 255, 0.9);
            color: #30343a;
        }

        .language-pair__trigger {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 0.55rem;
            min-width: 0;
            height: calc(3.55rem - 2px);
            padding: 0 0.65rem;
            border: 0;
            border-radius: 0;
            background: transparent;
            color: inherit;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 600;
            cursor: pointer;
            transition: background 0.18s ease, color 0.18s ease;
        }

        .language-pair__trigger--source {
            justify-content: flex-start;
        }

        .language-pair__trigger--target {
            justify-content: flex-end;
        }

        .language-pair__trigger:hover,
        .language-pair-select--source-open .language-pair__trigger--source,
        .language-pair-select--target-open .language-pair__trigger--target {
            background: transparent;
            color: inherit;
        }

        .language-pair__label {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: #6b7078;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 600;
        }

        .language-pair__icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 1.05rem;
            height: 1.05rem;
            flex: 0 0 1.05rem;
            color: currentColor;
            opacity: 0.9;
        }

        .language-pair__chevron {
            display: inline-flex;
            flex: 0 0 auto;
            color: #6b7078;
            transition: transform 0.18s ease;
        }

        .language-pair-select--source-open .language-pair__trigger--source .language-pair__chevron,
        .language-pair-select--target-open .language-pair__trigger--target .language-pair__chevron {
            transform: rotate(180deg);
        }

        .language-pair__arrow {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 2.75rem;
            color: #6b7078;
            pointer-events: none;
        }

        .custom-select {
            position: relative;
            min-width: 0;
        }

        .custom-select__trigger {
            display: flex;
            align-items: center;
            width: 100%;
            min-height: 3.55rem;
            padding: 0 2.95rem 0 3rem;
            border: 1px solid rgba(26, 21, 18, 0.08);
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.72);
            color: #6b7078;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 600;
            text-align: left;
            cursor: pointer;
            transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
        }

        .custom-select__trigger:hover,
        .custom-select--open .custom-select__trigger {
            border-color: rgba(107, 112, 120, 0.2);
            background: rgba(255, 255, 255, 0.9);
            color: #30343a;
        }

        .custom-select__trigger > span:not(.select-icon):not(.select-chevron) {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: #6b7078;
            font: inherit;
            font-size: var(--doc-control-font);
            font-weight: 600;
        }

        .select-icon {
            position: absolute;
            left: 1.15rem;
            display: inline-flex;
            color: currentColor;
            pointer-events: none;
        }

        .select-chevron {
            position: absolute;
            right: 1.15rem;
            display: inline-flex;
            color: currentColor;
            pointer-events: none;
            transition: transform 0.18s ease;
        }

        .custom-select--open .select-chevron {
            transform: rotate(180deg);
        }

        .custom-select__menu {
            position: absolute;
            z-index: 1500;
            display: flex;
            flex-direction: column;
            overflow: auto;
            padding: 0.35rem;
            border: 1px solid rgba(11, 13, 16, 0.05);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.98);
            box-shadow:
                0 1px 0 rgba(255, 255, 255, 0.68) inset,
                0 18px 44px -24px rgba(11, 13, 16, 0.28),
                0 8px 18px -14px rgba(11, 13, 16, 0.18);
            -webkit-backdrop-filter: blur(20px);
            backdrop-filter: blur(20px);
        }

        .custom-select__search {
            display: flex;
            position: relative;
            align-items: center;
            margin-bottom: 0.42rem;
            color: rgba(107, 112, 120, 0.68);
        }

        .custom-select__search-icon {
            position: absolute;
            left: 0.82rem;
            pointer-events: none;
        }

        .custom-select__search input {
            width: 100%;
            min-height: 2.45rem;
            padding: 0 0.85rem 0 2.35rem;
            border: 1px solid rgba(11, 13, 16, 0.06);
            border-radius: 999px;
            outline: 0;
            color: #30343a;
            font: inherit;
            font-size: 12px;
            font-weight: 600;
        }

        .custom-select__search input::placeholder {
            color: rgba(107, 112, 120, 0.62);
        }

        .custom-select__search input:focus {
            box-shadow: 0 0 0 3px rgba(184, 115, 51, 0.00);
        }

        .custom-select__option {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.65rem;
            width: 100%;
            min-height: 44px;
            padding: 0 14px;
            border: 0;
            border-radius: 999px;
            background: transparent;
            color: #6b7078;
            font: inherit;
            font-size: 12px;
            font-weight: 600;
            text-align: left;
            cursor: pointer;
        }

        .custom-select__option + .custom-select__option {
            margin-top: 0.38rem;
        }

        .custom-select__option:hover,
        .custom-select__option--active {
            background: #f0ebe5;
            color: #1f232b;
        }

        .custom-select__checkmark {
            width: 15px;
            height: 15px;
            flex: 0 0 15px;
            color: #6b7078;
            opacity: 0;
        }

        .custom-select__option--active .custom-select__checkmark {
            opacity: 1;
        }

        .custom-select__empty {
            padding: 0.75rem;
            color: rgba(107, 112, 120, 0.72);
            font-size: 0.88rem;
            font-weight: 700;
            text-align: center;
        }

        .error-msg {
            padding: 0.75rem 0.9rem;
            border: 1px solid rgba(185, 28, 28, 0.14);
            border-radius: 14px;
            background: rgba(185, 28, 28, 0.08);
            color: #b91c1c;
            font-size: 0.86rem;
            font-weight: 600;
        }

        .modal-footer {
            display: flex;
            justify-content: flex-end;
            gap: 0.8rem;
            padding: 18px 26px 22px;
            border-top: 1px solid rgba(26, 21, 18, 0.08);
            background: rgba(255, 255, 255, 0.42);
            flex: 0 0 auto;
        }

        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 0.45rem;
            min-height: 2.75rem;
    padding: 0 1rem;
            border: 1px solid rgba(11, 13, 16, 0.08);
            border-radius: 999px;
            font-size: var(--doc-control-font, var(--record-control-font));
            font-weight: 700;
            cursor: pointer;
            transition: all var(--duration-fast);
        }

        .btn-primary {
            border-color: transparent;
            border: none;
            background: linear-gradient(135deg, var(--copper, #B87333), var(--copper-500, #9A5F27));
            color: #fff;
            box-shadow: 0 12px 28px -18px rgba(154, 95, 39, 0.8);
            font-weight: 800;
        }

        .btn-primary:hover:not(:disabled) {
            box-shadow: 0 16px 32px -18px rgba(154, 95, 39, 0.9);
        }

        .btn-primary:disabled {
            opacity: 0.45;
            cursor: not-allowed;
            box-shadow: none;
        }

        .btn-secondary {
            border: 1px solid var(--glass-surface-border);
            background: rgba(255, 255, 255, 0.72);
            color: #6b7078;
            box-shadow: 0 1px 0 rgba(255, 255, 255, 0.58) inset;
        }

        @media (max-width: 780px) {
            .upload-modal {
                top: 8px;
                right: 8px;
                bottom: 8px;
                width: calc(100vw - 16px);
                max-width: none;
                border-radius: 24px;
            }

            .modal-header {
                padding: 22px 20px 20px;
            }

            .modal-heading {
                gap: 12px;
            }

            .modal-heading-icon {
                width: 40px;
                height: 40px;
                flex-basis: 40px;
            }

            .modal-header h3 {
                font-size: 18px;
            }

            .modal-header p {
                font-size: var(--doc-control-font);
            }

            .btn-icon {
                width: 48px;
                height: 48px;
                flex-basis: 48px;
            }

            .modal-body {
                gap: 1.15rem;
                padding: 20px;
            }

            .drop-zone {
                min-height: 12rem;
                border-radius: 22px;
            }

            .file-item,
            .settings-grid {
                grid-template-columns: 1fr;
            }

            .language-pair-select {
                width: 100%;
                grid-template-columns: minmax(0, 1fr) 2rem minmax(0, 1fr);
                padding: 0 0.6rem;
            }

            .language-pair__trigger {
                gap: 0.4rem;
                font-size: var(--doc-control-font);
                padding: 0 0.3rem;
            }

            .language-pair__icon {
                display: none;
            }

            .file-item {
                gap: 1rem;
                padding: 1rem;
            }

            .btn-remove {
                justify-self: end;
            }

            .modal-footer {
                padding: 1rem 20px 1.25rem;
            }

            .btn {
                min-width: 0;
                flex: 1 1 0;
                padding: 0 1rem;
            }
        }
    `],
})
export class DocumentUploadComponent implements OnInit {
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private docService = inject(DocumentService);
    private apiService = inject(ApiService);

    close = output<void>();
    uploaded = output<void>();

    readonly selectedFiles = signal<File[]>([]);
    readonly isDragOver = signal(false);
    readonly isUploading = signal(false);
    readonly errorMsg = signal<string | null>(null);
    readonly openDropdown = signal<UploadDropdownKey | null>(null);
    readonly dropdownSearch = signal('');
    readonly dropdownPosition = signal<DropdownPosition>({
        left: 0,
        top: 0,
        width: 0,
        maxHeight: 260,
    });
    readonly playbookOptions = signal<UploadOption[]>([
        { value: '', label: 'No playbook', description: 'Use workspace defaults' },
    ]);

    readonly languageOptions: UploadOption[] = [
        { value: 'en', label: 'English' },
        { value: 'de', label: 'German' },
        { value: 'fr', label: 'French' },
        { value: 'es', label: 'Spanish' },
        { value: 'no', label: 'Norwegian' },
        { value: 'ja', label: 'Japanese' },
        { value: 'zh', label: 'Chinese' },
    ];

    readonly translationTypeOptions: UploadOption[] = [
        { value: 'campaign', label: 'Campaign', description: 'Launches, ads, and brand activations' },
        { value: 'marketing', label: 'Marketing', description: 'Website, email, and growth content' },
        { value: 'technical', label: 'Technical', description: 'Precise product and engineering copy' },
        { value: 'documentation', label: 'Documentation', description: 'Guides, manuals, and help center text' },
        { value: 'product', label: 'Product', description: 'Product pages and feature copy' },
        { value: 'support', label: 'Support', description: 'Customer-facing service content' },
        { value: 'legal', label: 'Legal', description: 'Contracts, policies, and compliance text' },
        { value: 'app-ui', label: 'App UI', description: 'Interface strings and microcopy' },
    ];

    sourceLanguage = 'en';
    targetLanguage = 'no';
    selectedPlaybookKey = '';
    translationType = 'campaign';
    acceptString = DOCUMENT_UPLOAD_EXTENSIONS.join(',');
    uploadHint = `DOCX, PPTX, XML, XLIFF + ${GOTENBERG_PDF_UPLOAD_FORMAT_COUNT}+ formats`;

    ngOnInit(): void {
        void this.loadPlaybookOptions();
    }

    @HostListener('document:click')
    closeDropdowns(): void {
        this.openDropdown.set(null);
        this.dropdownSearch.set('');
    }

    @HostListener('window:resize')
    onWindowResize(): void {
        this.updateDropdownPosition();
    }

    @HostListener('window:scroll')
    onWindowScroll(): void {
        this.updateDropdownPosition();
    }

    toggleDropdown(key: UploadDropdownKey, event: Event): void {
        event.stopPropagation();
        if (this.openDropdown() === key) {
            this.closeDropdowns();
            return;
        }

        this.dropdownSearch.set('');
        this.openDropdown.set(key);
        window.setTimeout(() => this.updateDropdownPosition(), 0);
    }

    selectDropdownValue(key: UploadDropdownKey, value: string, event: Event): void {
        event.stopPropagation();
        if (key === 'source') this.sourceLanguage = value;
        if (key === 'target') this.targetLanguage = value;
        if (key === 'playbook') this.selectedPlaybookKey = value;
        if (key === 'translationType') this.translationType = value;
        this.closeDropdowns();
    }

    onDropdownSearchInput(event: Event): void {
        const input = event.target as HTMLInputElement;
        this.dropdownSearch.set(input.value);
    }

    optionLabel(options: UploadOption[], value: string): string {
        return options.find(option => option.value === value)?.label ?? options[0]?.label ?? '';
    }

    filteredOptions(options: UploadOption[]): UploadOption[] {
        const query = this.dropdownSearch().trim().toLowerCase();
        if (!query) return options;
        return options.filter(option =>
            option.label.toLowerCase().includes(query) ||
            option.value.toLowerCase().includes(query)
        );
    }

    currentDropdownOptions(): UploadOption[] {
        const key = this.openDropdown();
        if (key === 'source' || key === 'target') return this.languageOptions;
        if (key === 'playbook') return this.playbookOptions();
        if (key === 'translationType') return this.translationTypeOptions;
        return [];
    }

    dropdownAriaLabel(): string {
        const key = this.openDropdown();
        if (key === 'source') return 'Source language';
        if (key === 'target') return 'Target language';
        if (key === 'playbook') return 'Playbook';
        if (key === 'translationType') return 'Translation type';
        return 'Options';
    }

    isDropdownOptionActive(value: string): boolean {
        const key = this.openDropdown();
        if (key === 'source') return this.sourceLanguage === value;
        if (key === 'target') return this.targetLanguage === value;
        if (key === 'playbook') return this.selectedPlaybookKey === value;
        if (key === 'translationType') return this.translationType === value;
        return false;
    }

    selectCurrentDropdownValue(value: string, event: Event): void {
        const key = this.openDropdown();
        if (!key) return;
        this.selectDropdownValue(key, value, event);
    }

    updateDropdownPosition(): void {
        const key = this.openDropdown();
        if (!key || typeof window === 'undefined') return;

        const trigger = this.host.nativeElement.querySelector<HTMLElement>(`[data-dropdown-trigger="${key}"]`);
        if (!trigger) return;

        const rect = trigger.getBoundingClientRect();
        const modal = this.host.nativeElement.querySelector<HTMLElement>('.upload-modal');
        const modalRect = modal?.getBoundingClientRect();
        if (!modalRect) return;

        const viewportPadding = 12;
        const top = rect.bottom - modalRect.top + 10;
        const width = Math.min(Math.max(rect.width, 216), window.innerWidth - viewportPadding * 2);
        const viewportLeft = Math.min(
            Math.max(rect.left, viewportPadding),
            window.innerWidth - width - viewportPadding
        );
        const left = viewportLeft - modalRect.left;
        const maxHeight = Math.max(168, window.innerHeight - rect.bottom - viewportPadding);

        this.dropdownPosition.set({
            left,
            top,
            width,
            maxHeight: Math.min(288, maxHeight),
        });
    }

    private async loadPlaybookOptions(): Promise<void> {
        try {
            const playbooks = await firstValueFrom(this.apiService.get<Playbook[]>('/playbooks?includeSystem=true'));
            const options = playbooks.map(playbook => ({
                value: playbook.playbookKey,
                label: playbook.name,
                description: playbook.headline || playbook.content?.type || undefined,
            }));
            this.playbookOptions.set([
                { value: '', label: 'No playbook', description: 'Use workspace defaults' },
                ...options,
            ]);
        } catch {
            this.playbookOptions.set([
                { value: '', label: 'No playbook', description: 'Use workspace defaults' },
                { value: 'stassy-native', label: 'Stassy Native', description: 'Balanced default voice' },
            ]);
        }
    }

    onDragOver(event: DragEvent): void {
        event.preventDefault();
        this.isDragOver.set(true);
    }

    onDrop(event: DragEvent): void {
        event.preventDefault();
        this.isDragOver.set(false);
        if (event.dataTransfer?.files) {
            this.addFiles(Array.from(event.dataTransfer.files));
        }
    }

    onFileSelect(event: Event): void {
        const input = event.target as HTMLInputElement;
        if (input.files) {
            this.addFiles(Array.from(input.files));
            input.value = '';
        }
    }

    private addFiles(files: File[]): void {
        this.errorMsg.set(null);
        const valid: File[] = [];
        for (const file of files) {
            if (!isDocumentUploadSupported(file.name)) {
                this.errorMsg.set(`Unsupported format: ${file.name}. Use a Gotenberg-supported file.`);
                continue;
            }
            if (file.size > MAX_FILE_SIZE) {
                this.errorMsg.set(`File too large: ${file.name} (max 20MB)`);
                continue;
            }
            valid.push(file);
        }
        this.selectedFiles.update(existing => {
            const combined = [...existing, ...valid];
            return combined.slice(0, 10); // max 10 files
        });
    }

    removeFile(file: File): void {
        this.selectedFiles.update(files => files.filter(f => f !== file));
    }

    formatSize(bytes: number): string {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    fileExtension(filename: string): string {
        const extension = filename.split('.').pop()?.trim().toUpperCase();
        return extension ? extension.slice(0, 5) : 'FILE';
    }

    async onUpload(): Promise<void> {
        const files = this.selectedFiles();
        if (files.length === 0) return;

        this.isUploading.set(true);
        this.errorMsg.set(null);

        try {
            const playbookKey = this.selectedPlaybookKey || undefined;
            if (files.length === 1) {
                await this.docService.uploadDocument(
                    files[0], this.sourceLanguage, this.targetLanguage, playbookKey, this.translationType,
                );
            } else {
                await this.docService.uploadBatch(
                    files, this.sourceLanguage, this.targetLanguage, playbookKey, this.translationType,
                );
            }
            this.uploaded.emit();
        } catch (err) {
            this.errorMsg.set('Upload failed. Please try again.');
            console.error('[Upload]', err);
        } finally {
            this.isUploading.set(false);
        }
    }
}
