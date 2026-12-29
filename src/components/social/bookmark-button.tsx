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

// Module-level cache: a page can render hundreds of BookmarkButtons at once.
// Without dedup, every button races to "find or create" the default collection
// and each creates its own. One in-flight/finished promise per user fixes it.
const defaultCollectionCache = new Map<string, Promise<string>>();

function getDefaultCollectionId(userId: string): Promise<string> {
  const cached = defaultCollectionCache.get(userId);
  if (cached) return cached;

  const task = (async () => {
    const supabase = createClient();
    // limit(1) instead of maybeSingle(): tolerate pre-existing duplicates
    // instead of erroring when more than one row is found.
    const { data: cols } = await supabase
      .from('collections')
      .select('id')
      .eq('user_id', userId)
      .eq('name', '默认收藏夹')
      .order('created_at', { ascending: true })
      .limit(1);

    if (cols?.length) return cols[0].id as string;

    const { data: created, error } = await supabase
      .from('collections')
      .insert({ user_id: userId, name: '默认收藏夹' })
      .select('id')
      .single();
    if (error || !created) throw error ?? new Error('create collection failed');
    return created.id as string;
  })();

  defaultCollectionCache.set(userId, task);
  // On failure, drop the cache entry so a later retry can succeed.
  task.catch(() => defaultCollectionCache.delete(userId));
  return task;
}

// Group buttons mounted together into bounded queries. Do not cache
// membership across pages or accounts, since a bookmark can change.
type Check = { id: string; resolve: (saved: boolean) => void };
const checks = new Map<string, Check[]>();

function checkBookmark(collection: string, id: string) {
  return new Promise<boolean>(resolve => {
    const queue = checks.get(collection);
    if (queue) {
      queue.push({ id, resolve });
      return;
    }
    const batch = [{ id, resolve }];
    checks.set(collection, batch);
    setTimeout(() => {
      checks.delete(collection);
      for (let i = 0; i < batch.length; i += 40) {
        const group = batch.slice(i, i + 40);
        void createClient().from('collection_items').select('item_id')
          .eq('collection_id', collection).eq('item_type', 'document')
          .in('item_id', group.map(item => item.id))
          .then(({ data }) => {
            const saved = new Set(data?.map(row => row.item_id));
            for (const item of group) item.resolve(saved.has(item.id));
          });
      }
    }, 0);
  });
}

/**
 * Bookmark a document into the user's default collection. Only shown to
 * signed-in users.
 */
export function BookmarkButton({ documentId, className }: BookmarkButtonProps) {
  const { user } = useAuth();
  const [collected, setCollected] = useState(false);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    (async () => {
      try {
        const colId = await getDefaultCollectionId(user.id);
        if (cancelled) return;
        setCollectionId(colId);

        const saved = await checkBookmark(colId, documentId);
        if (!cancelled) setCollected(saved);
      } catch {
        // Non-critical: bookmark button just stays in the un-collected state.
      }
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
      disabled={pending || !collectionId}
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
