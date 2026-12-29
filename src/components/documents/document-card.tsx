'use client';

import Link from 'next/link';
import { BookCover, bookTitle } from './book-cover';
import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { MessageSquare, BookOpen, Quote, Calendar } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { BookmarkButton } from '@/components/social/bookmark-button';
import { OfflineButton } from '@/components/offline/offline-button';
import { XStatsRow } from './x-stats-row';
import type { Annotation, Document } from '@/lib/types';

interface DocumentCardProps {
  document: Document;
  /** Latest public annotation on this document, shown as a discussion snapshot */
  recentAnnotation?: Annotation | null;
  /** Optional chronological timestamp (e.g. "1965" / "1962-07-06") shown as a chip */
  timestamp?: string | null;
  /** Owner-only controls rendered top-right (e.g. a visibility menu). Clicking
   *  them must not trigger card navigation, so the slot stops propagation. */
  actions?: ReactNode;
  className?: string;
}

export function DocumentCard({
  document,
  recentAnnotation,
  timestamp,
  actions,
  className,
}: DocumentCardProps) {
  return (
    <div
      className={cn(
        'group relative rounded-xl border border-border',
        'bg-card p-4 transition-all duration-300',
        'hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5',
        'focus-within:border-primary',
        className,
      )}
    >
      {actions && (
        <div className="relative z-10 mb-2 ml-auto w-fit" onClick={(e) => e.stopPropagation()}>
          {actions}
        </div>
      )}
      {/* Format icon & cover */}
      <div className="flex items-start gap-4 mb-3">
        <BookCover document={document} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-snug group-hover:text-primary">
            <Link
              prefetch={false}
              href={`/document/${document.id}`}
              className="line-clamp-2 after:absolute after:inset-0"
              title={document.title}
            >
              {bookTitle(document.title)}
            </Link>
          </h3>
          <div className="mt-2 flex min-w-0 items-center gap-2">
            <p className="min-w-0 truncate text-sm text-muted-foreground">{document.author}</p>
            {/* Original X post stats (X longform imports only), one line beside the author */}
            <XStatsRow documentId={document.id} fileUrl={document.file_url} className="ml-auto shrink-0" />
          </div>
          {document.description && (
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {document.description}
            </p>
          )}
        </div>
      </div>

      {/* Recent discussion snapshot */}
      {recentAnnotation && (
        <div className="flex items-start gap-1.5 mb-3 rounded-lg bg-muted/40 px-2.5 py-2">
          <Quote className="h-3 w-3 shrink-0 mt-0.5 text-primary" />
          <p className="text-xs text-muted-foreground line-clamp-2 min-w-0">
            <span className="text-foreground/80">
              {recentAnnotation.comment || recentAnnotation.highlighted_text}
            </span>
            {recentAnnotation.profile && (
              <span className="ml-1">— @{recentAnnotation.profile.username}</span>
            )}
          </p>
        </div>
      )}

      {/* Stats */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-1">
          <MessageSquare className="h-3 w-3" />
          <span>{document.annotation_count} 批注</span>
        </div>
        <div className="flex items-center gap-1">
          <BookOpen className="h-3 w-3" />
          <span>{document.view_count ?? document.reader_count ?? 0} 阅读</span>
        </div>
        {timestamp && (
          <div className="flex items-center gap-1 text-muted-foreground/80">
            <Calendar className="h-3 w-3" />
            <span className="tabular-nums">{timestamp}</span>
          </div>
        )}
        <div className="relative z-20 ml-auto flex items-center gap-1" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
          <OfflineButton documentId={document.id} />
          <BookmarkButton documentId={document.id} />
        </div>
        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
          {document.format.toUpperCase()}
        </Badge>
      </div>

      {/* Subtle hover glow */}
      <div className="absolute inset-0 rounded-xl bg-gradient-to-br from-primary/0 to-primary/0 group-hover:from-primary/5 group-hover:to-transparent transition-all duration-300 pointer-events-none" />
    </div>
  );
}
