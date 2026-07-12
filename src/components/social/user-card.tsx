'use client';

import Link from 'next/link';
import type { Profile } from '@/lib/types';
import { FollowButton } from '@/components/social/follow-button';

interface UserCardProps {
  user: Profile;
  currentUserId: string | null;
  isFollowing?: boolean;
}

export function UserCard({
  user,
  currentUserId,
  isFollowing = false,
}: UserCardProps) {
  return (
    <div className="group rounded-xl border border-white/5 bg-white/[0.02] p-4 transition-all duration-200 hover:border-white/10 hover:bg-white/[0.04]">
      <div className="flex items-start gap-3">
        {/* Avatar */}
        <Link href={`/user/${user.id}`} className="shrink-0">
          {user.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- user avatar from arbitrary URL; next/image config not warranted
            <img
              src={user.avatar_url}
              alt={user.display_name ?? user.username}
              className="h-12 w-12 rounded-full object-cover ring-2 ring-white/10 transition-all group-hover:ring-amber-500/30"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500 ring-2 ring-white/10 transition-all group-hover:ring-amber-500/30">
              <span className="text-lg font-bold">
                {(user.display_name ?? user.username ?? '?').charAt(0).toUpperCase()}
              </span>
            </div>
          )}
        </Link>

        {/* Info */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Link
                href={`/user/${user.id}`}
                className="block truncate text-sm font-semibold text-white hover:text-amber-400 transition-colors"
              >
                {user.display_name ?? user.username}
              </Link>
              <p className="truncate text-xs text-zinc-500">
                @{user.username}
              </p>
            </div>
            <FollowButton
              targetUserId={user.id}
              currentUserId={currentUserId}
              initialIsFollowing={isFollowing}
              size="sm"
            />
          </div>
          {user.bio && (
            <p className="mt-2 text-xs leading-relaxed text-zinc-400 line-clamp-2">
              {user.bio}
            </p>
          )}
          <div className="mt-2 flex items-center gap-3 text-xs text-zinc-600">
            <span>{user.followers_count} 关注者</span>
            <span>{user.annotations_count} 批注</span>
          </div>
        </div>
      </div>
    </div>
  );
}
