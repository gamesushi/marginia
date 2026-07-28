'use client';

import { Badge } from '@/components/ui/badge';
import {
  type Insight,
  type InsightAuthor,
  type InsightCategory,
  authorInitials,
} from '@/lib/insights';

export function InsightListRow({
  insight,
  author,
  category,
}: {
  insight: Insight;
  author: InsightAuthor;
  category: InsightCategory;
}) {
  return (
    <div className="group flex items-start gap-3 px-3 py-3.5 transition-colors hover:bg-accent/60 sm:gap-4">
      <span
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm"
        style={{ backgroundColor: author.accent }}
        aria-hidden
      >
        {authorInitials(author)}
      </span>

      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-2">
          <span className="text-sm font-medium text-foreground">
            {author.name}
          </span>
          <Badge
            variant="outline"
            className="gap-1.5 px-1.5 py-0 text-[10px]"
            style={{ color: category.accent, borderColor: `${category.accent}55` }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: category.accent }}
            />
            {category.label}
          </Badge>
        </div>
        <p className="line-clamp-2 text-sm leading-relaxed text-foreground/90">
          {insight.text}
        </p>
      </div>

      <div className="hidden shrink-0 text-right text-xs text-muted-foreground sm:block">
        {insight.source && (
          <p className="max-w-[140px] truncate italic">{insight.source}</p>
        )}
        {insight.tags?.[0] && (
          <p className="mt-0.5 text-[11px]">{insight.tags[0]}</p>
        )}
      </div>
    </div>
  );
}
