'use client';

import { useState, useRef, useCallback, useEffect, useMemo, type MouseEvent as ReactMouseEvent } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import {
  ArrowLeft,
  List,
  MessageSquare,
  Minus,
  Plus,
  Crop,
  Loader2,
  X,
  BookMarked,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AnnotationSidebar } from './annotation-sidebar';
import { TextSelectionMenu } from './text-selection-menu';
import { MobileDrawer } from './mobile-drawer';
import { MobileReaderBar } from './mobile-reader-bar';
import { MobileSearchOverlay } from './mobile-search';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useImmersiveMode } from '@/hooks/use-immersive-mode';
import { ImmersiveExitButton } from '@/components/layout/immersive-exit-button';
import { AnnotationForm } from '@/components/annotations/annotation-form';
import { PdfPageView, type NormRect } from './pdf-page';
import { useAnnotationView, useOpenAnnotation } from '@/hooks/use-annotation-link';
import { useAnnotations } from '@/hooks/use-annotations';
import { downloadDocument } from '@/lib/document-file';
import { getOfflinePdf, type OfflineDocument } from '@/lib/offline-db';
import { OfflineButton } from '@/components/offline/offline-button';
import { useWikiSpace } from '@/hooks/use-wiki-space';
import { useAuth } from '@/components/providers/auth-provider';
import { toast } from 'sonner';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Annotation, AnnotationVisibility, Document } from '@/lib/types';

interface OutlineItem {
  title: string;
  dest: unknown;
  depth: number;
}

/** A pending selection on a PDF page (text selection or drawn box) */
interface PdfSelection {
  pageNumber: number;
  text: string;
  bounding: NormRect;
  rects: NormRect[];
  /** Viewport rect the action menu anchors to */
  anchor: DOMRect;
}

interface PdfReaderProps {
  document: Document;
  offlineBundle?: OfflineDocument | null;
}

export function PdfReader({ document: doc, offlineBundle }: PdfReaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const containerRef = useRef<HTMLDivElement>(null);

  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [baseSize, setBaseSize] = useState<{ w: number; h: number } | null>(null);
  const [scale, setScale] = useState(1.2);
  const [currentPage, setCurrentPage] = useState(1);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [showOutline, setShowOutline] = useState(false);
  const isMobile = useIsMobile();
  const [showSidebar, setShowSidebar] = useState(!isMobile && doc.visibility === 'public');
  const [boxSelectMode, setBoxSelectMode] = useState(false);
  const [selection, setSelection] = useState<PdfSelection | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [selectedColor, setSelectedColor] = useState('#FBBF24');
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Mobile WeChat-Reading-style chrome: top toolbar + side panels collapse on
  // phones and tapping the page area toggles them. The bottom bar stays
  // visible so reading controls are always one tap away.
  const { immersive, setImmersive } = useImmersiveMode();
  const [chromeRevealed, setChromeRevealed] = useState(false);
  const chromeVisible = !immersive || chromeRevealed;
  const [showSearch, setShowSearch] = useState(false);
  const showTopBar = !isMobile || chromeVisible;

  const handleToggleImmersive = useCallback(() => {
    const next = !immersive;
    if (next) {
      setShowOutline(false);
      setShowSidebar(false);
      setShowSearch(false);
    }
    setImmersive(next);
    setChromeRevealed(false);
  }, [immersive, setImmersive]);

  const handleExitImmersive = useCallback(() => {
    setImmersive(false);
    setChromeRevealed(false);
  }, [setImmersive]);

  const requireLogin = useCallback(() => {
    toast.error('请先登录后再批注');
    router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
  }, [router, pathname]);

  const {
    linkedId, loading, annotations,
    annotationsByPage,
    createAnnotation,
    canCreateAnnotations,
    deleteAnnotation,
    toggleLike,
  } = useAnnotations(doc.id, offlineBundle);
  const wikiSpace = useWikiSpace(doc.id);

  // ---- Load the PDF ----
  useEffect(() => {
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;

    (async () => {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      // Prefer the cached PDF blob when reading offline.
      const cached = offlineBundle ? await getOfflinePdf(doc.id) : null;
      const file = cached || (await downloadDocument(doc.file_url));
      if (cancelled) return;
      loaded = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      if (cancelled) {
        void loaded.loadingTask.destroy();
        return;
      }
      setPdf(loaded);
      setNumPages(loaded.numPages);

      const firstPage = await loaded.getPage(1);
      if (cancelled) return;
      const vp = firstPage.getViewport({ scale: 1 });
      setBaseSize({ w: vp.width, h: vp.height });

      // Fit page width to the container on first load
      const containerWidth = containerRef.current?.clientWidth;
      if (containerWidth) {
        setScale(Math.min(1.6, Math.max(0.6, (containerWidth - 64) / vp.width)));
      }

      const rawOutline = await loaded.getOutline().catch(() => null);
      if (cancelled || !rawOutline) return;
      const flat: OutlineItem[] = [];
      const walk = (items: Array<{ title: string; dest: unknown; items?: unknown[] }>, depth: number) => {
        for (const item of items) {
          flat.push({ title: item.title, dest: item.dest, depth });
          if (item.items?.length && depth < 2) {
            walk(item.items as Array<{ title: string; dest: unknown; items?: unknown[] }>, depth + 1);
          }
        }
      };
      walk(rawOutline, 0);
      setOutline(flat);
    })().catch((err) => {
      console.error('Failed to load PDF:', err);
      if (!cancelled) setError('PDF 加载失败');
    });

    return () => {
      cancelled = true;
      void loaded?.loadingTask.destroy();
    };
  }, [doc.file_url, doc.id, offlineBundle]);

  // ---- Track the page closest to the viewport center ----
  useEffect(() => {
    const scroller = containerRef.current;
    if (!scroller || numPages === 0) return;
    let pending: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (pending) return;
      pending = setTimeout(() => {
        pending = null;
        const center = scroller.getBoundingClientRect().top + scroller.clientHeight / 2;
        let best = 1;
        let bestDist = Infinity;
        scroller.querySelectorAll('[data-pdf-page]').forEach((el) => {
          const rect = el.getBoundingClientRect();
          const dist = Math.abs(rect.top + rect.height / 2 - center);
          if (dist < bestDist) {
            bestDist = dist;
            best = Number(el.getAttribute('data-pdf-page'));
          }
        });
        setCurrentPage(best);
      }, 150);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (pending) clearTimeout(pending);
    };
  }, [numPages]);

  // ---- Text selection over the PDF text layer ----
  useEffect(() => {
    if (boxSelectMode) return;
    const handleMouseUp = () => {
      requestAnimationFrame(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return;
        const text = sel.toString().trim();
        if (!text) return;

        const range = sel.getRangeAt(0);
        let node: Node | null = range.commonAncestorContainer;
        let pageEl: HTMLElement | null = null;
        while (node) {
          if (node instanceof HTMLElement && node.hasAttribute('data-pdf-page')) {
            pageEl = node;
            break;
          }
          node = node.parentNode;
        }
        if (!pageEl) return;

        const pageNumber = Number(pageEl.getAttribute('data-pdf-page'));
        const pageRect = pageEl.getBoundingClientRect();
        const clientRects = Array.from(range.getClientRects())
          .filter((r) => r.width > 1 && r.height > 1)
          .slice(0, 60);
        if (clientRects.length === 0) return;

        const rects: NormRect[] = clientRects.map((r) => ({
          x: (r.left - pageRect.left) / pageRect.width,
          y: (r.top - pageRect.top) / pageRect.height,
          w: r.width / pageRect.width,
          h: r.height / pageRect.height,
        }));
        const x0 = Math.min(...rects.map((r) => r.x));
        const y0 = Math.min(...rects.map((r) => r.y));
        const x1 = Math.max(...rects.map((r) => r.x + r.w));
        const y1 = Math.max(...rects.map((r) => r.y + r.h));

        setSelection({
          pageNumber,
          text,
          bounding: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
          rects,
          anchor: range.getBoundingClientRect(),
        });
      });
    };
    window.document.addEventListener('mouseup', handleMouseUp);
    return () => window.document.removeEventListener('mouseup', handleMouseUp);
  }, [boxSelectMode]);

  const clearSelection = useCallback(() => {
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  }, []);

  // Tap-to-toggle chrome (mobile WeChat-reading mode). Ignore taps that are
  // really active text selections or interactions with links / buttons, so the
  // selection menu and controls keep working.
  const handlePdfTap = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (selection) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      const target = e.target as HTMLElement;
      if (
        target.closest('a, button, input, textarea, select, mark, [role="button"], [data-annotation-id]')
      ) {
        return;
      }
      setChromeRevealed((v) => !v);
    },
    [selection]
  );

  // ---- Create annotations ----
  const submitPdfAnnotation = useCallback(
    async (
      type: 'highlight' | 'comment',
      color: string,
      comment: string,
      visibility: AnnotationVisibility
    ) => {
      if (!selection) return;
      if (!user) {
        requireLogin();
        return;
      }
      if (!canCreateAnnotations) {
        toast.error('当前为只读模式，仅版主可发布批注');
        return;
      }
      const saved = await createAnnotation({
        document_id: doc.id,
        locator_type: 'pdf_rect',
        page_number: selection.pageNumber,
        rect_json: {
          ...selection.bounding,
          space: 'norm',
          // Box selections have a single rect == bounding box
          rects: selection.rects.length > 0 ? selection.rects : undefined,
        },
        pdf_text: selection.text,
        highlighted_text: selection.text || `第 ${selection.pageNumber} 页 · 框选区域`,
        comment,
        type,
        visibility,
        color,
      });
      if (!saved) {
        toast.error('批注未保存，请重试');
        return;
      }
      setShowForm(false);
      clearSelection();
    },
    [selection, user, canCreateAnnotations, requireLogin, createAnnotation, doc.id, clearSelection]
  );

  const handleHighlight = useCallback(
    (color: string) => void submitPdfAnnotation('highlight', color, '', 'private'),
    [submitPdfAnnotation]
  );

  const handleSubmitComment = useCallback(
    (comment: string, visibility: AnnotationVisibility) =>
      void submitPdfAnnotation('comment', selectedColor, comment, visibility),
    [submitPdfAnnotation, selectedColor]
  );

  const handleBoxSelect = useCallback(
    (pageNumber: number, rect: NormRect, anchor: DOMRect) => {
      setSelection({ pageNumber, text: '', bounding: rect, rects: [], anchor });
    },
    []
  );

  // ---- Navigation ----
  const scrollToPage = useCallback((page: number) => {
    containerRef.current
      ?.querySelector(`[data-pdf-page="${page}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const goToDest = useCallback(
    async (dest: unknown) => {
      if (!pdf) return;
      try {
        const resolved = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
        if (!Array.isArray(resolved) || !resolved[0]) return;
        const pageIndex = await pdf.getPageIndex(resolved[0]);
        scrollToPage(pageIndex + 1);
      } catch (err) {
        console.error('Failed to resolve outline destination:', err);
      }
    },
    [pdf, scrollToPage]
  );

  // Sidebar reuses the paragraph-keyed map shape; for PDFs the key is the page
  const sidebarMap = useMemo(() => {
    const map = new Map<string, Annotation[]>();
    annotationsByPage.forEach((anns, page) => map.set(String(page), anns));
    return map;
  }, [annotationsByPage]);

  const recordView = useAnnotationView(linkedId);
  const handleSidebarClick = useCallback((id: string) => {
    setActiveAnnotationId(id);
    setShowSidebar(true);
    requestAnimationFrame(() => {
      const rect = containerRef.current?.querySelector(`[data-annotation-id="${id}"]`);
      if (!rect) {
        toast.info('无法定位 PDF 选区');
        return;
      }
      rect.scrollIntoView({ block: 'center', inline: 'center' });
      recordView(id);
    });
  }, [recordView]);

  useOpenAnnotation(linkedId, annotations, loading || !baseSize, (annotation) => {
    handleSidebarClick(annotation.id);
  });

  const zoom = useCallback((delta: number) => {
    setScale((s) => Math.min(3, Math.max(0.5, Math.round((s + delta) * 100) / 100)));
  }, []);

  if (error) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4">
        <p className="text-lg">😔 {error}</p>
        <Button variant="outline" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          返回
        </Button>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Toolbar — hidden on mobile until the page area is tapped */}
      {showTopBar && (
      <div
        className={cn(
          'h-12 border-b border-border/30 flex items-center justify-between px-4',
          'bg-background/80 backdrop-blur-sm shrink-0 z-10'
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-sm font-medium truncate max-w-[160px] md:max-w-md">
            {doc.title}
          </h1>
          {numPages > 0 && (
            <span className="text-xs text-muted-foreground whitespace-nowrap">
              {currentPage} / {numPages}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {/* Offline save */}
          <OfflineButton documentId={doc.id} />
          <div className="w-px h-4 bg-border/50 mx-1" />

          {/* Zoom */}
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => zoom(-0.2)}>
            <Minus className="h-3 w-3" />
          </Button>
          <span className="text-xs text-muted-foreground w-10 text-center">
            {Math.round(scale * 100)}%
          </span>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => zoom(0.2)}>
            <Plus className="h-3 w-3" />
          </Button>

          <div className="w-px h-4 bg-border/50 mx-1" />

          {/* Box select toggle */}
          {canCreateAnnotations && (
            <Button
              variant="ghost"
              size="icon"
              className={cn('h-8 w-8', boxSelectMode && 'bg-primary/20 text-primary')}
              onClick={() => setBoxSelectMode((v) => !v)}
              title="框选批注"
            >
              <Crop className="h-4 w-4" />
            </Button>
          )}

          {/* Bound wiki space */}
          {wikiSpace && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-primary"
              title={`共笔 Wiki：${wikiSpace.title}`}
              nativeButton={false}
              render={<Link href={`/wiki/${wikiSpace.slug}`} />}
            >
              <BookMarked className="h-4 w-4" />
            </Button>
          )}

          {/* Outline */}
          {outline.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              className={cn('h-8 w-8', showOutline && 'bg-primary/20 text-primary')}
              onClick={() => setShowOutline((v) => !v)}
            >
              <List className="h-4 w-4" />
            </Button>
          )}

          {/* Immersive reading */}
          <Button
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', immersive && 'bg-primary/20 text-primary')}
            aria-label={immersive ? '退出沉浸阅读' : '沉浸阅读'}
            title={immersive ? '退出沉浸阅读' : '沉浸阅读'}
            aria-pressed={immersive}
            onClick={handleToggleImmersive}
          >
            {immersive ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </Button>

          {/* Annotations */}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setShowSidebar((v) => !v)}
          >
            <MessageSquare className="h-4 w-4" />
          </Button>
        </div>
      </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        {/* Outline nav */}
        {!isMobile && showOutline && (
          <div className="w-64 border-r border-border/50 shrink-0 bg-background/95 flex flex-col">
            <div className="flex items-center justify-between p-3 border-b border-border/50">
              <span className="text-sm font-medium">目录</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setShowOutline(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2">
                {outline.map((item, i) => (
                  <button
                    key={i}
                    onClick={() => void goToDest(item.dest)}
                    className={cn(
                      'block w-full text-left text-sm py-1.5 px-2 rounded-lg',
                      'hover:bg-muted/60 transition-colors truncate'
                    )}
                    style={{ paddingLeft: `${8 + item.depth * 16}px` }}
                  >
                    {item.title}
                  </button>
                ))}
              </div>
            </ScrollArea>
          </div>
        )}

        {/* Pages */}
        <div
          ref={containerRef}
          className={cn('flex-1 overflow-y-auto bg-muted/40', isMobile && 'pb-16')}
          onClick={isMobile ? handlePdfTap : undefined}
        >
          {!pdf || !baseSize ? (
            <div className="flex items-center justify-center h-full">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
            <div className="py-6 px-4">
              {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNumber) => (
                <PdfPageView
                  key={pageNumber}
                  pdf={pdf}
                  pageNumber={pageNumber}
                  scale={scale}
                  defaultWidth={baseSize.w * scale}
                  defaultHeight={baseSize.h * scale}
                  annotations={annotationsByPage.get(pageNumber) ?? []}
                  activeAnnotationId={activeAnnotationId}
                  boxSelectMode={boxSelectMode}
                  onAnnotationClick={(id) => {
                    setActiveAnnotationId(id);
                    setShowSidebar(true);
                  }}
                  onBoxSelect={handleBoxSelect}
                />
              ))}
            </div>
          )}
        </div>

        {/* Annotation sidebar (shared with the text reader) */}
        {!isMobile && showSidebar && (
          <AnnotationSidebar
            annotationsByParagraph={sidebarMap}
            activeAnnotationId={activeAnnotationId}
            onAnnotationClick={handleSidebarClick}
            onToggleLike={toggleLike}
            onDeleteAnnotation={deleteAnnotation}
            collapsed={!showSidebar}
            onToggle={() => setShowSidebar((v) => !v)}
          />
        )}
      </div>

      {/* Mobile WeChat-style chrome: outline + annotations become drawers, a
          persistent bottom bar carries the controls, in-page search opens on
          demand. Desktop keeps its inline panels (rendered above). */}
      <MobileDrawer
        open={isMobile && showOutline}
        side="left"
        widthClass="w-72"
        title="目录"
        onClose={() => setShowOutline(false)}
      >
        <ScrollArea className="flex-1">
          <div className="p-2">
            {outline.map((item, i) => (
              <button
                key={i}
                onClick={() => void goToDest(item.dest)}
                className={cn(
                  'block w-full text-left text-sm py-1.5 px-2 rounded-lg',
                  'hover:bg-muted/60 transition-colors truncate'
                )}
                style={{ paddingLeft: `${8 + item.depth * 16}px` }}
              >
                {item.title}
              </button>
            ))}
          </div>
        </ScrollArea>
      </MobileDrawer>

      <MobileDrawer
        open={isMobile && showSidebar}
        side="right"
        widthClass="w-80"
        onClose={() => setShowSidebar(false)}
      >
        <AnnotationSidebar
          annotationsByParagraph={sidebarMap}
          activeAnnotationId={activeAnnotationId}
          onAnnotationClick={handleSidebarClick}
          onToggleLike={toggleLike}
          onDeleteAnnotation={deleteAnnotation}
          collapsed={false}
          onToggle={() => setShowSidebar(false)}
        />
      </MobileDrawer>

      {isMobile && chromeVisible && (
        <MobileReaderBar
          onCatalog={() => setShowOutline((v) => !v)}
          onSearch={() => setShowSearch(true)}
          onFontDec={() => zoom(-0.2)}
          onFontInc={() => zoom(0.2)}
          onAnnotations={() => setShowSidebar((v) => !v)}
          immersive={immersive}
          onToggleImmersive={handleToggleImmersive}
        />
      )}

      {isMobile && immersive && !chromeVisible && (
        <ImmersiveExitButton onClick={handleExitImmersive} />
      )}

      <MobileSearchOverlay open={showSearch} onClose={() => setShowSearch(false)} />

      {/* Selection action menu */}
      {selection && !showForm && (
        <TextSelectionMenu
          rect={selection.anchor}
          isLoggedIn={!!user}
          canAnnotate={canCreateAnnotations}
          onRequireLogin={requireLogin}
          onHighlight={handleHighlight}
          onComment={() => setShowForm(true)}
          onColorChange={setSelectedColor}
        />
      )}

      {/* Comment form */}
      {showForm && selection && (
        <AnnotationForm
          privateOnly={doc.visibility !== 'public' || doc.status !== 'published'}
          highlightedText={selection.text || `第 ${selection.pageNumber} 页 · 框选区域`}
          onSubmit={handleSubmitComment}
          onCancel={() => {
            setShowForm(false);
            clearSelection();
          }}
          selectedColor={selectedColor}
          onColorChange={setSelectedColor}
        />
      )}
    </div>
  );
}
