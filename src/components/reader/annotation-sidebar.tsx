'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { X, Filter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AnnotationCard } from '@/components/annotations/annotation-card';
import type { Annotation } from '@/lib/types';

interface AnnotationSidebarProps {
  annotationsByParagraph: Map<string, Annotation[]>;
  activeAnnotationId: string | null;
  onAnnotationClick: (annotationId: string, paragraphId: string) => void;
  onToggleLike: (annotationId: string) => void;
  onDeleteAnnotation: (annotationId: string) => void;
  onClose: () => void;
}

export function AnnotationSidebar({
  annotationsByParagraph,
  activeAnnotationId,
  onAnnotationClick,
  onToggleLike,
  onDeleteAnnotation,
  onClose,
}: AnnotationSidebarProps) {
  const [filter, setFilter] = useState<'all' | 'comments' | 'highlights'>('all');

  // Flatten all annotations
  const allAnnotations: (Annotation & { paragraphId: string })[] = [];
  annotationsByParagraph.forEach((anns, pId) => {
    anns.forEach((ann) => {
      allAnnotations.push({ ...ann, paragraphId: pId });
    });
  });

  const filtered = allAnnotations.filter((ann) => {
    if (filter === 'comments') return ann.type === 'comment' && ann.comment;
    if (filter === 'highlights') return ann.type === 'highlight';
    return true;
  });

  return (
    <div className={cn(
      'w-80 border-l border-border/50 shrink-0',
      'bg-background/95 backdrop-blur-sm',
      'flex flex-col'
    )}>
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border/50">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-amber-500" />
          <span className="text-sm font-medium">批注 ({allAnnotations.length})</span>
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1 p-2 border-b border-border/30">
        {[
          { key: 'all' as const, label: '全部' },
          { key: 'comments' as const, label: '评论' },
          { key: 'highlights' as const, label: '高亮' },
        ].map((tab) => (
          <Button
            key={tab.key}
            variant="ghost"
            size="sm"
            className={cn(
              'text-xs h-7',
              filter === tab.key && 'bg-amber-500/20 text-amber-500'
            )}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {/* Annotation list */}
      <ScrollArea className="flex-1">
        <div className="p-3 space-y-3">
          {filtered.length === 0 ? (
            <div className="text-center text-sm text-muted-foreground py-8">
              暂无批注
            </div>
          ) : (
            filtered.map((ann) => (
              <AnnotationCard
                key={ann.id}
                annotation={ann}
                isActive={ann.id === activeAnnotationId}
                onClick={() => onAnnotationClick(ann.id, ann.paragraphId)}
                onToggleLike={() => onToggleLike(ann.id)}
                onDelete={() => onDeleteAnnotation(ann.id)}
                compact
              />
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
