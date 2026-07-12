import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

interface TrendingSectionProps {
  title: string;
  icon?: React.ReactNode;
  viewAllHref?: string;
  children: React.ReactNode;
}

export function TrendingSection({
  title,
  icon,
  viewAllHref,
  children,
}: TrendingSectionProps) {
  return (
    <section>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="text-lg font-semibold">{title}</h2>
        </div>
        {viewAllHref && (
          <Link
            href={viewAllHref}
            className="group flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-amber-500"
          >
            查看全部
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
