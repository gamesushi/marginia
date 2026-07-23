import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// Server-only: resolves a user ID (or username) to their auth email so the
// login page can support "login with ID". Uses the service_role key, which is
// never exposed to the browser. Requires SUPABASE_SERVICE_ROLE_KEY in env
// (Vercel: add it as a server-only variable; do NOT prefix NEXT_PUBLIC_).
export async function POST(request: Request) {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

  if (!serviceKey || !url) {
    return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });
  }

  let body: { id?: string; username?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const { id, username } = body;
  if (!id && !username) {
    return NextResponse.json({ error: 'Missing id or username' }, { status: 400 });
  }

  // Service role client bypasses RLS and can read auth users.
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    if (id) {
      const { data, error } = await admin.auth.admin.getUserById(id);
      if (error || !data.user?.email) {
        return NextResponse.json({ error: '用户不存在' }, { status: 404 });
      }
      return NextResponse.json({ email: data.user.email });
    }

    // username → look up the profile row, then the auth user
    const { data: profile, error: pErr } = await admin
      .from('profiles')
      .select('id')
      .eq('username', username!)
      .single();

    if (pErr || !profile) {
      return NextResponse.json({ error: '用户不存在' }, { status: 404 });
    }

    const { data: userData, error: uErr } = await admin.auth.admin.getUserById(
      profile.id
    );
    if (uErr || !userData.user?.email) {
      return NextResponse.json({ error: '用户不存在' }, { status: 404 });
    }
    return NextResponse.json({ email: userData.user.email });
  } catch (err) {
    console.error('resolve-email error:', err);
    return NextResponse.json({ error: '查询失败' }, { status: 500 });
  }
}
