'use client';

import { Navigation } from './mobile-nav';
import Link from 'next/link';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SearchCommand } from '@/components/layout/search-command';
import { NotificationBell } from '@/components/social/notification-bell';
import { ThemeSwitcher } from '@/components/layout/theme-switcher';
import { ImmersiveToggleButton } from '@/components/layout/immersive-toggle-button';
import { LogOut, User, Settings, BookOpen, ShieldCheck, LayoutDashboard } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export function Navbar() {
  const { user, profile, signOut, loading } = useAuth();
  const [pendingCount, setPendingCount] = useState(0);

  // Moderators see a live count of submissions awaiting review.
  useEffect(() => {
    if (!profile?.is_moderator || !user) return;
    const supabase = createClient();
    let active = true;
    const run = async () => {
      const { count } = await supabase
        .from('documents')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending_review');
      if (active && count != null) setPendingCount(count);
    };
    void run();
    const channel = supabase
      .channel('review-pending')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'documents', filter: 'status=eq.pending_review' },
        () => void run(),
      )
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [profile?.is_moderator, user]);

  const initials = profile?.display_name
    ? profile.display_name.slice(0, 2).toUpperCase()
    : profile?.username
      ? profile.username.slice(0, 2).toUpperCase()
      : 'U';

  const handleSignOut = async () => {
    await signOut();
    window.location.href = '/login';
  };

  return (
    <header className="sticky top-0 z-50 border-b bg-card/95 backdrop-blur-xl">
      <div className="page-width flex h-16 items-center gap-1 md:gap-4 lg:h-[72px] xl:gap-9">
        <Link href="/discover" className="flex shrink-0 items-center gap-2 text-primary">
          <BookOpen className="size-7 lg:size-8" strokeWidth={2.2} />
          <span
            className={`editorial ${profile?.is_moderator ? 'hidden xl:inline' : ''} text-[23px] font-bold tracking-tight lg:text-[27px]`}
          >
            Marginia
          </span>
        </Link>
        <Navigation />
        <div className="ml-auto flex min-w-0 flex-1 justify-end">
          <SearchCommand />
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <ImmersiveToggleButton className="md:hidden" />
          <ThemeSwitcher />
          {loading ? (
            <div className="size-9" />
          ) : !user ? (
            <Link
              href="/login"
              className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              登录
            </Link>
          ) : (
            <>
              {profile?.is_moderator && (
                <Link
                  href="/review"
                  className="relative flex h-9 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  title="公共文档审核"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span className="hidden xl:inline">审核</span>
                  {pendingCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                      {pendingCount > 99 ? '99+' : pendingCount}
                    </span>
                  )}
                </Link>
              )}
              {profile?.is_moderator && (
                <Link
                  href="/admin"
                  className="relative flex h-9 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  title="管理后台"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  <span className="hidden xl:inline">后台</span>
                </Link>
              )}
              <NotificationBell />

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      aria-label="个人菜单"
                      variant="ghost"
                      className="h-9 w-9 rounded-full p-0 hover:bg-accent"
                    />
                  }
                >
                  <Avatar className="h-8 w-8 ring-1 ring-border">
                    <AvatarImage
                      src={profile?.avatar_url ?? undefined}
                      alt={profile?.display_name ?? profile?.username ?? 'User'}
                    />
                    <AvatarFallback className="bg-primary/10 text-xs font-medium text-primary">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56 border-border bg-popover">
                  <div className="px-3 py-2">
                    <p className="text-sm font-medium text-foreground">
                      {profile?.display_name || profile?.username}
                    </p>
                    <p className="text-xs text-muted-foreground">{user?.email}</p>
                  </div>
                  <DropdownMenuSeparator className="bg-border" />
                  <DropdownMenuItem
                    className="cursor-pointer gap-2 text-muted-foreground focus:bg-accent focus:text-foreground"
                    onClick={() => {
                      window.location.href = `/user/${profile?.id ?? ''}`;
                    }}
                  >
                    <User className="h-4 w-4" />
                    个人主页
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="cursor-pointer gap-2 text-muted-foreground focus:bg-accent focus:text-foreground"
                    onClick={() => {
                      window.location.href = '/settings';
                    }}
                  >
                    <Settings className="h-4 w-4" />
                    设置
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-border" />
                  <DropdownMenuItem
                    onClick={handleSignOut}
                    className="cursor-pointer gap-2 text-destructive focus:bg-destructive/10 focus:text-destructive"
                  >
                    <LogOut className="h-4 w-4" />
                    退出登录
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
