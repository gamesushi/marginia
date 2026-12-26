'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useLinkedAnnotationId } from './use-annotation-link';
import { createClient } from '@/lib/supabase/client';
import { notify } from '@/lib/notify';
import { ANNOTATION_CREATION_MODERATOR_ONLY } from '@/lib/access';
import type { OfflineDocument } from '@/lib/offline-db';
import type {
  Annotation,
  AnnotationType,
  AnnotationVisibility,
  PdfRect,
} from '@/lib/types';

interface CreateAnnotationData {
  document_id: string;
  // text_offset locator (epub/md/txt)
  paragraph_id?: string;
  start_offset?: number;
  end_offset?: number;
  // pdf_rect locator
  locator_type?: 'text_offset' | 'pdf_rect';
  page_number?: number;
  rect_json?: PdfRect;
  pdf_text?: string;
  highlighted_text: string;
  comment: string;
  type: AnnotationType;
  visibility: AnnotationVisibility;
  color: string;
}

export function useAnnotations(documentId: string, offlineBundle?: OfflineDocument | null) {
  const linkedId = useLinkedAnnotationId();
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isModerator, setIsModerator] = useState(false);

  const supabase = useMemo(() => createClient(), []);

  // Fetch current user and creation permission. The write guard below mirrors
  // the database RLS policy so the UI never relies on hiding buttons alone.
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

  // Fetch annotations for the document
  const fetchAnnotations = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    // Offline: serve annotations from the saved bundle. Skip "likes" lookup
    // and never attempt writes against Supabase.
    if (offlineBundle) {
      if (!signal.aborted) {
        setAnnotations(offlineBundle.annotations || []);
        setLoading(false);
      }
      return;
    }
    try {
      const { data, error } = await supabase
        .from('annotations')
        .select('*, profile:profiles(*), paragraph:paragraphs(chapter_id)')
        .eq('document_id', documentId)
        .order('start_offset', { ascending: true });

      if (error) throw error;

      let annotationsWithLikes = (data || []) as Annotation[];
      // A deep link may lie outside the first API page. Scope the fallback
      // to the same parent and leave visibility checks to the database.
      if (linkedId && !annotationsWithLikes.some(a => a.id === linkedId)) {
        const { data: target } = await supabase
          .from('annotations')
          .select('*, profile:profiles(*), paragraph:paragraphs(chapter_id)')
          .eq('document_id', documentId)
          .eq('id', linkedId)
          .maybeSingle();
        if (target) annotationsWithLikes.push(target as Annotation);
      }

      // Check likes for current user
      if (currentUserId && annotationsWithLikes.length > 0) {
        const annotationIds = annotationsWithLikes.map((a) => a.id);
        const { data: likes } = await supabase
          .from('likes')
          .select('target_id')
          .eq('user_id', currentUserId)
          .eq('target_type', 'annotation')
          .in('target_id', annotationIds);

        const likedIds = new Set((likes || []).map((l) => l.target_id));
        annotationsWithLikes = annotationsWithLikes.map((a) => ({
          ...a,
          is_liked: likedIds.has(a.id),
        }));
      }

      if (!signal.aborted) setAnnotations(annotationsWithLikes);
    } catch (err) {
      console.error('Failed to fetch annotations:', err);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [supabase, documentId, currentUserId, linkedId, offlineBundle]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => { await fetchAnnotations(controller.signal); })();
    return () => controller.abort();
  }, [fetchAnnotations]);

  // Group text annotations by paragraph_id (pdf annotations have none)
  const annotationsByParagraph = useMemo(() => {
    const map = new Map<string, Annotation[]>();
    for (const annotation of annotations) {
      if (!annotation.paragraph_id) continue;
      const existing = map.get(annotation.paragraph_id) || [];
      existing.push(annotation);
      map.set(annotation.paragraph_id, existing);
    }
    return map;
  }, [annotations]);

  // Group pdf annotations by page number
  const annotationsByPage = useMemo(() => {
    const map = new Map<number, Annotation[]>();
    for (const annotation of annotations) {
      if (annotation.locator_type !== 'pdf_rect' || annotation.page_number == null) continue;
      const existing = map.get(annotation.page_number) || [];
      existing.push(annotation);
      map.set(annotation.page_number, existing);
    }
    return map;
  }, [annotations]);

  // Create a new annotation
  const createAnnotation = useCallback(
    async (data: CreateAnnotationData) => {
      if (offlineBundle) return null;
      if (!currentUserId) return null;
      if (ANNOTATION_CREATION_MODERATOR_ONLY && !isModerator) return null;

      const { data: newAnnotation, error } = await supabase
        .from('annotations')
        .insert({
          user_id: currentUserId,
          ...data,
        })
        .select('*, profile:profiles(*), paragraph:paragraphs(chapter_id)')
        .single();

      if (error) {
        console.error('Failed to create annotation:', error);
        return null;
      }

      if (newAnnotation.visibility === 'public') {
        await supabase.from('activity_feeds').insert({
          user_id: currentUserId,
          type: 'create_annotation',
          data: { annotation_id: newAnnotation.id },
        });
      }

      setAnnotations((prev) => [...prev, newAnnotation as Annotation]);
      return newAnnotation as Annotation;
    },
    [supabase, currentUserId, isModerator, offlineBundle]
  );

  // Delete an annotation
  const deleteAnnotation = useCallback(
    async (id: string) => {
      if (offlineBundle) return;
      const annotation = annotations.find((a) => a.id === id);
      if (!annotation) return;

      const { error } = await supabase
        .from('annotations')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Failed to delete annotation:', error);
        return;
      }

      setAnnotations((prev) => prev.filter((a) => a.id !== id));
    },
    [supabase, annotations, offlineBundle]
  );

  // Toggle like on an annotation
  const toggleLike = useCallback(
    async (annotationId: string) => {
      if (offlineBundle) return;
      if (!currentUserId) return;

      const annotation = annotations.find((a) => a.id === annotationId);
      if (!annotation) return;

      if (annotation.is_liked) {
        // Remove like
        await supabase
          .from('likes')
          .delete()
          .eq('user_id', currentUserId)
          .eq('target_type', 'annotation')
          .eq('target_id', annotationId);

        setAnnotations((prev) =>
          prev.map((a) =>
            a.id === annotationId
              ? { ...a, is_liked: false, likes_count: Math.max(0, a.likes_count - 1) }
              : a
          )
        );
      } else {
        // Add like
        await supabase.from('likes').insert({
          user_id: currentUserId,
          target_type: 'annotation',
          target_id: annotationId,
        });

        // Notify the annotation author (skips self-likes inside notify()).
        void notify({
          userId: annotation.user_id,
          actorId: currentUserId,
          type: 'annotation_like',
          annotationId,
        });

        setAnnotations((prev) =>
          prev.map((a) =>
            a.id === annotationId
              ? { ...a, is_liked: true, likes_count: a.likes_count + 1 }
              : a
          )
        );
      }
    },
    [supabase, currentUserId, annotations, offlineBundle]
  );

  return {
    linkedId,
    annotations,
    annotationsByParagraph,
    annotationsByPage,
    createAnnotation,
    deleteAnnotation,
    toggleLike,
    loading,
    currentUserId,
    canCreateAnnotations: !!currentUserId && (!ANNOTATION_CREATION_MODERATOR_ONLY || isModerator),
  };
}
