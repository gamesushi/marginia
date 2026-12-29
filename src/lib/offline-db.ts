'use client';

import type {
  Annotation,
  Chapter,
  Document,
  Paragraph,
} from '@/lib/types';

/**
 * IndexedDB-backed offline article store.
 * ---------------------------------------------------------------------------
 * Each saved article is one self-contained record (metadata + chapters +
 * all paragraphs + annotations). PDF files are stored separately as Blobs so
 * the metadata record stays small and listable. No external dependency — the
 * browser's native IndexedDB keeps the bundle size unchanged.
 */

const DB_NAME = 'marginia-offline';
const DB_VERSION = 1;
const STORE_DOCS = 'documents';
const STORE_PDFS = 'pdfs';

/** Fire after any offline write so all OfflineButton instances refresh. */
export const OFFLINE_CHANGED_EVENT = 'marginia:offline-changed';
export function notifyOfflineChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(OFFLINE_CHANGED_EVENT));
  }
}

export interface OfflineDocument {
  id: string;
  savedAt: number;
  /** Approx. bytes of serialized text (for display); PDF blob counted separately. */
  size: number;
  document: Document;
  chapters: Chapter[];
  paragraphs: Paragraph[];
  annotations: Annotation[];
  hasPdf: boolean;
}

export type OfflineDocumentSummary = Pick<
  OfflineDocument,
  'id' | 'savedAt' | 'size' | 'hasPdf'
> & {
  title: string;
  author: string;
  format: Document['format'];
  paragraphCount: number;
  annotationCount: number;
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB 不可用'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        const store = db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
        store.createIndex('savedAt', 'savedAt');
      }
      if (!db.objectStoreNames.contains(STORE_PDFS)) {
        db.createObjectStore(STORE_PDFS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveOfflineDocument(bundle: OfflineDocument): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_DOCS, 'readwrite');
  tx.objectStore(STORE_DOCS).put(bundle);
  await txDone(tx);
}

export async function saveOfflinePdf(id: string, blob: Blob): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, 'readwrite');
  tx.objectStore(STORE_PDFS).put({ id, blob });
  await txDone(tx);
}

export async function getOfflinePdf(id: string): Promise<Blob | null> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, 'readonly');
  const record = await reqResult<{ id: string; blob: Blob } | undefined>(
    tx.objectStore(STORE_PDFS).get(id)
  );
  return record?.blob ?? null;
}

export async function getOfflineDocument(id: string): Promise<OfflineDocument | null> {
  const db = await openDB();
  const tx = db.transaction(STORE_DOCS, 'readonly');
  const record = await reqResult<OfflineDocument | undefined>(
    tx.objectStore(STORE_DOCS).get(id)
  );
  return record ?? null;
}

export async function hasOfflineDocument(id: string): Promise<boolean> {
  const db = await openDB();
  const store = db.transaction(STORE_DOCS).objectStore(STORE_DOCS);
  return (await reqResult(store.getKey(id))) !== undefined;
}

export async function offlineDocumentIds() {
  const db = await openDB();
  const store = db.transaction(STORE_DOCS).objectStore(STORE_DOCS);
  return new Set(await reqResult(store.getAllKeys()));
}

export async function deleteOfflineDocument(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_DOCS, STORE_PDFS], 'readwrite');
  tx.objectStore(STORE_DOCS).delete(id);
  tx.objectStore(STORE_PDFS).delete(id);
  await txDone(tx);
}

export async function clearAllOffline(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_DOCS, STORE_PDFS], 'readwrite');
  tx.objectStore(STORE_DOCS).clear();
  tx.objectStore(STORE_PDFS).clear();
  await txDone(tx);
}

export async function listOfflineDocuments(): Promise<OfflineDocumentSummary[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_DOCS, 'readonly');
  const all = await reqResult<OfflineDocument[]>(
    tx.objectStore(STORE_DOCS).getAll()
  );
  return all
    .map((b) => ({
      id: b.id,
      savedAt: b.savedAt,
      size: b.size,
      hasPdf: b.hasPdf,
      title: b.document.title,
      author: b.document.author,
      format: b.document.format,
      paragraphCount: b.paragraphs.length,
      annotationCount: b.annotations.length,
    }))
    .sort((a, b) => b.savedAt - a.savedAt);
}

export async function getStorageEstimate(): Promise<{ usage: number; quota: number }> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota };
  }
  return { usage: 0, quota: 0 };
}

/** Rough serialized size used for per-article display (not exact storage usage). */
export function estimateBundleSize(bundle: OfflineDocument): number {
  const text = JSON.stringify({
    document: bundle.document,
    chapters: bundle.chapters,
    paragraphs: bundle.paragraphs,
    annotations: bundle.annotations,
  });
  return text.length; // UTF-16 code units ≈ bytes for CJK-dominant content
}
