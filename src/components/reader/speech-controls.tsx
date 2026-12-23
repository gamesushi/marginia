'use client';

import { useState, useEffect, useRef } from 'react';
import {
  Volume2,
  Pause,
  Play,
  Square,
  Settings2,
  ListStart,
  Check,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { SpeechReader } from '@/hooks/use-speech-reader';

/** Compact toolbar button shown in ReaderToolbar / MobileReaderBar. */
export function SpeechToggleButton({
  speech,
  compact = false,
}: {
  speech: SpeechReader;
  compact?: boolean;
}) {
  if (!speech.supported) return null;
  const label =
    speech.status === 'playing'
      ? '暂停朗读'
      : speech.status === 'paused'
        ? '继续朗读'
        : '语音朗读';

  if (compact) {
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={speech.toggle}
        className={cn(
          'flex flex-col items-center justify-center h-12 w-11 rounded-lg transition-colors',
          speech.status !== 'idle'
            ? 'text-primary bg-primary/10'
            : 'text-foreground/80 active:bg-muted'
        )}
      >
        {speech.status === 'playing' ? (
          <Pause className="h-5 w-5" />
        ) : (
          <Volume2 className="h-5 w-5" />
        )}
      </button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn('h-8 w-8', speech.status !== 'idle' && 'text-primary bg-primary/10')}
      aria-label={label}
      aria-pressed={speech.status !== 'idle'}
      title={label}
      onClick={speech.toggle}
    >
      {speech.status === 'playing' ? (
        <Pause className="h-4 w-4" />
      ) : (
        <Volume2 className="h-4 w-4" />
      )}
    </Button>
  );
}

/**
 * Floating read-aloud player. Appears once reading starts, so it stays out of
 * the way until needed and remains usable in mobile immersive mode.
 *
 * The settings panel is rendered inline (not via a body portal) because the
 * reader page lives inside a `z-[60]` stacking context and portal popups at
 * `z-50` would be covered by the reading surface.
 */
export function SpeechPlayerBar({ speech }: { speech: SpeechReader }) {
  const [open, setOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  if (!speech.supported || (speech.status === 'idle' && !open)) return null;

  const voices = speech.voices.filter((v) => /^(zh|en|ja)/i.test(v.lang));
  const currentVoice = speech.voices.find((v) => v.voiceURI === speech.voiceURI);
  const activeVoiceURI = speech.voiceURI || currentVoice?.voiceURI || '';

  return (
    <div
      ref={barRef}
      role="region"
      aria-label="语音朗读控制"
      className={cn(
        'fixed left-1/2 -translate-x-1/2 z-[80]',
        'bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-6',
        'max-w-[calc(100vw-1.5rem)]'
      )}
      onClick={(e) => e.stopPropagation()}
    >
      {open && (
        <div
          className="absolute bottom-full right-0 mb-2 w-64 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">语速</p>
          <div className="mb-3 flex gap-1">
            {speech.rates.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => speech.setRate(r)}
                className={cn(
                  'flex-1 rounded-md border px-1 py-1 text-xs transition-colors',
                  speech.rate === r
                    ? 'border-primary bg-primary/10 text-primary font-medium'
                    : 'border-border text-muted-foreground hover:bg-muted'
                )}
              >
                {r}×
              </button>
            ))}
          </div>

          <p className="mb-1.5 text-xs font-medium text-muted-foreground">朗读语音</p>
          <div className="mb-3 max-h-36 overflow-y-auto rounded-md border border-border/60">
            {voices.length === 0 ? (
              <p className="px-2 py-2 text-xs text-muted-foreground">使用系统默认语音</p>
            ) : (
              voices.map((v) => (
                <button
                  key={v.voiceURI}
                  type="button"
                  onClick={() => speech.setVoiceURI(v.voiceURI)}
                  className={cn(
                    'flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-xs transition-colors',
                    activeVoiceURI === v.voiceURI
                      ? 'bg-primary/10 text-primary'
                      : 'hover:bg-muted text-foreground/85'
                  )}
                >
                  <span className="truncate flex-1">{v.name}</span>
                  <span className="text-[10px] text-muted-foreground shrink-0">{v.lang}</span>
                  {activeVoiceURI === v.voiceURI && <Check className="h-3 w-3 shrink-0" />}
                </button>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={() => speech.setAutoScroll(!speech.autoScroll)}
            className="flex w-full items-center justify-between rounded-md px-1 py-1.5 text-xs hover:bg-muted"
          >
            <span>朗读时自动滚动跟随</span>
            <span
              className={cn(
                'inline-flex h-4 w-7 items-center rounded-full px-0.5 transition-colors',
                speech.autoScroll ? 'bg-primary' : 'bg-muted-foreground/30'
              )}
            >
              <span
                className={cn(
                  'h-3 w-3 rounded-full bg-background transition-transform',
                  speech.autoScroll && 'translate-x-3'
                )}
              />
            </span>
          </button>

          <div className="my-2 h-px bg-border" />
          <button
            type="button"
            onClick={() => {
              speech.startFromVisible();
              setOpen(false);
            }}
            className="flex w-full items-center gap-1.5 rounded-md px-1 py-1.5 text-xs text-foreground/85 hover:bg-muted"
          >
            <ListStart className="h-3.5 w-3.5" />
            从当前阅读位置开始
          </button>
        </div>
      )}

      <div className="flex items-center gap-1.5 rounded-full border border-border bg-popover/95 backdrop-blur px-2.5 py-1.5 shadow-xl text-popover-foreground">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-full shrink-0"
          aria-label={speech.status === 'playing' ? '暂停朗读' : '继续朗读'}
          onClick={speech.toggle}
        >
          {speech.status === 'playing' ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4" />
          )}
        </Button>

        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-full shrink-0"
          aria-label="停止朗读"
          title="停止朗读"
          onClick={() => {
            speech.stop();
            setOpen(false);
          }}
        >
          <Square className="h-3.5 w-3.5" />
        </Button>

        <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap px-1">
          {speech.progress.total > 0
            ? `${speech.progress.current} / ${speech.progress.total} 段`
            : '准备朗读'}
        </span>

        <button
          type="button"
          aria-label="朗读设置"
          title="语速、语音与跟随设置"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            'flex items-center gap-1 rounded-full px-2 py-1 text-xs transition-colors shrink-0',
            open ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'
          )}
        >
          <Settings2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{speech.rate}×</span>
        </button>
      </div>
    </div>
  );
}
