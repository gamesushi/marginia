import { NextResponse } from 'next/server';
import { requireModerator } from '@/lib/admin';

// Moderator-only document listing (all documents, not just public).
//   GET /api/admin/documents?status=pending_review&q=关键词&tag=洞察
export async function GET(request: Request) {
  const { supabase, response } = await requireModerator();
  if (response) return response;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');
  const q = (searchParams.get('q') || '').trim();
  const tag = (searchParams.get('tag') || '').trim();

  let query = supabase
    .from('documents')
    .select('*, profile:profiles(username, display_name, avatar_url)')
    .order('created_at', { ascending: false });

  if (status) query = query.eq('status', status);
  if (q) query = query.ilike('title', `%${q}%`);
  if (tag) query = query.contains('tags', [tag]);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ documents: data ?? [] });
}
