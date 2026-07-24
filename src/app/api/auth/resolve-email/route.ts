import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Server-only: resolves a user ID (UUID), username, or handle to their auth
// email so the login page can support "login with ID/username". Uses the
// service_role key, which is never exposed to the browser. Requires
// SUPABASE_SERVICE_ROLE_KEY in env (Vercel: add it as a server-only variable;
// do NOT prefix NEXT_PUBLIC_).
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

  // The login page sends the raw input as both `id` and `username`.
  const identifier = (body.id || body.username || '').trim();
  if (!identifier) {
    return NextResponse.json({ error: 'Missing id or username' }, { status: 400 });
  }

  // Service role client bypasses RLS and can read auth users.
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const resolveByUuid = async (uuid: string) => {
    const { data, error } = await admin.auth.admin.getUserById(uuid);
    return error || !data.user?.email ? null : (data.user.email as string);
  };

  const resolveByUsername = async (handle: string) => {
    const { data: profile, error: pErr } = await admin
      .from('profiles')
      .select('id')
      .eq('username', handle)
      .maybeSingle();
    if (pErr || !profile?.id) return null;
    return resolveByUuid(profile.id);
  };

  try {
    const isUuid = UUID_RE.test(identifier);

    // 1) If it looks like a UUID, resolve directly.
    if (isUuid) {
      const email = await resolveByUuid(identifier);
      if (email) return NextResponse.json({ email });
    }

    // 2) Otherwise (or if the UUID lookup missed) treat it as a username/handle.
    const byName = await resolveByUsername(identifier);
    if (byName) return NextResponse.json({ email: byName });

    // 3) Last resort: try the raw value as a UUID even if it didn't match the
    //    strict pattern (e.g. mixed-case or odd formatting).
    if (!isUuid) {
      const byId = await resolveByUuid(identifier);
      if (byId) return NextResponse.json({ email: byId });
    }

    return NextResponse.json({ error: '用户不存在' }, { status: 404 });
  } catch (err) {
    console.error('resolve-email error:', err);
    return NextResponse.json({ error: '查询失败' }, { status: 500 });
  }
}
