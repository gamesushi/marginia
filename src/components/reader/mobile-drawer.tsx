'use client';

import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MobileDrawerProps {
  open: boolean;
  side: 'left' | 'right';
  /** Explicit width (should match the slotted panel component's own width,
   *  e.g. w-64 for ChapterNav, w-80 for AnnotationSidebar). */
  widthClass?: string;
  /** Show a header bar with a close button. Skip when the slotted component
   *  already renders its own header (ChapterNav / AnnotationSidebar do). */
  title?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Mobile-only slide-in drawer with a dimmed backdrop. Esc / backdrop click
 * closes it. Rendered with `md:hidden` so it never appears on desktop.
 */
export function MobileDrawer({
  open,
  side,
  widthClass = 'w-[82%] max-w-sm',
  title,
  onClose,
  children,
}: MobileDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="md:hidden fixed inset-0 z-[80]">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <div
        className={cn(
          'absolute top-0 bottom-0 bg-background flex flex-col shadow-2xl',
          side === 'left' ? 'left-0 border-r border-border/50' : 'right-0 border-l border-border/50',
          widthClass
        )}
      >
        {title && (
          <div className="flex items-center justify-between p-3 border-b border-border/50 shrink-0">
            <span className="text-sm font-medium">{title}</span>
            <button
              onClick={onClose}
              aria-label="关闭"
              className="p-1 -mr-1 rounded-md hover:bg-muted transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
