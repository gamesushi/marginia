'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { getOfflineDocument } from '@/lib/offline-db';
import type { OfflineDocument } from '@/lib/offline-db';
import { ReaderView } from '@/components/reader/reader-view';
import { PdfReader } from '@/components/reader/pdf-reader';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Document, Chapter } from '@/lib/types';

export default function DocumentPage() {
  const params = useParams();
  const router = useRouter();
  const documentId = params.id as string;

  const [document, setDocument] = useState<Document | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [offlineBundle, setOfflineBundle] = useState<OfflineDocument | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadDocument() {
      const online = typeof navigator !== 'undefined' ? navigator.onLine : true;

      // Try the network first when online.
      if (online) {
        try {
          const supabase = createClient();
          const { data: doc, error: docError } = await supabase
            .from('documents')
            .select('*, profile:profiles(*)')
            .eq('id', documentId)
            .single();

          if (!docError && doc) {
            setDocument(doc as Document);
            if ((doc as Document).format !== 'pdf') {
              const { data: chaps } = await supabase
                .from('chapters')
                .select('*')
                .eq('document_id', documentId)
                .order('order_index');
              setChapters((chaps || []) as Chapter[]);
            }
            // Record reading history (first insert per user+document bumps reader_count)
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
              void supabase
                .from('reading_progress')
                .upsert(
                  { user_id: user.id, document_id: documentId, last_read_at: new Date().toISOString() },
                  { onConflict: 'user_id,document_id' }
                );
            }
            setLoading(false);
            return;
          }
        } catch {
          // Network failed mid-request — fall through to offline copy.
        }
      }

      // Offline or network failed: load the saved copy from IndexedDB.
      try {
        const bundle = await getOfflineDocument(documentId);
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

      setError(
        !online
          ? '当前处于离线状态，且这篇文档尚未保存到本地'
          : '文档不存在或无权访问'
      );
      setLoading(false);
    }

    loadDocument();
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
        <PdfReader
          key={document.id}
          document={document}
          offlineBundle={offlineBundle}
        />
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
