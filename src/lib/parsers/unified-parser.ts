import { ParsedDocument } from '@/lib/types';
import { parseEpub } from './epub-parser';
import { parseMarkdown } from './markdown-parser';
import { parseTxt } from './txt-parser';

export function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(36);
}

function getFileExtension(filename: string): string {
  const parts = filename.split('.');
  return parts[parts.length - 1].toLowerCase();
}

/**
 * How an uploaded file is handled:
 * - 'text'   — parsed client-side into chapters/paragraphs (epub/md/txt)
 * - 'pdf'    — stored as-is, rendered by the PDF reader, no paragraph parse
 * - 'kindle' — converted to EPUB server-side (Calibre), then parsed as epub
 */
export type UploadPipeline = 'text' | 'pdf' | 'kindle';

export function getUploadPipeline(filename: string): UploadPipeline | null {
  switch (getFileExtension(filename)) {
    case 'epub':
    case 'md':
    case 'markdown':
    case 'txt':
      return 'text';
    case 'pdf':
      return 'pdf';
    case 'azw3':
    case 'mobi':
      return 'kindle';
    default:
      return null;
  }
}

export async function parseDocument(file: File): Promise<ParsedDocument> {
  const extension = getFileExtension(file.name);

  switch (extension) {
    case 'epub':
      return parseEpub(file);
    case 'md':
    case 'markdown':
      return parseMarkdown(file);
    case 'txt':
      return parseTxt(file);
    default:
      throw new Error(`Unsupported file format: ${extension}`);
  }
}
