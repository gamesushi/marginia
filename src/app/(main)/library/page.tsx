'use client';

import { useState, useEffect, useCallback, Fragment, type ReactNode, type ComponentType } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Plus, BookOpen, Filter, Globe, Lock, TrendingUp, Users, Clock, User, ChevronRight, Calendar, Megaphone, Sprout } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { DocumentCard } from '@/components/documents/document-card';
import { UploadDialog } from '@/components/documents/upload-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { Annotation, Document, VisibilityType, DocumentStatus, Category } from '@/lib/types';
import { VisibilityMenu } from '@/components/documents/visibility-menu';
import { BatchOfflineButton } from '@/components/offline/batch-offline-button';
import { categoryLabel } from '@/lib/categories';

type LibraryTab = 'public' | 'mine';
type PublicSort = 'annotations' | 'readers' | 'recent' | 'time';

const PUBLIC_SORTS: Array<{ key: PublicSort; label: string; icon: typeof TrendingUp; column: string }> = [
  { key: 'annotations', label: '讨论最热', icon: TrendingUp, column: 'annotation_count' },
  { key: 'readers', label: '读者最多', icon: Users, column: 'reader_count' },
  { key: 'time', label: '按时间', icon: Calendar, column: '__time' },
  { key: 'recent', label: '最新加入', icon: Clock, column: 'created_at' },
];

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

// ============================================================
// Insight folder helpers — group insight docs by author (person)
// then by TYPE, derived from the bookhub folder each doc came from.
//
// Every insight doc carries a file_url like:
//   bookhub://bookhub/insights/<Person>/<Category>/.../<file>.md
// The <Category> path segment mirrors the original bookhub folder
// structure (谈公司 / 理念 / Berkshire_Hathaway_Letters …) — that is
// the "type". A loose .md directly under <Person> has no category
// segment and falls back to 「其他」.
// ============================================================
// 洞察板块拆分为「财经」「商业」两个子板块，人物按下列顺序展示。
const PERSON_ORDER = ['查理·芒格', '段永平', '沃伦·巴菲特']; // 财经
const BUSINESS_PERSON_ORDER = ['Dan Koe', '张一鸣', '黄峥']; // 商业
const COMMS_PERSON_ORDER = ['Max | The Chart Guy', 'Deniz Sancar', 'Benjamin Chan']; // 传播 / KOL
const GROWTH_PERSON_ORDER = ['Noah | Anti Bear Thesis']; // 成长 / KOL

// Preferred display order + Chinese labels for the English folder slugs.
const CATEGORY_LABELS: Record<string, string> = {
  // Warren Buffett
  Berkshire_Hathaway_Letters: '伯克希尔致股东信',
  Buffett_Partnership_Letters: '巴菲特合伙公司信',
  Berkshire_Hathaway_Annual_Meeting: '伯克希尔股东大会',
  // Charlie Munger
  Wesco_Letter_to_Shareholders: 'Wesco 致股东信',
  // 传播 / KOL
  KOL合集: 'KOL 合集',
};
const MISC_CATEGORY = '其他';

function bookhubCategoryLabel(slug: string): string {
  if (slug === MISC_CATEGORY) return MISC_CATEGORY;
  return CATEGORY_LABELS[slug] ?? slug;
}

// Extract the bookhub category (type) folder from a doc's file_url.
function categoryOf(doc: Document): string {
  const fu = doc.file_url || '';
  const m = fu.match(/\/insights\/[^/]+\/(.*)$/);
  if (!m) return MISC_CATEGORY;
  const rest = m[1].split('/');
  // Only a filename left → the doc sits loose under the person folder.
  return rest.length <= 1 ? MISC_CATEGORY : rest[0];
}

// Derive a sortable timestamp from the title / file_url so users can
// order items chronologically. Handles 8-digit YYYYMMDD (e.g.
// "19620706 Letter RR") and bare 4-digit years ("1965 Letter …").
// Returns { key: sortable number, label: human string } or null.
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

interface CategoryGroup {
  slug: string;
  label: string;
  docs: Document[];
}

function groupInsightsByPerson(
  insights: Document[],
  sortDocs: (list: Document[]) => Document[],
  personOrder: string[] = PERSON_ORDER
): Array<{ person: string; docs: Document[]; categories: CategoryGroup[] }> {
  const knownSet = new Set(personOrder);
  const persons = personOrder.filter((p) => insights.some((d) => d.author === p));
  const extra = Array.from(
    new Set(insights.map((d) => d.author).filter((a) => !knownSet.has(a)))
  );
  const all = [...persons, ...extra];

  return all.map((person) => {
    const pdocs = insights.filter((d) => d.author === person);
    const byCat = new Map<string, Document[]>();
    for (const d of pdocs) {
      const key = categoryOf(d);
      if (!byCat.has(key)) byCat.set(key, []);
      byCat.get(key)!.push(d);
    }
    const categories: CategoryGroup[] = Array.from(byCat.keys())
      .sort((a, b) => {
        // 其他 last; otherwise larger buckets first, then by label.
        if (a === MISC_CATEGORY) return 1;
        if (b === MISC_CATEGORY) return -1;
        const diff = byCat.get(b)!.length - byCat.get(a)!.length;
        return diff !== 0 ? diff : bookhubCategoryLabel(a).localeCompare(bookhubCategoryLabel(b));
      })
      .map((slug) => ({ slug, label: bookhubCategoryLabel(slug), docs: sortDocs(byCat.get(slug)!) }));
    return { person, docs: pdocs, categories };
  });
}

// Collapsible folder (used for the insight tree).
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
  /** Optional header action (e.g. batch offline download) rendered beside
   *  the count. It stops propagation so it never toggles the folder. */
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

// ============================================================
// Generic folder grouping — group any document list by its `folder`
// column into collapsible sections. Used by both the public library
// (non-insight docs) and "my library". Insight docs keep their own
// richer person → category tree and are handled separately.
// ============================================================
const UNGROUPED = '未分组';

function groupByFolder(docs: Document[]): Array<{ folder: string; docs: Document[] }> {
  const map = new Map<string, Document[]>();
  for (const d of docs) {
    const key = d.folder && d.folder.trim() ? d.folder : UNGROUPED;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(d);
  }
  return Array.from(map.entries())
    // Largest buckets first; 未分组 sinks to the bottom.
    .sort((a, b) => {
      if (a[0] === UNGROUPED) return 1;
      if (b[0] === UNGROUPED) return -1;
      return b[1].length - a[1].length;
    })
    .map(([folder, ds]) => ({ folder, docs: ds }));
}

// Public-library grouping — by the preset `category` chosen at submission.
// Docs without a category fall into 未分类.
const UNCATEGORIZED = '未分类';
function groupByCategory(
  docs: Document[],
  categories: Category[] = []
): Array<{ category: string; label: string; docs: Document[] }> {
  const map = new Map<string, Document[]>();
  for (const d of docs) {
    const key = d.category && d.category.trim() ? d.category : UNCATEGORIZED;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(d);
  }
  return Array.from(map.entries())
    .sort((a, b) => {
      if (a[0] === UNCATEGORIZED) return 1;
      if (b[0] === UNCATEGORIZED) return -1;
      return b[1].length - a[1].length;
    })
    .map(([category, ds]) => ({ category, label: categoryLabel(category, categories), docs: ds }));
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
  /** Optional custom card renderer (e.g. owner-only actions). Falls back to
   *  the default DocumentCard when not provided. */
  renderCard?: (doc: Document) => ReactNode;
  /** Show a batch offline-download button for this group. */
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

// Category → person two-level folder tree. Used by 传播, where the bookhub
// category (KOL 合集) is the sub-board and the author sits one level below it.
function CategoryPersonFolders({
  insights,
  personOrder,
  snippets,
  sortDocs,
}: {
  insights: Document[];
  personOrder: string[];
  snippets: Map<string, Annotation>;
  sortDocs: (list: Document[]) => Document[];
}) {
  const byCat = new Map<string, Document[]>();
  for (const d of insights) {
    const key = categoryOf(d);
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key)!.push(d);
  }
  const categories = Array.from(byCat.entries()).sort((a, b) => {
    if (a[0] === MISC_CATEGORY) return 1;
    if (b[0] === MISC_CATEGORY) return -1;
    return bookhubCategoryLabel(a[0]).localeCompare(bookhubCategoryLabel(b[0]));
  });

  return (
    <div className="space-y-2">
      {categories.map(([cat, catDocs]) => {
        const catLabel = bookhubCategoryLabel(cat);
        const byPerson = new Map<string, Document[]>();
        for (const d of catDocs) {
          const person = d.author || '未知作者';
          if (!byPerson.has(person)) byPerson.set(person, []);
          byPerson.get(person)!.push(d);
        }
        const persons = Array.from(byPerson.entries()).sort((a, b) => {
          const ia = personOrder.indexOf(a[0]);
          const ib = personOrder.indexOf(b[0]);
          return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
        });
        return (
          <Folder
            key={cat}
            title={catLabel}
            count={catDocs.length}
            defaultOpen
            action={
              <BatchOfflineButton ids={catDocs.map((d) => d.id)} label={catLabel} />
            }
          >
            <div className="space-y-2 pt-1">
              {persons.map(([person, personDocs]) => (
                <Folder
                  key={person}
                  title={person}
                  icon={User}
                  count={personDocs.length}
                  defaultOpen
                  action={
                    <BatchOfflineButton ids={personDocs.map((d) => d.id)} label={person} />
                  }
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                    {sortDocs(personDocs).map((doc) => (
                      <DocumentCard
                        key={doc.id}
                        document={doc}
                        recentAnnotation={snippets.get(doc.id)}
                        timestamp={timestampOf(doc)?.label}
                      />
                    ))}
                  </div>
                </Folder>
              ))}
            </div>
          </Folder>
        );
      })}
    </div>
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

// Reusable person → type (bookhub category) two-level folder tree.
// Used by both the 财经 and 商业 subsections; `personOrder` fixes display order
// and the person folder title is the bare name (no 「 的洞察」 suffix).
function PersonFolders({
  insights,
  personOrder,
  snippets,
  sortDocs,
}: {
  insights: Document[];
  personOrder: string[];
  snippets: Map<string, Annotation>;
  sortDocs: (list: Document[]) => Document[];
}) {
  const groups = groupInsightsByPerson(insights, sortDocs, personOrder);
  return (
    <div className="space-y-2">
      {groups.map((g) => (
        <Folder
          key={g.person}
          title={g.person}
          icon={User}
          count={g.docs.length}
          defaultOpen
          action={
            <BatchOfflineButton
              ids={g.docs.map((d) => d.id)}
              label={g.person}
            />
          }
        >
          <div className="space-y-2 pt-1">
            {/* Named category folders (keep the sub-folder layer). */}
            {g.categories
              .filter((cat) => cat.slug !== MISC_CATEGORY)
              .map((cat) => (
                <Folder key={cat.slug} title={cat.label} count={cat.docs.length}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                    {cat.docs.map((doc) => (
                      <DocumentCard
                        key={doc.id}
                        document={doc}
                        recentAnnotation={snippets.get(doc.id)}
                        timestamp={timestampOf(doc)?.label}
                      />
                    ))}
                  </div>
                </Folder>
              ))}
            {/* Loose docs (no sub-folder) render directly under the person. */}
            {g.categories
              .filter((cat) => cat.slug === MISC_CATEGORY)
              .map((cat) => (
                <div
                  key={cat.slug}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                >
                  {cat.docs.map((doc) => (
                    <DocumentCard
                      key={doc.id}
                      document={doc}
                      recentAnnotation={snippets.get(doc.id)}
                      timestamp={timestampOf(doc)?.label}
                    />
                  ))}
                </div>
              ))}
          </div>
        </Folder>
      ))}
    </div>
  );
}

// ============================================================
// Public library — community bookshelf of all public documents
// ============================================================
function PublicLibrary() {
  const [filter, setFilter] = useState('');
  const [failed, setFailed] = useState(false);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [snippets, setSnippets] = useState<Map<string, Annotation>>(new Map());
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<PublicSort>('recent');
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((j) => setCategories((j.categories as Category[]) || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchPublicDocs() {
      setLoading(true);
      const supabase = createClient();

      const documents: Document[] = [];
      const pageSize = 250;
      while (!cancelled) {
        const { data, error } = await supabase.from('documents')
          .select('id,title,author,description,format,annotation_count,reader_count,category,tags,folder,file_url,created_at')
          .eq('visibility', 'public').eq('status', 'published')
          .order('created_at', { ascending: false }).order('id')
          .range(documents.length, documents.length + pageSize - 1);
        if (cancelled) return;
        if (error) {
          setFailed(true);
          setLoading(false);
          return;
        }
        documents.push(...(data as Document[]));
        if (data.length < pageSize) break;
      }
      if (cancelled) return;
      setDocuments(documents);
      setLoading(false);

      // Latest public annotation per document = discussion snapshot.
      // Chunk the .in() so each query URL stays under Kong's URI limit:
      // 320 doc ids in a single .in() built a ~12KB URL → HTTP 414 → the
      // browser's fetch rejected → supabase-js threw "Failed to fetch".
      // 50 ids/chunk keeps each URL well under the 8KB ceiling.
      const ids = documents.map((d) => d.id);
      if (ids.length > 0) {
        const CHUNK = 50;
        const anns: Annotation[] = [];
        await Promise.all(
          Array.from({ length: Math.ceil(ids.length / CHUNK) }, async (_, i) => {
            const slice = ids.slice(i * CHUNK, (i + 1) * CHUNK);
            try {
              const { data } = await supabase
                .from('annotations')
                .select('*, profile:profiles(*)')
                .in('document_id', slice)
                .eq('visibility', 'public')
                .order('created_at', { ascending: false })
                .limit(200);
              if (data) anns.push(...(data as Annotation[]));
            } catch {
              /* a single chunk failing shouldn't break the whole board */
            }
          })
        );

        if (cancelled) return;
        // Merge with "latest per document" (chunks may interleave by date).
        anns.sort((a, b) =>
          String(b.created_at).localeCompare(String(a.created_at))
        );
        const map = new Map<string, Annotation>();
        for (const ann of anns) {
          if (!map.has(ann.document_id)) map.set(ann.document_id, ann);
        }
        setSnippets(map);
      }
    }
    void fetchPublicDocs();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sort within a board by the chosen metric.
  const sortDocs = (list: Document[]): Document[] => {
    const col = PUBLIC_SORTS.find((s) => s.key === sort)?.column ?? 'created_at';
    return [...list].sort((a, b) => {
      // Chronological sort by the timestamp parsed from title / file_url.
      // Newest first; items with no parseable date sink to the bottom.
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

  // Public library has one top-level board 「洞察」, split into 财经 / 商业.
  // Grouping is author-driven (not category-driven) so business-category docs
  // (Dan Koe) and insight-tag docs (the five thinkers) can share one board.
  const tagsOf = (d: Document) => d.tags || [];
  const isInsight = (d: Document) => tagsOf(d).includes('insight');
  const term = filter.trim().toLowerCase();
  const matches = documents.filter(d => [d.title, d.author].some(value => value?.toLowerCase().includes(term)));

  const financeSet = new Set(PERSON_ORDER);
  const commsSet = new Set(COMMS_PERSON_ORDER);
  const growthSet = new Set(GROWTH_PERSON_ORDER);
  const whitelist = new Set<string>([...PERSON_ORDER, ...BUSINESS_PERSON_ORDER, ...COMMS_PERSON_ORDER, ...GROWTH_PERSON_ORDER]);

  // 财经: the three value-investing thinkers (all insight-tagged).
  const financeDocs = documents.filter((d) => isInsight(d) && financeSet.has(d.author));
  // 商业: Dan Koe (business category, no insight tag) + 张一鸣 / 黄峥 (insight).
  const danKoeDocs = documents.filter((d) => !isInsight(d) && d.author === 'Dan Koe');
  const businessInsightDocs = documents.filter(
    (d) => isInsight(d) && (d.author === '张一鸣' || d.author === '黄峥')
  );
  const businessDocs = [...danKoeDocs, ...businessInsightDocs];
  // 传播: KOL growth / distribution insights (insight-tagged).
  const commsDocs = documents.filter((d) => isInsight(d) && commsSet.has(d.author));
  // 成长: KOL personal-growth / escape-the-rat-race insights (insight-tagged).
  const growthDocs = documents.filter((d) => isInsight(d) && growthSet.has(d.author));
  // Anything outside the whitelist (e.g. a future non-Dan-Koe business doc)
  // is handled separately by category, never merged into a person folder.
  const otherDocs = documents.filter((d) => !whitelist.has(d.author));
  const otherCategoryGroups = groupByCategory(otherDocs, categories);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">公共书库</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {loading ? '正在整理书目…' : `共 ${documents.length} 篇文献`}
          </p>
        </div>
        {/* Sort (applied within each board / folder) */}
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
        </div>
      </div>

      <Input type="search" aria-label="筛选公共书库" className="h-11 max-w-lg bg-card" placeholder="按文献标题或作者筛选" value={filter} onChange={event => setFilter(event.target.value)} />
      {failed ? <p role="alert">书库加载失败。<button onClick={() => location.reload()} className="underline">重试</button></p> :
       !loading && term ? <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-muted-foreground">找到 {matches.length} 篇文献 <button className="ml-2 text-primary" onClick={() => setFilter('')}>清除筛选</button></p>
          {matches.length > 0 && (
            <BatchOfflineButton
              ids={matches.map((d) => d.id)}
              label={`筛选结果（${matches.length} 篇）`}
            />
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{sortDocs(matches).map(doc =>
          <DocumentCard key={doc.id} document={doc} recentAnnotation={snippets.get(doc.id)} />
        )}</div>
      </> : loading ? (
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
        <section className="space-y-3">
          {/* Single top-level board: 洞察 */}
          <div className="flex items-center gap-2 border-b border-border/40 pb-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            <h2 className="font-semibold text-lg">洞察</h2>
            <span className="text-xs text-muted-foreground">{documents.length} 篇</span>
          </div>

          <div className="space-y-3">
            {/* Sub-board: 财经 */}
            {financeDocs.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 pl-1">
                  <TrendingUp className="h-4 w-4 text-primary/70" />
                  <h3 className="font-semibold">财经</h3>
                  <span className="text-xs text-muted-foreground">{financeDocs.length} 篇</span>
                </div>
                <PersonFolders
                  insights={financeDocs}
                  personOrder={PERSON_ORDER}
                  snippets={snippets}
                  sortDocs={sortDocs}
                />
              </div>
            )}

            {/* Sub-board: 商业 */}
            {businessDocs.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 pl-1">
                  <Globe className="h-4 w-4 text-primary/70" />
                  <h3 className="font-semibold">商业</h3>
                  <span className="text-xs text-muted-foreground">{businessDocs.length} 篇</span>
                </div>
                <PersonFolders
                  insights={businessDocs}
                  personOrder={BUSINESS_PERSON_ORDER}
                  snippets={snippets}
                  sortDocs={sortDocs}
                />
              </div>
            )}

            {/* Sub-board: 传播 */}
            {commsDocs.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 pl-1">
                  <Megaphone className="h-4 w-4 text-primary/70" />
                  <h3 className="font-semibold">传播</h3>
                  <span className="text-xs text-muted-foreground">{commsDocs.length} 篇</span>
                </div>
                <CategoryPersonFolders
                  insights={commsDocs}
                  personOrder={COMMS_PERSON_ORDER}
                  snippets={snippets}
                  sortDocs={sortDocs}
                />
              </div>
            )}

            {/* Sub-board: 成长 */}
            {growthDocs.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 pl-1">
                  <Sprout className="h-4 w-4 text-primary/70" />
                  <h3 className="font-semibold">成长</h3>
                  <span className="text-xs text-muted-foreground">{growthDocs.length} 篇</span>
                </div>
                <CategoryPersonFolders
                  insights={growthDocs}
                  personOrder={GROWTH_PERSON_ORDER}
                  snippets={snippets}
                  sortDocs={sortDocs}
                />
              </div>
            )}
          </div>

          {/* Outliers handled separately, never merged into a person folder. */}
          {otherCategoryGroups.map((g) => (
            <FolderGroup
              key={g.category}
              title={g.label}
              docs={g.docs}
              snippets={snippets}
              sortDocs={sortDocs}
              batchDownload
            />
          ))}
        </section>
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

  // Reflect an owner's visibility change on the card without a refetch.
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
      {/* Header */}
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

      {/* Filters */}
      <div className="flex items-center gap-2">
        <Filter className="h-4 w-4 text-muted-foreground" />
        {['all', 'epub', 'markdown', 'txt', 'pdf'].map((f) => (
          <Button
            key={f}
            variant={filter === f ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setFilter(f)}
            className={filter === f ? 'bg-primary/20 text-primary hover:bg-primary/30' : ''}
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

      <UploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploadComplete={fetchDocuments}
      />
    </div>
  );
}
