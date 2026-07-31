import { NextResponse } from 'next/server';
import { requireModerator } from '@/lib/admin';
import type { Category } from '@/lib/types';

// Moderator-only category management.
//   GET  /api/admin/categories  → all categories (incl. inactive)
//   POST /api/admin/categories  → create { slug, label, description?, position?, active? }

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

export async function GET() {
  const { supabase, response } = await requireModerator();
  if (response) return response;

  const { data, error } = await supabase
    .from('categories')
    .select('slug,label,description,position,active,created_at,updated_at')
    .order('position', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ categories: data ?? [] });
}

export async function POST(request: Request) {
  const { supabase, response } = await requireModerator();
  if (response) return response;

  const body = await request.json().catch(() => ({}));
  const slug = (body?.slug || '').toString().trim().toLowerCase();
  const label = (body?.label || '').toString().trim();
  const description = (body?.description || '').toString().trim();
  const position = Number.isFinite(body?.position) ? Number(body.position) : 0;
  const active = body?.active !== false;

  if (!SLUG_RE.test(slug)) {
    return NextResponse.json(
      { error: '分类标识(slug)只能含小写字母、数字和连字符，且不能以连字符开头' },
      { status: 400 }
    );
  }
  if (!label) {
    return NextResponse.json({ error: '分类名称不能为空' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('categories')
    .insert({ slug, label, description, position, active })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: '该分类标识已存在' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ category: data as Category }, { status: 201 });
}
