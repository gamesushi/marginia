'use client';

import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  type Insight,
  type InsightAuthor,
  type InsightCategory,
  authorInitials,
} from '@/lib/insights';

function AuthorAvatar({
  author,
  size = 'md',
}: {
  author: InsightAuthor;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'h-9 w-9 text-xs' : 'h-10 w-10 text-sm';
  return (
    <span
      className={`flex ${dim} shrink-0 items-center justify-center rounded-full font-semibold text-white shadow-sm`}
      style={{ backgroundColor: author.accent }}
      aria-hidden
    >
      {authorInitials(author)}
    </span>
  );
}

export function InsightCard({
  insight,
  author,
  category,
}: {
  insight: Insight;
  author: InsightAuthor;
  category: InsightCategory;
}) {
  return (
    <Card
      size="sm"
      className="h-full transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:ring-primary/30"
    >
      <CardHeader className="pb-2">
        <div className="flex items-center gap-3">
          <AuthorAvatar author={author} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">
              {author.name}
            </p>
            {author.title && (
              <p className="truncate text-xs text-muted-foreground">
                {author.title}
              </p>
            )}
          </div>
          <Badge
            variant="outline"
            className="ml-auto shrink-0 gap-1.5"
            style={{ color: category.accent, borderColor: `${category.accent}55` }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: category.accent }}
            />
            {category.label}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="flex-1 pb-3">
        <p className="text-[15px] leading-relaxed text-foreground/90">
          {insight.text}
        </p>
      </CardContent>

      <CardFooter className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
        {insight.source && (
          <span className="italic">— {insight.source}</span>
        )}
        {insight.tags?.map((t) => (
          <Badge key={t} variant="secondary" className="font-normal">
            {t}
          </Badge>
        ))}
      </CardFooter>
    </Card>
  );
}
