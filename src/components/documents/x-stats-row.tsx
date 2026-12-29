'use client';

import { Eye, Heart, Repeat2, Bookmark } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useXStats, formatCount } from '@/lib/x-stats';

interface XStatsRowProps {
  documentId: string;
  fileUrl: string | null | undefined;
  /** Link the row to the original post (off inside clickable cards). */
  linked?: boolean;
  className?: string;
}

/** Original X post numbers (views, likes, retweets, bookmarks) for X longform imports. */
export function XStatsRow({ documentId, fileUrl, linked = false, className }: XStatsRowProps) {
  const s = useXStats(documentId, fileUrl);
  if (!s) return null;
  const title = `X 原帖数据（记录于 ${s.recordedAt}）`;
  const body = (
    <>
      {linked && <span className="font-medium">𝕏</span>}
      <span className="flex items-center gap-0.5" aria-label={`阅读 ${s.views}`}><Eye className="h-3 w-3" />{formatCount(s.views)}</span>
      <span className="flex items-center gap-0.5" aria-label={`点赞 ${s.likes}`}><Heart className="h-3 w-3" />{formatCount(s.likes)}</span>
      <span className="flex items-center gap-0.5" aria-label={`转发 ${s.retweets}`}><Repeat2 className="h-3 w-3" />{formatCount(s.retweets)}</span>
      <span className="flex items-center gap-0.5" aria-label={`收藏 ${s.bookmarks}`}><Bookmark className="h-3 w-3" />{formatCount(s.bookmarks)}</span>
    </>
  );
  const cls = cn('flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs tabular-nums text-muted-foreground', className);
  return linked ? (
    <a href={s.url} target="_blank" rel="noopener noreferrer" title={title} className={cn(cls, 'hover:text-foreground')}>
      {body}
    </a>
  ) : (
    <div title={title} className={cls}>{body}</div>
  );
}
