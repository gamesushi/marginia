import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { requireModerator } from '@/lib/admin';
import {
  readTagMeta,
  writeTagMeta,
  deleteTagMeta,
} from '@/lib/tag-meta';
import { DIMENSIONS, mergeGroups, type TagDimension } from '@/lib/tag-taxonomy';

// Moderator-only tag taxonomy management. Tags live inside documents.tags
// (TEXT[]); there is no separate table, so this endpoint aggregates counts
// from documents and rewrites tags in bulk. All writes use the service-role
// key because moderators' RLS only permits editing public documents, while
// tag rename/delete must touch all documents regardless of visibility.

export interface TagStat {
  tag: string;
  count: number;
}

const MAX_TAG_LEN = 60;

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// GET /api/admin/tags → { tags, meta, groups, dimensions }
export async function GET() {
  const { response } = await requireModerator();
  if (response) return response;

  const admin = adminClient();
  if (!admin) return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });

  // Paginate to aggregate every document's tags (avoids the 1000-row cap).
  const counts = new Map<string, number>();
  const PAGE = 1000;
  let from = 0;
  for (;;) {
    const { data, error } = await admin
      .from('documents')
      .select('tags')
      .range(from, from + PAGE - 1);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data || data.length === 0) break;
    for (const row of data) {
      for (const t of (row.tags as string[] | null) || []) {
        if (typeof t === 'string' && t) counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    if (data.length < PAGE) break;
    from += PAGE;
  }

  const tags: TagStat[] = Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh'));
  const meta = await readTagMeta();
  return NextResponse.json({
    tags,
    meta,
    groups: mergeGroups(meta),
    dimensions: DIMENSIONS,
  });
}

function cleanTag(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  if (!t || t.length > MAX_TAG_LEN) return null;
  return t;
}

function cleanDimension(value: unknown): TagDimension | null {
  return typeof value === 'string' && DIMENSIONS.some((d) => d.key === value)
    ? (value as TagDimension)
    : null;
}

// POST /api/admin/tags → { tag, document_ids }  add a tag to chosen documents
export async function POST(request: Request) {
  const { response } = await requireModerator();
  if (response) return response;

  const admin = adminClient();
  if (!admin) return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const tag = cleanTag(body?.tag);
  const dimension = cleanDimension(body?.dimension);
  if (!tag) {
    return NextResponse.json(
      { error: `标签名不能为空且不超过 ${MAX_TAG_LEN} 字` },
      { status: 400 }
    );
  }
  if (!dimension) {
    return NextResponse.json({ error: '请选择维度' }, { status: 400 });
  }
  const ids = Array.isArray(body?.document_ids)
    ? body.document_ids.filter((x: unknown) => typeof x === 'string')
    : [];
  if (ids.length === 0) {
    return NextResponse.json({ error: '请至少选择一篇文档' }, { status: 400 });
  }

  let changed = 0;
  for (const id of ids) {
    const { data } = await admin.from('documents').select('tags').eq('id', id).maybeSingle();
    if (!data) continue;
    const tags = Array.isArray(data.tags) ? (data.tags as string[]) : [];
    if (tags.includes(tag)) continue;
    const { error } = await admin
      .from('documents')
      .update({ tags: [...tags, tag] })
      .eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    changed++;
  }
  // Persist the dimension so the tag shows up in the correct library group.
  try {
    await writeTagMeta(tag, { dimension });
  } catch (e) {
    return NextResponse.json(
      { error: `标签已添加，但保存维度失败：${e instanceof Error ? e.message : '请重试'}` },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, tag, dimension, changed });
}

// PUT /api/admin/tags → { tag, dimension }  set/change a tag's dimension
export async function PUT(request: Request) {
  const { response } = await requireModerator();
  if (response) return response;

  const body = await request.json().catch(() => ({}));
  const tag = cleanTag(body?.tag);
  const dimension = cleanDimension(body?.dimension);
  if (!tag || !dimension) {
    return NextResponse.json({ error: '标签名与维度均不能为空' }, { status: 400 });
  }
  try {
    await writeTagMeta(tag, { dimension });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : '保存失败' },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, tag, dimension });
}

// PATCH /api/admin/tags → { from, to }  rename a tag across all documents
export async function PATCH(request: Request) {
  const { response } = await requireModerator();
  if (response) return response;

  const admin = adminClient();
  if (!admin) return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const from = cleanTag(body?.from);
  const to = cleanTag(body?.to);
  if (!from || !to) {
    return NextResponse.json({ error: '来源标签与目标标签均不能为空' }, { status: 400 });
  }
  if (from === to) return NextResponse.json({ error: '新旧标签相同' }, { status: 400 });

  // Guard: don't create a duplicate of an existing tag.
  const { count: dupCount } = await admin
    .from('documents')
    .select('id', { count: 'exact', head: true })
    .contains('tags', [to]);
  if (dupCount && dupCount > 0) {
    return NextResponse.json({ error: `标签「${to}」已存在` }, { status: 409 });
  }

  const { data: rows, error: selErr } = await admin
    .from('documents')
    .select('id, tags')
    .contains('tags', [from]);
  if (selErr) return NextResponse.json({ error: selErr.message }, { status: 500 });

  let changed = 0;
  for (const row of rows || []) {
    const tags = (row.tags as string[]) || [];
    const next = Array.from(new Set(tags.map((t) => (t === from ? to : t))));
    const { error } = await admin
      .from('documents')
      .update({ tags: next })
      .eq('id', row.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    changed++;
  }
  // Migrate the persisted dimension metadata to the new tag name.
  const meta = await readTagMeta();
  if (meta[from]) {
    try {
      await writeTagMeta(to, meta[from]);
      await deleteTagMeta(from);
    } catch {
      /* documents already renamed; metadata migration is best-effort */
    }
  }
  return NextResponse.json({ ok: true, from, to, changed });
}

// DELETE /api/admin/tags → { tag }  remove a tag from all documents
export async function DELETE(request: Request) {
  const { response } = await requireModerator();
  if (response) return response;

  const admin = adminClient();
  if (!admin) return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const tag = cleanTag(body?.tag);
  if (!tag) return NextResponse.json({ error: '标签名不能为空' }, { status: 400 });

  const { data: rows, error: selErr } = await admin
    .from('documents')
    .select('id, tags')
    .contains('tags', [tag]);
  if (selErr) return NextResponse.json({ error: selErr.message }, { status: 500 });

  let changed = 0;
  for (const row of rows || []) {
    const tags = (row.tags as string[]) || [];
    const next = tags.filter((t) => t !== tag);
    const { error } = await admin
      .from('documents')
      .update({ tags: next })
      .eq('id', row.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    changed++;
  }
  // Clean up persisted dimension metadata for the removed tag.
  try {
    await deleteTagMeta(tag);
  } catch {
    /* best-effort */
  }
  return NextResponse.json({ ok: true, tag, changed });
}
