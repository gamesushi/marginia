'use client';

import { createClient } from '@/lib/supabase/client';
import { downloadDocument } from '@/lib/document-file';
import {
  estimateBundleSize,
  getOfflineDocument,
  saveOfflineDocument,
  saveOfflinePdf,
  notifyOfflineChanged,
  type OfflineDocument,
} from '@/lib/offline-db';
import type {
  Annotation,
  Chapter,
  Document,
  Paragraph,
} from '@/lib/types';

const PAGE_SIZE = 1000;

export interface DownloadProgress {
  phase: 'document' | 'chapters' | 'paragraphs' | 'annotations' | 'file' | 'warming' | 'done';
  /** 0..1 within the current phase; overall sequence is driven by phase order. */
  ratio: number;
}

export interface DownloadResult {
  ok: boolean;
  reason?: string;
  bundle?: OfflineDocument;
}

/** Fetch every paragraph of a document via pagination. */
async function fetchAllParagraphs(
  supabase: ReturnType<typeof createClient>,
  documentId: string
): Promise<Paragraph[]> {
  const all: Paragraph[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('paragraphs')
      .select('*')
      .eq('document_id', documentId)
      .order('order_index')
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    all.push(...((data || []) as Paragraph[]));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return all;
}

/** Fetch annotations visible to the current user (mirrors use-annotations). */
async function fetchAnnotations(
  supabase: ReturnType<typeof createClient>,
  documentId: string
): Promise<Annotation[]> {
  const { data, error } = await supabase
    .from('annotations')
    .select('*, profile:profiles(*), paragraph:paragraphs(chapter_id)')
    .eq('document_id', documentId)
    .order('start_offset', { ascending: true });
  if (error) throw error;
  return (data || []) as Annotation[];
}

/**
 * Ask the service worker to warm the cache for a reader page so it opens
 * fully offline. Fails silently when SW is unavailable.
 */
async function warmReaderCache(documentId: string): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const controller = navigator.serviceWorker.controller;
  if (!controller) return;
  const readerUrl = `/document/${documentId}`;
  try {
    const html = await fetch(readerUrl, { credentials: 'same-origin' }).then((r) =>
      r.ok ? r.text() : ''
    );
    const urls: string[] = [readerUrl];
    if (html) {
      // Extract same-origin static sub-resources referenced by the page.
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll<HTMLScriptElement | HTMLLinkElement>(
        'script[src], link[rel="stylesheet"][href]'
      ).forEach((el) => {
        const raw = el instanceof HTMLScriptElement ? el.src : (el as HTMLLinkElement).href;
        try {
          const u = new URL(raw, window.location.origin);
          if (u.origin === window.location.origin) urls.push(u.pathname + u.search);
        } catch {
          /* ignore */
        }
      });
    }
    controller.postMessage({ type: 'CACHE_URLS', urls: [...new Set(urls)] });
  } catch {
    // Best effort only.
  }
}

/**
 * Download a single document's full data into IndexedDB for offline reading.
 * Returns a result object rather than throwing so callers can show friendly UI.
 */
export async function downloadDocumentOffline(
  documentId: string,
  onProgress?: (p: DownloadProgress) => void
): Promise<DownloadResult> {
  const report = (phase: DownloadProgress['phase'], ratio: number) =>
    onProgress?.({ phase, ratio });

  try {
    const supabase = createClient();

    // 1. Document metadata (with author profile)
    report('document', 0);
    const { data: doc, error: docError } = await supabase
      .from('documents')
      .select('*, profile:profiles(*)')
      .eq('id', documentId)
      .single();
    if (docError || !doc) {
      return { ok: false, reason: '文档不存在或无权访问' };
    }
    const document = doc as Document;
    report('document', 1);

    // 2. Chapters
    report('chapters', 0);
    let chapters: Chapter[] = [];
    if (document.format !== 'pdf') {
      const { data: chaps } = await supabase
        .from('chapters')
        .select('*')
        .eq('document_id', documentId)
        .order('order_index');
      chapters = (chaps || []) as Chapter[];
    }
    report('chapters', 1);

    // 3. Paragraphs
    report('paragraphs', 0);
    const paragraphs = document.format === 'pdf' ? [] : await fetchAllParagraphs(supabase, documentId);
    report('paragraphs', 1);

    // 4. Annotations
    report('annotations', 0);
    const annotations = await fetchAnnotations(supabase, documentId);
    report('annotations', 1);

    // 5. PDF file blob (if any)
    let hasPdf = false;
    if (document.format === 'pdf') {
      report('file', 0);
      try {
        const blob = await downloadDocument(document.file_url);
        await saveOfflinePdf(documentId, blob);
        hasPdf = true;
      } catch {
        // Text content is still useful; continue without the PDF binary.
      }
      report('file', 1);
    }

    const bundle: OfflineDocument = {
      id: documentId,
      savedAt: Date.now(),
      size: 0,
      document,
      chapters,
      paragraphs,
      annotations,
      hasPdf,
    };
    bundle.size = estimateBundleSize(bundle);

    await saveOfflineDocument(bundle);
    notifyOfflineChanged();

    // 6. Warm the reader page cache in the background (do not block success).
    report('warming', 0);
    void warmReaderCache(documentId);

    report('done', 1);
    return { ok: true, bundle };
  } catch (err) {
    const reason = err instanceof Error ? err.message : '下载失败，请重试';
    return { ok: false, reason };
  }
}

/** Re-download an already-saved article to refresh its cached annotations. */
export async function refreshDocumentOffline(
  documentId: string,
  onProgress?: (p: DownloadProgress) => void
): Promise<DownloadResult> {
  const existing = await getOfflineDocument(documentId);
  if (!existing) return downloadDocumentOffline(documentId, onProgress);
  return downloadDocumentOffline(documentId, onProgress);
}
