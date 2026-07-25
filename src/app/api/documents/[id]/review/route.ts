import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { normalizeCategory } from '@/lib/categories';

// Moderator-only endpoint to approve or reject a public submission.
//
//   POST /api/documents/[id]/review
//   body: { action: 'approve' | 'reject', category?: string, review_note?: string }
//
// approve → status = 'published' (appears in the public library)
// reject  → status = 'rejected' (hidden, with an optional reason)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only moderators may review.
    const { data: me } = await supabase
      .from('profiles')
      .select('is_moderator')
      .eq('id', user.id)
      .single();

    if (!me?.is_moderator) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const action = body?.action;
    if (action !== 'approve' && action !== 'reject') {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    const now = new Date().toISOString();

    if (action === 'approve') {
      const patch: Record<string, unknown> = {
        status: 'published',
        reviewed_by: user.id,
        reviewed_at: now,
      };
      if (body?.category) patch.category = normalizeCategory(body.category);
      const { data: document, error } = await supabase
        .from('documents')
        .update(patch)
        .eq('id', id)
        .select()
        .single();
      if (error) {
        console.error('Review approve error:', error);
        return NextResponse.json({ error: 'Failed to approve' }, { status: 500 });
      }
      return NextResponse.json({ document });
    }

    // reject
    const { data: document, error } = await supabase
      .from('documents')
      .update({
        status: 'rejected',
        review_note: (body?.review_note || '').toString().slice(0, 500) || null,
        reviewed_by: user.id,
        reviewed_at: now,
      })
      .eq('id', id)
      .select()
      .single();
    if (error) {
      console.error('Review reject error:', error);
      return NextResponse.json({ error: 'Failed to reject' }, { status: 500 });
    }
    return NextResponse.json({ document });
  } catch (error) {
    console.error('Review error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
