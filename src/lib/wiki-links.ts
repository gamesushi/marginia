import { createClient } from '@/lib/supabase/client';

/**
 * Global index for resolving Obsidian-style `[[target|display]]` wikilinks
 * (embedded in bookhub paragraph markdown) to in-app wiki page routes.
 *
 * Resolution order: page slug -> page title -> slug with spaces->underscores.
 * The index is tiny (~200 rows) and cached module-wide: fetched at most once
 * per browser session no matter how many paragraphs render.
 */
export interface WikiLinkIndex {
  /** page slug -> href */
  bySlug: Map<string, string>;
  /** page title -> href */
  byTitle: Map<string, string>;
}

let cached: WikiLinkIndex | null = null;
let inflight: Promise<WikiLinkIndex | null> | null = null;

export function getCachedWikiLinkIndex(): WikiLinkIndex | null {
  return cached;
}

export async function getWikiLinkIndex(): Promise<WikiLinkIndex | null> {
  if (cached) return cached;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('wiki_pages')
        .select('slug, title, space:wiki_spaces(slug)')
        .limit(2000);
      if (error || !data) return null;
      const bySlug = new Map<string, string>();
      const byTitle = new Map<string, string>();
      for (const row of data as unknown as Array<{
        slug: string;
        title: string;
        space: { slug: string } | null;
      }>) {
        if (!row.space?.slug) continue;
        const href = `/wiki/${encodeURIComponent(row.space.slug)}/${encodeURIComponent(row.slug)}`;
        if (!bySlug.has(row.slug)) bySlug.set(row.slug, href);
        if (row.title && !byTitle.has(row.title)) byTitle.set(row.title, href);
      }
      cached = { bySlug, byTitle };
      return cached;
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Resolve a wikilink target to an in-app href, or null if no wiki page matches. */
export function resolveWikiHref(
  index: WikiLinkIndex | null,
  rawTarget: string
): string | null {
  if (!index) return null;
  const target = rawTarget.trim();
  if (!target) return null;
  return (
    index.bySlug.get(target) ??
    index.byTitle.get(target) ??
    index.bySlug.get(target.replace(/\s+/g, '_')) ??
    null
  );
}
