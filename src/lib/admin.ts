import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Shared guard for moderator-only admin endpoints. Returns a ready-to-return
// `response` (401/403) when the caller is not a moderator, otherwise the
// authenticated server supabase client + user.
export async function requireModerator() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase,
      user: null,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const { data: me } = await supabase
    .from('profiles')
    .select('is_moderator')
    .eq('id', user.id)
    .single();

  if (!me?.is_moderator) {
    return {
      supabase,
      user: null,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return { supabase, user, response: null };
}
