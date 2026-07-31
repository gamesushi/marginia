'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, FolderTree, BookOpen, ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/admin/documents', label: '文档管理', icon: BookOpen },
  { href: '/admin/categories', label: '分类管理', icon: FolderTree },
];

export default function AdminShell({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen bg-muted/30">
      <aside className="w-60 shrink-0 border-r border-border bg-card/60 p-4 flex flex-col gap-2">
        <div className="px-2 py-3">
          <p className="text-xs text-muted-foreground">Marginia 后台</p>
          <p className="text-sm font-semibold truncate">{name}</p>
        </div>

        <nav className="flex flex-col gap-1">
          {NAV.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors',
                  active
                    ? 'bg-primary/15 text-primary font-medium'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto pt-4 border-t border-border">
          <Link
            href="/library"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            返回书库
          </Link>
          <div className="flex items-center gap-2 px-3 pt-3 text-xs text-muted-foreground">
            <LayoutDashboard className="h-3.5 w-3.5" />
            仅审核员可访问
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-6 lg:p-8">{children}</main>
    </div>
  );
}
