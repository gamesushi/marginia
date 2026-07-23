'use client';

import { Palette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  useTheme,
  THEME_ACCENTS,
  ACCENT_LABELS,
  ACCENT_SWATCH,
  type ThemeMode,
  type ThemeAccent,
} from '@/components/providers/theme-provider';
import { cn } from '@/lib/utils';

const MODES: Array<{ value: ThemeMode; label: string }> = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
];

export function ThemeSwitcher() {
  const { mode, accent, setMode, setAccent } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-full hover:bg-accent"
            aria-label="切换主题"
          />
        }
      >
        <Palette className="h-4 w-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64 border-border bg-popover p-3 text-foreground shadow-xl"
      >
        {/* Appearance: light / dark */}
        <p className="mb-2 text-xs font-medium text-muted-foreground">外观</p>
        <div className="mb-4 grid grid-cols-2 gap-2">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setMode(m.value)}
              className={cn(
                'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                mode === m.value
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Accent color */}
        <p className="mb-2 text-xs font-medium text-muted-foreground">主题色</p>
        <div className="grid grid-cols-4 gap-2">
          {THEME_ACCENTS.map((a: ThemeAccent) => (
            <button
              key={a}
              type="button"
              title={ACCENT_LABELS[a]}
              aria-label={ACCENT_LABELS[a]}
              onClick={() => setAccent(a)}
              className={cn(
                'flex flex-col items-center gap-1.5 rounded-lg border p-2 transition-colors',
                accent === a
                  ? 'border-primary bg-accent'
                  : 'border-transparent hover:bg-accent'
              )}
            >
              <span
                className="h-6 w-6 rounded-full ring-1 ring-black/10"
                style={{ backgroundColor: ACCENT_SWATCH[a] }}
              />
              <span
                className={cn(
                  'text-[10px]',
                  accent === a ? 'text-primary' : 'text-muted-foreground'
                )}
              >
                {ACCENT_LABELS[a]}
              </span>
            </button>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
