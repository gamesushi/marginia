'use client';

import Link from 'next/link';
import { cn } from '@/lib/utils';
import { FileText } from 'lucide-react';
import type { WikiPage } from '@/lib/types';

interface PageTreeProps {
  pages: WikiPage[];
  spaceSlug: string;
  activePageId?: string;
}

/** BookStack-style nested page list (parent_id self-reference) */
export function PageTree({ pages, spaceSlug, activePageId }: PageTreeProps) {
  const childrenByParent = new Map<string | null, WikiPage[]>();
  for (const page of pages) {
    const key = page.parent_id;
    const list = childrenByParent.get(key) || [];
    list.push(page);
    childrenByParent.set(key, list);
  }

  const renderLevel = (parentId: string | null, depth: number): React.ReactNode => {
    const children = childrenByParent.get(parentId);
    if (!children || depth > 4) return null;
    return children.map((page) => (
      <div key={page.id}>
        <Link
          href={`/wiki/${spaceSlug}/${encodeURIComponent(page.slug)}`}
          className={cn(
            'flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors truncate',
            page.id === activePageId
              ? 'bg-amber-500/15 text-amber-500 font-medium'
              : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
          )}
          style={{ paddingLeft: `${8 + depth * 16}px` }}
        >
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{page.title}</span>
        </Link>
        {renderLevel(page.id, depth + 1)}
      </div>
    ));
  };

  if (pages.length === 0) {
    return (
      <p className="text-xs text-muted-foreground px-2 py-4 text-center">
        还没有页面
      </p>
    );
  }

  return <div className="space-y-0.5">{renderLevel(null, 0)}</div>;
}
