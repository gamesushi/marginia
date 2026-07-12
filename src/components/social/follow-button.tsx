'use client';

import { useState, useTransition } from 'react';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { Check } from 'lucide-react';

interface FollowButtonProps {
  targetUserId: string;
  currentUserId: string | null;
  initialIsFollowing?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}

export function FollowButton({
  targetUserId,
  currentUserId,
  initialIsFollowing = false,
  className,
  size = 'md',
}: FollowButtonProps) {
  const [isFollowing, setIsFollowing] = useState(initialIsFollowing);
  const [isHovered, setIsHovered] = useState(false);
  const [isPending, startTransition] = useTransition();
  const supabase = createClient();

  if (!currentUserId || currentUserId === targetUserId) {
    return null;
  }

  const handleToggle = () => {
    // Optimistic update
    const wasFollowing = isFollowing;
    setIsFollowing(!wasFollowing);

    startTransition(async () => {
      try {
        if (wasFollowing) {
          const { error } = await supabase
            .from('follows')
            .delete()
            .eq('follower_id', currentUserId)
            .eq('following_id', targetUserId);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('follows')
            .insert({
              follower_id: currentUserId,
              following_id: targetUserId,
            });
          if (error) throw error;
        }
      } catch {
        // Revert optimistic update on error
        setIsFollowing(wasFollowing);
      }
    });
  };

  const sizeClasses = size === 'sm'
    ? 'px-4 py-1.5 text-xs'
    : 'px-5 py-2 text-sm';

  return (
    <button
      onClick={handleToggle}
      disabled={isPending}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-all duration-200 disabled:opacity-50',
        sizeClasses,
        isFollowing
          ? isHovered
            ? 'border border-red-500/50 bg-red-500/10 text-red-400'
            : 'border border-amber-500/50 text-amber-500'
          : 'bg-amber-500 text-black hover:bg-amber-400 hover:shadow-lg hover:shadow-amber-500/25',
        className
      )}
    >
      {isFollowing ? (
        isHovered ? (
          '取消关注'
        ) : (
          <>
            <Check className="h-3.5 w-3.5" />
            已关注
          </>
        )
      ) : (
        '关注'
      )}
    </button>
  );
}
