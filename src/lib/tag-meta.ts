import { createClient } from '@supabase/supabase-js';
import type { TagMeta, TagMetaMap, TagDimension } from '@/lib/tag-taxonomy';
import { DIMENSIONS } from '@/lib/tag-taxonomy';

// ============================================================
// Persistent tag metadata storage.
//
// There is no dedicated tags table (and no DDL access), so tag → dimension
// metadata is stored in the existing `categories` table as inactive rows:
//   slug        = 'tagmeta:' + tag
//   label       = tag (human readable)
//   description = JSON.stringify({ dimension, parent? })
//   active      = false   ← keeps it out of the public /api/categories dropdown
//
// Writes use the service-role key (moderator RLS only covers own/public docs);
// reads use it too so a single helper serves both admin and public endpoints.
// ============================================================

const PREFIX = 'tagmeta:';

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function isDimension(v: unknown): v is TagDimension {
  return typeof v === 'string' && DIMENSIONS.some((d) => d.key === v);
}

/** Read all persisted tag metadata → { tag: { dimension, parent? } }. */
export async function readTagMeta(): Promise<TagMetaMap> {
  const admin = adminClient();
  if (!admin) return {};
  const { data, error } = await admin
    .from('categories')
    .select('slug, description')
    .eq('active', false)
    .like('slug', `${PREFIX}%`);
  if (error || !data) return {};

  const meta: TagMetaMap = {};
  for (const row of data) {
    const tag = String(row.slug).slice(PREFIX.length);
    if (!tag) continue;
    try {
      const parsed = JSON.parse(String(row.description || '{}'));
      if (isDimension(parsed?.dimension)) {
        meta[tag] = {
          dimension: parsed.dimension,
          ...(typeof parsed.parent === 'string' && parsed.parent
            ? { parent: parsed.parent }
            : {}),
        };
      }
    } catch {
      /* ignore malformed metadata rows */
    }
  }
  return meta;
}

/** Persist the dimension (and optional parent) for a tag. */
export async function writeTagMeta(tag: string, meta: TagMeta): Promise<void> {
  const admin = adminClient();
  if (!admin) throw new Error('Server misconfigured');
  const { error } = await admin.from('categories').upsert({
    slug: `${PREFIX}${tag}`,
    label: tag,
    description: JSON.stringify(meta),
    position: 0,
    active: false,
  });
  if (error) throw new Error(error.message);
}

/** Remove persisted metadata for a tag (e.g. on tag delete). */
export async function deleteTagMeta(tag: string): Promise<void> {
  const admin = adminClient();
  if (!admin) throw new Error('Server misconfigured');
  const { error } = await admin
    .from('categories')
    .delete()
    .eq('slug', `${PREFIX}${tag}`);
  if (error) throw new Error(error.message);
}
