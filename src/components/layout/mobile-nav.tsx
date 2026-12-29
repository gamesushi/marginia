'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { Home, Compass, Library, Users, BookMarked, LineChart, Download } from 'lucide-react';
import { cn } from '@/lib/utils';

const items = [
  { label: '发现', href: '/discover', icon: Compass },
  { label: '书库', href: '/library', icon: Library },
  { label: '离线', href: '/offline', icon: Download },
  { label: 'Wiki', href: '/wiki', icon: BookMarked },
  { label: '洞见', href: '/insights', icon: LineChart },
  { label: '活跃', href: '/active', icon: Users, mobileHidden: true },
  { label: '动态', href: '/home', icon: Home },
];

export function Navigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  const { user } = useAuth();
  return (
    <nav
      aria-label="主导航"
      className={
        mobile
          ? 'fixed inset-x-0 bottom-0 z-50 flex border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden'
          : 'hidden h-full items-stretch gap-5 md:flex lg:gap-8'
      }
    >
      {items
        .filter((item) => (user || item.href !== '/home') && !(mobile && item.mobileHidden))
        .map(({ label, href, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + '/');
          return (
            <Link
              key={href}
              prefetch={false}
              href={href === '/library' ? '/library?tab=public' : href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex shrink-0 items-center justify-center transition-colors hover:text-primary',
                mobile ? 'h-16 flex-1 flex-col gap-1 text-xs' : 'border-b-[3px] pt-[3px] text-[15px]',
                active
                  ? 'border-primary font-semibold text-primary'
                  : 'border-transparent text-muted-foreground',
              )}
            >
              {mobile && <Icon size={20} />}
              {label}
            </Link>
          );
        })}
    </nav>
  );
}
