'use client';

import { useEffect, useRef, useState } from 'react';
import { Search, X, ChevronUp, ChevronDown } from 'lucide-react';

interface MobileSearchOverlayProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Minimal in-page search for the mobile reader. Uses the browser's native
 * `window.find` so it works on both the rendered text reader and the PDF text
 * layer without us having to re-tokenize or mutate React-owned DOM. Jumps to
 * the next / previous match (wrapping around). Good enough as a faithful port
 * of bookhub's WeChat search button; not a full index.
 */
export function MobileSearchOverlay({ open, onClose }: MobileSearchOverlayProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      void Promise.resolve().then(() => setQuery(''));
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [open]);

  if (!open) return null;

  const find = (backwards: boolean) => {
    const q = query.trim();
    if (!q) return;
    // aString, aCaseSensitive, aBackwards, aWrapAround, aWholeWord,
    // aSearchInFrames, aShowDialog(false → no native dialog, just select+scroll)
    (window as unknown as {
      find: (s: string, cs: boolean, bw: boolean, wr: boolean, ww: boolean, sf: boolean, sd: boolean) => boolean;
    }).find(q, false, backwards, true, false, true, false);
  };

  return (
    <div className="md:hidden fixed top-0 left-0 right-0 z-[85] bg-background/95 backdrop-blur border-b border-border/50 p-2 flex items-center gap-1.5">
      <div className="flex-1 flex items-center gap-2 bg-muted/60 rounded-lg px-3">
        <Search className="h-4 w-4 text-muted-foreground shrink-0" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') find(e.shiftKey);
          }}
          placeholder="搜索本页内容…"
          className="flex-1 bg-transparent py-2 text-sm outline-none min-w-0"
        />
      </div>
      <button
        type="button"
        aria-label="上一个"
        onClick={() => find(true)}
        className="p-2 rounded-lg hover:bg-muted transition-colors"
      >
        <ChevronUp className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label="下一个"
        onClick={() => find(false)}
        className="p-2 rounded-lg hover:bg-muted transition-colors"
      >
        <ChevronDown className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label="关闭"
        onClick={onClose}
        className="p-2 rounded-lg hover:bg-muted transition-colors"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
