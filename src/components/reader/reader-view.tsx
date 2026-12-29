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
import { SpeechPlayerBar } from './speech-controls';
import { AnnotationSidebar } from './annotation-sidebar';
import { AnnotationForm } from '@/components/annotations/annotation-form';
import { useAnnotationView, useOpenAnnotation } from '@/hooks/use-annotation-link';
import { useAnnotations } from '@/hooks/use-annotations';
import { useChapterParagraphs } from '@/hooks/use-chapter-paragraphs';
import { useTextSelection } from '@/hooks/use-text-selection';
import { useReaderSettings } from '@/hooks/use-reader-settings';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useImmersiveMode } from '@/hooks/use-immersive-mode';
import { useSpeechReader } from '@/hooks/use-speech-reader';
import { ImmersiveExitButton } from '@/components/layout/immersive-exit-button';
import { useAuth } from '@/components/providers/auth-provider';
import { toast } from 'sonner';
import type { OfflineDocument } from '@/lib/offline-db';
import type { Document, Chapter, AnnotationVisibility, LangMode, TextSelection } from '@/lib/types';

interface ReaderViewProps {
  document: Document;
  chapters: Chapter[];
  offlineBundle?: OfflineDocument | null;
}

export function ReaderView({ document, chapters, offlineBundle }: ReaderViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const contentRef = useRef<HTMLDivElement>(null);
  const { settings, updateSettings } = useReaderSettings();
  const { selection, clearSelection } = useTextSelection();
  const {
    linkedId, loading, annotations,
    annotationsByParagraph,
    createAnnotation,
    canCreateAnnotations,
    deleteAnnotation,
    toggleLike,
  } = useAnnotations(document.id, offlineBundle);
  const { paragraphsByChapter, loadingChapters, loadChapter } =
    useChapterParagraphs(chapters, offlineBundle);

  // Markdown documents store raw Markdown in paragraph content → render it as
  // Markdown. (Previously also keyed off a `bookhub` tag, now removed in favor
  // of the format field so source-specific tags aren't needed at runtime.)
  const renderMarkdown = document.format === 'markdown';

  const isMobile = useIsMobile();
  // The table of contents lives in a persistent left sidebar (shown by default).
  const [showChapterNav, setShowChapterNav] = useState(!isMobile);
  // The annotation sidebar shows by default as a floating overlay (it never
  // reflows the reading column, so the article stays put for comparison).
  // Individual note cards render compressed; only the card matching the clicked
  // highlight expands, so the rest stay compact and the text/note stay aligned.
  const [showAnnotationSidebar, setShowAnnotationSidebar] = useState(!isMobile);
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
  const { immersive, setImmersive } = useImmersiveMode();
  // Outside immersive mode the chrome is always visible. Inside it, a tap on
  // the reading surface temporarily reveals the bars (no effect needed).
  const [chromeRevealed, setChromeRevealed] = useState(false);
  const chromeVisible = !immersive || chromeRevealed;
  const [showSearch, setShowSearch] = useState(false);
  const showTopBar = !isMobile || chromeVisible;

  const handleToggleImmersive = useCallback(() => {
    const next = !immersive;
    if (next) {
      setShowChapterNav(false);
      setShowAnnotationSidebar(false);
      setShowSearch(false);
    }
    setImmersive(next);
    setChromeRevealed(false);
  }, [immersive, setImmersive]);

  const handleExitImmersive = useCallback(() => {
    setImmersive(false);
    setChromeRevealed(false);
  }, [setImmersive]);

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

  const speech = useSpeechReader(contentRef);
  const handleLangModeChange = useCallback((mode: LangMode) => {
    if (mode !== langMode && speech.status !== 'idle') {
      speech.stop();
      toast.info('语言已切换，请重新点击朗读');
    }
    setLangMode(mode);
  }, [langMode, speech]);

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
    if (!canCreateAnnotations) {
      toast.error('当前为只读模式，仅版主可发布批注');
      return;
    }
    try {
      for (const r of selection.ranges) {
        const saved = await createAnnotation({
          paragraph_id: r.paragraphId,
          document_id: document.id,
          start_offset: r.startOffset,
          end_offset: r.endOffset,
          highlighted_text: r.text,
          comment: '',
          type: 'highlight',
          visibility: 'private',
          color,
        });
        if (!saved) throw new Error('Save failed');
      }
      clearSelection();
    } catch {
      toast.error('批注保存失败，请重试');
    }
  }, [selection, user, canCreateAnnotations, requireLogin, createAnnotation, document.id, clearSelection]);

  const handleComment = useCallback(() => {
    if (!selection) return;
    if (!user) {
      requireLogin();
      return;
    }
    if (!canCreateAnnotations) {
      toast.error('当前为只读模式，仅版主可发布批注');
      return;
    }
    // Snapshot the selection BEFORE opening the form. The form's textarea
    // autoFocus will collapse the live selection, so we can't rely on it.
    setSavedSelection(selection);
    setShowAnnotationForm(true);
  }, [selection, user, canCreateAnnotations, requireLogin]);

  const handleSubmitComment = useCallback(async (comment: string, visibility: AnnotationVisibility) => {
    // Use the saved snapshot, not the live selection (which was collapsed
    // by the form's autoFocus).
    const sel = savedSelection;
    if (!sel) return;
    if (!user) {
      requireLogin();
      return;
    }
    if (!canCreateAnnotations) {
      toast.error('当前为只读模式，仅版主可发布批注');
      return;
    }
    try {
      for (const r of sel.ranges) {
        const saved = await createAnnotation({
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
        if (!saved) throw new Error('Save failed');
      }
      setShowAnnotationForm(false);
      setSavedSelection(null);
      clearSelection();
    } catch {
      toast.error('批注保存失败，请重试');
    }
  }, [savedSelection, user, canCreateAnnotations, requireLogin, createAnnotation, document.id, selectedColor, clearSelection]);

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
    // Keep visible chapters and deep links ahead of background requests.
    // Finish the rest in pairs so search and read-aloud still get the book.
    let stopped = false;
    const background = setTimeout(async () => {
      for (let i = 2; i < chapters.length && !stopped; i += 2) {
        await Promise.all(chapters.slice(i, i + 2).map(ch => loadChapter(ch.id)));
      }
    }, 1200);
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
      stopped = true;
      clearTimeout(background);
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
      setChromeRevealed((v) => !v);
    },
    [selection]
  );

  const recordView = useAnnotationView(linkedId);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const handleSidebarAnnotationClick = useCallback((id: string) => {
    setActiveAnnotationId(id);
    setPendingId(id);
    if (isMobile) setShowChapterNav(false);
    setShowAnnotationSidebar(true);
  }, [isMobile]);

  useOpenAnnotation(linkedId, annotations, loading, (annotation) => {
    if (!annotation.paragraph_id) {
      toast.info('无法定位该段落');
      return;
    }
    handleSidebarAnnotationClick(annotation.id);
  });

  // The requested chapter may already be in flight. Wait for React to render
  // it instead of assuming it will be ready within a fixed number of frames.
  useEffect(() => {
    if (!pendingId) return;
    const target = annotations.find(a => a.id === pendingId);
    const chapterId = target?.paragraph?.chapter_id;
    if (chapterId && !paragraphsByChapter.has(chapterId)) {
      void loadChapter(chapterId);
      return;
    }
    const frame = requestAnimationFrame(() => {
      const root = contentRef.current;
      const paragraph = root?.querySelector(`[data-paragraph-id="${target?.paragraph_id}"]`);
      const mark = paragraph?.querySelector(`[data-annotation-id="${pendingId}"]`);
      if (mark) {
        mark.scrollIntoView({ block: 'center' });
        recordView(pendingId);
      } else if (!paragraph && langMode !== 'both' && chapterId &&
          paragraphsByChapter.get(chapterId)?.some(p => p.id === target?.paragraph_id)) {
        toast.info('当前语言未显示这段原文', {
          action: { label: '显示双语', onClick: () => {
            setLangMode('both');
            handleSidebarAnnotationClick(pendingId);
          } },
        });
      } else {
        paragraph?.scrollIntoView({ block: 'center' });
        toast.info('未能定位原句，请核对批注摘录');
      }
      setPendingId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingId, annotations, paragraphsByChapter, loadChapter, langMode, recordView, handleSidebarAnnotationClick]);

  // Reading surface follows the global theme (mode + accent) — picked up via
  // CSS variables (e.g. .accent-sepia tints --background). No per-doc override.
  const readerSurface = 'bg-background text-foreground';

  return (
    <div className={cn('h-dvh flex flex-col', readerSurface)}>
      {/* Toolbar — hidden on mobile until the reading surface is tapped */}
      {showTopBar && (
        <ReaderToolbar
          document={document}
          settings={settings}
          langMode={langMode}
          onLangModeChange={handleLangModeChange}
          onUpdateSettings={updateSettings}
          onToggleChapterNav={() => setShowChapterNav((v) => !v)}
          onToggleAnnotations={() => setShowAnnotationSidebar((v) => !v)}
          onToggleImmersive={handleToggleImmersive}
          onBack={handleBack}
          showChapterNav={showChapterNav}
          showAnnotationSidebar={showAnnotationSidebar}
          immersive={immersive}
          speech={speech}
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
            className="reader-content max-w-3xl mx-auto px-5 py-6 md:px-8 md:py-10 min-w-0 break-words"
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
              fontFamily: settings.fontFamily === 'serif'
                ? "Georgia, 'Songti SC', 'Noto Serif SC', 'Source Han Serif SC', serif"
                : "var(--font-geist-sans), 'PingFang SC', sans-serif",
            }}
          >
            {document.description?.trim() && (
              <section
                className="mb-8 rounded-xl border border-border/60 bg-muted/40 px-4 py-4 md:px-5 md:py-5"
                aria-label="文章摘要"
              >
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground">
                  <span className="inline-block h-3.5 w-0.5 rounded-full bg-primary" />
                  文章摘要{langMode === 'eng' ? '（中文）' : ''}
                </div>
                <p className="text-sm leading-relaxed text-foreground/85 md:text-[0.95em]">
                  {document.description.trim()}
                </p>
              </section>
            )}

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
        open={isMobile && showChapterNav}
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
        open={isMobile && showAnnotationSidebar}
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

      {isMobile && chromeVisible && (
        <MobileReaderBar
          onCatalog={() => setShowChapterNav((v) => !v)}
          onSearch={() => setShowSearch(true)}
          onFontDec={() => updateSettings({ fontSize: Math.max(14, settings.fontSize - 1) })}
          onFontInc={() => updateSettings({ fontSize: Math.min(24, settings.fontSize + 1) })}
          onAnnotations={() => setShowAnnotationSidebar((v) => !v)}
          immersive={immersive}
          onToggleImmersive={handleToggleImmersive}
          speech={speech}
        />
      )}

      <SpeechPlayerBar speech={speech} />

      {isMobile && immersive && !chromeVisible && (
        <ImmersiveExitButton onClick={handleExitImmersive} />
      )}

      <MobileSearchOverlay open={showSearch} onClose={() => setShowSearch(false)} />

      {/* Text selection menu */}
      {selection && !showAnnotationForm && (
        <TextSelectionMenu
          rect={selection.rect}
          isLoggedIn={!!user}
          canAnnotate={canCreateAnnotations}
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
          privateOnly={document.visibility !== 'public' || document.status !== 'published'}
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
