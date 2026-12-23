'use client';

import { Fragment } from 'react';
import { Loader2 } from 'lucide-react';
import { ParagraphBlock } from './paragraph-block';
import { langMatches } from '@/lib/lang-blocks';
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

const OPEN_RE = /^:::lang\s+([^\s]+)\s*$/;
const OPEN_INLINE_RE = /^:::lang\s+([^\s]+)\s+(.*)$/;
const CLOSE_RE = /^:::\s*$/;

/**
 * Scan line by line rather than paragraph by paragraph. The importer splits on
 * blank lines, so a closing fence followed immediately by the next opening
 * fence (very common: `:::\n:::lang chs`) lands in ONE paragraph. Treating that
 * paragraph as plain text was what leaked literal `:::lang chs` into the page.
 */
function buildRenderUnits(paragraphs: Paragraph[]): RenderUnit[] {
  const units: RenderUnit[] = [];
  let lang: string | null = null;
  let inner: Paragraph[] = [];

  const flushLang = () => {
    if (lang !== null) units.push({ kind: 'lang', lang, paragraphs: inner });
    lang = null;
    inner = [];
  };

  for (const p of paragraphs) {
    const lines = p.content.split('\n');
    let buffer: string[] = [];

    const flushBuffer = () => {
      if (buffer.length === 0) return;
      // Keep the original paragraph object (and its exact text) when no
      // markers were found inside it — annotation offsets stay valid.
      const isWhole = buffer.length === lines.length;
      const para = isWhole
        ? p
        : { ...p, content: buffer.join('\n').trim() };
      if (lang !== null) inner.push(para);
      else units.push({ kind: 'normal', paragraph: para });
      buffer = [];
    };

    for (const line of lines) {
      const trimmed = line.trim();
      const open = OPEN_RE.exec(trimmed) || OPEN_INLINE_RE.exec(trimmed);
      if (open) {
        flushBuffer();
        flushLang();
        lang = open[1];
        if (open[2]?.trim()) buffer.push(open[2]);
        continue;
      }
      if (CLOSE_RE.test(trimmed)) {
        flushBuffer();
        flushLang();
        continue;
      }
      buffer.push(line);
    }
    flushBuffer();
  }
  flushLang();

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
        <h2
          data-speech-heading={`chapter-${chapter.id}`}
          className="text-xl font-bold mt-8 mb-6 first:mt-0"
          style={{ fontFamily: 'inherit' }}
        >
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
          // `common` blocks (tables/figures) stay visible in every mode.
          if (!langMatches(unit.lang, langMode)) return null;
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
