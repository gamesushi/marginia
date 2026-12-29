'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { getOfflineDocument } from '@/lib/offline-db';
import type { OfflineDocument } from '@/lib/offline-db';
import { ReaderView } from '@/components/reader/reader-view';
import { PdfReader } from '@/components/reader/pdf-reader';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Document, Chapter } from '@/lib/types';

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  return <DocumentLoader key={id} documentId={id} />;
}

function DocumentLoader({ documentId }: { documentId: string }) {
  const { user } = useAuth();
  const userId = user?.id;
  const router = useRouter();

  const [document, setDocument] = useState<Document | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [offlineBundle, setOfflineBundle] = useState<OfflineDocument | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reading history is independent of the first paint. PostgREST builders
  // are lazy, so consume the returned promise to actually send the upsert.
  useEffect(() => {
    if (!userId || isOffline || document?.id !== documentId) return;
    void createClient()
      .from('reading_progress')
      .upsert(
        { user_id: userId, document_id: documentId, last_read_at: new Date().toISOString() },
        { onConflict: 'user_id,document_id' },
      )
      .then(({ error }) => {
        if (error) console.warn('Reading progress unavailable', error.code);
      });
  }, [userId, document?.id, documentId, isOffline]);

  // Read count (阅读次数): one per open, anonymous included. A refresh or a quick
  // re-open in the same browser within 30 minutes is not counted again.
  useEffect(() => {
    if (isOffline || document?.id !== documentId) return;
    const key = `mg_view_${documentId}`;
    try {
      const last = Number(localStorage.getItem(key) || 0);
      if (Date.now() - last < 30 * 60 * 1000) return;
      localStorage.setItem(key, String(Date.now()));
    } catch { /* storage blocked: still count */ }
    void createClient()
      .rpc('increment_document_view', { doc_id: documentId })
      .then(({ error }) => {
        if (error) console.warn('View count unavailable', error.code);
      });
  }, [document?.id, documentId, isOffline]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function loadDocument() {
      const online = navigator.onLine;
      if (online) {
        try {
          const db = createClient();
          const chapters = db
            .from('chapters')
            .select('*')
            .eq('document_id', documentId)
            .order('order_index')
            .abortSignal(signal)
            .then((result) => result);
          const { data: doc, error } = await db
            .from('documents')
            .select('*, profile:profiles(*)')
            .eq('id', documentId)
            .abortSignal(signal)
            .single();
          if (signal.aborted) return;
          if (doc && !error) {
            const result = doc.format === 'pdf' ? null : await chapters;
            if (signal.aborted) return;
            if (result?.error) throw result.error;
            setChapters((result?.data ?? []) as Chapter[]);
            setDocument(doc as Document);
            setLoading(false);
            return;
          }
        } catch {
          if (signal.aborted) return;
        }
      }

      // Offline or network failed: load the saved copy from IndexedDB.
      try {
        const bundle = await getOfflineDocument(documentId);
        if (signal.aborted) return;
        if (bundle) {
          setDocument(bundle.document);
          setChapters(bundle.chapters);
          setOfflineBundle(bundle);
          setIsOffline(true);
          setLoading(false);
          return;
        }
      } catch {
        /* no offline copy */
      }

      if (signal.aborted) return;
      setError(!online ? '当前处于离线状态，且这篇文档尚未保存到本地' : '文档不存在或无权访问');
      setLoading(false);
    }

    void loadDocument();
    return () => controller.abort();
  }, [documentId]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-8 space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-48" />
        <div className="space-y-4 mt-8">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !document) {
    return (
      <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
        <h2 className="text-xl font-medium mb-2">😔 {error || '文档不存在'}</h2>
        <Button variant="outline" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          返回
        </Button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-background z-[60]">
      {isOffline && (
        <div className="absolute top-0 left-1/2 -translate-x-1/2 z-[70] flex items-center gap-1.5 rounded-b-md bg-amber-600/95 px-3 py-1 text-xs font-medium text-white shadow-md">
          <WifiOff className="h-3 w-3" />
          离线阅读 · 批注与点赞暂不可用
        </div>
      )}
      {document.format === 'pdf' ? (
        <PdfReader key={document.id} document={document} offlineBundle={offlineBundle} />
      ) : (
        <ReaderView
          key={document.id}
          document={document}
          chapters={chapters}
          offlineBundle={offlineBundle}
        />
      )}
    </div>
  );
}
