'use client';

import { useState, useEffect, useCallback, Fragment, type ReactNode, type ComponentType } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Plus, BookOpen, Filter, Globe, Lock, TrendingUp, Users, Clock, User, ChevronRight, Calendar, Megaphone, Sprout, Tag, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { DocumentCard } from '@/components/documents/document-card';
import dynamic from 'next/dynamic';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { Annotation, Document, VisibilityType, DocumentStatus } from '@/lib/types';
import { VisibilityMenu } from '@/components/documents/visibility-menu';
import { BatchOfflineButton } from '@/components/offline/batch-offline-button';
import { TAG_GROUPS as DEFAULT_GROUPS, type TagGroup } from '@/lib/tag-taxonomy';
import { useXStatsMap, type XStats } from '@/lib/x-stats';

const UploadDialog = dynamic(() => import('@/components/documents/upload-dialog').then(m => m.UploadDialog));
const PAGE_SIZE = 24;

type LibraryTab = 'public' | 'mine';
type XSortKey = 'x_views' | 'x_likes' | 'x_retweets' | 'x_bookmarks';
type PublicSort = 'annotations' | 'readers' | 'recent' | 'time' | XSortKey;

// Sort by the original X post numbers (only X longform imports have them).
const X_SORTS: Array<{ key: XSortKey; label: string; field: keyof Pick<XStats, 'views' | 'likes' | 'retweets' | 'bookmarks'> }> = [
  { key: 'x_views', label: '阅读', field: 'views' },
  { key: 'x_likes', label: '点赞', field: 'likes' },
  { key: 'x_retweets', label: '转发', field: 'retweets' },
  { key: 'x_bookmarks', label: '收藏', field: 'bookmarks' },
];

const PUBLIC_SORTS: Array<{ key: PublicSort; label: string; icon: typeof TrendingUp; column: string }> = [
  { key: 'annotations', label: '讨论最热', icon: TrendingUp, column: 'annotation_count' },
  { key: 'readers', label: '阅读最多', icon: BookOpen, column: 'view_count' },
  { key: 'time', label: '按时间', icon: Calendar, column: '__time' },
  { key: 'recent', label: '最新加入', icon: Clock, column: 'created_at' },
];

// ============================================================
// Taxonomy tags come from the shared src/lib/tag-taxonomy.ts config so the
// public filter bar and the admin tag manager stay in sync. The library is a
// flat, tag-filtered grid grouped by dimension: 板块 / 人物 / 主题 / 时间 / 来源.
// ============================================================
const TAG_ICON: Record<string, ComponentType<{ className?: string }>> = {
  洞察: TrendingUp, 财经: TrendingUp, 商业: Globe, 传播: Megaphone, 成长: Sprout,
  个人成长: Sprout, 'KOL 合集': Users, AI: Tag,
};

export default function LibraryPage() {
  const { user } = useAuth();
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
            aria-pressed={tab === t.key} onClick={() => setTab(t.key)}
            className={cn(
              'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all',
              tab === t.key
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'public' ? <PublicLibrary /> : user ? <MyLibrary /> :
        <div className="rounded-xl border bg-card p-8 text-center">
          <p className="mb-4">登录后即可上传文献，管理个人书库。</p>
          <Link href="/login?redirect=/library%3Ftab%3Dmine" className="inline-block rounded-full bg-primary px-6 py-2 text-primary-foreground">登录</Link>
        </div>}
    </div>
  );
}

// Derive a sortable timestamp from the title / file_url so users can
// order items chronologically. Handles 8-digit YYYYMMDD (e.g.
// "19620706 Letter RR") and bare 4-digit years ("1965 Letter …").
function timestampOf(doc: Document): { key: number; label: string } | null {
  const hay = `${doc.title} ${doc.file_url || ''}`;
  const ymd = hay.match(/\b(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/);
  if (ymd) {
    const s = ymd[0];
    return { key: Number(s), label: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` };
  }
  const ym = hay.match(/\d{4}/);
  if (ym) {
    const y = Number(ym[0]);
    if (y >= 1900 && y <= 2030) return { key: y * 10000, label: String(y) };
  }
  return null;
}

// Collapsible folder (used by "my library" grouping).
function Folder({
  title,
  icon: Icon,
  count,
  defaultOpen = false,
  action,
  children,
}: {
  title: string;
  icon?: ComponentType<{ className?: string }>;
  count: number;
  defaultOpen?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-border/40 bg-card/30">
      <div className="flex w-full items-center pr-2 transition-colors hover:bg-foreground/5">
        <button
          type="button"
          aria-expanded={open} onClick={() => setOpen((o) => !o)}
          className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left text-sm"
        >
          <ChevronRight
            className={cn(
              'h-4 w-4 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-90'
            )}
          />
          {Icon && <Icon className="h-4 w-4 shrink-0 text-primary" />}
          <span className="truncate font-medium">{title}</span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{count} 篇</span>
        </button>
        {action && (
          <div onClick={(e) => e.stopPropagation()} className="shrink-0">
            {action}
          </div>
        )}
      </div>
      {open && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}

const UNGROUPED = '未分组';
function groupByFolder(docs: Document[]): Array<{ folder: string; docs: Document[] }> {
  const map = new Map<string, Document[]>();
  for (const d of docs) {
    const key = d.folder && d.folder.trim() ? d.folder : UNGROUPED;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(d);
  }
  return Array.from(map.entries())
    .sort((a, b) => {
      if (a[0] === UNGROUPED) return 1;
      if (b[0] === UNGROUPED) return -1;
      return b[1].length - a[1].length;
    })
    .map(([folder, ds]) => ({ folder, docs: ds }));
}

// Collapsible folder header + a responsive 3-column document grid.
function FolderGroup({
  title,
  docs,
  snippets,
  sortDocs,
  defaultOpen = true,
  renderCard,
  batchDownload = false,
}: {
  title: string;
  docs: Document[];
  snippets?: Map<string, Annotation>;
  sortDocs: (list: Document[]) => Document[];
  defaultOpen?: boolean;
  renderCard?: (doc: Document) => ReactNode;
  batchDownload?: boolean;
}) {
  if (docs.length === 0) return null;
  return (
    <Folder
      title={title}
      count={docs.length}
      defaultOpen={defaultOpen}
      action={
        batchDownload ? (
          <BatchOfflineButton ids={docs.map((d) => d.id)} label={title} />
        ) : undefined
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
        {sortDocs(docs).map((doc) =>
          renderCard ? (
            <Fragment key={doc.id}>{renderCard(doc)}</Fragment>
          ) : (
            <DocumentCard
              key={doc.id}
              document={doc}
              recentAnnotation={snippets?.get(doc.id)}
              timestamp={timestampOf(doc)?.label}
            />
          )
        )}
      </div>
    </Folder>
  );
}

// A single selectable tag chip with a live count.
function TagChip({
  label,
  count,
  active,
  onClick,
  icon: Icon,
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

// Review-status badge shown on the owner's own public documents.
const STATUS_BADGE: Record<DocumentStatus, { label: string; cls: string }> = {
  pending_review: { label: '审核中', cls: 'bg-amber-500/15 text-amber-600 border-amber-500/30' },
  published: { label: '已通过', cls: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30' },
  rejected: { label: '已拒绝', cls: 'bg-rose-500/15 text-rose-600 border-rose-500/30' },
};
function StatusBadge({ status }: { status: DocumentStatus }) {
  const s = STATUS_BADGE[status] ?? STATUS_BADGE.published;
  return (
    <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-medium', s.cls)}>
      {s.label}
    </span>
  );
}

// ============================================================
// Public library — flat, tag-filtered bookshelf of all public docs
// ============================================================
function PublicLibrary() {
  const [filter, setFilter] = useState('');
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [complete, setComplete] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<PublicSort>('recent');
  const [tagQuery, setTagQuery] = useState('');
  const [groups, setGroups] = useState<TagGroup[]>(DEFAULT_GROUPS);

  // Load the dynamic tag→dimension grouping (falls back to DEFAULT_GROUPS on error).
  useEffect(() => {
    fetch('/api/taxonomy')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.groups?.length) setGroups(json.groups as TagGroup[]);
      })
      .catch(() => { /* keep built-in defaults */ });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function fetchPublicDocs() {
      const supabase = createClient();
      const catalog = new Map<string, Document>();
      let offset = 0;
      // Show a small first page. Load the remaining metadata in larger batches
      // for global tags, X sorting and offline selection without mounting cards.
      while (!signal.aborted) {
        const size = offset === 0 ? PAGE_SIZE : 750;
        const { data, error } = await supabase.from('documents')
          .select('id,title,author,description,format,annotation_count,reader_count,view_count,tags,file_url,created_at')
          .eq('visibility', 'public').eq('status', 'published')
          .order('created_at', { ascending: false }).order('id')
          .range(offset, offset + size - 1)
          .abortSignal(signal);
        if (signal.aborted) return;
        if (error) {
          setFailed(true);
          setLoading(false);
          return;
        }
        for (const doc of data as Document[]) catalog.set(doc.id, doc);
        const finished = data.length < size;
        if (!offset || finished) {
          setDocuments([...catalog.values()]);
          setLoading(false);
        }
        if (finished) {
          setComplete(true);
          return;
        }
        offset += data.length;
      }
    }
    void fetchPublicDocs();
    return () => controller.abort();
  }, []);

  const xSort = X_SORTS.find((s) => s.key === sort);
  const xStats = useXStatsMap(!!xSort);

  // Sort within the grid by the chosen metric.
  const sortDocs = (list: Document[]): Document[] => {
    if (sort === 'recent') return list;
    if (xSort) {
      // Docs with X stats first (highest first); the rest keep newest-first order.
      return [...list].sort((a, b) => {
        const av = xStats.get(a.id)?.[xSort.field] ?? -1;
        const bv = xStats.get(b.id)?.[xSort.field] ?? -1;
        if (bv !== av) return bv - av;
        return String(b.created_at).localeCompare(String(a.created_at));
      });
    }
    const col = PUBLIC_SORTS.find((s) => s.key === sort)?.column ?? 'created_at';
    return [...list].sort((a, b) => {
      if (col === '__time') {
        const at = timestampOf(a)?.key ?? -1;
        const bt = timestampOf(b)?.key ?? -1;
        if (bt !== at) return bt - at;
        return String(b.created_at).localeCompare(String(a.created_at));
      }
      const av = (a as unknown as Record<string, unknown>)[col];
      const bv = (b as unknown as Record<string, unknown>)[col];
      if (col === 'created_at') {
        const as = String(av ?? '');
        const bs = String(bv ?? '');
        return bs < as ? -1 : bs > as ? 1 : 0;
      }
      return (Number(bv) || 0) - (Number(av) || 0);
    });
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  };

  // Live tag counts from the loaded public docs (only show tags in use).
  const tagCounts: Record<string, number> = Object.create(null);
  for (const d of documents) {
    for (const t of (d.tags || [])) tagCounts[t] = (tagCounts[t] || 0) + 1;
  }
  // Only show tags actually in use, per dimension (dynamic grouping).
  const activeGroups = groups.map((g) => ({
    ...g,
    activeTags: g.tags.filter((t) => tagCounts[t] > 0),
  })).filter((g) => g.activeTags.length > 0);
  // Selected tags resolved per group.
  const selectedByGroup = activeGroups.map((g) =>
    g.activeTags.filter((t) => selectedTags.has(t))
  );

  // Tags outside every dimension group (authors, niche topics…) are reachable
  // through the tag search box; each selected one must match (AND).
  const groupedTags = new Set(activeGroups.flatMap((g) => g.activeTags));
  const extraSelected = [...selectedTags].filter((t) => !groupedTags.has(t));
  const tagTerm = tagQuery.trim().toLowerCase();
  const tagHits = tagTerm
    ? Object.keys(tagCounts)
        .filter((t) => t.toLowerCase().includes(tagTerm))
        .sort((a, b) => tagCounts[b] - tagCounts[a])
        .slice(0, 40)
    : [];

  const term = filter.trim().toLowerCase();
  // Across groups = AND, within a group = OR. Text search combines with AND.
  const matches = documents.filter((d) => {
    const tags = d.tags || [];
    const groupsOk = selectedByGroup.every(
      (sel) => sel.length === 0 || sel.some((t) => tags.includes(t))
    ) && extraSelected.every((t) => tags.includes(t));
    const textOk = !term || [d.title, d.author].some((v) => v?.toLowerCase().includes(term));
    return groupsOk && textOk;
  });
  const hasFilter = selectedTags.size > 0 || term.length > 0;
  const clearAll = () => { setSelectedTags(new Set()); setFilter(''); setTagQuery(''); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">公共书库</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {failed ? '书目加载中断' : !complete ? '正在整理书目…' : `共 ${documents.length} 篇文献`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {PUBLIC_SORTS.map((s) => (
            <Button
              key={s.key}
              variant="ghost"
              size="sm"
              aria-pressed={sort === s.key} onClick={() => setSort(s.key)}
              className={cn(
                sort === s.key && 'bg-primary/20 text-primary hover:bg-primary/30'
              )}
            >
              <s.icon className="h-4 w-4 mr-1.5" />
              {s.label}
            </Button>
          ))}
          <div role="group" aria-label="按 X 原帖数据排序" className="ml-1 flex items-center gap-0.5 rounded-lg border px-1">
            <span className="px-1 text-sm font-medium text-muted-foreground" aria-hidden>𝕏</span>
            {X_SORTS.map((s) => (
              <Button
                key={s.key}
                variant="ghost"
                size="sm"
                aria-pressed={sort === s.key} onClick={() => setSort(s.key)}
                title={`按 X 原帖${s.label}排序`}
                className={cn('px-2', sort === s.key && 'bg-primary/20 text-primary hover:bg-primary/30')}
              >
                {s.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Input type="search" aria-label="筛选公共书库" className="h-11 max-w-lg flex-1 bg-card" placeholder="按文献标题或作者筛选" value={filter} onChange={event => setFilter(event.target.value)} />
        <Input type="search" aria-label="搜索标签" className="h-11 w-56 bg-card" placeholder="搜索标签，如 Claude、育儿" value={tagQuery} onChange={event => setTagQuery(event.target.value)} />
      </div>

      {failed && <p role="alert">书库未能完整加载。<button onClick={() => location.reload()} className="underline">重试</button></p>}
      {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        ) : failed && !documents.length ? null : documents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Globe className="h-16 w-16 text-muted-foreground/30 mb-4" />
            <h3 className="text-lg font-medium mb-2">公共书库还没有书</h3>
            <p className="text-sm text-muted-foreground max-w-sm">
              在「我的书库」上传文档并设为公开，就会出现在这里，供社区一起阅读和讨论
            </p>
          </div>
        ) : (
          <>
            {/* Tag filter bar — grouped by dimension */}
            <div className="space-y-3 rounded-xl border bg-card/40 p-4">
              {activeGroups.map((g) => {
                const GroupIcon =
                  g.key === 'person' ? User :
                  g.key === 'topic' ? Tag :
                  g.key === 'time' ? Calendar :
                  g.key === 'source' ? BookOpen : TrendingUp;
                return (
                  <div key={g.key} className="flex items-start gap-3">
                    <span className="mt-1.5 w-12 shrink-0 text-xs font-medium text-muted-foreground">{g.label}</span>
                    <div className="flex flex-wrap gap-2">
                      {g.activeTags.map((t) => (
                        <TagChip
                          key={t} label={t} count={tagCounts[t]}
                          active={selectedTags.has(t)} onClick={() => toggleTag(t)}
                          icon={TAG_ICON[t] || GroupIcon}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
              {(tagTerm || extraSelected.length > 0) && (
                <div className="flex items-start gap-3 border-t pt-3">
                  <span className="mt-1.5 w-12 shrink-0 text-xs font-medium text-muted-foreground">标签</span>
                  <div className="flex flex-wrap gap-2">
                    {[...new Set([...extraSelected, ...tagHits])].map((t) => (
                      <TagChip
                        key={t} label={t} count={tagCounts[t] ?? 0}
                        active={selectedTags.has(t)} onClick={() => toggleTag(t)}
                        icon={TAG_ICON[t] || Tag}
                      />
                    ))}
                    {tagTerm && tagHits.length === 0 && (
                      <span className="mt-1 text-xs text-muted-foreground">没有匹配「{tagQuery.trim()}」的标签</span>
                    )}
                  </div>
                </div>
              )}
              {hasFilter && (
                <div className="flex items-center gap-2 border-t pt-3 text-sm">
                  <Tag className="h-4 w-4 text-muted-foreground" />
                  <span role="status" className="text-muted-foreground">
                    {complete ? '找到' : '当前匹配'} <span className="font-medium text-foreground">{matches.length}</span> 篇文献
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

            {complete && matches.length > 0 && (
              <div className="flex justify-end">
                <BatchOfflineButton
                  ids={matches.map((d) => d.id)}
                  label={`当前结果（${matches.length} 篇）`}
                />
              </div>
            )}

            {!complete && !matches.length ? null : matches.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <Tag className="h-12 w-12 text-muted-foreground/30 mb-3" />
                <p className="text-sm text-muted-foreground">没有符合当前标签的文献</p>
                <button onClick={clearAll} className="mt-3 text-sm text-primary hover:underline">清除筛选</button>
              </div>
            ) : (
              <CatalogGrid key={JSON.stringify([sort,term,...selectedTags])} docs={sortDocs(matches)} />
            )}
          </>
        )}
    </div>
  );
}

function CatalogGrid({ docs }: { docs: Document[] }) {
  const [page, setPage] = useState(0);
  const [snippets, setSnippets] = useState(new Map<string, Annotation>());
  const current = docs.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  // IDs stay stable when an unrelated filter control or tag count updates.
  const ids = current.filter(d => d.annotation_count > 0).map(d => d.id).join(',');
  useEffect(() => {
    if (!ids) return;
    const controller = new AbortController();
    void createClient().from('annotations')
      .select('document_id,comment,highlighted_text,profile:profiles(username)')
      .eq('visibility','public')
      .in('document_id',ids.split(','))
      .order('created_at',{ascending:false})
      .limit(200)
      .abortSignal(controller.signal)
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const latest = new Map<string, Annotation>();
        for (const ann of (data ?? []) as unknown as Annotation[]) {
          if (!latest.has(ann.document_id)) latest.set(ann.document_id,ann);
        }
        setSnippets(latest);
      });
    return () => controller.abort();
  }, [ids]);

  const pages = Math.ceil(docs.length / PAGE_SIZE);
  const go = (next: number) => {
    setPage(next);
    const results = document.getElementById('catalog-results');
    results?.focus({ preventScroll: true });
    results?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  return (
    <section id="catalog-results" tabIndex={-1} aria-label="文献列表" className="scroll-mt-24">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {current.map(doc => (
          <DocumentCard key={doc.id} document={doc}
            recentAnnotation={snippets.get(doc.id)} timestamp={timestampOf(doc)?.label} />
        ))}
      </div>
      {pages > 1 && <nav aria-label="书库分页" className="flex items-center justify-center gap-4 py-6">
        <Button variant="outline" disabled={!page} onClick={() => go(page - 1)}>上一页</Button>
        <label className="flex items-center gap-1 text-sm">
          <select aria-label="跳转页码" className="rounded border bg-card px-2 py-1" value={page}
            onChange={event => go(Number(event.target.value))}>
            {Array.from({length:pages}, (_,i) => <option key={i} value={i}>{i+1}</option>)}
          </select> / {pages}
        </label>
        <Button variant="outline" disabled={page+1 >= pages} onClick={() => go(page + 1)}>下一页</Button>
      </nav>}
    </section>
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

  const handleVisibilityChange = (id: string, v: VisibilityType) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === id ? { ...d, visibility: v, status: v === 'public' ? 'pending_review' : d.status } : d))
    );
  };

  useEffect(() => {
    void (async () => { await fetchDocuments(); })();
  }, [fetchDocuments]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">我的书库</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {documents.length} 本文档 · 仅你可管理，公开的书会同步出现在公共书库
          </p>
        </div>
        <Button
          onClick={() => setUploadOpen(true)}
          className="bg-primary hover:bg-primary/90 text-primary-foreground"
        >
          <Plus className="h-4 w-4 mr-2" />
          上传文档
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Filter className="h-4 w-4 text-muted-foreground" />
        {['all', 'epub', 'markdown', 'txt', 'pdf'].map((f) => (
          <Button
            key={f}
            variant={filter === f ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setFilter(f)}
            className={cn(filter === f ? 'bg-primary/20 text-primary hover:bg-primary/30' : '')}
          >
            {f === 'all' ? '全部' : f.toUpperCase()}
          </Button>
        ))}
      </div>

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
            className="bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            <Plus className="h-4 w-4 mr-2" />
            上传文档
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {groupByFolder(documents).map((g) => (
            <FolderGroup
              key={g.folder}
              title={g.folder}
              docs={g.docs}
              sortDocs={(list) => list}
              batchDownload
              renderCard={(doc) => (
                <DocumentCard
                  document={doc}
                  actions={
                    doc.visibility === 'public' ? (
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={doc.status} />
                        <VisibilityMenu
                          document={doc}
                          onChanged={(v) => handleVisibilityChange(doc.id, v)}
                        />
                      </div>
                    ) : (
                      <VisibilityMenu
                        document={doc}
                        onChanged={(v) => handleVisibilityChange(doc.id, v)}
                      />
                    )
                  }
                />
              )}
            />
          ))}
        </div>
      )}

      {uploadOpen && <UploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploadComplete={fetchDocuments}
      />}
    </div>
  );
}
