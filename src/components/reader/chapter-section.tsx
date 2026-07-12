'use client';

import { Loader2 } from 'lucide-react';
import { ParagraphBlock } from './paragraph-block';
import type { Chapter, Paragraph, Annotation } from '@/lib/types';

// Rough average rendered height of one paragraph, used to size placeholders
// so the scrollbar/TOC jumps approximate the final layout.
const ESTIMATED_PARAGRAPH_HEIGHT = 96;

interface ChapterSectionProps {
  chapter: Chapter;
  paragraphs: Paragraph[] | undefined;
  loading: boolean;
  annotationsByParagraph: Map<string, Annotation[]>;
  activeAnnotationId: string | null;
  onAnnotationClick: (annotationId: string) => void;
}

export function ChapterSection({
  chapter,
  paragraphs,
  loading,
  annotationsByParagraph,
  activeAnnotationId,
  onAnnotationClick,
}: ChapterSectionProps) {
  const loaded = paragraphs !== undefined;

  return (
    <div id={`chapter-${chapter.id}`} data-chapter-section={chapter.id}>
      {chapter.title && (
        <h2 className="text-xl font-bold mt-8 mb-6 first:mt-0" style={{ fontFamily: 'inherit' }}>
          {chapter.title}
        </h2>
      )}

      {loaded ? (
        paragraphs.map((paragraph) => (
          <ParagraphBlock
            key={paragraph.id}
            paragraph={paragraph}
            annotations={annotationsByParagraph.get(paragraph.id) || []}
            activeAnnotationId={activeAnnotationId}
            onAnnotationClick={onAnnotationClick}
          />
        ))
      ) : (
        <div
          className="flex items-start justify-center pt-10"
          style={{
            minHeight: Math.max(chapter.paragraph_count, 1) * ESTIMATED_PARAGRAPH_HEIGHT,
          }}
        >
          {loading && (
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              加载章节内容...
            </span>
          )}
        </div>
      )}
    </div>
  );
}
