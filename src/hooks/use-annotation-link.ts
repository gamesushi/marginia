'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Annotation } from '@/lib/types';

function subscribeHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useLinkedAnnotationId() {
  const params = useSearchParams();
  const hash = useSyncExternalStore(subscribeHash, () => location.hash, () => '');
  return params.get('annotation') || hash.match(/^#annotation-(.+)$/)?.[1] || null;
}

// Open each incoming link once, after the parent-scoped list and rendering
// prerequisites have arrived. Changes to likes must not reopen a closed panel.
export function useOpenAnnotation(
  id: string | null,
  annotations: Annotation[],
  loading: boolean,
  open: (annotation: Annotation) => void,
) {
  const handled = useRef<string | null>(null);
  const openTarget = useEffectEvent(open);
  useEffect(() => {
    if (!id) {
      handled.current = null;
      return;
    }
    if (loading || handled.current === id) return;
    const frame = requestAnimationFrame(() => {
      handled.current = id;
      const target = annotations.find(a => a.id === id);
      if (target) openTarget(target);
      else toast.info('批注不存在或无权查看');
    });
    return () => cancelAnimationFrame(frame);
  }, [id, loading, annotations]);
}

// Count only links that actually resolved to a displayed passage.
export function useAnnotationView(id: string | null) {
  const viewed = useRef(new Set<string>());
  return useCallback((activeId: string) => {
    if (!id || activeId !== id || viewed.current.has(id)) return;
    viewed.current.add(id);
    void createClient().rpc('increment_annotation_view', { ann_id: id }).then(({ error }) => {
      if (error) console.error('Failed to record annotation view:', error);
    });
  }, [id]);
}
