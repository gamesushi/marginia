'use client';

import { useState, useRef, useCallback, useEffect, type MouseEvent as ReactMouseEvent } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { ChapterNav } from './chapter-nav';
import { ReaderToolbar } from './reader-toolbar';
import { ChapterSection } from './chapter-section';
import { TextSelectionMenu } from './text-selection-menu';
import { MobileDrawer } from './mobile-drawer';
import { MobileReaderBar } from './mobile-reader-bar';
import { MobileSearchOverlay } from './mobile-search';
import { AnnotationSidebar } from './annotation-sidebar';
import { AnnotationForm } from '@/components/annotations/annotation-form';
import { useAnnotations } from '@/hooks/use-annotations';
import { useChapterParagraphs } from '@/hooks/use-chapter-paragraphs';
import { useTextSelection } from '@/hooks/use-text-selection';
import { useReaderSettings } from '@/hooks/use-reader-settings';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useAuth } from '@/components/providers/auth-provider';
import { toast } from 'sonner';
import type { Document, Chapter, AnnotationVisibility, LangMode, TextSelection } from '@/lib/types';

interface ReaderViewProps {
  document: Document;
  chapters: Chapter[];
}

export function ReaderView({ document, chapters }: ReaderViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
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

  // bookhub-imported docs store raw Markdown in paragraph content → render it.
  // Also render any document whose format is 'markdown' (e.g. zelda imports) as Markdown.
  const renderMarkdown =
    (document.tags || []).includes('bookhub') || document.format === 'markdown';

  // The table of contents lives in a persistent left sidebar (shown by default).
  const [showChapterNav, setShowChapterNav] = useState(true);
  // The annotation sidebar shows by default as a floating overlay (it never
  // reflows the reading column, so the article stays put for comparison).
  // Individual note cards render compressed; only the card matching the clicked
  // highlight expands, so the rest stay compact and the text/note stay aligned.
  const [showAnnotationSidebar, setShowAnnotationSidebar] = useState(true);
  // Keep the annotation sidebar mounted (as a collapsed rail) instead of
  // fully unmounting it, so re-opening is always one click away.
  const annotationSidebarMounted =
    document.visibility === 'public' || annotations.length > 0 || showAnnotationSidebar;
  const [showAnnotationForm, setShowAnnotationForm] = useState(false);
  // Snapshot of the selection taken when the user clicks "评论". The annotation
  // form uses THIS, not the live `selection`, because the form's textarea
  // autoFocus collapses the text selection → selectionchange debounce clears
  // `selection` 250ms later. Without a snapshot the form would flash and
  // disappear. The snapshot is cleared on submit/cancel.
  const [savedSelection, setSavedSelection] = useState<TextSelection | null>(null);
  const [selectedColor, setSelectedColor] = useState('#FBBF24');
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  // Mobile WeChat-Reading-style chrome: top toolbar + side panels collapse on
  // phones and tapping the reading surface toggles them. The bottom bar stays
  // visible so reading controls are always one tap away.
  const isMobile = useIsMobile();
  const [chromeVisible, setChromeVisible] = useState(true);
  const [showSearch, setShowSearch] = useState(false);
  const showTopBar = !isMobile || chromeVisible;

  // Desktop defaults both panels open; on mobile that would spawn two
  // overlapping drawers that bury the reading surface.  Auto-close them
  // once the mobile breakpoint resolves so the user lands on a clean view.
  useEffect(() => {
    if (isMobile) {
      setShowChapterNav(false);
      setShowAnnotationSidebar(false);
    }
  }, [isMobile]);
  // Language view mode for `:::lang` fenced blocks (persisted)
  const [langMode, setLangMode] = useState<LangMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('margin:langMode');
      if (saved === 'chs' || saved === 'eng' || saved === 'jpn' || saved === 'both') return saved;
    }
    return 'both';
  });
  useEffect(() => {
    window.localStorage.setItem('margin:langMode', langMode);
  }, [langMode]);

  const requireLogin = useCallback(() => {
    toast.error('请先登录后再批注');
    router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
  }, [router, pathname]);

  const handleHighlight = useCallback(async (color: string) => {
    if (!selection) return;
    if (!user) {
      requireLogin();
      return;
    }
    try {
      for (const r of selection.ranges) {
        await createAnnotation({
          paragraph_id: r.paragraphId,
          document_id: document.id,
          start_offset: r.startOffset,
          end_offset: r.endOffset,
          highlighted_text: r.text,
          comment: '',
          type: 'highlight',
          visibility: 'public' as AnnotationVisibility,
          color,
        });
      }
      clearSelection();
    } catch {
      toast.error('批注保存失败，请重试');
    }
  }, [selection, user, requireLogin, createAnnotation, document.id, clearSelection]);

  const handleComment = useCallback(() => {
    if (!selection) return;
    if (!user) {
      requireLogin();
      return;
    }
    // Snapshot the selection BEFORE opening the form. The form's textarea
    // autoFocus will collapse the live selection, so we can't rely on it.
    setSavedSelection(selection);
    setShowAnnotationForm(true);
  }, [selection, user, requireLogin]);

  const handleSubmitComment = useCallback(async (comment: string, visibility: AnnotationVisibility) => {
    // Use the saved snapshot, not the live selection (which was collapsed
    // by the form's autoFocus).
    const sel = savedSelection;
    if (!sel) return;
    if (!user) {
      requireLogin();
      return;
    }
    try {
      for (const r of sel.ranges) {
        await createAnnotation({
          paragraph_id: r.paragraphId,
          document_id: document.id,
          start_offset: r.startOffset,
          end_offset: r.endOffset,
          highlighted_text: r.text,
          comment,
          type: 'comment',
          visibility,
          color: selectedColor,
        });
      }
      setShowAnnotationForm(false);
      setSavedSelection(null);
      clearSelection();
    } catch {
      toast.error('批注保存失败，请重试');
    }
  }, [savedSelection, user, requireLogin, createAnnotation, document.id, selectedColor, clearSelection]);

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
    // Eagerly kick off loads for EVERY chapter on mount. For small docs (a
    // handful of chapters) this is cheaper than dealing with multi-screen
    // "loading…" placeholders when the user scrolls; for large docs the
    // hook's own in-flight tracking still de-duplicates.
    for (const ch of chapters) loadChapter(ch.id);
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
  }, [checkVisibleChapters, chapters, loadChapter]);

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
    // The TOC is a persistent sidebar — keep it open after picking a chapter.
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

  // Back: prefer SPA history; if the doc was opened directly (no history
  // e.g. pasted URL / preview link) fall back to the library.
  const handleBack = useCallback(() => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(document.visibility === 'public' ? '/library' : '/library?tab=mine');
    }
  }, [router, document.visibility]);

  // Tap-to-toggle chrome (mobile WeChat-reading mode). Ignore taps that are
  // really active text selections or interactions with links / buttons /
  // highlights, so the selection menu and controls keep working.
  const handleContentTap = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (selection) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      const target = e.target as HTMLElement;
      if (
        target.closest(
          'a, button, input, textarea, select, mark, [role="button"], [data-annotation-id]'
        )
      ) {
        return;
      }
      setChromeVisible((v) => !v);
    },
    [selection]
  );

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

  // Reading surface follows the global theme (mode + accent) — picked up via
  // CSS variables (e.g. .accent-sepia tints --background). No per-doc override.
  const readerSurface = 'bg-background text-foreground';

  return (
    <div className={cn('h-screen flex flex-col', readerSurface)}>
      {/* Toolbar — hidden on mobile until the reading surface is tapped */}
      {showTopBar && (
        <ReaderToolbar
          document={document}
          settings={settings}
          langMode={langMode}
          onLangModeChange={setLangMode}
          onUpdateSettings={updateSettings}
          onToggleChapterNav={() => setShowChapterNav((v) => !v)}
          onToggleAnnotations={() => setShowAnnotationSidebar((v) => !v)}
          onBack={handleBack}
          showChapterNav={showChapterNav}
          showAnnotationSidebar={showAnnotationSidebar}
        />
      )}

      <div className="flex-1 flex overflow-hidden relative">
        {/* Chapter Nav — persistent left sidebar, collapses to a thin rail */}
        {!isMobile && chapters.length > 0 && (
          <ChapterNav
            chapters={chapters}
            collapsed={!showChapterNav}
            onToggle={() => setShowChapterNav((v) => !v)}
            onSelectChapter={handleScrollToChapter}
          />
        )}

        {/* Main reading area. The annotation sidebar is an absolute overlay; we
            pad the right side by its width so the centered content column shifts
            left and never sits underneath the panel. */}
        <div
          className={cn(
            'flex-1 overflow-y-auto min-w-0 overflow-x-hidden',
            !isMobile && annotationSidebarMounted && (showAnnotationSidebar ? 'pr-80' : 'pr-9'),
            isMobile && 'pb-16'
          )}
          ref={contentRef}
          onClick={isMobile ? handleContentTap : undefined}
        >
          <div
            className="reader-content max-w-3xl mx-auto px-6 py-8 min-w-0 break-words"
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
                langMode={langMode}
                markdown={renderMarkdown}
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

        {/* Annotation sidebar — floats over the right edge as an overlay. The
            reading column is padded by the sidebar width so it stays clear and
            shifts left when the panel is open. */}
        {!isMobile && annotationSidebarMounted && (
          <div className="absolute top-0 right-0 bottom-0 z-20 flex">
            <AnnotationSidebar
              annotationsByParagraph={annotationsByParagraph}
              activeAnnotationId={activeAnnotationId}
              onAnnotationClick={handleSidebarAnnotationClick}
              onToggleLike={toggleLike}
              onDeleteAnnotation={deleteAnnotation}
              collapsed={!showAnnotationSidebar}
              onToggle={() => setShowAnnotationSidebar((v) => !v)}
            />
          </div>
        )}
      </div>

      {/* Mobile WeChat-style chrome: TOC + annotations become drawers, a
          persistent bottom bar carries the reading controls, and an in-page
          search overlay opens on demand. Desktop keeps its inline side panels
          (rendered above), so these only meaningfully mount on mobile. */}
      <MobileDrawer
        open={showChapterNav}
        side="left"
        widthClass="w-64"
        onClose={() => setShowChapterNav(false)}
      >
        <ChapterNav
          chapters={chapters}
          collapsed={false}
          onToggle={() => setShowChapterNav(false)}
          onSelectChapter={handleScrollToChapter}
        />
      </MobileDrawer>

      <MobileDrawer
        open={showAnnotationSidebar}
        side="right"
        widthClass="w-80"
        onClose={() => setShowAnnotationSidebar(false)}
      >
        <AnnotationSidebar
          annotationsByParagraph={annotationsByParagraph}
          activeAnnotationId={activeAnnotationId}
          onAnnotationClick={handleSidebarAnnotationClick}
          onToggleLike={toggleLike}
          onDeleteAnnotation={deleteAnnotation}
          collapsed={false}
          onToggle={() => setShowAnnotationSidebar(false)}
        />
      </MobileDrawer>

      <MobileReaderBar
        onCatalog={() => setShowChapterNav((v) => !v)}
        onSearch={() => setShowSearch(true)}
        onFontDec={() => updateSettings({ fontSize: Math.max(14, settings.fontSize - 1) })}
        onFontInc={() => updateSettings({ fontSize: Math.min(24, settings.fontSize + 1) })}
        onAnnotations={() => setShowAnnotationSidebar((v) => !v)}
      />

      <MobileSearchOverlay open={showSearch} onClose={() => setShowSearch(false)} />

      {/* Text selection menu */}
      {selection && !showAnnotationForm && (
        <TextSelectionMenu
          rect={selection.rect}
          isLoggedIn={!!user}
          onRequireLogin={requireLogin}
          onHighlight={handleHighlight}
          onComment={handleComment}
          onColorChange={setSelectedColor}
        />
      )}

      {/* Annotation form modal — uses savedSelection (snapshot taken when
          "评论" was clicked), NOT the live selection, because the form's
          textarea autoFocus collapses the text selection. */}
      {showAnnotationForm && savedSelection && (
        <AnnotationForm
          highlightedText={savedSelection.selectedText}
          onSubmit={handleSubmitComment}
          onCancel={() => {
            setShowAnnotationForm(false);
            setSavedSelection(null);
            clearSelection();
          }}
          selectedColor={selectedColor}
          onColorChange={setSelectedColor}
        />
      )}
    </div>
  );
}
