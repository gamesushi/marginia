'use client';

import { useState, useEffect, useCallback } from 'react';
import { Send, Heart } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { notify } from '@/lib/notify';
import { useAuth } from '@/components/providers/auth-provider';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import type { AnnotationReply } from '@/lib/types';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';

interface ReplyThreadProps {
  annotationId: string;
}

export function ReplyThread({ annotationId }: ReplyThreadProps) {
  const { user } = useAuth();
  const [replies, setReplies] = useState<AnnotationReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const fetchReplies = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('annotation_replies')
      .select('*, profile:profiles(*)')
      .eq('annotation_id', annotationId)
      .order('created_at', { ascending: true });

    if (data) {
      setReplies(data as AnnotationReply[]);
    }
    setLoading(false);
  }, [annotationId]);

  useEffect(() => {
    void (async () => { await fetchReplies(); })();
  }, [fetchReplies]);

  const handleSubmit = async () => {
    if (!replyText.trim() || !user) return;

    setSubmitting(true);
    const supabase = createClient();

    const { error } = await supabase.from('annotation_replies').insert({
      annotation_id: annotationId,
      user_id: user.id,
      content: replyText.trim(),
    });

    if (!error) {
      setReplyText('');
      fetchReplies();
      // Notify the annotation author about the reply (skips self-replies).
      const { data: ann } = await supabase
        .from('annotations')
        .select('user_id')
        .eq('id', annotationId)
        .maybeSingle();
      if (ann?.user_id) {
        void notify({
          userId: ann.user_id,
          actorId: user.id,
          type: 'annotation_reply',
          annotationId,
        });
      }
    }
    setSubmitting(false);
  };

  const handleLikeReply = async (replyId: string) => {
    if (!user) return;
    const supabase = createClient();

    // Check if already liked
    const { data: existing } = await supabase
      .from('likes')
      .select('id')
      .eq('user_id', user.id)
      .eq('target_type', 'reply')
      .eq('target_id', replyId)
      .single();

    if (existing) {
      await supabase.from('likes').delete().eq('id', existing.id);
    } else {
      await supabase.from('likes').insert({
        user_id: user.id,
        target_type: 'reply',
        target_id: replyId,
      });
      const replyAuthor = replies.find((r) => r.id === replyId)?.user_id;
      if (replyAuthor) {
        void notify({
          userId: replyAuthor,
          actorId: user.id,
          type: 'reply_like',
          annotationId,
        });
      }
    }
    fetchReplies();
  };

  if (loading) {
    return <div className="text-xs text-muted-foreground py-2">加载中...</div>;
  }

  return (
    <div className="space-y-2">
      {replies.map((reply) => (
        <div key={reply.id} className="flex gap-2">
          <Avatar className="h-5 w-5 shrink-0 mt-0.5">
            <AvatarImage src={reply.profile?.avatar_url || ''} />
            <AvatarFallback className="text-[8px]">
              {reply.profile?.display_name?.[0] || 'U'}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium">
                {reply.profile?.display_name || '匿名'}
              </span>
              <span className="text-[10px] text-muted-foreground">
                {formatDistanceToNow(new Date(reply.created_at), {
                  addSuffix: true,
                  locale: zhCN,
                })}
              </span>
            </div>
            <p className="text-xs text-foreground/80 mt-0.5">{reply.content}</p>
            <button
              className="flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-red-500 mt-1 transition-colors"
              onClick={() => handleLikeReply(reply.id)}
            >
              <Heart className="h-2.5 w-2.5" />
              {reply.likes_count > 0 && <span>{reply.likes_count}</span>}
            </button>
          </div>
        </div>
      ))}

      {/* Reply input */}
      {user && (
        <div className="flex gap-2 mt-2">
          <Input
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="回复..."
            className="h-7 text-xs"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />
          <Button
            size="icon"
            className="h-7 w-7 shrink-0 bg-primary hover:bg-primary/90 text-primary-foreground"
            onClick={handleSubmit}
            disabled={!replyText.trim() || submitting}
          >
            <Send className="h-3 w-3" />
          </Button>
        </div>
      )}
    </div>
  );
}
