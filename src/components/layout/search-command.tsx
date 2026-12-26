'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import type { Annotation } from '@/lib/types';
import { annotationHref } from '@/lib/annotation-links';
import { createClient } from '@/lib/supabase/client';
import { FileText, User, Highlighter, Search } from 'lucide-react';

interface SearchResult {
  id: string;
  type: 'document' | 'user' | 'annotation';
  title: string;
  subtitle: string;
  href: string;
}

export function SearchCommand() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const router = useRouter();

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

  const performSearch = useCallback(async (searchQuery: string, signal: AbortSignal) => {
    if (!searchQuery.trim()) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const supabase = createClient();
    const pattern = JSON.stringify('%' + searchQuery.trim() + '%');
    const searchResults: SearchResult[] = [];

    try {
      const [{ data: docs }, { data: users }, { data: annotations }] = await Promise.all([
        supabase
          .from('documents')
          .select('id, title, author')
          .or(`title.ilike.${pattern},author.ilike.${pattern}`)
          .eq('visibility', 'public')
          .eq('status', 'published')
          .limit(20)
          .abortSignal(signal),
        supabase
          .from('profiles')
          .select('id, display_name, username')
          .or(`display_name.ilike.${pattern},username.ilike.${pattern}`)
          .limit(20)
          .abortSignal(signal),
        supabase
          .from('annotations')
          .select(
            'id, document_id, highlighted_text, comment, comment_en, wiki_page:wiki_pages(slug, wiki_spaces:wiki_spaces(slug))',
          )
          .or(`highlighted_text.ilike.${pattern},comment.ilike.${pattern},comment_en.ilike.${pattern}`)
          .eq('visibility', 'public')
          .limit(20)
          .abortSignal(signal)
          .overrideTypes<
            Pick<Annotation, 'id' | 'document_id' | 'highlighted_text' | 'comment' | 'comment_en' | 'wiki_page'>[],
            { merge: false }
          >(),
      ]);
      docs?.forEach((doc) => {
        searchResults.push({
          id: doc.id,
          type: 'document',
          title: doc.title,
          subtitle: doc.author || '未知作者',
          href: `/document/${doc.id}`,
        });
      });

      users?.forEach((u) => {
        searchResults.push({
          id: u.id,
          type: 'user',
          title: u.display_name || u.username,
          subtitle: `@${u.username}`,
          href: `/user/${u.id}`,
        });
      });

      annotations?.forEach((ann) => {
        const href = annotationHref(ann);
        if (!href) return;
        searchResults.push({
          id: ann.id,
          type: 'annotation',
          title: ann.highlighted_text
            ? ann.highlighted_text.slice(0, 60) + (ann.highlighted_text.length > 60 ? '…' : '')
            : '批注',
          subtitle: (() => {
            // Show the English text when the query matched only it.
            const q = searchQuery.trim().toLowerCase();
            const text =
              ann.comment_en && q && !ann.comment?.toLowerCase().includes(q) && ann.comment_en.toLowerCase().includes(q)
                ? ann.comment_en
                : ann.comment;
            return text ? text.slice(0, 40) + (text.length > 40 ? '…' : '') : '';
          })(),
          href,
        });
      });
    } catch {
      // Network / query errors: fall through with whatever we collected
    } finally {
      if (!signal.aborted) {
        setResults(searchResults);
        setIsSearching(false);
      }
    }
  }, []);

  // Debounced search
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      performSearch(query, controller.signal);
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, performSearch]);

  const handleSelect = (result: SearchResult) => {
    setOpen(false);
    setQuery('');
    router.push(result.href);
  };

  const iconMap: Record<string, typeof Search> = {
    document: FileText,
    user: User,
    annotation: Highlighter,
  };

  const groupLabels: Record<string, string> = {
    document: '文档',
    user: '用户',
    annotation: '批注',
  };

  const grouped = results.reduce<Record<string, SearchResult[]>>((acc, r) => {
    (acc[r.type] ??= []).push(r);
    return acc;
  }, {});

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

      <CommandDialog
        title="全站搜索"
        description="输入文献标题、作者、用户或批注关键词"
        className="max-sm:top-[10%]"
        open={open}
        onOpenChange={setOpen}
      >
        {/* shouldFilter=false: results come pre-filtered from the server */}
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="搜索文献、作者、用户或批注…"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            {isSearching ? (
              <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                搜索中...
              </div>
            ) : (
              <>
                <CommandEmpty>{query.trim() ? '未找到结果' : '输入关键词开始搜索'}</CommandEmpty>
                {Object.entries(grouped).map(([type, items]) => {
                  const Icon = iconMap[type] ?? Search;
                  return (
                    <CommandGroup key={type} heading={groupLabels[type] ?? type}>
                      {items.map((result) => (
                        <CommandItem
                          key={`${result.type}-${result.id}`}
                          value={`${result.type}-${result.id}`}
                          onSelect={() => handleSelect(result)}
                          className="flex items-center gap-3"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm">{result.title}</p>
                            {result.subtitle && (
                              <p className="truncate text-xs text-muted-foreground">{result.subtitle}</p>
                            )}
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  );
                })}
              </>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
