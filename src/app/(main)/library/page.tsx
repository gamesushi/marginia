'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, BookOpen, Filter, Globe, Lock, TrendingUp, Users, Clock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { DocumentCard } from '@/components/documents/document-card';
import { UploadDialog } from '@/components/documents/upload-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { Annotation, Document } from '@/lib/types';

type LibraryTab = 'public' | 'mine';
type PublicSort = 'annotations' | 'readers' | 'recent';

const PUBLIC_SORTS: Array<{ key: PublicSort; label: string; icon: typeof TrendingUp; column: string }> = [
  { key: 'annotations', label: '讨论最热', icon: TrendingUp, column: 'annotation_count' },
  { key: 'readers', label: '读者最多', icon: Users, column: 'reader_count' },
  { key: 'recent', label: '最新加入', icon: Clock, column: 'created_at' },
];

export default function LibraryPage() {
  const [tab, setTab] = useState<LibraryTab>('public');

  // Support /library?tab=mine deep links without useSearchParams (avoids a
  // Suspense boundary requirement at build time). State update runs in a
  // timer callback per react-hooks/set-state-in-effect.
  useEffect(() => {
    const timer = setTimeout(() => {
      const param = new URLSearchParams(window.location.search).get('tab');
      if (param === 'mine' || param === 'public') setTab(param);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="space-y-6">
      {/* Tab switcher */}
      <div className="flex items-center gap-1 rounded-xl bg-muted/40 p-1 w-fit">
        {(
          [
            { key: 'public' as const, label: '公共书库', icon: Globe },
            { key: 'mine' as const, label: '我的书库', icon: Lock },
          ]
        ).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all',
              tab === t.key
                ? 'bg-amber-500 text-black shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'public' ? <PublicLibrary /> : <MyLibrary />}
    </div>
  );
}

// ============================================================
// Public library — community bookshelf of all public documents
// ============================================================
function PublicLibrary() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [snippets, setSnippets] = useState<Map<string, Annotation>>(new Map());
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<PublicSort>('annotations');

  useEffect(() => {
    let cancelled = false;
    async function fetchPublicDocs() {
      setLoading(true);
      const supabase = createClient();
      const column = PUBLIC_SORTS.find((s) => s.key === sort)?.column ?? 'annotation_count';

      const { data: docs } = await supabase
        .from('documents')
        .select('*, profile:profiles(*)')
        .eq('visibility', 'public')
        .order(column, { ascending: false })
        .limit(60);

      if (cancelled) return;
      const documents = (docs || []) as Document[];
      setDocuments(documents);
      setLoading(false);

      // Latest public annotation per document = discussion snapshot
      const ids = documents.map((d) => d.id);
      if (ids.length > 0) {
        const { data: anns } = await supabase
          .from('annotations')
          .select('*, profile:profiles(*)')
          .in('document_id', ids)
          .eq('visibility', 'public')
          .order('created_at', { ascending: false })
          .limit(120);

        if (cancelled) return;
        const map = new Map<string, Annotation>();
        for (const ann of (anns || []) as Annotation[]) {
          if (!map.has(ann.document_id)) map.set(ann.document_id, ann);
        }
        setSnippets(map);
      }
    }
    void fetchPublicDocs();
    return () => {
      cancelled = true;
    };
  }, [sort]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold">公共书库</h1>
          <p className="text-sm text-muted-foreground mt-1">
            社区共享的 {documents.length} 本书 · 任何人都可以阅读、批注、参与讨论
          </p>
        </div>
        {/* Sort */}
        <div className="flex items-center gap-1">
          {PUBLIC_SORTS.map((s) => (
            <Button
              key={s.key}
              variant="ghost"
              size="sm"
              onClick={() => setSort(s.key)}
              className={cn(
                sort === s.key && 'bg-amber-500/20 text-amber-500 hover:bg-amber-500/30'
              )}
            >
              <s.icon className="h-4 w-4 mr-1.5" />
              {s.label}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      ) : documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Globe className="h-16 w-16 text-muted-foreground/30 mb-4" />
          <h3 className="text-lg font-medium mb-2">公共书库还没有书</h3>
          <p className="text-sm text-muted-foreground max-w-sm">
            在「我的书库」上传文档并设为公开，就会出现在这里，供社区一起阅读和讨论
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {documents.map((doc) => (
            <DocumentCard
              key={doc.id}
              document={doc}
              recentAnnotation={snippets.get(doc.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================
// My library — documents uploaded by the current user
// ============================================================
function MyLibrary() {
  const { user } = useAuth();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [filter, setFilter] = useState<string>('all');

  const fetchDocuments = useCallback(async () => {
    if (!user) return;
    const supabase = createClient();
    let query = supabase
      .from('documents')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (filter !== 'all') {
      query = query.eq('format', filter);
    }

    const { data, error } = await query;
    if (!error && data) {
      setDocuments(data as Document[]);
    }
    setLoading(false);
  }, [user, filter]);

  useEffect(() => {
    void (async () => { await fetchDocuments(); })();
  }, [fetchDocuments]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">我的书库</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {documents.length} 本文档 · 仅你可管理，公开的书会同步出现在公共书库
          </p>
        </div>
        <Button
          onClick={() => setUploadOpen(true)}
          className="bg-amber-500 hover:bg-amber-600 text-black"
        >
          <Plus className="h-4 w-4 mr-2" />
          上传文档
        </Button>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2">
        <Filter className="h-4 w-4 text-muted-foreground" />
        {['all', 'epub', 'markdown', 'txt', 'pdf'].map((f) => (
          <Button
            key={f}
            variant={filter === f ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setFilter(f)}
            className={filter === f ? 'bg-amber-500/20 text-amber-500 hover:bg-amber-500/30' : ''}
          >
            {f === 'all' ? '全部' : f.toUpperCase()}
          </Button>
        ))}
      </div>

      {/* Document grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      ) : documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <BookOpen className="h-16 w-16 text-muted-foreground/30 mb-4" />
          <h3 className="text-lg font-medium mb-2">书库空空如也</h3>
          <p className="text-sm text-muted-foreground mb-6 max-w-sm">
            上传你的第一本书或文档，开始你的批注之旅
          </p>
          <Button
            onClick={() => setUploadOpen(true)}
            className="bg-amber-500 hover:bg-amber-600 text-black"
          >
            <Plus className="h-4 w-4 mr-2" />
            上传文档
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {documents.map((doc) => (
            <DocumentCard key={doc.id} document={doc} />
          ))}
        </div>
      )}

      <UploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploadComplete={fetchDocuments}
      />
    </div>
  );
}
