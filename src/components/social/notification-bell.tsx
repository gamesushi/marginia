'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Bell, Users, Heart, MessageCircle, AtSign } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { resolveReadingEvents } from '@/lib/reading-events';
import { createClient } from '@/lib/supabase/client';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Notification } from '@/lib/types';
import { cn } from '@/lib/utils';

const notificationIcons: Record<string, typeof Bell> = {
  follow: Users,
  annotation_reply: MessageCircle,
  annotation_like: Heart,
  reply_like: Heart,
  mention: AtSign,
  document_annotation: MessageCircle,
};

const notificationVerbs: Record<string, string> = {
  follow: '关注了你',
  annotation_reply: '回复了你的批注',
  annotation_like: '赞了你的批注',
  reply_like: '赞了你的回复',
  mention: '提到了你',
  document_annotation: '在你的文档上添加了批注',
};

export function NotificationBell() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const supabase = createClient();

  const fetchNotifications = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const { data, error } = await supabase
      .from('notifications')
      .select('*, actor:profiles!notifications_actor_id_fkey(*)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (!error && data) {
      const resolved = await resolveReadingEvents(data as Notification[]);
      setNotifications(resolved);
      setUnreadCount(resolved.filter((n) => !n.is_read).length);
    }
  }, [supabase]);

  useEffect(() => {
    void (async () => { await fetchNotifications(); })();

    // Set up realtime subscription
    const channel = supabase
      .channel('notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        () => {
          fetchNotifications();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchNotifications, supabase]);

  const markAllAsRead = async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length === 0) return;

    await supabase
      .from('notifications')
      .update({ is_read: true })
      .in('id', unreadIds);

    setNotifications((prev) =>
      prev.map((n) => ({ ...n, is_read: true }))
    );
    setUnreadCount(0);
  };

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (open) {
      markAllAsRead();
    }
  };

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <button className="relative rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" />
        }
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 border-border bg-popover p-0 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-popover-foreground">通知</h3>
          {notifications.length > 0 && (
            <button
              onClick={markAllAsRead}
              className="text-xs text-muted-foreground transition-colors hover:text-primary"
            >
              全部已读
            </button>
          )}
        </div>

        {/* Notification list */}
        <div className="max-h-96 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <Bell className="mb-2 h-8 w-8 text-muted-foreground/50" />
              <p className="text-sm">暂无通知</p>
            </div>
          ) : (
            notifications.map((notification) => {
              const Icon =
                notificationIcons[notification.type] ?? Bell;
              const verb =
                notificationVerbs[notification.type] ?? '与你互动了';
              const actor = notification.actor;
              const data = notification.data as Record<string, string | undefined>;

              return (
                <div
                  key={notification.id}
                  className={cn(
                    'flex gap-3 border-b border-border px-4 py-3 transition-colors hover:bg-muted/50',
                    !notification.is_read && 'bg-primary/[0.05]'
                  )}
                >
                  {/* Actor avatar */}
                  <Link
                    href={`/user/${actor?.id ?? ''}`}
                    className="shrink-0"
                  >
                    {actor?.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- user avatar from arbitrary URL; next/image config not warranted
                      <img
                        src={actor.avatar_url}
                        alt={actor.display_name ?? actor.username}
                        className="h-8 w-8 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <span className="text-xs font-bold">
                          {(actor?.display_name ?? actor?.username ?? '?')
                            .charAt(0)
                            .toUpperCase()}
                        </span>
                      </div>
                    )}
                  </Link>

                  {/* Content */}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-popover-foreground">
                      <span className="font-medium text-foreground">
                        {actor?.display_name ?? actor?.username ?? '用户'}
                      </span>{' '}
                      {verb}
                    </p>
                    {data.highlighted_text && (
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        &ldquo;{data.highlighted_text}&rdquo;
                      </p>
                    )}
                    <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <Icon className="h-3 w-3" />
                      <span>
                        {formatDistanceToNow(
                          new Date(notification.created_at),
                          { addSuffix: true, locale: zhCN }
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Unread indicator */}
                  {!notification.is_read && (
                    <div className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  )}
                </div>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
