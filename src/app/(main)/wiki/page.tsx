'use client';

import { useState, useEffect, useCallback, type ComponentType } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { slugify } from '@/lib/wiki';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
  Plus, BookMarked, Users, BookOpen, Tag, X,
  Building2, Lightbulb, User as UserIcon,
} from 'lucide-react';
import type { Document, WikiSpace } from '@/lib/types';

// Wiki shelves are now a flat, tag-filtered grid instead of a BookStack-style
// folder tree. Tags are derived from a shelf's own position in the hierarchy
// (no DB column needed): a category tag (company/concept/people) + the shelf
// title itself. This mirrors the public library's tag UI.
const CATEGORY_ZH: Record<string, string> = {
  companies: '公司',
  concepts: '概念',
  people: '人物',
};
const CATEGORY_TAGS = new Set(Object.values(CATEGORY_ZH));
const CATEGORY_ICON: Record<string, ComponentType<{ className?: string }>> = {
  公司: Building2,
  概念: Lightbulb,
  人物: UserIcon,
};

/** Category + shelf-title tags for a shelf, derived from its parent space. */
function spaceTags(space: WikiSpace, spaces: WikiSpace[]): string[] {
  const parent = spaces.find((s) => s.id === space.parent_space_id);
  const categorySlug = parent ? parent.slug : space.slug;
  return [CATEGORY_ZH[categorySlug] ?? categorySlug, space.title];
}

function TagChip({
  label, count, active, onClick, icon: Icon,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  icon?: ComponentType<{ className?: string }>;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors',
        active
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground'
      )}
    >
      {Icon && <Icon className="h-3.5 w-3.5" />}
      <span>{label}</span>
      <span className={cn('text-xs tabular-nums', active ? 'opacity-80' : 'opacity-60')}>{count}</span>
    </button>
  );
}

export default function WikiIndexPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [spaces, setSpaces] = useState<WikiSpace[]>([]);
  const [pageCount, setPageCount] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');

  const fetchSpaces = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('wiki_spaces')
      .select('*, document:documents(id, title)')
      .order('created_at', { ascending: true })
      .limit(100);
    setSpaces((data || []) as WikiSpace[]);

    const { data: pages } = await supabase.from('wiki_pages').select('space_id');
    const counts: Record<string, number> = {};
    for (const p of pages || []) counts[p.space_id] = (counts[p.space_id] || 0) + 1;
    setPageCount(counts);
    setLoading(false);
  }, []);

  useEffect(() => {
    void (async () => { await fetchSpaces(); })();
  }, [fetchSpaces]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  };
  const clearAll = () => { setSelectedTags(new Set()); setQuery(''); };

  // Aggregate tag counts from shelf -> page counts.
  const tagCounts: Record<string, number> = {};
  for (const s of spaces) {
    const n = pageCount[s.id] || 0;
    for (const t of spaceTags(s, spaces)) tagCounts[t] = (tagCounts[t] || 0) + n;
  }
  const activeCategories = Array.from(CATEGORY_TAGS).filter((t) => tagCounts[t] > 0);
  const activeShelves = spaces.map((s) => s.title).filter((t) => tagCounts[t] > 0);

  // Filter: cross-group AND, within-group OR; plus shelf-title search.
  const selCats = Array.from(selectedTags).filter((t) => CATEGORY_TAGS.has(t));
  const selShelves = Array.from(selectedTags).filter((t) => !CATEGORY_TAGS.has(t));
  const matches = spaces.filter((s) => {
    const tags = spaceTags(s, spaces);
    const catOk = selCats.length === 0 || selCats.some((t) => tags.includes(t));
    const shelfOk = selShelves.length === 0 || selShelves.some((t) => tags.includes(t));
    const qOk = !query.trim() || s.title.toLowerCase().includes(query.trim().toLowerCase());
    return catOk && shelfOk && qOk;
  });
  const hasFilter = selectedTags.size > 0 || query.trim().length > 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">共笔 Wiki</h1>
          <p className="text-sm text-muted-foreground mt-1">
            公共书库的协作知识库 · 按标签浏览书架与页面 · 人人可编辑，历史可回滚
          </p>
        </div>
        {user && (
          <Button
            onClick={() => setCreateOpen(true)}
            className="bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            <Plus className="h-4 w-4 mr-2" />
            新建书架
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : spaces.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <BookMarked className="h-16 w-16 text-muted-foreground/30 mb-4" />
          <h3 className="text-lg font-medium mb-2">还没有 Wiki 书架</h3>
          <p className="text-sm text-muted-foreground mb-6 max-w-sm">
            创建第一个书架，为公共书库的书建立共笔知识页
          </p>
          {user && (
            <Button
              onClick={() => setCreateOpen(true)}
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              <Plus className="h-4 w-4 mr-2" />
              新建书架
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* Tag filter bar */}
          <div className="space-y-3 rounded-xl border bg-card/40 p-4">
            <div className="flex items-center gap-3">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索书架…"
                className="max-w-xs h-9"
              />
            </div>
            <div className="flex items-start gap-3">
              <span className="mt-1.5 w-12 shrink-0 text-xs font-medium text-muted-foreground">分类</span>
              <div className="flex flex-wrap gap-2">
                {activeCategories.map((t) => (
                  <TagChip
                    key={t} label={t} count={tagCounts[t]}
                    active={selectedTags.has(t)} onClick={() => toggleTag(t)}
                    icon={CATEGORY_ICON[t]}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="mt-1.5 w-12 shrink-0 text-xs font-medium text-muted-foreground">书架</span>
              <div className="flex flex-wrap gap-2">
                {activeShelves.map((t) => (
                  <TagChip
                    key={t} label={t} count={tagCounts[t]}
                    active={selectedTags.has(t)} onClick={() => toggleTag(t)}
                    icon={BookMarked}
                  />
                ))}
              </div>
            </div>
            {hasFilter && (
              <div className="flex items-center gap-2 border-t pt-3 text-sm">
                <Tag className="h-4 w-4 text-muted-foreground" />
                <span role="status" className="text-muted-foreground">
                  找到 <span className="font-medium text-foreground">{matches.length}</span> 个书架
                </span>
                <button
                  onClick={clearAll}
                  className="ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" /> 清除筛选
                </button>
              </div>
            )}
          </div>

          {matches.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Tag className="h-12 w-12 text-muted-foreground/30 mb-3" />
              <p className="text-sm text-muted-foreground">没有符合当前标签的书架</p>
              <button onClick={clearAll} className="mt-3 text-sm text-primary hover:underline">清除筛选</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {matches.map((space) => (
                <SpaceCard
                  key={space.id}
                  space={space}
                  spaces={spaces}
                  pageCount={pageCount[space.id] || 0}
                  onNavigate={(slug) => router.push(`/wiki/${slug}`)}
                />
              ))}
            </div>
          )}
        </>
      )}

      <CreateSpaceDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={fetchSpaces}
      />
    </div>
  );
}

function SpaceCard({
  space,
  spaces,
  pageCount,
  onNavigate,
}: {
  space: WikiSpace;
  spaces: WikiSpace[];
  pageCount: number;
  onNavigate: (slug: string) => void;
}) {
  const category = spaceTags(space, spaces)[0];
  const Icon = CATEGORY_ICON[category] || BookMarked;
  return (
    <div
      role="link" tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter') onNavigate(space.slug); }}
      onClick={() => onNavigate(space.slug)}
      className={cn(
        'group cursor-pointer rounded-xl border border-border/50 bg-card p-4',
        'transition-all duration-300 hover:border-primary/30',
        'hover:shadow-lg hover:shadow-primary/5 hover:-translate-y-0.5'
      )}
    >
      <div className="flex items-start gap-3 mb-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Icon className="h-6 w-6 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-base leading-snug line-clamp-2 group-hover:text-primary transition-colors">
            {space.title}
          </h3>
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
            <BookOpen className="h-3 w-3 shrink-0" />
            {pageCount} 个页面
          </p>
        </div>
      </div>
      {space.description && !space.description.includes('bookhub-import') && (
        <p className="text-sm leading-6 text-muted-foreground line-clamp-2 mb-3">
          {space.description}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{category}</Badge>
        {space.is_community && (
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1">
            <Users className="h-2.5 w-2.5" />
            社区共笔
          </Badge>
        )}
      </div>
    </div>
  );
}

function CreateSpaceDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [publicDocs, setPublicDocs] = useState<Document[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const supabase = createClient();
    supabase
      .from('documents')
      .select('id, title')
      .eq('visibility', 'public')
      .order('annotation_count', { ascending: false })
      .limit(50)
      .then(({ data }) => setPublicDocs((data || []) as Document[]));
  }, [open]);

  const handleCreate = async () => {
    if (!user || !title.trim()) return;
    setSaving(true);
    const supabase = createClient();
    const slug = slugify(title);

    const { data: space, error } = await supabase
      .from('wiki_spaces')
      .insert({
        slug,
        title: title.trim(),
        description,
        owner_id: user.id,
        document_id: documentId || null,
        is_community: true,
        visibility: 'public',
      })
      .select()
      .single();

    setSaving(false);
    if (error || !space) {
      toast.error('创建失败', {
        description: error?.message.includes('duplicate')
          ? '已存在同名书架，换个标题试试'
          : error?.message,
      });
      return;
    }
    toast.success('书架已创建');
    setTitle('');
    setDescription('');
    setDocumentId('');
    onOpenChange(false);
    onCreated();
    router.push(`/wiki/${space.slug}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>新建 Wiki 书架</DialogTitle>
          <DialogDescription>
            书架是一组页面的空间，社区成员都能协作编辑
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label htmlFor="wiki-title">标题</Label>
            <Input
              id="wiki-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：《置身事内》共读笔记"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wiki-desc">描述（可选）</Label>
            <Textarea
              id="wiki-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="这个书架收录什么内容..."
              rows={2}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wiki-doc">绑定公共书（可选）</Label>
            <select
              id="wiki-doc"
              value={documentId}
              onChange={(e) => setDocumentId(e.target.value)}
              className={cn(
                'w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm',
                'focus:outline-none focus:ring-1 focus:ring-ring'
              )}
            >
              <option value="">不绑定</option>
              {publicDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              取消
            </Button>
            <Button
              onClick={handleCreate}
              disabled={!title.trim() || saving}
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              {saving ? '创建中...' : '创建'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
