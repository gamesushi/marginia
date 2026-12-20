'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { OfflineDocument } from '@/lib/offline-db';
import type { Chapter, Paragraph } from '@/lib/types';

const PAGE_SIZE = 1000;

/**
 * Lazily load paragraphs one chapter at a time, so opening a large book
 * doesn't fetch (or render) the entire text up front.
 *
 * When an `offlineBundle` is provided, paragraphs come from the locally saved
 * copy in IndexedDB instead of Supabase — no network required.
 */
export function useChapterParagraphs(chapters: Chapter[], offlineBundle?: OfflineDocument | null) {
  const supabase = useMemo(() => createClient(), []);
  const [paragraphsByChapter, setParagraphsByChapter] = useState<
    Map<string, Paragraph[]>
  >(new Map());
  const [loadingChapters, setLoadingChapters] = useState<Set<string>>(
    new Set()
  );
    // Refs mirror state so loadChapter stays stable across renders. The hook's
    // owner passes key={document.id} to ReaderView, so switching documents
    // remounts this hook and resets all state/refs automatically.
    const loadedRef = useRef<Set<string>>(new Set());
    const inflightRef = useRef<Set<string>>(new Set());

    // Pre-index offline paragraphs by chapter for O(1) lookup.
    const offlineByChapter = useMemo(() => {
      const map = new Map<string, Paragraph[]>();
      if (offlineBundle) {
        for (const p of offlineBundle.paragraphs) {
          const arr = map.get(p.chapter_id) || [];
          arr.push(p);
          map.set(p.chapter_id, arr);
        }
        for (const arr of map.values()) arr.sort((a, b) => a.order_index - b.order_index);
      }
      return map;
    }, [offlineBundle]);

  const loadChapter = useCallback(
    async (chapterId: string) => {
      if (loadedRef.current.has(chapterId) || inflightRef.current.has(chapterId)) {
        return;
      }
      inflightRef.current.add(chapterId);
      setLoadingChapters((prev) => new Set(prev).add(chapterId));

      try {
        // Offline path: serve from the saved bundle.
        if (offlineBundle) {
          const all = offlineByChapter.get(chapterId) || [];
          loadedRef.current.add(chapterId);
          setParagraphsByChapter((prev) => new Map(prev).set(chapterId, all));
          return;
        }

        const all: Paragraph[] = [];
        for (let from = 0; ; from += PAGE_SIZE) {
          const { data, error } = await supabase
            .from('paragraphs')
            .select('*')
            .eq('chapter_id', chapterId)
            .order('order_index')
            .range(from, from + PAGE_SIZE - 1);

          if (error) {
            console.error('Failed to load chapter paragraphs:', error);
            return;
          }
          all.push(...((data || []) as Paragraph[]));
          if (!data || data.length < PAGE_SIZE) break;
        }

        loadedRef.current.add(chapterId);
        setParagraphsByChapter((prev) => new Map(prev).set(chapterId, all));
      } finally {
        inflightRef.current.delete(chapterId);
        setLoadingChapters((prev) => {
          const next = new Set(prev);
          next.delete(chapterId);
          return next;
        });
      }
    },
    [supabase, offlineBundle, offlineByChapter]
  );

  // Eagerly load the first two chapters
  useEffect(() => {
    if (chapters.length > 0) loadChapter(chapters[0].id);
    if (chapters.length > 1) loadChapter(chapters[1].id);
  }, [chapters, loadChapter]);

  return { paragraphsByChapter, loadingChapters, loadChapter };
}
