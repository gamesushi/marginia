'use client';

import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { useHydrated } from '@/hooks/use-hydrated';
import { Highlighter, MessageCircle, Lock } from 'lucide-react';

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
  /** Whether the current user is logged in. When false the menu shows a
   *  login prompt instead of the annotate actions (anonymous users can read
   *  public docs but not create annotations — surfacing this avoids the
   *  silent "nothing happens" behaviour). */
  isLoggedIn: boolean;
  /** Whether the current account may create annotations. */
  canAnnotate: boolean;
  onRequireLogin: () => void;
  onHighlight: (color: string) => void;
  onComment: () => void;
  onColorChange: (color: string) => void;
}

export function TextSelectionMenu({
  rect,
  isLoggedIn,
  canAnnotate,
  onRequireLogin,
  onHighlight,
  onComment,
  onColorChange,
}: TextSelectionMenuProps) {
  const [showColors, setShowColors] = useState(false);
  const mounted = useHydrated();
  const containerRef = useRef<HTMLDivElement>(null);

  // Attach a NATIVE mousedown listener (not React synthetic) that calls
  // preventDefault(). This prevents the browser from collapsing the text
  // selection when the user clicks any button inside the menu. Without this,
  // mousedown collapses the selection → selectionchange debounce fires 250ms
  // later → setSelection(null) → the annotation form disappears.
  // Native listener is used (not React onMouseDown) because it fires earlier
  // in the event chain and is not affected by portal event delegation quirks.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const prevent = (e: MouseEvent) => e.preventDefault();
    el.addEventListener('mousedown', prevent);
    return () => el.removeEventListener('mousedown', prevent);
  }, []);

  if (!mounted) return null;

  // Clamp inside the viewport so the menu is always fully visible & clickable
  // (the persistent side rails narrow the reading column, pushing selections
  // toward the edges where an un-clamped menu would overflow).
  const MENU_W = 224;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const left = Math.min(
    Math.max(rect.left + rect.width / 2, MENU_W / 2 + 8),
    vw - MENU_W / 2 - 8
  );
  const top = Math.min(Math.max(rect.top - 52, 56), vh - 64);

  const portalStyle: CSSProperties = {
    top: `${top}px`,
    left: `${left}px`,
    maxWidth: `calc(100vw - 16px)`,
    transform: 'translateX(-50%)',
  };

  // Also add React onMouseDown as a belt-and-suspenders backup.
  const preventSel = (e: React.MouseEvent) => e.preventDefault();

  // Not logged in → show a clear, actionable prompt instead of dead buttons.
  if (!isLoggedIn) {
    const loginMenu = (
      <div
        ref={containerRef}
        className="animate-fade-in-up fixed z-[9999]"
        style={portalStyle}
        onMouseDown={preventSel}
      >
        <div className={cn(
          'flex items-center gap-2 px-3 py-2 rounded-xl',
          'bg-popover border border-border shadow-2xl'
        )}>
          <Lock className="h-4 w-4 text-primary shrink-0" />
          <span className="text-xs text-popover-foreground whitespace-nowrap">
            登录后可使用划线 / 批注 / 留言
          </span>
          <button
            className="text-xs font-medium px-2.5 py-1 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors shrink-0"
            onMouseDown={preventSel}
            onClick={onRequireLogin}
          >
            登录
          </button>
        </div>
      </div>
    );
    return createPortal(loginMenu, window.document.body);
  }

  if (!canAnnotate) {
    const readOnlyMenu = (
      <div
        ref={containerRef}
        className="animate-fade-in-up fixed z-[9999]"
        style={portalStyle}
        onMouseDown={preventSel}
      >
        <div className={cn(
          'flex items-center gap-2 px-3 py-2 rounded-xl',
          'bg-popover border border-border shadow-2xl'
        )}>
          <Lock className="h-4 w-4 text-primary shrink-0" />
          <span className="text-xs text-popover-foreground whitespace-nowrap">
            当前为只读模式，仅版主可发布批注
          </span>
        </div>
      </div>
    );
    return createPortal(readOnlyMenu, window.document.body);
  }

  const menu = (
    <div
      ref={containerRef}
      className="animate-fade-in-up fixed z-[9999]"
      style={portalStyle}
      onMouseDown={preventSel}
    >
      <div className={cn(
        'flex items-center gap-1 px-2 py-1.5 rounded-xl',
        'bg-popover border border-border shadow-2xl'
      )}>
        {/* Highlight button — opens color picker */}
        <button
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-muted transition-colors text-popover-foreground"
          onMouseDown={preventSel}
          onClick={() => setShowColors(!showColors)}
        >
          <Highlighter className="h-4 w-4 text-amber-300" />
          <span className="text-xs font-medium">高亮</span>
        </button>

        <div className="w-px h-5 bg-border" />

        {/* Comment button — opens annotation form */}
        <button
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-muted transition-colors text-popover-foreground"
          onMouseDown={preventSel}
          onClick={onComment}
        >
          <MessageCircle className="h-4 w-4 text-blue-300" />
          <span className="text-xs font-medium">评论</span>
        </button>
      </div>

      {/* Color picker */}
      {showColors && (
        <div className={cn(
          'flex items-center gap-1.5 mt-1.5 px-3 py-2 rounded-xl',
          'bg-popover border border-border shadow-2xl',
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
              onMouseDown={preventSel}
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
