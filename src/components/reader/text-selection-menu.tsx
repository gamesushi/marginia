'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { useHydrated } from '@/hooks/use-hydrated';
import { Highlighter, MessageCircle, Bookmark } from 'lucide-react';

const COLORS = [
  { value: '#FBBF24', label: '琥珀', class: 'bg-amber-400' },
  { value: '#34D399', label: '翠绿', class: 'bg-emerald-400' },
  { value: '#60A5FA', label: '天蓝', class: 'bg-blue-400' },
  { value: '#F472B6', label: '粉红', class: 'bg-pink-400' },
  { value: '#A78BFA', label: '紫罗兰', class: 'bg-violet-400' },
];

interface TextSelectionMenuProps {
  /** Viewport rect of the selection the menu should anchor to */
  rect: DOMRect;
  onHighlight: (color: string) => void;
  onComment: () => void;
  onColorChange: (color: string) => void;
}

export function TextSelectionMenu({
  rect,
  onHighlight,
  onComment,
  onColorChange,
}: TextSelectionMenuProps) {
  const [showColors, setShowColors] = useState(false);
  const mounted = useHydrated();

  if (!mounted) return null;

  const left = rect.left + rect.width / 2;

  const menu = (
    <div
      className="animate-fade-in-up fixed z-50"
      style={{
        top: `${rect.top - 52}px`,
        left: `${left}px`,
        transform: 'translateX(-50%)',
      }}
    >
      <div className={cn(
        'flex items-center gap-1 px-2 py-1.5 rounded-xl',
        'bg-zinc-800 border border-zinc-700 shadow-2xl'
      )}>
        {/* Highlight button */}
        <button
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-zinc-700 transition-colors text-zinc-200"
          onClick={() => setShowColors(!showColors)}
        >
          <Highlighter className="h-4 w-4 text-amber-400" />
          <span className="text-xs">高亮</span>
        </button>

        <div className="w-px h-5 bg-zinc-600" />

        {/* Comment button */}
        <button
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-zinc-700 transition-colors text-zinc-200"
          onClick={onComment}
        >
          <MessageCircle className="h-4 w-4 text-blue-400" />
          <span className="text-xs">评论</span>
        </button>

        <div className="w-px h-5 bg-zinc-600" />

        {/* Bookmark button */}
        <button
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-zinc-700 transition-colors text-zinc-200"
          onClick={() => onHighlight('#FBBF24')}
        >
          <Bookmark className="h-4 w-4 text-emerald-400" />
          <span className="text-xs">收藏</span>
        </button>
      </div>

      {/* Color picker */}
      {showColors && (
        <div className={cn(
          'flex items-center gap-1.5 mt-1.5 px-3 py-2 rounded-xl',
          'bg-zinc-800 border border-zinc-700 shadow-2xl',
          'justify-center'
        )}>
          {COLORS.map((color) => (
            <button
              key={color.value}
              className={cn(
                'h-6 w-6 rounded-full transition-all',
                color.class,
                'hover:scale-110 hover:ring-2 hover:ring-white/30'
              )}
              onClick={() => {
                onColorChange(color.value);
                onHighlight(color.value);
                setShowColors(false);
              }}
              title={color.label}
            />
          ))}
        </div>
      )}
    </div>
  );

  return createPortal(menu, window.document.body);
}
