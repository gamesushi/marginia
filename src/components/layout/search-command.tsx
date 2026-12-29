'use client';

import { useState, useEffect } from 'react';
import { Search } from 'lucide-react';
import dynamic from 'next/dynamic';

const SearchDialog = dynamic(() => import('./search-dialog'));

export function SearchCommand() {
  const [open, setOpen] = useState(false);
  // Listen for Cmd+K / Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      {/* Prominent centered trigger, matching the navbar */}
      <button
        onClick={() => setOpen(true)}
        aria-label="搜索文献、作者、批注或用户"
        className="flex size-10 items-center justify-center gap-2 rounded-full border-transparent lg:w-full lg:max-w-[320px] lg:justify-start lg:border lg:border-border lg:bg-muted/50 lg:px-4 text-sm text-muted-foreground transition-colors hover:border-primary/30 hover:bg-muted hover:text-foreground"
      >
        <Search className="h-4 w-4" />
        <span className="hidden truncate lg:block">搜索文献、作者、批注…</span>
        <kbd className="ml-auto hidden rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground xl:inline-block">
          ⌘K
        </kbd>
      </button>

      {open && <SearchDialog setOpen={setOpen} />}
    </>
  );
}
