'use client';

import type { ReactNode } from 'react';
import { List, Search, MessageSquare, Palette, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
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
} from '@/components/providers/theme-provider';
import { SpeechToggleButton } from './speech-controls';
import type { SpeechReader } from '@/hooks/use-speech-reader';

interface MobileReaderBarProps {
  /** Opens the TOC / outline drawer. */
  onCatalog: () => void;
  /** Opens the in-page search overlay. Omit to hide the search button. */
  onSearch?: () => void;
  /** Decrease reading font size (or zoom out for PDFs). */
  onFontDec: () => void;
  /** Increase reading font size (or zoom in for PDFs). */
  onFontInc: () => void;
  /** Opens the annotations drawer. Omit to hide the button. */
  onAnnotations?: () => void;
  /** Whether immersive mode is active. */
  immersive?: boolean;
  /** Toggles immersive mode. Omit to hide the button. */
  onToggleImmersive?: () => void;
  /** Read-aloud controller. Omit to hide the speech button. */
  speech?: SpeechReader;
}

/**
 * Persistent bottom toolbar for the mobile WeChat-Reading-style mode.
 * Mirrors bookhub's wechat-bottom-bar: catalog / search / font− / font+ /
 * style (appearance + reading accent incl. 护眼) / annotations. Always visible
 * on mobile so reading controls stay one tap away even in immersive mode.
 */
export function MobileReaderBar({
  onCatalog,
  onSearch,
  onFontDec,
  onFontInc,
  onAnnotations,
  immersive,
  onToggleImmersive,
  speech,
}: MobileReaderBarProps) {
  const { mode, accent, setMode, setAccent } = useTheme();

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-[70] h-[calc(3.5rem+env(safe-area-inset-bottom))] bg-background/95 backdrop-blur border-t border-border/50 flex items-center justify-around px-1 pb-[env(safe-area-inset-bottom)]">
      <BarButton label="目录" onClick={onCatalog}>
        <List className="h-5 w-5" />
      </BarButton>
      {onSearch && (
        <BarButton label="搜索" onClick={onSearch}>
          <Search className="h-5 w-5" />
        </BarButton>
      )}
      {speech && <SpeechToggleButton speech={speech} compact />}
      <BarButton label="缩小字号" onClick={onFontDec}>
        <span className="text-base font-semibold leading-none">A−</span>
      </BarButton>
      <BarButton label="放大字号" onClick={onFontInc}>
        <span className="text-lg font-bold leading-none">A+</span>
      </BarButton>

      {/* Appearance + reading style (护眼 etc.) — full theme control on mobile */}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label="风格"
              className="flex flex-col items-center justify-center h-12 w-12 rounded-lg text-foreground/80 active:bg-muted transition-colors"
            >
              <Palette className="h-5 w-5" />
            </button>
          }
        />
        <DropdownMenuContent
          side="top"
          align="end"
          className="w-56 border-border bg-popover p-3 text-foreground shadow-xl z-[100]"
        >
          <p className="mb-2 text-xs font-medium text-muted-foreground">外观</p>
          <div className="mb-4 grid grid-cols-2 gap-2">
            {(['light', 'dark'] as ThemeMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                  mode === m
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                {m === 'light' ? '浅色' : '深色'}
              </button>
            ))}
          </div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">主题色</p>
          <div className="grid grid-cols-4 gap-2">
            {THEME_ACCENTS.map((a) => (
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

      {onAnnotations && (
        <BarButton label="批注" onClick={onAnnotations}>
          <MessageSquare className="h-5 w-5" />
        </BarButton>
      )}

      {onToggleImmersive && (
        <BarButton
          label={immersive ? '退出沉浸' : '沉浸阅读'}
          onClick={onToggleImmersive}
        >
          {immersive ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
        </BarButton>
      )}
    </div>
  );
}

function BarButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        'flex flex-col items-center justify-center h-12 w-11 rounded-lg',
        'text-foreground/80 active:bg-muted transition-colors'
      )}
    >
      {children}
    </button>
  );
}
