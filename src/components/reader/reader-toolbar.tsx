'use client';

import Link from 'next/link';
import { cn } from '@/lib/utils';
import {
  ArrowLeft,
  List,
  MessageSquare,
  Minus,
  Plus,
  Sun,
  Moon,
  BookOpen,
  BookMarked,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useWikiSpace } from '@/hooks/use-wiki-space';
import type { Document, ReaderSettings } from '@/lib/types';

interface ReaderToolbarProps {
  document: Document;
  settings: ReaderSettings;
  onUpdateSettings: (updates: Partial<ReaderSettings>) => void;
  onToggleChapterNav: () => void;
  onToggleAnnotations: () => void;
  onBack: () => void;
}

export function ReaderToolbar({
  document,
  settings,
  onUpdateSettings,
  onToggleChapterNav,
  onToggleAnnotations,
  onBack,
}: ReaderToolbarProps) {
  const wikiSpace = useWikiSpace(document.id);
  const themeIcons: Record<string, typeof Sun> = {
    light: Sun,
    dark: Moon,
    sepia: BookOpen,
  };
  const ThemeIcon = themeIcons[settings.theme] || Sun;

  const cycleTheme = () => {
    const themes: Array<'light' | 'dark' | 'sepia'> = ['light', 'dark', 'sepia'];
    const currentIndex = themes.indexOf(settings.theme);
    const next = themes[(currentIndex + 1) % themes.length];
    onUpdateSettings({ theme: next });
  };

  return (
    <div className={cn(
      'h-12 border-b border-border/30 flex items-center justify-between px-4',
      'bg-background/80 backdrop-blur-sm shrink-0 z-10'
    )}>
      {/* Left */}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="text-sm font-medium truncate max-w-[200px] md:max-w-md">
          {document.title}
        </h1>
      </div>

      {/* Right controls */}
      <div className="flex items-center gap-1">
        {/* Font size */}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => onUpdateSettings({ fontSize: Math.max(14, settings.fontSize - 2) })}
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
          onClick={() => onUpdateSettings({ fontSize: Math.min(28, settings.fontSize + 2) })}
        >
          <Plus className="h-3 w-3" />
        </Button>

        <div className="w-px h-4 bg-border/50 mx-1" />

        {/* Theme */}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={cycleTheme}
          title={`当前: ${settings.theme}`}
        >
          <ThemeIcon className="h-4 w-4" />
        </Button>

        {/* Bound wiki space */}
        {wikiSpace && (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-amber-500"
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
          className="h-8 w-8"
          onClick={onToggleChapterNav}
        >
          <List className="h-4 w-4" />
        </Button>

        {/* Annotations */}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onToggleAnnotations}
        >
          <MessageSquare className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
