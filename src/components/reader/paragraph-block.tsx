'use client';

import { useMemo, useCallback, useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Components } from 'react-markdown';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { MessageSquare } from 'lucide-react';
import type { Paragraph, Annotation } from '@/lib/types';
import {
  getWikiLinkIndex,
  getCachedWikiLinkIndex,
  resolveWikiHref,
  type WikiLinkIndex,
} from '@/lib/wiki-links';

// Unified highlight style: a single translucent primary tint + underline.
// Per-role colours used to live here but made the reading column noisy once
// multiple AI roles annotated the same paragraph — role colour is now
// conveyed only on the sidebar avatar/card, never on the highlight itself.
const HIGHLIGHT_UNIFIED =
  'bg-primary/15 border-b-2 border-primary/40 text-inherit rounded-sm';
const HIGHLIGHT_ACTIVE =
  'bg-primary/30 ring-2 ring-primary ring-offset-1';

// When a single paragraph carries this many annotations, rendering each as a
// separate highlight turns the sentence into confetti. Instead we collapse
// them into a single persistent badge — click to expand all highlights.
const DENSITY_THRESHOLD = 3;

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
  /** Render `content` as Markdown (bookhub-imported docs store raw markdown). */
  markdown?: boolean;
}

/** Offset range covered by an annotation, into the paragraph's *visible* text. */
interface AnnRange {
  id: string;
  color: string;
  start: number;
  end: number;
}

/**
 * rehype plugin: wrap annotation ranges in <mark> elements.
 *
 * The annotation offsets are computed (at selection time, see
 * `use-text-selection.ts` / `getTextOffset`) against the paragraph's rendered
 * *visible* text in document order. This plugin walks the hast text nodes in
 * the same document order, so the offsets line up regardless of the markdown
 * markup around them.
 */
function rehypeAnnotate(ranges: AnnRange[]) {
  return (tree: unknown) => {
    if (!ranges || ranges.length === 0) return;
    let offset = 0;

    const walk = (node: { children?: unknown[] } & Record<string, unknown>) => {
      const children = node.children;
      if (!Array.isArray(children) || children.length === 0) return;
      const next: unknown[] = [];

      for (const raw of children) {
        const child = raw as {
          type?: string;
          value?: string;
          children?: unknown[];
        } & Record<string, unknown>;

        if (child.type === 'text') {
          const value = child.value ?? '';
          const nodeStart = offset;
          const nodeEnd = offset + value.length;
          const overlapping = ranges.some(
            (r) => r.start < nodeEnd && r.end > nodeStart
          );

          if (!overlapping) {
            next.push(child);
          } else {
            // Collect cut points inside this text node.
            const pts = new Set<number>([0, value.length]);
            for (const r of ranges) {
              if (r.start < nodeEnd && r.end > nodeStart) {
                pts.add(Math.max(0, r.start - nodeStart));
                pts.add(Math.min(value.length, r.end - nodeStart));
              }
            }
            const cuts = [...pts].sort((a, b) => a - b);
            for (let k = 0; k < cuts.length - 1; k++) {
              const a = cuts[k];
              const b = cuts[k + 1];
              if (b <= a) continue;
              const segText = value.slice(a, b);
              const absStart = nodeStart + a;
              const absEnd = nodeStart + b;
              const cover = ranges.filter(
                (r) => r.start < absEnd && r.end > absStart
              );
              if (cover.length === 0) {
                next.push({ type: 'text', value: segText });
              } else {
                next.push({
                  type: 'element',
                  tagName: 'mark',
                  properties: {
                    dataAnnIds: cover.map((r) => r.id).join(','),
                    dataColor: cover[0].color || '#FBBF24',
                  },
                  children: [{ type: 'text', value: segText }],
                });
              }
            }
          }
          offset = nodeEnd;
        } else if (child.type === 'element') {
          walk(child);
          next.push(child);
        } else {
          next.push(child);
        }
      }

      node.children = next;
    };

    walk(tree as { children?: unknown[] } & Record<string, unknown>);
  };
}

/**
 * Normalise Obsidian-only syntax that standard markdown/gfm can't render:
 * `[[target|display]]` / `[[target]]` wikilinks and `![[embed]]` embeds.
 *
 * When a wiki-link index is available, resolvable wikilinks become standard
 * markdown links to the in-app wiki page (`/wiki/<space>/<slug>`); unresolved
 * targets degrade to their display text. The rendered *visible* text is
 * identical either way, so annotation offsets are unaffected.
 */
function normalizeObsidian(md: string, index: WikiLinkIndex | null): string {
  return md
    .replace(/!\[\[([^\]]+)\]\]/g, (_m, inner: string) => {
      const name = inner.split('|')[0].split('/').pop() || inner;
      return name;
    })
    .replace(/\[\[([^\]]+)\]\]/g, (_m, inner: string) => {
      const parts = inner.split('|');
      const target = parts[0];
      const display =
        parts.length > 1 ? parts[1] : target.split('/').pop() || target;
      const href = resolveWikiHref(index, target.split('/').pop() || target);
      return href ? `[${display}](${href})` : display;
    });
}

/** Load (once per session) the wiki-link resolution index. */
function useWikiLinkIndex(enabled: boolean): WikiLinkIndex | null {
  const [index, setIndex] = useState<WikiLinkIndex | null>(
    getCachedWikiLinkIndex()
  );
  useEffect(() => {
    if (!enabled || index) return;
    let alive = true;
    getWikiLinkIndex().then((idx) => {
      if (alive && idx) setIndex(idx);
    });
    return () => {
      alive = false;
    };
  }, [enabled, index]);
  return index;
}

export function ParagraphBlock({
  paragraph,
  annotations,
  activeAnnotationId,
  onAnnotationClick,
  markdown = false,
}: ParagraphBlockProps) {
  const annotationCount = annotations.length;
  const [densityExpanded, setDensityExpanded] = useState(false);
  // When a paragraph is densely annotated, hide per-range highlights and show
  // a single persistent badge instead. Expanding restores normal rendering.
  const dense = annotationCount >= DENSITY_THRESHOLD && !densityExpanded;

  // -------- Markdown rendering path (bookhub docs) --------
  const wikiIndex = useWikiLinkIndex(
    markdown && paragraph.content.includes('[[')
  );
  const mdSource = useMemo(
    () =>
      markdown
        ? normalizeObsidian(paragraph.content, wikiIndex)
        : paragraph.content,
    [markdown, paragraph.content, wikiIndex]
  );

  const annRanges = useMemo<AnnRange[]>(() => {
    if (!markdown || dense) return [];
    return annotations
      .map((a) => ({
        id: a.id,
        color: a.color || '#FBBF24',
        start: Math.max(0, a.start_offset ?? 0),
        end: a.end_offset ?? 0,
      }))
      .filter((r) => r.end > r.start)
      .sort((a, b) => a.start - b.start);
  }, [markdown, dense, annotations]);

  const mdComponents = useMemo<Components>(
    () => ({
      img: ({ node: _node, ...props }) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          {...props}
          alt={props.alt || ''}
          className="my-4 max-w-full h-auto rounded-lg border border-border"
          loading="lazy"
        />
      ),
      a: ({ node: _node, href, ...props }) => {
        // Internal wiki links navigate in-app and get a subtle term style;
        // external links keep opening in a new tab.
        if (href && href.startsWith('/wiki/')) {
          return (
            <Link
              href={href}
              {...props}
              className="text-primary/90 underline decoration-dotted underline-offset-2 hover:text-primary hover:decoration-solid"
              onClick={(e) => e.stopPropagation()}
            />
          );
        }
        return (
          <a {...props} href={href} target="_blank" rel="noopener noreferrer" />
        );
      },
      mark: ({ node, children }) => {
        const props = (node?.properties || {}) as Record<string, unknown>;
        const ids = String(props.dataAnnIds ?? '')
          .split(',')
          .filter(Boolean);
        const isActive =
          activeAnnotationId != null && ids.includes(activeAnnotationId);
        return (
          <mark
            className={cn(
              HIGHLIGHT_UNIFIED,
              'cursor-pointer',
              isActive && HIGHLIGHT_ACTIVE
            )}
            onClick={() => ids[0] && onAnnotationClick(ids[0])}
          >
            {children}
          </mark>
        );
      },
    }),
    [activeAnnotationId, onAnnotationClick]
  );

  // -------- Plain-text rendering path (offset-highlighted spans) --------
  const segments = useMemo(() => {
    if (markdown) return [];
    // Dense paragraphs collapse to a single plain segment so highlights
    // don't turn the text into confetti; the badge handles discovery.
    if (dense || annotations.length === 0) {
      return [{ text: paragraph.content, annotations: [], isHighlighted: false }];
    }

    const text = paragraph.content;
    const charAnnotations: Annotation[][] = Array.from(
      { length: text.length },
      () => []
    );

    annotations.forEach((ann) => {
      const start = Math.max(0, ann.start_offset ?? 0);
      const end = Math.min(text.length, ann.end_offset ?? 0);
      for (let i = start; i < end; i++) {
        charAnnotations[i].push(ann);
      }
    });

    const result: TextSegment[] = [];
    let currentAnns: Annotation[] = [];
    let currentText = '';

    for (let i = 0; i < text.length; i++) {
      const anns = charAnnotations[i];
      const annsKey = anns.map((a) => a.id).sort().join(',');
      const currentKey = currentAnns.map((a) => a.id).sort().join(',');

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
  }, [markdown, dense, paragraph.content, annotations]);

  const handleHighlightClick = useCallback(
    (anns: Annotation[]) => {
      if (anns.length > 0) {
        onAnnotationClick(anns[0].id);
      }
    },
    [onAnnotationClick]
  );

  const badge = annotationCount > 0 && (
    <button
      className={cn(
        'absolute top-0 flex items-center gap-0.5 text-xs transition-all duration-200',
        dense
          ? '-right-10 opacity-100 bg-primary/15 text-primary px-1.5 py-0.5 rounded-full border border-primary/30 hover:bg-primary/25'
          : '-right-8 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-primary'
      )}
      onClick={() => {
        if (dense) setDensityExpanded(true);
        onAnnotationClick(annotations[0].id);
      }}
      title={dense ? `本段有 ${annotationCount} 条批注，点击展开` : `${annotationCount} 条批注`}
    >
      <MessageSquare className="h-3 w-3" />
      <span>{annotationCount}</span>
    </button>
  );

  // ================= Markdown =================
  if (markdown) {
    return (
      <div className="relative group" data-paragraph-id={paragraph.id}>
        <div data-text-content>
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[[rehypeAnnotate, annRanges]]}
            components={mdComponents}
          >
            {mdSource}
          </ReactMarkdown>
        </div>
        {badge}
      </div>
    );
  }

  // ================= Plain text =================
  // Standalone image paragraphs (legacy path; e.g. imported book images).
  // Supports absolute http(s) URLs and root-relative paths used by local static assets.
  const imageMatch = /^\s*!\[([^\]]*)\]\((https?:\/\/[^)\s"]+|\/[^)\s"]+)\)\s*$/.exec(
    paragraph.content
  );
  if (imageMatch) {
    const alt = imageMatch[1];
    const src = imageMatch[2];
    return (
      <div className="relative group" data-paragraph-id={paragraph.id}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className="my-4 max-w-full h-auto rounded-lg border border-border"
          loading="lazy"
        />
        {badge}
      </div>
    );
  }

  return (
    <div className="relative group" data-paragraph-id={paragraph.id}>
      <p className="relative" data-text-content>
        {segments.map((segment, i) => {
          if (!segment.isHighlighted) {
            return <span key={i}>{segment.text}</span>;
          }

          const isActive = segment.annotations.some(
            (a) => a.id === activeAnnotationId
          );

          return (
            <mark
              key={i}
              className={cn(
                HIGHLIGHT_UNIFIED,
                'cursor-pointer',
                isActive && HIGHLIGHT_ACTIVE
              )}
              onClick={() => handleHighlightClick(segment.annotations)}
            >
              {segment.text}
            </mark>
          );
        })}
      </p>
      {badge}
    </div>
  );
}
