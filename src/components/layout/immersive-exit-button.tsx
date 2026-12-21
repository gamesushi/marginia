'use client';

import { Eye } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Small floating affordance shown only while immersive mode hides the mobile
 * chrome. Tapping the reading surface also reveals the full bars, but this
 * button makes the way out discoverable without any guesswork.
 */
export function ImmersiveExitButton({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label="退出沉浸阅读"
      title="退出沉浸阅读"
      onClick={onClick}
      className={cn(
        'fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-[90]',
        'inline-flex items-center gap-1.5 rounded-full border border-border/60',
        'bg-background/85 px-3 py-2 text-xs text-muted-foreground shadow-lg backdrop-blur',
        'active:bg-accent md:hidden',
        className
      )}
    >
      <Eye className="h-4 w-4" />
      退出沉浸
    </button>
  );
}
