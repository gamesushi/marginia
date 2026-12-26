'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { saveWikiPage } from '@/lib/wiki';
import { useAnnotationView, useOpenAnnotation } from '@/hooks/use-annotation-link';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { rehypeWikiAnnotations, selectedWikiOffset } from '@/lib/wiki-anchors';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useWikiAnnotations } from '@/hooks/use-wiki-annotations';
import { PageTree } from '@/components/wiki/page-tree';
import { AnnotationCard } from '@/components/annotations/annotation-card';
import { AnnotationForm } from '@/components/annotations/annotation-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { filterLangMarkdown, hasLangBlocks } from '@/lib/lang-blocks';
import {
  ArrowLeft,
  Pencil,
  History,
  MessageSquare,
  MessageCircle,
  RotateCcw,
  X,
  Loader2,
  Languages,
} from 'lucide-react';
import type {
  Annotation,
  AnnotationVisibility,
  WikiPage,
  WikiRevision,
  WikiSpace,
  LangMode,
} from '@/lib/types';

type Mode = 'read' | 'edit' | 'history';

export default function WikiPageView() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const spaceSlug = decodeURIComponent(params.space as string);
  const pageSlug = decodeURIComponent(params.slug as string);

  const [space, setSpace] = useState<WikiSpace | null>(null);
  const [page, setPage] = useState<WikiPage | null>(null);
  const [siblingPages, setSiblingPages] = useState<WikiPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('read');
  const [showDiscussion, setShowDiscussion] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const discussion = useWikiAnnotations(page?.id);
  const { linkedId, annotations } = discussion;
  const recordView = useAnnotationView(linkedId);
  const isMobile = useIsMobile();

  const openDiscussion = (ann: Annotation) => {
    setActiveId(ann.id);
    setShowDiscussion(true);
  };
  useOpenAnnotation(linkedId, annotations, loading || discussion.loading, openDiscussion);
  const closeDiscussion = () => setShowDiscussion(false);

  // Active language for `:::lang chs` / `:::lang eng` / `:::lang jpn` bilingual
  // wiki pages. Persisted so the choice sticks across pages. Defaults to 双语
  // (both) so no content is hidden and the raw `:::lang` markers never reach the
  // reader.
  const [langMode, setLangMode] = useState<LangMode>(() => {
    if (typeof window === 'undefined') return 'both';
    const saved = window.localStorage.getItem('marginia.wiki.lang');
    return saved === 'chs' || saved === 'eng' || saved === 'jpn' ? saved : 'both';
  });
  const showAllLanguages = useCallback(() => setLangMode('both'), []);
  useEffect(() => {
    window.localStorage.setItem('marginia.wiki.lang', langMode);
  }, [langMode]);

  const fetchPage = useCallback(async () => {
    const supabase = createClient();
    const { data: spaceData, error: spaceError } = await supabase
      .from('wiki_spaces')
      .select('*')
      .eq('slug', spaceSlug)
      .single();

    if (spaceError || !spaceData) {
      setError('书架不存在或无权访问');
      setLoading(false);
      return;
    }
    setSpace(spaceData as WikiSpace);

    const { data: pageData, error: pageError } = await supabase
      .from('wiki_pages')
      .select('*, author:profiles(*)')
      .eq('space_id', spaceData.id)
      .eq('slug', pageSlug)
      .single();

    if (pageError || !pageData) {
      setError('页面不存在');
      setLoading(false);
      return;
    }
    setPage(pageData as WikiPage);

    const { data: siblings } = await supabase
      .from('wiki_pages')
      .select('*')
      .eq('space_id', spaceData.id)
      .order('created_at');
    setSiblingPages((siblings || []) as WikiPage[]);
    setLoading(false);
  }, [spaceSlug, pageSlug]);

  useEffect(() => {
    void (async () => { await fetchPage(); })();
  }, [fetchPage]);

  // /wiki/x/y?edit=1 opens the editor directly (e.g. right after creating).
  // State update runs in a timer callback per react-hooks/set-state-in-effect.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (new URLSearchParams(window.location.search).get('edit') === '1') {
        setMode('edit');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-4 w-full" />
        ))}
      </div>
    );
  }

  if (error || !space || !page) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <h2 className="text-xl font-medium mb-4">😔 {error || '页面不存在'}</h2>
        <Button variant="outline" onClick={() => router.push(`/wiki/${spaceSlug}`)}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          返回书架
        </Button>
      </div>
    );
  }

  return (
    <div className="flex gap-6 min-w-0">
      {/* Left: page tree */}
      <aside className={cn("hidden w-56 shrink-0", showDiscussion ? "xl:block" : "lg:block")}>
        <div className="sticky top-24">
          <Link
            href={`/wiki/${space.slug}`}
            className="flex items-center gap-2 text-sm font-medium mb-3 hover:text-primary transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="truncate">{space.title}</span>
          </Link>
          <PageTree pages={siblingPages} spaceSlug={space.slug} activePageId={page.id} />
        </div>
      </aside>

      {/* Center: content */}
      <div className="flex-1 min-w-0">
        {/* Page toolbar */}
        <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-bold break-words">{page.title}</h1>
            <p className="text-xs text-muted-foreground mt-1">
              {page.author?.display_name || page.author?.username || '匿名'} 创建 ·
              更新于{' '}
              {formatDistanceToNow(new Date(page.updated_at), {
                addSuffix: true,
                locale: zhCN,
              })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {user && mode !== 'edit' && (
              <Button variant="ghost" size="sm" onClick={() => setMode('edit')}>
                <Pencil className="h-4 w-4 mr-1.5" />
                编辑
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className={cn(mode === 'history' && 'bg-primary/20 text-primary')}
              onClick={() => setMode(mode === 'history' ? 'read' : 'history')}
            >
              <History className="h-4 w-4 mr-1.5" />
              历史
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={showDiscussion}
              className={cn(showDiscussion && 'bg-primary/20 text-primary')}
              onClick={() => setShowDiscussion((v) => !v)}
            >
              <MessageSquare className="h-4 w-4 mr-1.5" />
              讨论
            </Button>
            {mode === 'read' && page && hasLangBlocks(page.body_markdown) && (
              <div
                className="flex items-center rounded-md border border-border/40 overflow-hidden text-xs ml-1"
                title="语言切换"
              >
                <Languages className="h-3 w-3 ml-1.5 mr-0.5 text-muted-foreground" />
                {(
                  [
                    { key: 'chs', label: '中' },
                    { key: 'eng', label: 'EN' },
                    { key: 'jpn', label: '日' },
                    { key: 'both', label: '双语' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setLangMode(opt.key)}
                    className={cn(
                      'px-2 py-1 transition-colors',
                      langMode === opt.key
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-muted'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {mode === 'edit' ? (
          <PageEditor
            page={page}
            onSaved={() => {
              setMode('read');
              void fetchPage();
            }}
            onCancel={() => setMode('read')}
          />
        ) : mode === 'history' ? (
          <RevisionHistory
            page={page}
            langMode={langMode}
            canRollback={!!user}
            onRollback={() => {
              setMode('read');
              void fetchPage();
            }}
          />
        ) : (
          <PageContent
            page={page}
            privateOnly={space.visibility !== 'public' || !page.is_published}
            discussionOpen={showDiscussion}
            langMode={langMode}
            discussion={discussion}
            activeId={activeId}
            onActivate={openDiscussion}
            onLocated={recordView}
            onShowAll={showAllLanguages}
          />
        )}
      </div>

      {/* Right: discussion */}
      {showDiscussion && (isMobile ? (
        <Sheet open onOpenChange={open => setShowDiscussion(open)}>
          <SheetContent
            side="bottom"
            overlayClassName="supports-backdrop-filter:backdrop-blur-none"
            className="max-h-[58dvh] gap-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
          >
            <SheetTitle className="px-4 py-3 border-b">讨论（{annotations.length}）</SheetTitle>
            <DiscussionList discussion={discussion} activeId={activeId} onActivate={openDiscussion} />
          </SheetContent>
        </Sheet>
      ) : (
        <aside className="sticky top-24 self-start flex max-h-[calc(100dvh-7rem)] w-80 shrink-0 flex-col rounded-xl border bg-card">
          <div className="flex items-center justify-between border-b p-3">
            <span className="text-sm font-medium">讨论（{annotations.length}）</span>
            <Button variant="ghost" size="icon" aria-label="关闭讨论" className="h-7 w-7" onClick={closeDiscussion}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <DiscussionList discussion={discussion} activeId={activeId} onActivate={openDiscussion} />
        </aside>
      ))}
    </div>
  );
}

// ============================================================
// Read mode — markdown + text selection → discussion
// ============================================================
function PageContent({
  page,
  privateOnly,
  discussionOpen,
  langMode,
  discussion,
  activeId,
  onActivate,
  onLocated,
  onShowAll,
}: {
  page: WikiPage;
  discussion: ReturnType<typeof useWikiAnnotations>;
  activeId: string | null;
  onActivate: (annotation: Annotation) => void;
  onLocated: (id: string) => void;
  onShowAll: () => void;
  privateOnly: boolean;
  discussionOpen: boolean;
  langMode: LangMode;
}) {
  const articleRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<{ text: string; rect: DOMRect; start: number | null } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [color, setColor] = useState('#FBBF24');
  const { createAnnotation, annotations, currentUserId, canCreateAnnotations } = discussion;
  const [submitting, setSubmitting] = useState(false);
  const locatedId = annotations.find(a => a.id === activeId)?.id;

  useEffect(() => {
    if (!locatedId || !discussionOpen) return;
    const frame = requestAnimationFrame(() => {
      const mark = articleRef.current?.querySelector('[data-active-quote]');
      if (mark) {
        mark.scrollIntoView({ block: 'start' });
        onLocated(locatedId);
      } else if (langMode !== 'both' && hasLangBlocks(page.body_markdown)) {
        toast.info('当前语言下未找到原句', {
          action: { label: '显示双语', onClick: onShowAll },
        });
      } else {
        toast.info('原句已变化或有多处匹配，请核对摘录');
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [locatedId, discussionOpen, langMode, page.body_markdown, onLocated, onShowAll]);

  useEffect(() => {
    if (showForm) return;
    let timer: ReturnType<typeof setTimeout>;
    const readSelection = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const sel = window.getSelection();
        const root = articleRef.current;
        if (!sel || !root || sel.isCollapsed || !sel.rangeCount) return setSelection(null);
        const range = sel.getRangeAt(0);
        const text = range.toString().trim();
        if (!text || !root.contains(range.commonAncestorContainer)) return setSelection(null);
        const start = selectedWikiOffset(root, range, page.body_markdown, text);
        setSelection({ text, start, rect: range.getBoundingClientRect() });
      }, 120);
    };
    document.addEventListener('selectionchange', readSelection);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', readSelection);
    };
  }, [showForm, page.body_markdown]);

  const handleSubmit = async (comment: string, visibility: AnnotationVisibility) => {
    if (!selection || selection.start === null || submitting) return;
    if (!canCreateAnnotations) {
      toast.error('当前为只读模式，仅版主可发布批注');
      return;
    }
    setSubmitting(true);
    const start = selection.start;
    const end = start + selection.text.length;
    const created = await createAnnotation({
      start_offset: start,
      end_offset: end,
      highlighted_text: selection.text,
      comment,
      visibility,
      color,
    }).catch(() => null).finally(() => setSubmitting(false));
    if (!created) {
      toast.error('讨论未保存，请重试');
      return;
    }
    toast.success(created.visibility === 'private' ? '已保存私密批注' : '已发表讨论');
    onActivate(created);
    setShowForm(false);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  };

  return (
    <>
      <div
        ref={articleRef}
        className={cn('wiki-prose', discussionOpen && locatedId && 'pb-[50dvh] md:pb-[32dvh]')}
      >
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[[rehypeWikiAnnotations, { source: page.body_markdown, annotations }]]}
          components={{
            mark: ({ node, children }) => {
              const ids = String(node?.properties.dataAnnIds ?? '').split(',');
              const selected = !!activeId && ids.includes(activeId);
              const target = annotations.find(a => a.id === (selected ? activeId : ids[0]));
              return (
                <mark
                  className={cn(
                    'scroll-mt-[26dvh] md:scroll-mt-[40dvh] cursor-pointer rounded-sm border-b-2 border-primary/50 bg-primary/15 text-inherit',
                    selected && 'bg-primary/30 ring-2 ring-primary'
                  )}
                  data-active-quote={selected || undefined}
                  onClick={() => {
                    if (target && window.getSelection()?.isCollapsed) onActivate(target);
                  }}
                >
                  {children}
                </mark>
              );
            },
          }}
        >
          {filterLangMarkdown(page.body_markdown, langMode)}
        </ReactMarkdown>
      </div>

      {/* Floating "discuss this quote" button */}
      {selection && !showForm && canCreateAnnotations && (
        <div
          className="animate-fade-in-up fixed z-50"
          style={{
            top: Math.max(8, selection.rect.top - 44),
            left: Math.max(64, Math.min(window.innerWidth - 64, selection.rect.left + selection.rect.width / 2)),
            transform: 'translateX(-50%)',
          }}
        >
          <button
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-popover-foreground',
              'bg-popover border border-border shadow-2xl hover:bg-muted transition-colors'
            )}
            onMouseDown={event => event.preventDefault()}
            onClick={() => {
              if (!currentUserId) return toast.info('请先登录后再讨论');
              if (selection.start === null) {
                return toast.info('无法确定引句位置，请多选一些上下文');
              }
              setShowForm(true);
            }}
          >
            <MessageCircle className="h-3.5 w-3.5 text-primary" />
            讨论这段
          </button>
        </div>
      )}

      {showForm && selection && (
        <AnnotationForm
          privateOnly={privateOnly}
          submitting={submitting}
          highlightedText={selection.text}
          onSubmit={handleSubmit}
          onCancel={() => {
            setShowForm(false);
            setSelection(null);
          }}
          selectedColor={color}
          onColorChange={setColor}
        />
      )}

      {/* Hint when discussion is closed */}
      {!discussionOpen && (
        <p className="text-xs text-muted-foreground mt-8 border-t border-border/30 pt-4">
          {canCreateAnnotations
            ? '划选正文任意文字即可发起讨论，点右上「讨论」查看全部线程'
            : '当前为只读模式，仅版主可发布批注；仍可查看已有讨论'}
        </p>
      )}
    </>
  );
}

// ============================================================
// Edit mode — markdown editor, every save appends a revision
// ============================================================
function PageEditor({
  page,
  onSaved,
  onCancel,
}: {
  page: WikiPage;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { user } = useAuth();
  const [title, setTitle] = useState(page.title);
  const [body, setBody] = useState(page.body_markdown);
  const [summary, setSummary] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!user || !title.trim()) return;
    setSaving(true);
    const { error } = await saveWikiPage(
      page,
      { title: title.trim(), body_markdown: body, summary: summary || '编辑页面' },
      user.id
    );
    setSaving(false);
    if (error) {
      toast.error('保存失败', { description: error });
      return;
    }
    toast.success('已保存，历史中可回滚');
    onSaved();
  };

  return (
    <div className="space-y-3">
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="text-lg font-medium"
        placeholder="页面标题"
      />
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={22}
        className="font-mono text-sm leading-relaxed"
        placeholder="用 Markdown 撰写内容..."
      />
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="修订摘要（可选），例如：补充第二章要点"
          className="flex-1 min-w-[200px]"
        />
        <Button variant="outline" onClick={onCancel} disabled={saving}>
          取消
        </Button>
        <Button
          onClick={() => void handleSave()}
          disabled={!title.trim() || saving}
          className="bg-primary hover:bg-primary/90 text-primary-foreground"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              保存中...
            </>
          ) : (
            '保存'
          )}
        </Button>
      </div>
    </div>
  );
}

// ============================================================
// History mode — revision list with preview + rollback
// ============================================================
function RevisionHistory({
  page,
  langMode,
  canRollback,
  onRollback,
}: {
  page: WikiPage;
  langMode: LangMode;
  canRollback: boolean;
  onRollback: () => void;
}) {
  const { user } = useAuth();
  const [revisions, setRevisions] = useState<WikiRevision[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewId, setPreviewId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from('wiki_revisions')
        .select('*, editor:profiles(*)')
        .eq('page_id', page.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (!cancelled) {
        setRevisions((data || []) as WikiRevision[]);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page.id]);

  const handleRollback = async (revision: WikiRevision) => {
    if (!user) return;
    const { error } = await saveWikiPage(
      page,
      {
        title: revision.title || page.title,
        body_markdown: revision.body_markdown,
        summary: `回滚到 ${new Date(revision.created_at).toLocaleString('zh-CN')} 的版本`,
      },
      user.id
    );
    if (error) {
      toast.error('回滚失败', { description: error });
      return;
    }
    toast.success('已回滚（记录为新修订）');
    onRollback();
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-16 rounded-lg" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {revisions.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">暂无修订记录</p>
      ) : (
        revisions.map((rev, i) => (
          <div key={rev.id} className="rounded-lg border border-border/50 overflow-hidden">
            <div className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm truncate">
                  {rev.summary || '（无摘要）'}
                  {i === 0 && (
                    <span className="ml-2 text-[10px] text-primary font-medium">当前版本</span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {rev.editor?.display_name || rev.editor?.username || '匿名'} ·{' '}
                  {formatDistanceToNow(new Date(rev.created_at), {
                    addSuffix: true,
                    locale: zhCN,
                  })}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPreviewId(previewId === rev.id ? null : rev.id)}
              >
                {previewId === rev.id ? '收起' : '查看'}
              </Button>
              {canRollback && i !== 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleRollback(rev)}
                  className="text-primary hover:text-primary/90"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1" />
                  回滚
                </Button>
              )}
            </div>
            {previewId === rev.id && (
              <div className="border-t border-border/30 bg-muted/20 p-4 max-h-96 overflow-y-auto">
                <div className="wiki-prose text-sm">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {filterLangMarkdown(rev.body_markdown, langMode)}
                  </ReactMarkdown>
                </div>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

// ============================================================
// Discussion sidebar — annotation threads on this page
// ============================================================
function DiscussionList({
  discussion,
  activeId,
  onActivate,
}: {
  discussion: ReturnType<typeof useWikiAnnotations>;
  activeId: string | null;
  onActivate: (annotation: Annotation) => void;
}) {
  const { annotations, loading, toggleLike, deleteAnnotation } = discussion;
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const card = list?.querySelector<HTMLElement>('[data-active-card]');
    if (list && card) list.scrollTop = card.offsetTop - 12;
  }, [activeId, loading]);

  return (
    <div ref={listRef} className="relative min-h-0 overflow-y-auto overscroll-contain p-3 space-y-3">
      {loading ? (
        <Skeleton className="h-24 rounded-lg" />
      ) : annotations.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">
          暂无讨论 · 划选正文文字发起第一条
        </p>
      ) : annotations.map(ann => (
        <div key={ann.id} data-active-card={ann.id === activeId || undefined}>
          <AnnotationCard
            annotation={ann}
            isActive={ann.id === activeId}
            onClick={ann.id === activeId ? undefined : () => onActivate(ann)}
            onToggleLike={() => toggleLike(ann.id)}
            onDelete={() => deleteAnnotation(ann.id)}
            compact
          />
        </div>
      ))}
    </div>
  );
}
