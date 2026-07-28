'use client';

import {
  type Insight,
  type InsightAuthor,
  type InsightCategory,
  authorInitials,
} from '@/lib/insights';

export function InsightGalleryTile({
  insight,
  author,
  category,
}: {
  insight: Insight;
  author: InsightAuthor;
  category: InsightCategory;
}) {
  return (
    <figure className="mb-4 break-inside-avoid overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      {/* Colored header band ties the tile to its author. */}
      <div
        className="flex items-center gap-2.5 px-4 py-3"
        style={{
          background: `linear-gradient(135deg, ${author.accent}26, ${author.accent}0d)`,
          borderBottom: `1px solid ${author.accent}33`,
        }}
      >
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm"
          style={{ backgroundColor: author.accent }}
          aria-hidden
        >
          {authorInitials(author)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {author.name}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {category.label}
            {author.title ? ` · ${author.title}` : ''}
          </p>
        </div>
      </div>

      <blockquote className="px-4 py-4 text-[15px] leading-relaxed text-foreground/90">
        {insight.text}
      </blockquote>

      {(insight.source || insight.tags?.length) && (
        <figcaption className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
          {insight.source && <span className="italic">— {insight.source}</span>}
          {insight.tags?.map((t) => (
            <span
              key={t}
              className="rounded-full bg-muted px-2 py-0.5 text-[11px]"
            >
              {t}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
