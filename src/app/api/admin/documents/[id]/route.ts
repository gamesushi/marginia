import { NextResponse } from 'next/server';
import { requireModerator } from '@/lib/admin';
import type { Document } from '@/lib/types';

const STATUSES = ['published', 'pending_review', 'rejected'];
const VISIBILITIES = ['public', 'unlisted', 'private'];

// Moderator-only document takedown / edit.
//   DELETE /api/admin/documents/[id]        → hard delete (cascades to chapters/paragraphs/annotations)
//   PATCH  /api/admin/documents/[id]        → { category?, status?, visibility? }

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { supabase, response } = await requireModerator();
  if (response) return response;

  const { id } = await params;
  const { error } = await supabase.from('documents').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { supabase, response } = await requireModerator();
  if (response) return response;

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const patch: Record<string, unknown> = {};
  if (body?.category !== undefined) {
    patch.category = typeof body.category === 'string' ? body.category.trim() : null;
  }
  if (STATUSES.includes(body?.status)) patch.status = body.status;
  if (VISIBILITIES.includes(body?.visibility)) patch.visibility = body.visibility;

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: '没有可更新的字段' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('documents')
    .update(patch)
    .eq('id', id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ document: data as Document });
}
