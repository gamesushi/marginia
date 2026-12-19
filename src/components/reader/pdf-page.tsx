'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { Annotation } from '@/lib/types';

/** Rectangle in fractions (0–1) of the page size */
export interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PdfPageViewProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  /** Placeholder size (scaled) used before the page is rendered */
  defaultWidth: number;
  defaultHeight: number;
  annotations: Annotation[];
  activeAnnotationId: string | null;
  boxSelectMode: boolean;
  onAnnotationClick: (id: string) => void;
  onBoxSelect: (pageNumber: number, rect: NormRect, anchor: DOMRect) => void;
}

export function PdfPageView({
  pdf,
  pageNumber,
  scale,
  defaultWidth,
  defaultHeight,
  annotations,
  activeAnnotationId,
  boxSelectMode,
  onAnnotationClick,
  onBoxSelect,
}: PdfPageViewProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  // Only render pages near the viewport (PDFs can have hundreds of pages)
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '1200px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Render canvas + selectable text layer
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let page: PDFPageProxy | null = null;

    (async () => {
      const pdfjs = await import('pdfjs-dist');
      page = await pdf.getPage(pageNumber);
      if (cancelled) return;

      const viewport = page.getViewport({ scale });
      setSize({ w: viewport.width, h: viewport.height });

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      const renderTask = page.render({
        canvas,
        canvasContext: ctx,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      await renderTask.promise.catch(() => {});
      if (cancelled) return;

      // Custom text layer: transparent, absolutely-positioned spans so the
      // browser's native selection works on top of the canvas
      const layer = textLayerRef.current;
      if (!layer) return;
      layer.textContent = '';
      const textContent = await page.getTextContent();
      if (cancelled) return;

      const measureCanvas = document.createElement('canvas');
      const measureCtx = measureCanvas.getContext('2d');

      for (const item of textContent.items) {
        if (!('str' in item) || !item.str) continue;
        const tx = pdfjs.Util.transform(viewport.transform, item.transform);
        const fontHeight = Math.hypot(tx[2], tx[3]);
        if (fontHeight <= 0) continue;
        const style = textContent.styles[item.fontName];
        const fontFamily = style?.fontFamily || 'sans-serif';

        const span = document.createElement('span');
        span.textContent = item.str;
        span.style.position = 'absolute';
        span.style.left = `${tx[4]}px`;
        span.style.top = `${tx[5] - fontHeight}px`;
        span.style.fontSize = `${fontHeight}px`;
        span.style.fontFamily = fontFamily;
        span.style.lineHeight = '1';
        span.style.whiteSpace = 'pre';
        span.style.color = 'transparent';
        span.style.transformOrigin = '0 0';
        span.style.pointerEvents = 'auto';

        // Stretch the span so glyph positions match the rendered page
        if (measureCtx) {
          const targetWidth = item.width * viewport.scale;
          measureCtx.font = `${fontHeight}px ${fontFamily}`;
          const measured = measureCtx.measureText(item.str).width;
          if (measured > 0 && targetWidth > 0) {
            span.style.transform = `scaleX(${targetWidth / measured})`;
          }
        }
        layer.appendChild(span);
      }
    })().catch((err) => {
      if (!cancelled) console.error(`Failed to render PDF page ${pageNumber}:`, err);
    });

    return () => {
      cancelled = true;
      page?.cleanup();
    };
  }, [visible, pdf, pageNumber, scale]);

  // Box-selection (rectangle drag) for area highlights
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setDrag({ x0: x, y0: y, x1: x, y1: y });
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDrag((d) =>
      d ? { ...d, x1: e.clientX - rect.left, y1: e.clientY - rect.top } : d
    );
  }, []);

  const handlePointerUp = useCallback(() => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    setDrag((d) => {
      if (d && rect) {
        const x = Math.min(d.x0, d.x1);
        const y = Math.min(d.y0, d.y1);
        const w = Math.abs(d.x1 - d.x0);
        const h = Math.abs(d.y1 - d.y0);
        if (w > 8 && h > 8) {
          onBoxSelect(
            pageNumber,
            { x: x / rect.width, y: y / rect.height, w: w / rect.width, h: h / rect.height },
            new DOMRect(rect.left + x, rect.top + y, w, h)
          );
        }
      }
      return null;
    });
  }, [onBoxSelect, pageNumber]);

  const width = size?.w ?? defaultWidth;
  const height = size?.h ?? defaultHeight;

  return (
    <div
      ref={wrapperRef}
      data-pdf-page={pageNumber}
      className="relative mx-auto mb-4 bg-white shadow-md rounded-sm"
      style={{ width, height }}
    >
      <canvas ref={canvasRef} className="absolute inset-0" />

      {/* Highlight overlays (fractions of page size → survive zoom) */}
      <div className="absolute inset-0" style={{ zIndex: 1 }}>
        {annotations.map((ann) => {
          if (!ann.rect_json) return null;
          const rects = ann.rect_json.rects?.length ? ann.rect_json.rects : [ann.rect_json];
          const isActive = ann.id === activeAnnotationId;
          return rects.map((r, i) => (
            <div
              key={`${ann.id}-${i}`}
              data-annotation-id={ann.id}
              onClick={() => onAnnotationClick(ann.id)}
              className="absolute cursor-pointer rounded-[2px] transition-shadow"
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.w * 100}%`,
                height: `${r.h * 100}%`,
                backgroundColor: `${ann.color}4D`,
                outline: isActive ? `2px solid ${ann.color}` : undefined,
              }}
            />
          ));
        })}
      </div>

      {/* Text layer: container ignores pointer events so highlight clicks
          pass through; individual spans re-enable them for selection */}
      <div
        ref={textLayerRef}
        className="pdf-text-layer absolute inset-0 overflow-hidden"
        style={{ zIndex: 2, pointerEvents: 'none' }}
      />

      {/* Box-select overlay */}
      {boxSelectMode && (
        <div
          className="absolute inset-0 cursor-crosshair"
          style={{ zIndex: 3 }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          {drag && (
            <div
              className="absolute border-2 border-primary bg-primary/20 rounded-sm"
              style={{
                left: Math.min(drag.x0, drag.x1),
                top: Math.min(drag.y0, drag.y1),
                width: Math.abs(drag.x1 - drag.x0),
                height: Math.abs(drag.y1 - drag.y0),
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
