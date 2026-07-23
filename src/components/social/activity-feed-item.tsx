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
    <div className="group rounded-xl border border-border/50 bg-card p-4 transition-all duration-200 hover:border-border hover:bg-muted/50">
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
              className="h-10 w-10 rounded-full object-cover ring-2 ring-border"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary ring-2 ring-border">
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
              className="truncate text-sm font-semibold text-foreground hover:text-primary transition-colors"
            >
              {profile?.display_name ?? profile?.username ?? '用户'}
            </Link>
            <span className="shrink-0 text-sm text-muted-foreground">{verb}</span>
            {activity.type === 'follow_user' && data.target_name && (
              <Link
                href={`/user/${data.target_id ?? ''}`}
                className="truncate text-sm font-semibold text-foreground hover:text-primary transition-colors"
              >
                {data.target_name}
              </Link>
            )}
          </div>

          {/* Annotation quote */}
          {activity.type === 'create_annotation' && data.highlighted_text && (
            <div className="mb-2 rounded-lg border-l-2 border-primary/50 bg-primary/5 px-3 py-2">
              <p className="text-sm text-foreground/90 line-clamp-3">
                &ldquo;{data.highlighted_text}&rdquo;
              </p>
              {data.comment && (
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {data.comment}
                </p>
              )}
            </div>
          )}

          {/* Like annotation */}
          {activity.type === 'like_annotation' && data.highlighted_text && (
            <div className="mb-2 rounded-lg border-l-2 border-pink-500/50 bg-pink-500/5 px-3 py-2">
              <p className="text-sm text-foreground/90 line-clamp-2">
                &ldquo;{data.highlighted_text}&rdquo;
              </p>
            </div>
          )}

          {/* Document card */}
          {activity.type === 'upload_document' && data.title && (
            <Link
              href={`/document/${data.document_id ?? ''}`}
              className="mb-2 flex items-center gap-3 rounded-lg border border-border/50 bg-muted/30 p-3 transition-colors hover:border-border hover:bg-muted/50"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <FileText className="h-5 w-5 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {data.title}
                </p>
                {data.author && (
                  <p className="truncate text-xs text-muted-foreground">
                    {data.author}
                  </p>
                )}
              </div>
            </Link>
          )}

          {/* Reply annotation */}
          {activity.type === 'reply_annotation' && data.content && (
            <div className="mb-2 rounded-lg border-l-2 border-primary/50 bg-primary/5 px-3 py-2">
              <p className="text-sm text-foreground/90 line-clamp-2">
                {data.content}
              </p>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-1">
              <Icon className="h-3 w-3" />
              <span>{relativeTime}</span>
            </div>
            {data.document_title && (
              <Link
                href={`/document/${data.document_id ?? ''}`}
                className="truncate text-muted-foreground hover:text-foreground transition-colors"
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
