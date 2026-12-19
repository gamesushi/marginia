'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { cn } from '@/lib/utils';
import { Bookmark } from 'lucide-react';
import { toast } from 'sonner';

interface BookmarkButtonProps {
  documentId: string;
  className?: string;
}

/**
 * Bookmark a document into the user's default collection. Each user has one
 * implicit "默认收藏夹" (created on first use). Only shown to signed-in users.
 */
export function BookmarkButton({ documentId, className }: BookmarkButtonProps) {
  const { user } = useAuth();
  const [collected, setCollected] = useState(false);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!user) return;
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      // Find or create the user's default collection.
      let { data: col } = await supabase
        .from('collections')
        .select('id')
        .eq('user_id', user.id)
        .eq('name', '默认收藏夹')
        .maybeSingle();

      if (!col) {
        const { data: created, error } = await supabase
          .from('collections')
          .insert({ user_id: user.id, name: '默认收藏夹' })
          .select('id')
          .single();
        if (error || !created) return;
        col = created;
      }

      if (cancelled || !col) return;
      setCollectionId(col.id);

      const { data: item } = await supabase
        .from('collection_items')
        .select('id')
        .eq('collection_id', col.id)
        .eq('item_type', 'document')
        .eq('item_id', documentId)
        .maybeSingle();
      if (!cancelled) setCollected(!!item);
    })();

    return () => { cancelled = true; };
  }, [user, documentId]);

  const handleToggle = useCallback(async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user || !collectionId || pending) return;

    const wasCollected = collected;
    setCollected(!wasCollected);
    setPending(true);

    const supabase = createClient();
    try {
      if (wasCollected) {
        const { error } = await supabase
          .from('collection_items')
          .delete()
          .eq('collection_id', collectionId)
          .eq('item_type', 'document')
          .eq('item_id', documentId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('collection_items')
          .insert({ collection_id: collectionId, item_type: 'document', item_id: documentId });
        if (error) throw error;
      }
      // Keep the denormalized counter in sync (best-effort; display only).
      const { data: col } = await supabase
        .from('collections')
        .select('item_count')
        .eq('id', collectionId)
        .single();
      if (col) {
        await supabase
          .from('collections')
          .update({ item_count: Math.max(0, (col.item_count || 0) + (wasCollected ? -1 : 1)) })
          .eq('id', collectionId);
      }
    } catch {
      setCollected(wasCollected);
      toast.error('收藏失败，请重试');
    } finally {
      setPending(false);
    }
  }, [user, collectionId, pending, collected, documentId]);

  if (!user) return null;

  return (
    <button
      type="button"
      aria-label={collected ? '取消收藏' : '收藏'}
      title={collected ? '取消收藏' : '收藏到默认收藏夹'}
      onClick={handleToggle}
      disabled={pending}
      className={cn(
        'relative z-20 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs transition-colors disabled:opacity-50',
        collected
          ? 'text-primary hover:text-primary/70'
          : 'text-muted-foreground hover:text-primary',
        className
      )}
    >
      <Bookmark className={cn('h-3.5 w-3.5', collected && 'fill-current')} />
      <span>{collected ? '已收藏' : '收藏'}</span>
    </button>
  );
}
