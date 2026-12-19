'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  LineChart,
  Globe,
  Gamepad2,
  LayoutGrid,
  List,
  Images,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  INSIGHT_CATEGORIES,
  INSIGHTS,
  getAuthor,
  getCategory,
  type Insight,
  type InsightCategorySlug,
} from '@/lib/insights';
import { InsightCard } from './insight-card';
import { InsightListRow } from './insight-list-row';
import { InsightGalleryTile } from './insight-gallery-tile';

type ViewMode = 'card' | 'list' | 'gallery';
type CategoryFilter = InsightCategorySlug | 'all';

const VIEW_STORAGE_KEY = 'marginia.insights.view';

const CATEGORY_ICONS = {
  LineChart,
  Globe,
  Gamepad2,
} as const;

const VIEW_OPTIONS: { mode: ViewMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { mode: 'card', label: '卡片', icon: LayoutGrid },
  { mode: 'list', label: '列表', icon: List },
  { mode: 'gallery', label: '画廊', icon: Images },
];

export function InsightView() {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [authorId, setAuthorId] = useState<string>('all');
  const [view, setView] = useState<ViewMode>('card');

  // Restore the last-used view mode. Deferred to a microtask so the state
  // update is not a synchronous setState inside the effect body.
  useEffect(() => {
    void Promise.resolve().then(() => {
      const saved = window.localStorage.getItem(VIEW_STORAGE_KEY) as ViewMode | null;
      if (saved === 'card' || saved === 'list' || saved === 'gallery') {
        setView(saved);
      }
    });
  }, []);

  const changeView = (mode: ViewMode) => {
    setView(mode);
    window.localStorage.setItem(VIEW_STORAGE_KEY, mode);
  };

  // Authors available for the current category scope.
  const scopeAuthors = useMemo(() => {
    const cats =
      category === 'all'
        ? INSIGHT_CATEGORIES
        : INSIGHT_CATEGORIES.filter((c) => c.slug === category);
    return cats.flatMap((c) => c.authors);
  }, [category]);

  const filtered = useMemo<Insight[]>(() => {
    return INSIGHTS.filter((i) => {
      const catOk = category === 'all' || i.categorySlug === category;
      const authorOk = authorId === 'all' || i.authorId === authorId;
      return catOk && authorOk;
    });
  }, [category, authorId]);

  // Reset author filter whenever the category changes.
  const selectCategory = (next: CategoryFilter) => {
    setCategory(next);
    setAuthorId('all');
  };

  const totalCount = filtered.length;

  return (
    <div className="mx-auto max-w-6xl">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-1">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 ring-1 ring-primary/20">
            <LineChart className="h-4 w-4 text-primary" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            洞见
          </h1>
          <span className="text-sm text-muted-foreground">Insights</span>
        </div>
        <p className="text-sm text-muted-foreground">
          精选自投资、互联网与游戏领域人物的思考与言论。
        </p>
      </div>

      {/* Controls: category tabs (left) + view toggle (right) */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <CategoryTab
            active={category === 'all'}
            onClick={() => selectCategory('all')}
            label="全部"
          />
          {INSIGHT_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.icon];
            return (
              <CategoryTab
                key={cat.slug}
                active={category === cat.slug}
                onClick={() => selectCategory(cat.slug)}
                label={cat.label}
                icon={<Icon className="h-3.5 w-3.5" style={{ color: cat.accent }} />}
              />
            );
          })}
        </div>

        {/* View-mode segmented toggle (persisted) */}
        <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5">
          {VIEW_OPTIONS.map(({ mode, label, icon: Icon }) => (
            <button
              key={mode}
              type="button"
              onClick={() => changeView(mode)}
              title={`${label}视图`}
              aria-pressed={view === mode}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                view === mode
                  ? 'bg-background text-foreground shadow-sm ring-1 ring-border'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Author filter chips (only when a category has authors) */}
      {scopeAuthors.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          <AuthorChip
            active={authorId === 'all'}
            onClick={() => setAuthorId('all')}
            label="全部作者"
          />
          {scopeAuthors.map((a) => (
            <AuthorChip
              key={a.id}
              active={authorId === a.id}
              onClick={() => setAuthorId(a.id)}
              label={a.name}
              accent={a.accent}
            />
          ))}
        </div>
      )}

      {/* Result meta */}
      <p className="mb-3 text-xs text-muted-foreground">
        共 {totalCount} 条洞见
      </p>

      {/* Content */}
      {totalCount === 0 ? (
        <EmptyState category={category} />
      ) : view === 'card' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((i) => {
            const author = getAuthor(i.authorId);
            const cat = getCategory(i.categorySlug);
            if (!author || !cat) return null;
            return (
              <InsightCard key={i.id} insight={i} author={author} category={cat} />
            );
          })}
        </div>
      ) : view === 'list' ? (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {filtered.map((i) => {
            const author = getAuthor(i.authorId);
            const cat = getCategory(i.categorySlug);
            if (!author || !cat) return null;
            return (
              <InsightListRow
                key={i.id}
                insight={i}
                author={author}
                category={cat}
              />
            );
          })}
        </div>
      ) : (
        <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
          {filtered.map((i) => {
            const author = getAuthor(i.authorId);
            const cat = getCategory(i.categorySlug);
            if (!author || !cat) return null;
            return (
              <InsightGalleryTile
                key={i.id}
                insight={i}
                author={author}
                category={cat}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function CategoryTab({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
        active
          ? 'bg-primary/10 text-primary ring-1 ring-primary/20'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function AuthorChip({
  active,
  onClick,
  label,
  accent,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  accent?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors',
        active
          ? 'bg-primary/10 text-primary ring-1 ring-primary/20'
          : 'bg-muted/50 text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      {accent && (
        <span
          className="h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: accent }}
        />
      )}
      {label}
    </button>
  );
}

function EmptyState({ category }: { category: CategoryFilter }) {
  const cat = category === 'all' ? null : getCategory(category);
  const Icon = cat ? CATEGORY_ICONS[cat.icon] : Gamepad2;
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border py-20 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-5 w-5 text-muted-foreground" />
      </div>
      <div>
        <p className="text-sm font-medium text-foreground">
          {cat ? `${cat.label}洞察 · 敬请期待` : '暂无洞见'}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {cat?.description ?? '该分类下还没有内容。'}
        </p>
      </div>
    </div>
  );
}
