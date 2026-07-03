/**
 * Document Parser Service
 *
 * Extracts text from uploaded files (PDF, DOCX, PPTX, TXT).
 *
 * ## For Backend Developers:
 * - This is a pure client-side text extraction service
 * - All parsing happens in the browser (no server round-trip)
 * - Extracted text is passed to TranslateService for translation
 *
 * ## Security:
 * - Magic byte validation (not just extension check)
 * - Local PDF.js worker (no CDN dependency)
 * - 5MB file size limit
 *
 * ## Supported Formats:
 * | Format | Library        | Notes                    |
 * |--------|----------------|--------------------------|
 * | PDF    | pdfjs-dist     | Local worker, async      |
 * | DOCX   | JSZip          | XML extraction from ZIP  |
 * | PPTX   | JSZip          | XML extraction from ZIP  |
 * | TXT    | FileReader API | Direct read              |
 *
 * ## Usage:
 * ```typescript
 * const text = await this.parser.parseFile(file);
 * const wordCount = this.parser.extractWordCount(text);
 * ```
 */
import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class DocumentParserService {

  // Supported file extensions
  private readonly VALID_EXTENSIONS = ['.txt', '.docx', '.pdf', '.pptx'];

  // File size limit (5MB)
  readonly MAX_FILE_SIZE = 5 * 1024 * 1024;

  /**
   * Magic byte signatures for file type verification
   * Security: Validates actual file content, not just extension
   */
  private readonly FILE_SIGNATURES: Record<string, number[]> = {
    '.pdf': [0x25, 0x50, 0x44, 0x46],     // %PDF
    '.docx': [0x50, 0x4B, 0x03, 0x04],    // PK.. (ZIP format)
    '.pptx': [0x50, 0x4B, 0x03, 0x04],    // PK.. (ZIP format)
    '.txt': []                              // No signature check for text files
  };

  /**
   * Gets the file extension from filename
   */
  private getExtension(filename: string): string {
    const match = filename.toLowerCase().match(/\.[^.]+$/);
    return match ? match[0] : '';
  }

  /**
   * Validates file signature (magic bytes) to prevent file spoofing
   * Security: Checks actual file content, not just extension/MIME
   */
  async validateFileSignature(file: File): Promise<boolean> {
    const ext = this.getExtension(file.name);
    const signature = this.FILE_SIGNATURES[ext];

    // No signature check for .txt files
    if (!signature || signature.length === 0) return true;

    try {
      const header = await file.slice(0, 4).arrayBuffer();
      const bytes = new Uint8Array(header);
      return signature.every((b, i) => bytes[i] === b);
    } catch {
      return false;
    }
  }

  /**
   * Validates if a file has a supported type
   * Security: Checks extension AND magic bytes (not just MIME type)
   */
  async isValidFileType(file: File): Promise<boolean> {
    const ext = file.name.toLowerCase();
    const hasValidExt = this.VALID_EXTENSIONS.some(e => ext.endsWith(e));

    if (!hasValidExt) return false;

    // Validate magic bytes to prevent file type spoofing
    return this.validateFileSignature(file);
  }

  /**
   * Extracts word count from text
   */
  extractWordCount(text: string): number {
    const trimmed = text.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }

  /**
   * Parses any supported file and returns extracted text
   */
  async parseFile(file: File): Promise<string> {
    const name = file.name.toLowerCase();

    if (name.endsWith('.txt')) return this.readTextFile(file);
    if (name.endsWith('.docx')) return this.readDocxFile(file);
    if (name.endsWith('.pdf')) return this.readPdfFile(file);
    if (name.endsWith('.pptx')) return this.readPptxFile(file);

    throw new Error(`Unsupported file type: ${file.name}`);
  }

  /**
   * Reads a plain text file
   */
  readTextFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.onerror = () => reject(new Error('Could not read text file'));
      reader.readAsText(file);
    });
  }

  /**
   * Reads a DOCX file using JSZip
   */
  async readDocxFile(file: File): Promise<string> {
    try {
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(file);
      const docXml = await zip.file('word/document.xml')?.async('string');

      if (!docXml) {
        throw new Error('Invalid docx file structure');
      }

      const parser = new DOMParser();
      const doc = parser.parseFromString(docXml, 'text/xml');

      let text = '';
      const paragraphs = doc.getElementsByTagName('w:p');
      for (let i = 0; i < paragraphs.length; i++) {
        const pTexts = paragraphs[i].getElementsByTagName('w:t');
        let pContent = '';
        for (let j = 0; j < pTexts.length; j++) {
          pContent += pTexts[j].textContent || '';
        }
        if (pContent.trim()) {
          text += pContent + '\n\n';
        }
      }

      return text.trim();
    } catch {
      throw new Error('Could not read document. Please try a different file.');
    }
  }

  /**
   * Reads a PDF file using PDF.js
   * Security: Worker loaded from local assets (not CDN) to prevent supply chain attacks
   */
  async readPdfFile(file: File): Promise<string> {
    try {
      const pdfjsLib = await import('pdfjs-dist');
      // Security: Use local worker instead of CDN to prevent MITM/supply chain attacks
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdf.worker.min.mjs';

      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

      let text = '';
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map((item: any) => item.str)
          .join(' ');

        if (pageText.trim()) {
          text += pageText + '\n\n';
        }
      }

      return text.trim();
    } catch {
      throw new Error('Could not read PDF. Please try a different file.');
    }
  }

  /**
   * Reads a PPTX file using JSZip
   */
  async readPptxFile(file: File): Promise<string> {
    try {
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(file);

      let text = '';
      const slideFiles: string[] = [];

      zip.forEach((relativePath) => {
        if (relativePath.match(/^ppt\/slides\/slide\d+\.xml$/)) {
          slideFiles.push(relativePath);
        }
      });

      // Sort slides numerically
      slideFiles.sort((a, b) => {
        const numA = parseInt(a.match(/slide(\d+)\.xml/)?.[1] || '0');
        const numB = parseInt(b.match(/slide(\d+)\.xml/)?.[1] || '0');
        return numA - numB;
      });

      for (const slidePath of slideFiles) {
        const slideXml = await zip.file(slidePath)?.async('string');
        if (!slideXml) continue;

        const parser = new DOMParser();
        const doc = parser.parseFromString(slideXml, 'text/xml');
        const textNodes = doc.getElementsByTagName('a:t');
        let slideText = '';

        for (let i = 0; i < textNodes.length; i++) {
          const content = textNodes[i].textContent || '';
          if (content.trim()) {
            slideText += content + ' ';
          }
        }

        if (slideText.trim()) {
          text += slideText.trim() + '\n\n';
        }
      }

      return text.trim();
    } catch {
      throw new Error('Could not read presentation. Please try a different file.');
    }
  }
}
