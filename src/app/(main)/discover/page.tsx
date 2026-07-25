'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { DocumentCard } from '@/components/documents/document-card';
import { AnnotationCard } from '@/components/annotations/annotation-card';
import { TrendingSection } from '@/components/discover/trending-section';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Search, TrendingUp, Clock, Sparkles, Globe } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { Document, Annotation } from '@/lib/types';

export default function DiscoverPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [trendingDocs, setTrendingDocs] = useState<Document[]>([]);
  const [popularAnnotations, setPopularAnnotations] = useState<Annotation[]>([]);
  const [recentDocs, setRecentDocs] = useState<Document[]>([]);
  const [searchResults, setSearchResults] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    async function fetchData() {
      const supabase = createClient();

      // Trending documents (by annotation count)
      const { data: trending } = await supabase
        .from('documents')
        .select('*')
        .eq('visibility', 'public')
        .eq('status', 'published')
        .order('annotation_count', { ascending: false })
        .limit(8);

      setTrendingDocs((trending || []) as Document[]);

      // Popular annotations
      const { data: popular } = await supabase
        .from('annotations')
        .select('*, profile:profiles(*), wiki_page:wiki_pages(slug, wiki_spaces:wiki_spaces(slug))')
        .eq('visibility', 'public')
        .order('likes_count', { ascending: false })
        .limit(6);

      setPopularAnnotations((popular || []) as Annotation[]);

      // Recent uploads
      const { data: recent } = await supabase
        .from('documents')
        .select('*')
        .eq('visibility', 'public')
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .limit(12);

      setRecentDocs((recent || []) as Document[]);
      setLoading(false);
    }

    fetchData();
  }, []);

  // Search (state updates live inside the timer callback, not synchronously
  // in the effect body, to satisfy react-hooks/set-state-in-effect)
  useEffect(() => {
    const q = searchQuery.trim();
    const timer = setTimeout(async () => {
      if (!q) {
        setSearchResults([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      const supabase = createClient();
      const { data } = await supabase
        .from('documents')
        .select('*')
        .eq('visibility', 'public')
        .eq('status', 'published')
        .ilike('title', `%${q}%`)
        .limit(20);

      setSearchResults((data || []) as Document[]);
      setSearching(false);
    }, q ? 300 : 0);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Delete an annotation from the "精选批注" board (only shown to its owner
  // inside AnnotationCard). Must be wired here — AnnotationCard's trash
  // button calls onDelete?.(), which is a no-op if we don't pass a handler.
  const handleDeleteAnnotation = async (id: string) => {
    const supabase = createClient();
    const { error } = await supabase.from('annotations').delete().eq('id', id);
    if (error) {
      console.error('Failed to delete annotation:', error);
      return;
    }
    setPopularAnnotations((prev) => prev.filter((a) => a.id !== id));
  };

  // Click a card in the "精选批注" board to jump to where the annotation lives.
  // Wiki annotations go to the wiki page; everything else goes to the document reader.
  const handleAnnotationClick = (ann: Annotation) => {
    if (ann.wiki_page?.wiki_spaces?.slug && ann.wiki_page?.slug) {
      router.push(
        `/wiki/${ann.wiki_page.wiki_spaces.slug}/${ann.wiki_page.slug}?annotation=${ann.id}`
      );
    } else if (ann.document_id) {
      router.push(`/document/${ann.document_id}?annotation=${ann.id}`);
    }
  };

  if (loading) {
    return (
      <div className="space-y-8">
        <Skeleton className="h-10 w-full max-w-md" />
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-bold">发现</h1>
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push('/library?tab=public')}
          >
            <Globe className="h-4 w-4 mr-1.5" />
            进入公共书库
          </Button>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索文档..."
            className="pl-9"
          />
        </div>
      </div>

      {/* Search results */}
      {searchQuery.trim() ? (
        <div>
          <h2 className="text-lg font-medium mb-3">搜索结果</h2>
          {searching ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-36 rounded-xl" />
              ))}
            </div>
          ) : searchResults.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              没有找到相关文档
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {searchResults.map((doc) => (
                <DocumentCard key={doc.id} document={doc} />
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Trending */}
          <TrendingSection
            title="热门文档"
            icon={<TrendingUp className="h-5 w-5 text-primary" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {trendingDocs.map((doc) => (
                <DocumentCard key={doc.id} document={doc} />
              ))}
            </div>
          </TrendingSection>

          {/* Popular annotations */}
          <TrendingSection
            title="精选批注"
            icon={<Sparkles className="h-5 w-5 text-primary" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {popularAnnotations.map((ann) => (
                <AnnotationCard
                  key={ann.id}
                  annotation={ann}
                  onClick={() => handleAnnotationClick(ann)}
                  onDelete={() => handleDeleteAnnotation(ann.id)}
                />
              ))}
            </div>
          </TrendingSection>

          {/* Recent */}
          <TrendingSection
            title="最新上传"
            icon={<Clock className="h-5 w-5 text-primary" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {recentDocs.map((doc) => (
                <DocumentCard key={doc.id} document={doc} />
              ))}
            </div>
          </TrendingSection>
        </>
      )}
    </div>
  );
}
