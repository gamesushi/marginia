'use client';

import Link from 'next/link';
import { cn } from '@/lib/utils';
import {
  ArrowLeft,
  List,
  MessageSquare,
  Minus,
  Plus,
  BookMarked,
  Languages,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeSwitcher } from '@/components/layout/theme-switcher';
import { OfflineButton } from '@/components/offline/offline-button';
import { XStatsRow } from '@/components/documents/x-stats-row';
import { SpeechToggleButton } from './speech-controls';
import { useWikiSpace } from '@/hooks/use-wiki-space';
import type { SpeechReader } from '@/hooks/use-speech-reader';
import type { Document, ReaderSettings, LangMode } from '@/lib/types';

interface ReaderToolbarProps {
  document: Document;
  settings: ReaderSettings;
  langMode: LangMode;
  onLangModeChange: (mode: LangMode) => void;
  onUpdateSettings: (updates: Partial<ReaderSettings>) => void;
  onToggleChapterNav: () => void;
  onToggleAnnotations: () => void;
  onToggleImmersive: () => void;
  onBack: () => void;
  showChapterNav: boolean;
  showAnnotationSidebar: boolean;
  immersive: boolean;
  speech: SpeechReader;
}

const LANG_OPTIONS: Array<{ key: LangMode; label: string }> = [
  { key: 'chs', label: '中' },
  { key: 'eng', label: 'EN' },
  { key: 'jpn', label: '日' },
  { key: 'both', label: '双语' },
];

export function ReaderToolbar({
  document,
  settings,
  langMode,
  onLangModeChange,
  onUpdateSettings,
  onToggleChapterNav,
  onToggleAnnotations,
  onToggleImmersive,
  onBack,
  showChapterNav,
  showAnnotationSidebar,
  immersive,
  speech,
}: ReaderToolbarProps) {
  const wikiSpace = useWikiSpace(document.id);

  return (
    <div className={cn(
      'min-h-14 flex-wrap gap-1 py-2 border-b border-border flex items-center justify-between px-4',
      'bg-background/80 backdrop-blur-sm shrink-0 z-10'
    )}>
      {/* Left */}
      <div className="flex min-w-0 basis-full items-center gap-2 md:flex-1">
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="返回" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="editorial text-base font-semibold truncate">
          {document.title}
        </h1>
        <XStatsRow documentId={document.id} fileUrl={document.file_url} linked className="hidden shrink-0 sm:flex" />
      </div>

      {/* Right controls */}
      <div className="flex flex-wrap items-center gap-1">
        {/* Offline save */}
        <OfflineButton documentId={document.id} />
        {/* Read aloud */}
        <SpeechToggleButton speech={speech} />
        <div className="w-px h-4 bg-border/50 mx-1" />

        {/* Font size */}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label="缩小字号" disabled={settings.fontSize <= 14} onClick={() => onUpdateSettings({ fontSize: Math.max(14, settings.fontSize - 2) })}
        >
          <Minus className="h-3 w-3" />
        </Button>
        <span className="text-xs text-muted-foreground w-8 text-center">
          {settings.fontSize}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label="放大字号" disabled={settings.fontSize >= 28} onClick={() => onUpdateSettings({ fontSize: Math.min(28, settings.fontSize + 2) })}
        >
          <Plus className="h-3 w-3" />
        </Button>

        <div className="w-px h-4 bg-border/50 mx-1" />

        {/* Language switch (bilingual `:::lang` docs are Markdown imports) */}
        {document.format === 'markdown' && (
          <div
            className="flex items-center rounded-md border border-border/40 overflow-hidden text-xs"
            title="语言切换"
          >
            <Languages className="h-3 w-3 ml-1.5 mr-0.5 text-muted-foreground" />
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => onLangModeChange(opt.key)}
                className={cn(
                  'px-2 py-1 transition-colors',
                  langMode === opt.key
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Immersive reading: hide all mobile chrome until the page is tapped */}
        <Button
          variant="ghost"
          size="icon"
          className={cn('h-8 w-8', immersive && 'text-primary bg-primary/10')}
          aria-label={immersive ? '退出沉浸阅读' : '沉浸阅读'}
          title={immersive ? '退出沉浸阅读' : '沉浸阅读'}
          aria-pressed={immersive}
          onClick={onToggleImmersive}
        >
          {immersive ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </Button>

        {/* Global theme (appearance + accent, incl. 护眼) — sole theme control */}
        <ThemeSwitcher />

        {/* Bound wiki space */}
        {wikiSpace && (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-primary"
            title={`共笔 Wiki：${wikiSpace.title}`}
            nativeButton={false}
            render={<Link href={`/wiki/${wikiSpace.slug}`} />}
          >
            <BookMarked className="h-4 w-4" />
          </Button>
        )}

        {/* TOC */}
        <Button
          variant="ghost"
          size="icon"
          className={cn('h-8 w-8', showChapterNav && 'text-primary bg-primary/10')}
          aria-expanded={showChapterNav} aria-label="目录" onClick={onToggleChapterNav}
          title="目录（左栏）"
        >
          <List className="h-4 w-4" />
        </Button>

        {/* Annotations */}
        <Button
          variant="ghost"
          size="icon"
          className={cn('h-9 w-9 lg:w-auto lg:px-3', showAnnotationSidebar && 'text-primary bg-primary/10')}
          aria-expanded={showAnnotationSidebar} aria-label="批注" onClick={onToggleAnnotations}
          title="批注（右栏）"
        >
          <MessageSquare className="h-4 w-4" /><span className="hidden lg:inline">批注</span>
        </Button>
      </div>
    </div>
  );
}
