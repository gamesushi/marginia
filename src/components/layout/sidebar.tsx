'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Home,
  Compass,
  Library,
  BookMarked,
  Users,
  LineChart,
  Settings,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
  { label: '首页', href: '/home', icon: Home },
  { label: '发现', href: '/discover', icon: Compass },
  { label: '书库', href: '/library', icon: Library },
  { label: '洞见', href: '/insights', icon: LineChart },
  { label: '活跃', href: '/active', icon: Users },
  { label: 'Wiki', href: '/wiki', icon: BookMarked },
  { label: '设置', href: '/settings', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const { profile } = useAuth();
  const [collapsed, setCollapsed] = useState(false);

  const initials = profile?.display_name
    ? profile.display_name.slice(0, 2).toUpperCase()
    : profile?.username
      ? profile.username.slice(0, 2).toUpperCase()
      : 'U';

  return (
    <aside
      className={cn(
        'hidden flex-col border-r border-border bg-background transition-all duration-300 md:flex',
        collapsed ? 'w-[68px]' : 'w-[220px]',
      )}
    >
      {/* Navigation */}
      <nav className="flex flex-1 flex-col gap-1 p-3 pt-4">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(item.href + '/');
          const Icon = item.icon;

          const linkContent = (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200',
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <Icon
                className={cn(
                  'h-5 w-5 shrink-0 transition-colors',
                  isActive
                    ? 'text-primary'
                    : 'text-muted-foreground group-hover:text-foreground',
                )}
              />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          );

          if (collapsed) {
            return (
              <Tooltip key={item.href}>
                <TooltipTrigger>{linkContent}</TooltipTrigger>
                <TooltipContent side="right" className="border-border bg-popover">
                  {item.label}
                </TooltipContent>
              </Tooltip>
            );
          }

          return linkContent;
        })}
      </nav>

      {/* Collapse toggle */}
      <div className="px-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setCollapsed(!collapsed)}
          className="mb-2 h-8 w-8 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </Button>
      </div>

      <Separator className="bg-border" />

      {/* User mini-profile */}
      <div className="p-3">
        <Link
          href={`/user/${profile?.id ?? ''}`}
          className={cn(
            'flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-accent',
            collapsed && 'justify-center px-0',
          )}
        >
          <Avatar className="h-8 w-8 shrink-0 ring-1 ring-border">
            <AvatarImage
              src={profile?.avatar_url ?? undefined}
              alt={profile?.display_name ?? profile?.username ?? 'User'}
            />
            <AvatarFallback className="bg-primary/10 text-xs font-medium text-primary">
              {initials}
            </AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">
                {profile?.display_name || profile?.username}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                @{profile?.username}
              </p>
            </div>
          )}
        </Link>
      </div>
    </aside>
  );
}
