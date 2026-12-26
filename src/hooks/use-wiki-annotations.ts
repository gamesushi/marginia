'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useLinkedAnnotationId } from './use-annotation-link';
import { createClient } from '@/lib/supabase/client';
import type { Annotation, AnnotationVisibility } from '@/lib/types';
import { ANNOTATION_CREATION_MODERATOR_ONLY } from '@/lib/access';

interface CreateWikiAnnotationData {
  start_offset: number;
  end_offset: number;
  highlighted_text: string;
  comment: string;
  visibility: AnnotationVisibility;
  color: string;
}

/**
 * Discussions on a wiki page — annotations with locator_type 'wiki_text'.
 * Replies/likes/notifications ride on the existing annotation machinery.
 */
export function useWikiAnnotations(pageId?: string) {
  const linkedId = useLinkedAnnotationId();
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isModerator, setIsModerator] = useState(false);

  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      const userId = data.user?.id ?? null;
      if (!active) return;
      setCurrentUserId(userId);
      if (!userId) {
        setIsModerator(false);
        return;
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('is_moderator')
        .eq('id', userId)
        .single();
      if (active) setIsModerator(!!profile?.is_moderator);
    })();
    return () => { active = false; };
  }, [supabase]);

  const fetchAnnotations = useCallback(async (signal: AbortSignal) => {
    if (!pageId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('annotations')
        .select('*, profile:profiles(*)')
        .eq('wiki_page_id', pageId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      let result = (data || []) as Annotation[];
      // A deep link may lie outside the first API page. Scope the fallback
      // to the same parent and leave visibility checks to the database.
      if (linkedId && !result.some(a => a.id === linkedId)) {
        const { data: target } = await supabase
          .from('annotations')
          .select('*, profile:profiles(*)')
          .eq('wiki_page_id', pageId)
          .eq('id', linkedId)
          .maybeSingle();
        if (target) result.push(target as Annotation);
      }
      if (currentUserId && result.length > 0) {
        const { data: likes } = await supabase
          .from('likes')
          .select('target_id')
          .eq('user_id', currentUserId)
          .eq('target_type', 'annotation')
          .in('target_id', result.map((a) => a.id));
        const likedIds = new Set((likes || []).map((l) => l.target_id));
        result = result.map((a) => ({ ...a, is_liked: likedIds.has(a.id) }));
      }
      if (!signal.aborted) setAnnotations(result);
    } catch (err) {
      console.error('Failed to fetch wiki annotations:', err);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [supabase, pageId, currentUserId, linkedId]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => { await fetchAnnotations(controller.signal); })();
    return () => controller.abort();
  }, [fetchAnnotations]);

  const createAnnotation = useCallback(
    async (data: CreateWikiAnnotationData) => {
      if (!pageId || !currentUserId) return null;
      if (ANNOTATION_CREATION_MODERATOR_ONLY && !isModerator) return null;
      const { data: created, error } = await supabase
        .from('annotations')
        .insert({
          user_id: currentUserId,
          wiki_page_id: pageId,
          locator_type: 'wiki_text',
          type: 'comment',
          ...data,
        })
        .select('*, profile:profiles(*)')
        .single();

      if (error) {
        console.error('Failed to create wiki annotation:', error);
        return null;
      }
      setAnnotations((prev) => [created as Annotation, ...prev]);
      return created as Annotation;
    },
    [supabase, currentUserId, isModerator, pageId]
  );

  const deleteAnnotation = useCallback(
    async (id: string) => {
      const { error } = await supabase.from('annotations').delete().eq('id', id);
      if (error) {
        console.error('Failed to delete wiki annotation:', error);
        return;
      }
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
    },
    [supabase]
  );

  const toggleLike = useCallback(
    async (annotationId: string) => {
      if (!currentUserId) return;
      const annotation = annotations.find((a) => a.id === annotationId);
      if (!annotation) return;

      if (annotation.is_liked) {
        await supabase
          .from('likes')
          .delete()
          .eq('user_id', currentUserId)
          .eq('target_type', 'annotation')
          .eq('target_id', annotationId);
      } else {
        await supabase.from('likes').insert({
          user_id: currentUserId,
          target_type: 'annotation',
          target_id: annotationId,
        });
      }
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === annotationId
            ? {
                ...a,
                is_liked: !a.is_liked,
                likes_count: a.is_liked ? Math.max(0, a.likes_count - 1) : a.likes_count + 1,
              }
            : a
        )
      );
    },
    [supabase, currentUserId, annotations]
  );

  return {
    linkedId,
    annotations,
    loading,
    currentUserId,
    canCreateAnnotations: !!currentUserId && (!ANNOTATION_CREATION_MODERATOR_ONLY || isModerator),
    createAnnotation,
    deleteAnnotation,
    toggleLike,
  };
}
