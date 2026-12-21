'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { slugify, saveWikiPage } from '@/lib/wiki';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  ArrowLeft, Plus, BookOpen, BookMarked, Users, FileText, Tag, X,
} from 'lucide-react';
import type { WikiPage, WikiSpace } from '@/lib/types';

type TaggedPage = WikiPage & { shelfTitle: string; shelfSlug: string };

export default function WikiSpacePage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const spaceSlug = decodeURIComponent(params.space as string);

  const [space, setSpace] = useState<WikiSpace | null>(null);
  const [pages, setPages] = useState<TaggedPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');

  const fetchSpace = useCallback(async () => {
    const supabase = createClient();
    const { data: spaceData, error: spaceError } = await supabase
      .from('wiki_spaces')
      .select('*, document:documents(id, title), owner:profiles(*)')
      .eq('slug', spaceSlug)
      .single();

    if (spaceError || !spaceData) {
      setError('书架不存在或无权访问');
      setLoading(false);
      return;
    }
    setSpace(spaceData as WikiSpace);

    // Include this shelf and any child shelves so tags have real filtering
    // power (e.g. "people" gathers Charles Munger / Warren Buffett pages).
    const { data: childSpaces } = await supabase
      .from('wiki_spaces')
      .select('id, slug, title')
      .eq('parent_space_id', spaceData.id);
    const shelves = [
      { id: spaceData.id, slug: spaceData.slug, title: spaceData.title },
      ...(childSpaces || []),
    ];
    const shelfById = new Map(shelves.map((s) => [s.id, s]));

    const { data: pageData } = await supabase
      .from('wiki_pages')
      .select('*')
      .in('space_id', shelves.map((s) => s.id))
      .order('created_at');
    const tagged = (pageData || []).map((p) => {
      const shelf = shelfById.get(p.space_id) || shelves[0];
      return { ...(p as WikiPage), shelfTitle: shelf.title, shelfSlug: shelf.slug };
    });
    setPages(tagged);
    setLoading(false);
  }, [spaceSlug]);

  useEffect(() => {
    void (async () => { await fetchSpace(); })();
  }, [fetchSpace]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  };
  const clearAll = () => { setSelectedTags(new Set()); setQuery(''); };

  const handleCreatePage = async () => {
    if (!user || !space || !newTitle.trim()) return;
    setCreating(true);
    const supabase = createClient();
    const slug = slugify(newTitle);

    const { data: page, error: pageError } = await supabase
      .from('wiki_pages')
      .insert({
        space_id: space.id,
        slug,
        title: newTitle.trim(),
        body_markdown: `# ${newTitle.trim()}\n\n`,
        author_id: user.id,
        is_published: true,
      })
      .select()
      .single();

    if (pageError || !page) {
      setCreating(false);
      toast.error('创建页面失败', {
        description: pageError?.message.includes('duplicate')
          ? '本书架已有同名页面'
          : pageError?.message,
      });
      return;
    }

    await saveWikiPage(
      page as WikiPage,
      {
        title: (page as WikiPage).title,
        body_markdown: (page as WikiPage).body_markdown,
        summary: '创建页面',
      },
      user.id
    );

    setCreating(false);
    setCreateOpen(false);
    setNewTitle('');
    router.push(`/wiki/${space.slug}/${encodeURIComponent(page.slug)}?edit=1`);
  };

  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of pages) counts[p.shelfTitle] = (counts[p.shelfTitle] || 0) + 1;
    return counts;
  }, [pages]);

  const shelfTags = Object.keys(tagCounts);
  const matches = pages.filter((p) => {
    const tagOk = selectedTags.size === 0 || selectedTags.has(p.shelfTitle);
    const qOk = !query.trim() || p.title.toLowerCase().includes(query.trim().toLowerCase());
    return tagOk && qOk;
  });
  const hasFilter = selectedTags.size > 0 || query.trim().length > 0;

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 md:cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !space) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <h2 className="text-xl font-medium mb-4">😔 {error || '书架不存在'}</h2>
        <Button variant="outline" onClick={() => router.push('/wiki')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          返回 Wiki
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 mt-1 shrink-0"
            onClick={() => router.push('/wiki')}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <BookMarked className="h-5 w-5 text-primary shrink-0" />
              <h1 className="text-2xl font-bold truncate">{space.title}</h1>
              {space.is_community && (
                <Badge variant="secondary" className="gap-1">
                  <Users className="h-3 w-3" />
                  社区共笔
                </Badge>
              )}
            </div>
            {space.description && (
              <p className="text-sm text-muted-foreground mt-1">{space.description}</p>
            )}
            {space.document && (
              <Link
                href={`/document/${space.document.id}`}
                className="inline-flex items-center gap-1.5 mt-2 text-sm text-primary hover:underline"
              >
                <BookOpen className="h-4 w-4" />
                关联图书：{space.document.title}
              </Link>
            )}
          </div>
        </div>
        {user && (
          <Button
            onClick={() => setCreateOpen(true)}
            className="bg-primary hover:bg-primary/90 text-primary-foreground shrink-0"
          >
            <Plus className="h-4 w-4 mr-2" />
            新建页面
          </Button>
        )}
      </div>

      {/* Tag filter bar */}
      <div className="space-y-3 rounded-xl border bg-card/40 p-4">
        <div className="flex items-center gap-3">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索页面…"
            className="max-w-xs h-9"
          />
        </div>
        {shelfTags.length > 0 && (
          <div className="flex items-start gap-3">
            <span className="mt-1.5 w-12 shrink-0 text-xs font-medium text-muted-foreground">书架</span>
            <div className="flex flex-wrap gap-2">
              {shelfTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={selectedTags.has(t)}
                  onClick={() => toggleTag(t)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors',
                    selectedTags.has(t)
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground'
                  )}
                >
                  <BookMarked className="h-3.5 w-3.5" />
                  <span>{t}</span>
                  <span className="text-xs tabular-nums opacity-60">{tagCounts[t]}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex items-center gap-2 border-t pt-3 text-sm">
          <Tag className="h-4 w-4 text-muted-foreground" />
          <span role="status" className="text-muted-foreground">
            {hasFilter ? (
              <>找到 <span className="font-medium text-foreground">{matches.length}</span> 个页面</>
            ) : (
              <>共 <span className="font-medium text-foreground">{pages.length}</span> 个页面</>
            )}
          </span>
          {hasFilter && (
            <button
              onClick={clearAll}
              className="ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" /> 清除筛选
            </button>
          )}
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <FileText className="h-12 w-12 text-muted-foreground/30 mb-3" />
          <p className="text-sm text-muted-foreground">
            {pages.length === 0 ? '这个书架还没有页面' : '没有符合当前标签的页面'}
          </p>
          {hasFilter && (
            <button onClick={clearAll} className="mt-3 text-sm text-primary hover:underline">清除筛选</button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {matches.map((page) => (
            <Link
              key={page.id}
              href={`/wiki/${page.shelfSlug}/${encodeURIComponent(page.slug)}`}
              className={cn(
                'group flex items-start gap-3 rounded-xl border border-border/50 bg-card p-4',
                'transition-all duration-300 hover:border-primary/30',
                'hover:shadow-lg hover:shadow-primary/5 hover:-translate-y-0.5'
              )}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <FileText className="h-4.5 w-4.5 text-primary" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-medium text-sm leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                  {page.title}
                </h3>
                <Badge variant="secondary" className="mt-2 text-[10px] px-1.5 py-0">
                  {page.shelfTitle}
                </Badge>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Create page dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>新建页面</DialogTitle>
            <DialogDescription>创建后进入编辑器撰写内容</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <div className="space-y-2">
              <Label htmlFor="page-title">页面标题</Label>
              <Input
                id="page-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="例如：第一章 导读"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreatePage();
                }}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
                取消
              </Button>
              <Button
                onClick={() => void handleCreatePage()}
                disabled={!newTitle.trim() || creating}
                className="bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                {creating ? '创建中...' : '创建'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
