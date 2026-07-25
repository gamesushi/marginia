'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { ReaderView } from '@/components/reader/reader-view';
import { PdfReader } from '@/components/reader/pdf-reader';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Document, Chapter } from '@/lib/types';

export default function DocumentPage() {
  const params = useParams();
  const router = useRouter();
  const documentId = params.id as string;

  const [document, setDocument] = useState<Document | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const viewedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    async function fetchDocument() {
      const supabase = createClient();

      // Fetch document
      const { data: doc, error: docError } = await supabase
        .from('documents')
        .select('*, profile:profiles(*)')
        .eq('id', documentId)
        .single();

      if (docError || !doc) {
        setError('文档不存在或无权访问');
        setLoading(false);
        return;
      }

      setDocument(doc as Document);

      // PDFs have no chapters/paragraphs — the PDF reader renders the file directly
      if ((doc as Document).format !== 'pdf') {
        const { data: chaps } = await supabase
          .from('chapters')
          .select('*')
          .eq('document_id', documentId)
          .order('order_index');

        setChapters((chaps || []) as Chapter[]);
      }

      // Paragraphs are lazy-loaded per chapter inside ReaderView

      // Record reading history (first insert per user+document bumps reader_count)
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase
          .from('reading_progress')
          .upsert(
            { user_id: user.id, document_id: documentId, last_read_at: new Date().toISOString() },
            { onConflict: 'user_id,document_id' }
          );
      }

      // Count a "view" on the deep-linked annotation (the ?annotation=<id> link
      // from discover / user boards). This is what powers the real per-annotation
      // read counter used by the 热门批注 ranking. Guarded so React strict-mode's
      // double-invoked effect in dev doesn't double-count.
      const annId = new URLSearchParams(window.location.search).get('annotation');
      if (annId && !viewedRef.current.has(annId)) {
        viewedRef.current.add(annId);
        await supabase.rpc('increment_annotation_view', { ann_id: annId });
      }

      setLoading(false);
    }

    fetchDocument();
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
      <div className="flex flex-col items-center justify-center py-20">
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
      {document.format === 'pdf' ? (
        <PdfReader key={document.id} document={document} />
      ) : (
        <ReaderView key={document.id} document={document} chapters={chapters} />
      )}
    </div>
  );
}
