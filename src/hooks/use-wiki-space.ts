'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { WikiSpace } from '@/lib/types';

/** The wiki space bound to a document, if any (读书 ↔ 共笔 wiki 互跳) */
export function useWikiSpace(documentId: string) {
  const [wikiSpace, setWikiSpace] = useState<WikiSpace | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    supabase
      .from('wiki_spaces')
      .select('id, slug, title')
      .eq('document_id', documentId)
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setWikiSpace((data as WikiSpace) ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  return wikiSpace;
}
