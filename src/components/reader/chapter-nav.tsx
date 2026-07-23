'use client';

import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { Chapter } from '@/lib/types';

interface ChapterNavProps {
  chapters: Chapter[];
  collapsed: boolean;
  onToggle: () => void;
  onSelectChapter: (chapterId: string) => void;
}

export function ChapterNav({ chapters, collapsed, onToggle, onSelectChapter }: ChapterNavProps) {
  // Collapsed rail — always visible and one click away from expanding again.
  if (collapsed) {
    return (
      <div className="w-9 border-r border-border/50 bg-background/95 backdrop-blur-sm shrink-0 flex flex-col items-center py-3">
        <Button variant="ghost" size="icon" className="h-8 w-8 text-primary" onClick={onToggle} title="展开目录">
          <ChevronRight className="h-4 w-4" />
        </Button>
        <BookOpen className="h-4 w-4 text-muted-foreground mt-3" />
      </div>
    );
  }

  return (
    <div className="w-64 border-r border-border/50 bg-background/95 backdrop-blur-sm shrink-0 flex flex-col">
      <div className="flex items-center justify-between p-4 border-b border-border/50">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium">目录</span>
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onToggle} title="收起目录">
          <ChevronLeft className="h-4 w-4" />
        </Button>
      </div>
      <ScrollArea className="flex-1">
        <div className="p-2">
          {chapters.map((chapter, index) => (
            <button
              key={chapter.id}
              onClick={() => onSelectChapter(chapter.id)}
              className={cn(
                'w-full text-left px-3 py-2.5 rounded-lg text-sm',
                'hover:bg-muted/50 transition-colors',
                'flex items-start gap-2 group'
              )}
            >
              <span className="text-xs text-muted-foreground mt-0.5 shrink-0 w-5">
                {index + 1}
              </span>
              <span className="flex-1 group-hover:text-primary transition-colors line-clamp-2">
                {chapter.title || `第 ${index + 1} 章`}
              </span>
              {chapter.paragraph_count > 0 && (
                <span className="text-xs text-muted-foreground shrink-0">
                  {chapter.paragraph_count}段
                </span>
              )}
            </button>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
