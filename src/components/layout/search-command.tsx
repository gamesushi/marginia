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
import { createClient } from '@/lib/supabase/client';
import {
  FileText,
  User,
  Highlighter,
  Search,
} from 'lucide-react';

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

  const performSearch = useCallback(async (searchQuery: string) => {
    if (!searchQuery.trim()) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const supabase = createClient();
    const searchResults: SearchResult[] = [];

    try {
      // Documents (public, by title)
      const { data: docs } = await supabase
        .from('documents')
        .select('id, title, author')
        .ilike('title', `%${searchQuery}%`)
        .eq('visibility', 'public')
        .eq('status', 'published')
        .limit(5);

      docs?.forEach((doc) => {
        searchResults.push({
          id: doc.id,
          type: 'document',
          title: doc.title,
          subtitle: doc.author || '未知作者',
          href: `/document/${doc.id}`,
        });
      });

      // Users (by display name or username)
      const { data: users } = await supabase
        .from('profiles')
        .select('id, display_name, username')
        .or(`display_name.ilike.%${searchQuery}%,username.ilike.%${searchQuery}%`)
        .limit(5);

      users?.forEach((u) => {
        searchResults.push({
          id: u.id,
          type: 'user',
          title: u.display_name || u.username,
          subtitle: `@${u.username}`,
          href: `/user/${u.id}`,
        });
      });

      // Public annotations (by highlighted text or comment)
      const { data: annotations } = await supabase
        .from('annotations')
        .select('id, document_id, highlighted_text, comment')
        .or(`highlighted_text.ilike.%${searchQuery}%,comment.ilike.%${searchQuery}%`)
        .eq('visibility', 'public')
        .limit(5);

      annotations?.forEach((ann) => {
        searchResults.push({
          id: ann.id,
          type: 'annotation',
          title: ann.highlighted_text
            ? ann.highlighted_text.slice(0, 60) + (ann.highlighted_text.length > 60 ? '…' : '')
            : '批注',
          subtitle: ann.comment
            ? ann.comment.slice(0, 40) + (ann.comment.length > 40 ? '…' : '')
            : '',
          href: `/document/${ann.document_id}#annotation-${ann.id}`,
        });
      });
    } catch {
      // Network / query errors: fall through with whatever we collected
    } finally {
      setResults(searchResults);
      setIsSearching(false);
    }
  }, []);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      performSearch(query);
    }, 300);

    return () => clearTimeout(timer);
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
        className="flex h-9 w-full max-w-sm items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 text-sm text-muted-foreground transition-colors hover:border-primary/30 hover:bg-muted hover:text-foreground"
      >
        <Search className="h-4 w-4" />
        <span>搜索文档、批注、用户...</span>
        <kbd className="ml-auto hidden rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline-block">
          ⌘K
        </kbd>
      </button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        {/* shouldFilter=false: results come pre-filtered from the server */}
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="搜索文档、用户或批注..."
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
                <CommandEmpty>
                  {query.trim() ? '未找到结果' : '输入关键词开始搜索'}
                </CommandEmpty>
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
                              <p className="truncate text-xs text-muted-foreground">
                                {result.subtitle}
                              </p>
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
