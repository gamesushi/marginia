'use client';

import { useState, type Ref } from 'react';
import { cn } from '@/lib/utils';
import { Heart, MessageCircle, Trash2, ChevronRight, Eye, Sparkles } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ReplyThread } from './reply-thread';
import { useCommentLang } from '@/hooks/use-comment-lang';
import { useAuth } from '@/components/providers/auth-provider';
import type { Annotation } from '@/lib/types';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';

interface AnnotationCardProps {
  annotation: Annotation;
  isActive?: boolean;
  onClick?: () => void;
  onToggleLike?: () => void;
  onDelete?: () => void;
  /** Parent document's reader_count — shown as a "阅读" badge on discovery boards. */
  readCount?: number;
  compact?: boolean;
  collapsed?: boolean;
  innerRef?: Ref<HTMLDivElement>;
}

export function AnnotationCard({
  annotation,
  isActive,
  onClick,
  onToggleLike,
  onDelete,
  readCount,
  collapsed,
  innerRef,
}: AnnotationCardProps) {
  const { user } = useAuth();
  const [showReplies, setShowReplies] = useState(false);
  const [commentLang, setCommentLang] = useCommentLang();
  const isOwner = user?.id === annotation.user_id;
  // When `collapsed` is not explicitly set, fall back to "collapsed unless this
  // is the active card" — so cards render compressed by default and only the
  // clicked one expands.
  const isCollapsed = collapsed ?? !isActive;
  const skillMeta = annotation.profile?.ai_metadata?.is_simulated_persona
    ? annotation.profile.ai_metadata
    : null;

  const HIGHLIGHT_COLORS: Record<string, string> = {
    '#FBBF24': 'border-amber-400',
    '#34D399': 'border-emerald-400',
    '#60A5FA': 'border-blue-400',
    '#F472B6': 'border-pink-400',
    '#A78BFA': 'border-violet-400',
  };

  const borderColor = HIGHLIGHT_COLORS[annotation.color] || 'border-amber-400';

  return (
    <div
      ref={innerRef}
      className={cn(
        'rounded-lg border border-border/50 transition-all',
        isCollapsed ? 'p-2' : 'p-3',
        'hover:border-border',
        isActive && 'border-primary/50 bg-primary/5',
        onClick && 'cursor-pointer'
      )}
      onClick={onClick}
      role={onClick && isCollapsed ? 'button' : undefined}
      tabIndex={onClick && isCollapsed ? 0 : undefined}
      onKeyDown={onClick && isCollapsed ? event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      } : undefined}
    >
      {/* User info */}
      <div className="flex items-center gap-2 mb-2">
        <Avatar className="h-6 w-6">
          <AvatarImage src={annotation.profile?.avatar_url || ''} />
          <AvatarFallback className="text-[10px]">
            {annotation.profile?.display_name?.[0] || 'U'}
          </AvatarFallback>
        </Avatar>
        <span className="text-xs font-medium truncate">
          {annotation.profile?.display_name || '匿名'}
        </span>
        {skillMeta && (
          <span
            className="shrink-0 inline-flex items-center gap-0.5 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
            title={skillMeta.disclaimer ? `${skillMeta.skill || 'Skill'} · ${skillMeta.disclaimer}` : 'AI Skill 模拟批注，非本人原话'}
          >
            <Sparkles className="h-2.5 w-2.5" />
            Skill 批注
          </span>
        )}
        {annotation.visibility === 'private' && <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">仅自己</span>}
        <span className="text-[11px] text-muted-foreground ml-auto shrink-0">
          {formatDistanceToNow(new Date(annotation.created_at), {
            addSuffix: true,
            locale: zhCN,
          })}
        </span>
      </div>

      {/* Highlighted text */}
      <div className={cn(
        'text-sm leading-relaxed text-muted-foreground pl-2 border-l-2',
        borderColor,
        isCollapsed ? 'line-clamp-2 mb-0' : 'line-clamp-3 mb-2'
      )}>
        &ldquo;{annotation.highlighted_text}&rdquo;
      </div>

      {/* Hint shown only in the compressed state so users know the card expands */}
      {isCollapsed && annotation.comment && (
        <div className="flex items-center gap-1 text-[10px] text-muted-foreground/60 mt-1">
          <ChevronRight className="h-3 w-3" />
          点击展开批注
        </div>
      )}

      {/* Comment — only shown when the card is expanded */}
      {!isCollapsed && annotation.comment && (
        <>
          {annotation.comment_en && (
            <div className="flex items-center gap-1 mt-2">
              {(['zh', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCommentLang(l);
                  }}
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors',
                    commentLang === l
                      ? 'bg-primary/10 text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {l === 'zh' ? '中文' : 'EN'}
                </button>
              ))}
            </div>
          )}
          <p className="text-sm mb-2 mt-1">
            {commentLang === 'en' && annotation.comment_en
              ? annotation.comment_en
              : annotation.comment}
          </p>
        </>
      )}

      {/* Actions — only shown when the card is expanded */}
      {!isCollapsed && (
      <div className="flex items-center gap-3 mt-1">
        <button
          aria-label={annotation.is_liked ? '取消点赞' : '点赞'}
          className={cn(
            'flex items-center gap-1 text-xs transition-colors',
            annotation.is_liked
              ? 'text-red-500'
              : 'text-muted-foreground hover:text-red-500'
          )}
          onClick={(e) => {
            e.stopPropagation();
            onToggleLike?.();
          }}
        >
          <Heart className={cn('h-3 w-3', annotation.is_liked && 'fill-current')} />
          <span>{annotation.likes_count || ''}</span>
        </button>

        <button
          aria-label="回复"
          aria-expanded={showReplies}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            setShowReplies(!showReplies);
          }}
        >
          <MessageCircle className="h-3 w-3" />
          <span>{annotation.replies_count || ''}</span>
        </button>

        {typeof readCount === 'number' && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground" title="这条批注被阅读的次数">
            <Eye className="h-3 w-3" />
            <span>{readCount}</span>
          </span>
        )}

        {isOwner && onDelete && (
          <button
            aria-label="删除批注" className="flex size-8 items-center justify-center text-muted-foreground hover:text-red-500 transition-colors ml-auto"
            onClick={(e) => {
              e.stopPropagation();
              onDelete?.();
            }}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>
      )}

      {/* Reply thread — only when expanded */}
      {!isCollapsed && showReplies && (
        <div className="mt-3 border-t border-border/30 pt-3">
          <ReplyThread annotationId={annotation.id} />
        </div>
      )}
    </div>
  );
}
