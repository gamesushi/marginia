'use client';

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
import { LogOut, User, Settings, BookOpen } from 'lucide-react';

export function Navbar() {
  const { user, profile, signOut } = useAuth();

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
    <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#0a0a0f]/80 backdrop-blur-xl">
      <div className="flex h-14 items-center gap-4 px-4 md:px-6">
        {/* Logo — left */}
        <Link href="/home" className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/10 ring-1 ring-amber-400/20">
            <BookOpen className="h-4 w-4 text-amber-400" />
          </div>
          <span className="hidden text-lg font-bold tracking-tight text-white sm:block">
            Margin
          </span>
        </Link>

        {/* Search — center */}
        <div className="flex flex-1 justify-center">
          <SearchCommand />
        </div>

        {/* Right side — notifications + user */}
        <div className="flex shrink-0 items-center gap-1">
          <NotificationBell />

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  className="h-9 w-9 rounded-full p-0 hover:bg-white/[0.05]"
                />
              }
            >
              <Avatar className="h-8 w-8 ring-1 ring-white/[0.08]">
                <AvatarImage
                  src={profile?.avatar_url ?? undefined}
                  alt={profile?.display_name ?? profile?.username ?? 'User'}
                />
                <AvatarFallback className="bg-amber-400/10 text-xs font-medium text-amber-400">
                  {initials}
                </AvatarFallback>
              </Avatar>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-56 border-white/[0.08] bg-[#141419]"
            >
              <div className="px-3 py-2">
                <p className="text-sm font-medium text-white">
                  {profile?.display_name || profile?.username}
                </p>
                <p className="text-xs text-neutral-500">{user?.email}</p>
              </div>
              <DropdownMenuSeparator className="bg-white/[0.06]" />
              <DropdownMenuItem
                className="cursor-pointer gap-2 text-neutral-300 focus:bg-white/[0.05] focus:text-white"
                onClick={() => { window.location.href = `/user/${profile?.id ?? ''}`; }}
              >
                <User className="h-4 w-4" />
                个人主页
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer gap-2 text-neutral-300 focus:bg-white/[0.05] focus:text-white"
                onClick={() => { window.location.href = '/settings'; }}
              >
                <Settings className="h-4 w-4" />
                设置
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-white/[0.06]" />
              <DropdownMenuItem
                onClick={handleSignOut}
                className="cursor-pointer gap-2 text-red-400 focus:bg-red-400/10 focus:text-red-400"
              >
                <LogOut className="h-4 w-4" />
                退出登录
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
