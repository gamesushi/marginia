'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { FileText, BookOpen, File, MessageSquare, Users, Quote, Calendar } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { Annotation, Document } from '@/lib/types';

const formatIcons: Record<string, { icon: typeof FileText; color: string }> = {
  epub: { icon: BookOpen, color: 'text-emerald-400' },
  markdown: { icon: FileText, color: 'text-blue-400' },
  txt: { icon: File, color: 'text-zinc-400' },
  pdf: { icon: FileText, color: 'text-red-400' },
  html: { icon: FileText, color: 'text-orange-400' },
};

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

export function DocumentCard({ document, recentAnnotation, timestamp, actions, className }: DocumentCardProps) {
  const router = useRouter();
  const formatInfo = formatIcons[document.format] || formatIcons.txt;
  const Icon = formatInfo.icon;

  return (
    <div
      onClick={() => router.push(`/document/${document.id}`)}
      className={cn(
        'group relative cursor-pointer rounded-xl border border-border/50',
        'bg-card p-4 transition-all duration-300',
        'hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5',
        'hover:-translate-y-0.5',
        className
      )}
    >
      {actions && (
        <div
          className="absolute right-2 top-2 z-10"
          onClick={(e) => e.stopPropagation()}
        >
          {actions}
        </div>
      )}
      {/* Format icon & cover */}
      <div className="flex items-start gap-3 mb-3">
        <div className={cn(
          'flex h-12 w-12 shrink-0 items-center justify-center rounded-lg',
          'bg-muted/50'
        )}>
          <Icon className={cn('h-6 w-6', formatInfo.color)} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-medium text-sm leading-tight line-clamp-2 group-hover:text-primary transition-colors">
            {document.title}
          </h3>
          {document.author && (
            <p className="text-xs text-muted-foreground mt-1 truncate">
              {document.author}
            </p>
          )}
        </div>
      </div>

      {/* Description */}
      {document.description && (
        <p className="text-xs text-muted-foreground line-clamp-2 mb-3">
          {document.description}
        </p>
      )}

      {/* Recent discussion snapshot */}
      {recentAnnotation && (
        <div className="flex items-start gap-1.5 mb-3 rounded-lg bg-muted/40 px-2.5 py-2">
          <Quote className="h-3 w-3 shrink-0 mt-0.5 text-primary" />
          <p className="text-xs text-muted-foreground line-clamp-2 min-w-0">
            <span className="text-foreground/80">
              {recentAnnotation.comment || recentAnnotation.highlighted_text}
            </span>
            {recentAnnotation.profile && (
              <span className="ml-1">
                — @{recentAnnotation.profile.username}
              </span>
            )}
          </p>
        </div>
      )}

      {/* Stats */}
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-1">
          <MessageSquare className="h-3 w-3" />
          <span>{document.annotation_count}</span>
        </div>
        <div className="flex items-center gap-1">
          <Users className="h-3 w-3" />
          <span>{document.reader_count}</span>
        </div>
        {timestamp && (
          <div className="flex items-center gap-1 text-muted-foreground/80">
            <Calendar className="h-3 w-3" />
            <span className="tabular-nums">{timestamp}</span>
          </div>
        )}
        <Badge variant="secondary" className="ml-auto text-[10px] px-1.5 py-0">
          {document.format.toUpperCase()}
        </Badge>
      </div>

      {/* Subtle hover glow */}
      <div className="absolute inset-0 rounded-xl bg-gradient-to-br from-primary/0 to-primary/0 group-hover:from-primary/5 group-hover:to-transparent transition-all duration-300 pointer-events-none" />
    </div>
  );
}
