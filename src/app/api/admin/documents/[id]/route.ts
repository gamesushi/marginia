import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { requireModerator } from '@/lib/admin';
import type { Document } from '@/lib/types';

const STATUSES = ['published', 'pending_review', 'rejected'];
const VISIBILITIES = ['public', 'unlisted', 'private'];
const MAX_TAG_LEN = 60;

// Moderator-only document takedown / edit.
//   DELETE /api/admin/documents/[id]        → hard delete (cascades to chapters/paragraphs/annotations)
//   PATCH  /api/admin/documents/[id]        → { category?, status?, visibility?, tags? }
//
// Permission is checked via requireModerator. Writes use the service-role key
// so moderators can edit tags/metadata on documents of any visibility (their
// RLS otherwise only permits public documents).

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { response } = await requireModerator();
  if (response) return response;

  const admin = serviceClient();
  if (!admin) return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });

  const { id } = await params;
  const { error } = await admin.from('documents').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { response } = await requireModerator();
  if (response) return response;

  const admin = serviceClient();
  if (!admin) return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const patch: Record<string, unknown> = {};
  if (body?.category !== undefined) {
    patch.category = typeof body.category === 'string' ? body.category.trim() : null;
  }
  if (STATUSES.includes(body?.status)) patch.status = body.status;
  if (VISIBILITIES.includes(body?.visibility)) patch.visibility = body.visibility;
  if (Array.isArray(body?.tags)) {
    const tags = Array.from(
      new Set(
        body.tags
          .filter((t: unknown) => typeof t === 'string')
          .map((t: string) => t.trim())
          .filter((t: string) => t.length > 0 && t.length <= MAX_TAG_LEN)
      )
    );
    patch.tags = tags;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: '没有可更新的字段' }, { status: 400 });
  }

  const { data, error } = await admin
    .from('documents')
    .update(patch)
    .eq('id', id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ document: data as Document });
}
