'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { slugify, saveWikiPage } from '@/lib/wiki';
import { PageTree } from '@/components/wiki/page-tree';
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
import { ArrowLeft, Plus, BookOpen, BookMarked, Users } from 'lucide-react';
import type { WikiPage, WikiSpace } from '@/lib/types';

export default function WikiSpacePage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const spaceSlug = decodeURIComponent(params.space as string);

  const [space, setSpace] = useState<WikiSpace | null>(null);
  const [pages, setPages] = useState<WikiPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);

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

    const { data: pageData } = await supabase
      .from('wiki_pages')
      .select('*')
      .eq('space_id', spaceData.id)
      .order('created_at');
    setPages((pageData || []) as WikiPage[]);
    setLoading(false);
  }, [spaceSlug]);

  useEffect(() => {
    void (async () => { await fetchSpace(); })();
  }, [fetchSpace]);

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

    // Record the initial revision so history starts at creation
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

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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

      {/* Page tree */}
      <div className="rounded-xl border border-border/50 bg-card p-4 max-w-2xl">
        <h2 className="text-sm font-medium mb-3 text-muted-foreground">
          页面（{pages.length}）
        </h2>
        <PageTree pages={pages} spaceSlug={space.slug} />
      </div>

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
