'use client';

import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useImmersiveMode } from '@/hooks/use-immersive-mode';

/** Compact toggle for the global mobile navigation bar. */
export function ImmersiveToggleButton({
  className,
  onAfterToggle,
}: {
  className?: string;
  onAfterToggle?: (immersive: boolean) => void;
}) {
  const { immersive, setImmersive } = useImmersiveMode();

  const handleClick = () => {
    const next = !immersive;
    setImmersive(next);
    onAfterToggle?.(next);
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn('h-8 w-8', className)}
      aria-label={immersive ? '退出沉浸阅读' : '沉浸阅读'}
      title={immersive ? '退出沉浸阅读' : '沉浸阅读'}
      onClick={handleClick}
    >
      {immersive ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
    </Button>
  );
}
