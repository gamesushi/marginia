'use client';

import { cn } from '@/lib/utils';
import { X, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { Chapter } from '@/lib/types';

interface ChapterNavProps {
  chapters: Chapter[];
  onSelectChapter: (chapterId: string) => void;
  onClose: () => void;
}

export function ChapterNav({ chapters, onSelectChapter, onClose }: ChapterNavProps) {
  return (
    <div className="w-64 border-r border-border/50 bg-background/95 backdrop-blur-sm shrink-0">
      <div className="flex items-center justify-between p-4 border-b border-border/50">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-amber-500" />
          <span className="text-sm font-medium">目录</span>
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <ScrollArea className="h-[calc(100vh-8rem)]">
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
              <span className="flex-1 group-hover:text-amber-400 transition-colors line-clamp-2">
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
