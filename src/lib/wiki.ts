import { createClient } from '@/lib/supabase/client';
import type { WikiPage } from '@/lib/types';

/** URL-safe slug that keeps CJK characters (they encode fine in URLs) */
export function slugify(title: string): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || `page-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Save a wiki page edit: append a revision, then point the page at it.
 * Every save is recorded — history is append-only and rollback just saves
 * an old body as a new revision.
 */
export async function saveWikiPage(
  page: Pick<WikiPage, 'id'>,
  edit: { title: string; body_markdown: string; summary: string },
  editorId: string
): Promise<{ error: string | null }> {
  const supabase = createClient();

  const { data: revision, error: revError } = await supabase
    .from('wiki_revisions')
    .insert({
      page_id: page.id,
      title: edit.title,
      body_markdown: edit.body_markdown,
      edited_by: editorId,
      summary: edit.summary,
    })
    .select('id')
    .single();

  if (revError || !revision) {
    return { error: revError?.message || '保存修订失败' };
  }

  const { error: pageError } = await supabase
    .from('wiki_pages')
    .update({
      title: edit.title,
      body_markdown: edit.body_markdown,
      current_revision_id: revision.id,
    })
    .eq('id', page.id);

  return { error: pageError?.message ?? null };
}
