'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { Home, Compass, Library, Users, BookMarked, LineChart, User } from 'lucide-react';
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
];

export function MobileNav() {
  const pathname = usePathname();
  const { profile } = useAuth();

  const profileHref = `/user/${profile?.id ?? ''}`;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/90 backdrop-blur-xl md:hidden">
      <div className="mx-auto flex h-16 max-w-md items-center justify-around px-2">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(item.href + '/');
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-1 flex-col items-center gap-1 py-1 transition-colors',
                isActive ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              <Icon
                className={cn(
                  'h-5 w-5 transition-all',
                  isActive && 'scale-110',
                )}
              />
              <span className="text-[10px] font-medium">{item.label}</span>
            </Link>
          );
        })}

        {/* Profile tab */}
        <Link
          href={profileHref}
          className={cn(
            'flex flex-1 flex-col items-center gap-1 py-1 transition-colors',
            pathname.startsWith('/profile')
              ? 'text-primary'
              : 'text-muted-foreground',
          )}
        >
          <User
            className={cn(
              'h-5 w-5 transition-all',
              pathname.startsWith('/profile') && 'scale-110',
            )}
          />
          <span className="text-[10px] font-medium">我的</span>
        </Link>
      </div>

      {/* Safe area spacer for devices with home indicator */}
      <div className="h-[env(safe-area-inset-bottom)]" />
    </nav>
  );
}
