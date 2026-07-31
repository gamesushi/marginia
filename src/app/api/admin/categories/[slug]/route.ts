import { NextResponse } from 'next/server';
import { requireModerator } from '@/lib/admin';
import type { Category } from '@/lib/types';

// Moderator-only single-category update / delete.
//   PATCH /api/admin/categories/[slug] → { label?, description?, position?, active? }
//   DELETE /api/admin/categories/[slug] → hard delete

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { supabase, response } = await requireModerator();
  if (response) return response;

  const { slug } = await params;
  const body = await request.json().catch(() => ({}));

  const patch: Record<string, unknown> = {};
  if (typeof body?.label === 'string') patch.label = body.label.trim();
  if (typeof body?.description === 'string') patch.description = body.description.trim();
  if (Number.isFinite(body?.position)) patch.position = Number(body.position);
  if (typeof body?.active === 'boolean') patch.active = body.active;
  patch.updated_at = new Date().toISOString();

  if (Object.keys(patch).length === 1) {
    return NextResponse.json({ error: '没有可更新的字段' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('categories')
    .update(patch)
    .eq('slug', slug)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ category: data as Category });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { supabase, response } = await requireModerator();
  if (response) return response;

  const { slug } = await params;
  const { error } = await supabase.from('categories').delete().eq('slug', slug);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
