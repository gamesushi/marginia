'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Heart, MessageCircle, Trash2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ReplyThread } from './reply-thread';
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
  compact?: boolean;
}

export function AnnotationCard({
  annotation,
  isActive,
  onClick,
  onToggleLike,
  onDelete,
  compact,
}: AnnotationCardProps) {
  const { user } = useAuth();
  const [showReplies, setShowReplies] = useState(false);
  const isOwner = user?.id === annotation.user_id;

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
      className={cn(
        'rounded-lg border border-border/50 p-3 transition-all',
        'hover:border-border',
        isActive && 'border-amber-500/50 bg-amber-500/5',
        onClick && 'cursor-pointer'
      )}
      onClick={onClick}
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
        <span className="text-[10px] text-muted-foreground ml-auto shrink-0">
          {formatDistanceToNow(new Date(annotation.created_at), {
            addSuffix: true,
            locale: zhCN,
          })}
        </span>
      </div>

      {/* Highlighted text */}
      <div className={cn(
        'text-xs text-muted-foreground italic mb-2 pl-2 border-l-2',
        borderColor,
        compact ? 'line-clamp-2' : 'line-clamp-3'
      )}>
        &ldquo;{annotation.highlighted_text}&rdquo;
      </div>

      {/* Comment */}
      {annotation.comment && (
        <p className={cn('text-sm mb-2', compact ? 'line-clamp-2' : '')}>
          {annotation.comment}
        </p>
      )}

      {/* Actions */}
      <div className="flex items-center gap-3 mt-1">
        <button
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
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-amber-500 transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            setShowReplies(!showReplies);
          }}
        >
          <MessageCircle className="h-3 w-3" />
          <span>{annotation.replies_count || ''}</span>
        </button>

        {isOwner && (
          <button
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-red-500 transition-colors ml-auto"
            onClick={(e) => {
              e.stopPropagation();
              onDelete?.();
            }}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Reply thread */}
      {showReplies && (
        <div className="mt-3 border-t border-border/30 pt-3">
          <ReplyThread annotationId={annotation.id} />
        </div>
      )}
    </div>
  );
}
