'use client';

import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import type { ActivityFeed } from '@/lib/types';
import {
  Highlighter,
  FileText,
  Users,
  Heart,
  MessageCircle,
} from 'lucide-react';

interface ActivityFeedItemProps {
  activity: ActivityFeed;
}

const activityIcons: Record<string, typeof Highlighter> = {
  create_annotation: Highlighter,
  upload_document: FileText,
  follow_user: Users,
  like_annotation: Heart,
  reply_annotation: MessageCircle,
};

const activityVerbs: Record<string, string> = {
  create_annotation: '添加了批注',
  upload_document: '上传了文档',
  follow_user: '关注了',
  like_annotation: '赞了一条批注',
  reply_annotation: '回复了批注',
};

export function ActivityFeedItem({ activity }: ActivityFeedItemProps) {
  const Icon = activityIcons[activity.type] ?? Highlighter;
  const verb = activityVerbs[activity.type] ?? '做了操作';
  const profile = activity.profile;
  const data = activity.data as Record<string, string | undefined>;

  const relativeTime = formatDistanceToNow(new Date(activity.created_at), {
    addSuffix: true,
    locale: zhCN,
  });

  return (
    <div className="group rounded-xl border border-white/5 bg-white/[0.02] p-4 transition-all duration-200 hover:border-white/10 hover:bg-white/[0.04]">
      <div className="flex gap-3">
        {/* Avatar */}
        <Link
          href={`/user/${profile?.id ?? ''}`}
          className="shrink-0"
        >
          {profile?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- user avatar from arbitrary URL; next/image config not warranted
            <img
              src={profile.avatar_url}
              alt={profile.display_name ?? profile.username}
              className="h-10 w-10 rounded-full object-cover ring-2 ring-white/10"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/10 text-amber-500 ring-2 ring-white/10">
              <span className="text-sm font-bold">
                {(profile?.display_name ?? profile?.username ?? '?').charAt(0).toUpperCase()}
              </span>
            </div>
          )}
        </Link>

        {/* Content */}
        <div className="min-w-0 flex-1">
          {/* Header */}
          <div className="mb-1 flex items-center gap-2">
            <Link
              href={`/user/${profile?.id ?? ''}`}
              className="truncate text-sm font-semibold text-white hover:text-amber-400 transition-colors"
            >
              {profile?.display_name ?? profile?.username ?? '用户'}
            </Link>
            <span className="shrink-0 text-sm text-zinc-500">{verb}</span>
            {activity.type === 'follow_user' && data.target_name && (
              <Link
                href={`/user/${data.target_id ?? ''}`}
                className="truncate text-sm font-semibold text-white hover:text-amber-400 transition-colors"
              >
                {data.target_name}
              </Link>
            )}
          </div>

          {/* Annotation quote */}
          {activity.type === 'create_annotation' && data.highlighted_text && (
            <div className="mb-2 rounded-lg border-l-2 border-amber-500/50 bg-amber-500/5 px-3 py-2">
              <p className="text-sm text-zinc-300 line-clamp-3">
                &ldquo;{data.highlighted_text}&rdquo;
              </p>
              {data.comment && (
                <p className="mt-1.5 text-sm text-zinc-400">
                  {data.comment}
                </p>
              )}
            </div>
          )}

          {/* Like annotation */}
          {activity.type === 'like_annotation' && data.highlighted_text && (
            <div className="mb-2 rounded-lg border-l-2 border-pink-500/50 bg-pink-500/5 px-3 py-2">
              <p className="text-sm text-zinc-300 line-clamp-2">
                &ldquo;{data.highlighted_text}&rdquo;
              </p>
            </div>
          )}

          {/* Document card */}
          {activity.type === 'upload_document' && data.title && (
            <Link
              href={`/document/${data.document_id ?? ''}`}
              className="mb-2 flex items-center gap-3 rounded-lg border border-white/5 bg-white/[0.03] p-3 transition-colors hover:border-white/10"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10">
                <FileText className="h-5 w-5 text-amber-500" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">
                  {data.title}
                </p>
                {data.author && (
                  <p className="truncate text-xs text-zinc-500">
                    {data.author}
                  </p>
                )}
              </div>
            </Link>
          )}

          {/* Reply annotation */}
          {activity.type === 'reply_annotation' && data.content && (
            <div className="mb-2 rounded-lg border-l-2 border-blue-500/50 bg-blue-500/5 px-3 py-2">
              <p className="text-sm text-zinc-300 line-clamp-2">
                {data.content}
              </p>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center gap-3 text-xs text-zinc-600">
            <div className="flex items-center gap-1">
              <Icon className="h-3 w-3" />
              <span>{relativeTime}</span>
            </div>
            {data.document_title && (
              <Link
                href={`/document/${data.document_id ?? ''}`}
                className="truncate text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                {data.document_title}
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
