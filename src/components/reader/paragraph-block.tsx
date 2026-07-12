'use client';

import { useMemo, useCallback } from 'react';
import { cn } from '@/lib/utils';
import { MessageSquare } from 'lucide-react';
import type { Paragraph, Annotation } from '@/lib/types';

const HIGHLIGHT_CLASSES: Record<string, string> = {
  '#FBBF24': 'highlight-amber',
  '#34D399': 'highlight-green',
  '#60A5FA': 'highlight-blue',
  '#F472B6': 'highlight-pink',
  '#A78BFA': 'highlight-purple',
};

interface TextSegment {
  text: string;
  annotations: Annotation[];
  isHighlighted: boolean;
}

interface ParagraphBlockProps {
  paragraph: Paragraph;
  annotations: Annotation[];
  activeAnnotationId: string | null;
  onAnnotationClick: (annotationId: string) => void;
}

export function ParagraphBlock({
  paragraph,
  annotations,
  activeAnnotationId,
  onAnnotationClick,
}: ParagraphBlockProps) {
  // Build text segments with highlight information
  const segments = useMemo(() => {
    if (annotations.length === 0) {
      return [{ text: paragraph.content, annotations: [], isHighlighted: false }];
    }

    const text = paragraph.content;
    // Create a map of character positions to annotations
    const charAnnotations: Annotation[][] = Array.from({ length: text.length }, () => []);

    annotations.forEach((ann) => {
      // pdf/wiki-located annotations never reach here, but offsets are nullable
      const start = Math.max(0, ann.start_offset ?? 0);
      const end = Math.min(text.length, ann.end_offset ?? 0);
      for (let i = start; i < end; i++) {
        charAnnotations[i].push(ann);
      }
    });

    // Build segments
    const result: TextSegment[] = [];
    let currentAnns: Annotation[] = [];
    let currentText = '';

    for (let i = 0; i < text.length; i++) {
      const anns = charAnnotations[i];
      const annsKey = anns.map(a => a.id).sort().join(',');
      const currentKey = currentAnns.map(a => a.id).sort().join(',');

      if (annsKey !== currentKey) {
        if (currentText) {
          result.push({
            text: currentText,
            annotations: [...currentAnns],
            isHighlighted: currentAnns.length > 0,
          });
        }
        currentText = text[i];
        currentAnns = anns;
      } else {
        currentText += text[i];
      }
    }

    if (currentText) {
      result.push({
        text: currentText,
        annotations: [...currentAnns],
        isHighlighted: currentAnns.length > 0,
      });
    }

    return result;
  }, [paragraph.content, annotations]);

  const handleHighlightClick = useCallback((anns: Annotation[]) => {
    if (anns.length > 0) {
      onAnnotationClick(anns[0].id);
    }
  }, [onAnnotationClick]);

  const annotationCount = annotations.length;

  return (
    <div
      className="relative group"
      data-paragraph-id={paragraph.id}
    >
      <p className="relative">
        {segments.map((segment, i) => {
          if (!segment.isHighlighted) {
            return <span key={i}>{segment.text}</span>;
          }

          const primaryAnn = segment.annotations[0];
          const colorClass = HIGHLIGHT_CLASSES[primaryAnn?.color || '#FBBF24'] || 'highlight-amber';
          const isActive = segment.annotations.some(a => a.id === activeAnnotationId);

          return (
            <mark
              key={i}
              className={cn(
                colorClass,
                'cursor-pointer rounded-sm',
                isActive && 'ring-2 ring-amber-500 ring-offset-1'
              )}
              onClick={() => handleHighlightClick(segment.annotations)}
            >
              {segment.text}
            </mark>
          );
        })}
      </p>

      {/* Annotation count badge */}
      {annotationCount > 0 && (
        <button
          className={cn(
            'absolute -right-8 top-0 opacity-0 group-hover:opacity-100',
            'transition-opacity duration-200',
            'flex items-center gap-0.5 text-xs text-muted-foreground',
            'hover:text-amber-500'
          )}
          onClick={() => onAnnotationClick(annotations[0].id)}
        >
          <MessageSquare className="h-3 w-3" />
          <span>{annotationCount}</span>
        </button>
      )}
    </div>
  );
}
