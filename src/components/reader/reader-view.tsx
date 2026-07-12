'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { ChapterNav } from './chapter-nav';
import { ReaderToolbar } from './reader-toolbar';
import { ChapterSection } from './chapter-section';
import { TextSelectionMenu } from './text-selection-menu';
import { AnnotationSidebar } from './annotation-sidebar';
import { AnnotationForm } from '@/components/annotations/annotation-form';
import { useAnnotations } from '@/hooks/use-annotations';
import { useChapterParagraphs } from '@/hooks/use-chapter-paragraphs';
import { useTextSelection } from '@/hooks/use-text-selection';
import { useReaderSettings } from '@/hooks/use-reader-settings';
import type { Document, Chapter, AnnotationVisibility } from '@/lib/types';

interface ReaderViewProps {
  document: Document;
  chapters: Chapter[];
}

export function ReaderView({ document, chapters }: ReaderViewProps) {
  const router = useRouter();
  const contentRef = useRef<HTMLDivElement>(null);
  const { settings, updateSettings } = useReaderSettings();
  const { selection, clearSelection } = useTextSelection();
  const {
    annotations,
    annotationsByParagraph,
    createAnnotation,
    deleteAnnotation,
    toggleLike,
  } = useAnnotations(document.id);
  const { paragraphsByChapter, loadingChapters, loadChapter } =
    useChapterParagraphs(chapters);

  const [showChapterNav, setShowChapterNav] = useState(false);
  // Public-library books open with the community discussion visible
  const [showAnnotationSidebar, setShowAnnotationSidebar] = useState(
    document.visibility === 'public'
  );
  const [showAnnotationForm, setShowAnnotationForm] = useState(false);
  const [selectedColor, setSelectedColor] = useState('#FBBF24');
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);

  const handleHighlight = useCallback(async (color: string) => {
    if (!selection) return;
    await createAnnotation({
      paragraph_id: selection.paragraphId,
      document_id: document.id,
      start_offset: selection.startOffset,
      end_offset: selection.endOffset,
      highlighted_text: selection.selectedText,
      comment: '',
      type: 'highlight',
      visibility: 'public' as AnnotationVisibility,
      color,
    });
    clearSelection();
  }, [selection, createAnnotation, document.id, clearSelection]);

  const handleComment = useCallback(() => {
    if (!selection) return;
    setShowAnnotationForm(true);
  }, [selection]);

  const handleSubmitComment = useCallback(async (comment: string, visibility: AnnotationVisibility) => {
    if (!selection) return;
    await createAnnotation({
      paragraph_id: selection.paragraphId,
      document_id: document.id,
      start_offset: selection.startOffset,
      end_offset: selection.endOffset,
      highlighted_text: selection.selectedText,
      comment,
      type: 'comment',
      visibility,
      color: selectedColor,
    });
    setShowAnnotationForm(false);
    clearSelection();
  }, [selection, createAnnotation, document.id, selectedColor, clearSelection]);

  // Load any chapter whose section is within PRELOAD_MARGIN of the visible
  // area. Scroll-position based (not IntersectionObserver) so it also works
  // in environments where observer callbacks are throttled or suppressed.
  const checkVisibleChapters = useCallback(() => {
    const scroller = contentRef.current;
    if (!scroller) return;
    const PRELOAD_MARGIN = 1200;
    const viewTop = scroller.getBoundingClientRect().top - PRELOAD_MARGIN;
    const viewBottom = viewTop + scroller.clientHeight + PRELOAD_MARGIN * 2;

    for (const chapter of chapters) {
      const el = window.document.getElementById(`chapter-${chapter.id}`);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.bottom >= viewTop && rect.top <= viewBottom) {
        loadChapter(chapter.id); // no-op if already loaded or in flight
      }
    }
  }, [chapters, loadChapter]);

  useEffect(() => {
    const scroller = contentRef.current;
    if (!scroller) return;
    // setTimeout (not rAF) so loading also works when the document is
    // hidden/backgrounded, where rAF callbacks are suspended
    let pending: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (pending) return;
      pending = setTimeout(() => {
        pending = null;
        checkVisibleChapters();
      }, 120);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    checkVisibleChapters();
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (pending) clearTimeout(pending);
    };
  }, [checkVisibleChapters]);

  // A finished load can shrink/grow layout and pull the next chapter into
  // range (e.g. a run of very short chapters) — re-check after each change.
  useEffect(() => {
    checkVisibleChapters();
  }, [paragraphsByChapter, checkVisibleChapters]);

  const handleScrollToChapter = useCallback((chapterId: string) => {
    loadChapter(chapterId);
    const el = window.document.getElementById(`chapter-${chapterId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setShowChapterNav(false);
  }, [loadChapter]);

  // Retry until the paragraph exists in the DOM (its chapter may still be rendering)
  const scrollToParagraph = useCallback((paragraphId: string) => {
    let attempts = 0;
    const tryScroll = () => {
      const el = window.document.querySelector(`[data-paragraph-id="${paragraphId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (attempts++ < 30) {
        requestAnimationFrame(tryScroll);
      }
    };
    tryScroll();
  }, []);

  const handleSidebarAnnotationClick = useCallback(
    async (id: string, paragraphId: string) => {
      setActiveAnnotationId(id);
      const annotation = annotations.find((a) => a.id === id);
      const chapterId = annotation?.paragraph?.chapter_id;
      if (chapterId) {
        await loadChapter(chapterId);
      }
      scrollToParagraph(paragraphId);
    },
    [annotations, loadChapter, scrollToParagraph]
  );

  const themeClasses = {
    light: 'bg-white text-zinc-900',
    dark: 'bg-[#111111] text-[#E5E5E5]',
    sepia: 'bg-[#F5E6D3] text-[#5C4033]',
  };

  return (
    <div className={cn('h-screen flex flex-col', themeClasses[settings.theme])}>
      {/* Toolbar */}
      <ReaderToolbar
        document={document}
        settings={settings}
        onUpdateSettings={updateSettings}
        onToggleChapterNav={() => setShowChapterNav(!showChapterNav)}
        onToggleAnnotations={() => setShowAnnotationSidebar(!showAnnotationSidebar)}
        onBack={() => router.back()}
      />

      <div className="flex-1 flex overflow-hidden">
        {/* Chapter Nav */}
        {showChapterNav && (
          <ChapterNav
            chapters={chapters}
            onSelectChapter={handleScrollToChapter}
            onClose={() => setShowChapterNav(false)}
          />
        )}

        {/* Main reading area */}
        <div className="flex-1 overflow-y-auto" ref={contentRef}>
          <div
            className="reader-content max-w-3xl mx-auto px-6 py-8"
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
              fontFamily: settings.fontFamily === 'serif'
                ? "Georgia, 'Noto Serif SC', 'Source Han Serif SC', serif"
                : "'Inter', sans-serif",
            }}
          >
            {chapters.map((chapter) => (
              <ChapterSection
                key={chapter.id}
                chapter={chapter}
                paragraphs={paragraphsByChapter.get(chapter.id)}
                loading={loadingChapters.has(chapter.id)}
                annotationsByParagraph={annotationsByParagraph}
                activeAnnotationId={activeAnnotationId}
                onAnnotationClick={(id) => {
                  setActiveAnnotationId(id);
                  setShowAnnotationSidebar(true);
                }}
              />
            ))}

            {/* End spacer */}
            <div className="h-32" />
          </div>
        </div>

        {/* Annotation sidebar */}
        {showAnnotationSidebar && (
          <AnnotationSidebar
            annotationsByParagraph={annotationsByParagraph}
            activeAnnotationId={activeAnnotationId}
            onAnnotationClick={handleSidebarAnnotationClick}
            onToggleLike={toggleLike}
            onDeleteAnnotation={deleteAnnotation}
            onClose={() => setShowAnnotationSidebar(false)}
          />
        )}
      </div>

      {/* Text selection menu */}
      {selection && !showAnnotationForm && (
        <TextSelectionMenu
          rect={selection.rect}
          onHighlight={handleHighlight}
          onComment={handleComment}
          onColorChange={setSelectedColor}
        />
      )}

      {/* Annotation form modal */}
      {showAnnotationForm && selection && (
        <AnnotationForm
          highlightedText={selection.selectedText}
          onSubmit={handleSubmitComment}
          onCancel={() => {
            setShowAnnotationForm(false);
            clearSelection();
          }}
          selectedColor={selectedColor}
          onColorChange={setSelectedColor}
        />
      )}
    </div>
  );
}
