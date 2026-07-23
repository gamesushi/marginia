'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight, Filter, MessageSquare } from 'lucide-react';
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
  collapsed: boolean;
  onToggle: () => void;
}

export function AnnotationSidebar({
  annotationsByParagraph,
  activeAnnotationId,
  onAnnotationClick,
  onToggleLike,
  onDeleteAnnotation,
  collapsed,
  onToggle,
}: AnnotationSidebarProps) {
  const [filter, setFilter] = useState<'all' | 'comments' | 'highlights'>('all');
  // Which paragraph groups are expanded. A group auto-expands when one of its
  // annotations becomes active (user clicked a highlight in the reader).
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const toggleGroup = useCallback((paragraphId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(paragraphId)) next.delete(paragraphId);
      else next.add(paragraphId);
      return next;
    });
  }, []);

  // Keep refs to each rendered card so we can scroll the active one into view.
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // When the active annotation changes, auto-expand its paragraph group and
  // smoothly scroll its card into the visible area of the sidebar.
  useEffect(() => {
    if (!activeAnnotationId) return;
    annotationsByParagraph.forEach((anns, pId) => {
      if (anns.some((a) => a.id === activeAnnotationId)) {
        setExpandedGroups((prev) =>
          prev.has(pId) ? prev : new Set(prev).add(pId)
        );
      }
    });
    const el = cardRefs.current.get(activeAnnotationId);
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }, [activeAnnotationId, annotationsByParagraph]);

  // Collapsed rail — always visible and one click away from expanding again.
  if (collapsed) {
    return (
      <div className="w-9 border-l border-border/50 bg-background/95 backdrop-blur-sm shrink-0 flex flex-col items-center py-3">
        <Button variant="ghost" size="icon" className="h-8 w-8 text-primary" onClick={onToggle} title="展开批注">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <MessageSquare className="h-4 w-4 text-muted-foreground mt-3" />
      </div>
    );
  }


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

  // Group filtered annotations by paragraph, preserving the paragraph order
  // from the source map so notes follow the article's reading order.
  const grouped: { paragraphId: string; anns: typeof filtered }[] = [];
  annotationsByParagraph.forEach((_, pId) => {
    const anns = filtered.filter((a) => a.paragraphId === pId);
    if (anns.length > 0) grouped.push({ paragraphId: pId, anns });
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
          <Filter className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium">批注 ({allAnnotations.length})</span>
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onToggle} title="收起批注">
          <ChevronLeft className="h-4 w-4" />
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
              filter === tab.key && 'bg-primary/20 text-primary'
            )}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {/* Annotation list — grouped by paragraph, collapsed by default */}
      <ScrollArea className="flex-1">
        <div className="p-3 space-y-2">
          {grouped.length === 0 ? (
            <div className="text-center text-sm text-muted-foreground py-8">
              暂无批注
            </div>
          ) : (
            grouped.map(({ paragraphId, anns }) => {
              const isActiveHere = anns.some((a) => a.id === activeAnnotationId);
              const isExpanded = expandedGroups.has(paragraphId) || isActiveHere;
              const preview = anns[0]?.highlighted_text || '';
              return (
                <div key={paragraphId} className="space-y-1.5">
                  <button
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                      isActiveHere ? 'bg-primary/10' : 'bg-muted/40 hover:bg-muted/70'
                    )}
                    onClick={() => toggleGroup(paragraphId)}
                  >
                    <ChevronRight
                      className={cn(
                        'h-3 w-3 shrink-0 transition-transform',
                        isExpanded && 'rotate-90'
                      )}
                    />
                    <span className="flex-1 truncate text-muted-foreground italic">
                      &ldquo;{preview}&rdquo;
                    </span>
                    <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                      {anns.length}
                    </span>
                  </button>
                  {isExpanded && (
                    <div className="space-y-2 pl-1">
                      {anns.map((ann) => (
                        <AnnotationCard
                          key={ann.id}
                          annotation={ann}
                          isActive={ann.id === activeAnnotationId}
                          onClick={() => onAnnotationClick(ann.id, ann.paragraphId)}
                          onToggleLike={() => onToggleLike(ann.id)}
                          onDelete={() => onDeleteAnnotation(ann.id)}
                          compact
                          collapsed={ann.id !== activeAnnotationId}
                          innerRef={(el) => {
                            if (el) cardRefs.current.set(ann.id, el);
                            else cardRefs.current.delete(ann.id);
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
