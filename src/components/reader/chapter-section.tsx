'use client';

import { Fragment } from 'react';
import { Loader2 } from 'lucide-react';
import { ParagraphBlock } from './paragraph-block';
import type { Chapter, Paragraph, Annotation, LangMode } from '@/lib/types';

// Reasonable height for a "still loading" placeholder. Previously this was
// scaled to `chapter.paragraph_count * 96` so the scrollbar stayed accurate
// while a chapter loaded, but for large chapters (e.g. 61 paragraphs → 5856px)
// that produced a multi-screen blank that looked like a rendering bug. A fixed,
// visible loading block is a much better UX; any scrollbar jump when the real
// content arrives is minor compared to the previous giant void.
const LOADING_PLACEHOLDER_MIN_HEIGHT = '40vh';

/**
 * A `:::lang X ... :::` fenced block was split into 3 paragraphs at import
 * time (open marker / inner content / close marker). Re-group consecutive
 * paragraphs back into a single language unit so the reader can show only the
 * active language. Also handles the (rarer) whole-block-as-one-paragraph form.
 */
type RenderUnit =
  | { kind: 'normal'; paragraph: Paragraph }
  | { kind: 'lang'; lang: string; paragraphs: Paragraph[] };

const OPEN_RE = /^:::lang\s+(\w+)\s*$/;
const WHOLE_RE = /^:::lang\s+(\w+)\s*\n([\s\S]*?)\n:::\s*$/;
const CLOSE_RE = /^:::\s*$/;

function buildRenderUnits(paragraphs: Paragraph[]): RenderUnit[] {
  const units: RenderUnit[] = [];
  let i = 0;

  while (i < paragraphs.length) {
    const p = paragraphs[i];
    const trimmed = p.content.trim();
    const whole = WHOLE_RE.exec(trimmed);

    if (whole) {
      // Whole block survived as a single paragraph.
      const inner: Paragraph = { ...p, content: whole[2].trim() };
      units.push({ kind: 'lang', lang: whole[1], paragraphs: [inner] });
      i++;
      continue;
    }

    const open = OPEN_RE.exec(trimmed);
    if (open) {
      const lang = open[1];
      const inner: Paragraph[] = [];
      i++;
      while (i < paragraphs.length && !CLOSE_RE.test(paragraphs[i].content.trim())) {
        inner.push(paragraphs[i]);
        i++;
      }
      // Consume the closing `:::` marker (if present).
      if (i < paragraphs.length && CLOSE_RE.test(paragraphs[i].content.trim())) {
        i++;
      }
      units.push({ kind: 'lang', lang, paragraphs: inner });
      continue;
    }

    if (CLOSE_RE.test(trimmed)) {
      // Stray closing marker — skip.
      i++;
      continue;
    }

    units.push({ kind: 'normal', paragraph: p });
    i++;
  }

  return units;
}

interface ChapterSectionProps {
  chapter: Chapter;
  paragraphs: Paragraph[] | undefined;
  loading: boolean;
  langMode: LangMode;
  markdown?: boolean;
  annotationsByParagraph: Map<string, Annotation[]>;
  activeAnnotationId: string | null;
  onAnnotationClick: (annotationId: string) => void;
}

export function ChapterSection({
  chapter,
  paragraphs,
  loading,
  langMode,
  markdown = false,
  annotationsByParagraph,
  activeAnnotationId,
  onAnnotationClick,
}: ChapterSectionProps) {
  const loaded = paragraphs !== undefined;
  const units = paragraphs ? buildRenderUnits(paragraphs) : [];

  return (
    <div id={`chapter-${chapter.id}`} data-chapter-section={chapter.id}>
      {chapter.title && (
        <h2 className="text-xl font-bold mt-8 mb-6 first:mt-0" style={{ fontFamily: 'inherit' }}>
          {chapter.title}
        </h2>
      )}

      {loaded ? (
        units.map((unit, idx) => {
          if (unit.kind === 'normal') {
            return (
              <ParagraphBlock
                key={unit.paragraph.id}
                paragraph={unit.paragraph}
                markdown={markdown}
                annotations={annotationsByParagraph.get(unit.paragraph.id) || []}
                activeAnnotationId={activeAnnotationId}
                onAnnotationClick={onAnnotationClick}
              />
            );
          }

          // Language unit — only render when it matches the active mode.
          if (langMode !== 'both' && langMode !== unit.lang) {
            return null;
          }
          return (
            <Fragment key={`lang-${idx}`}>
              {unit.paragraphs.map((p) => (
                <ParagraphBlock
                  key={p.id}
                  paragraph={p}
                  markdown={markdown}
                  annotations={annotationsByParagraph.get(p.id) || []}
                  activeAnnotationId={activeAnnotationId}
                  onAnnotationClick={onAnnotationClick}
                />
              ))}
            </Fragment>
          );
        })
      ) : (
        <div
          className="flex flex-col items-center justify-center gap-2 py-8 text-sm text-muted-foreground"
          style={{ minHeight: LOADING_PLACEHOLDER_MIN_HEIGHT }}
        >
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>正在加载「{chapter.title || '该章节'}」…</span>
        </div>
      )}
    </div>
  );
}
