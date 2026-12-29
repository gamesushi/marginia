import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function updateSession(request: NextRequest) {
  // These static page shells read their data with the browser's Supabase
  // session. Keep PKCE callbacks and all protected routes on the auth path.
  const { pathname, searchParams } = request.nextUrl;
  const publicLibrary = pathname === '/library' && searchParams.get('tab') === 'public';
  if ((request.method === 'GET' || request.method === 'HEAD') && !searchParams.has('code')
      && (pathname === '/' || pathname === '/discover' || publicLibrary)) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  // Cookies set during the PKCE code exchange (e.g. the new session cookie) must be
  // copied onto the redirect response we return, since NextResponse.redirect creates
  // a fresh response object that would otherwise drop them.
  const pendingCookies: { name: string; value: string; options?: CookieOptions }[] = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
          pendingCookies.push(...cookiesToSet);
        },
      },
    }
  );

  // PKCE email-link code exchange (password reset, email confirmation, magic link).
  // The reset email lands here as /reset-password?code=... ; the PKCE code verifier
  // lives in a cookie written by the browser client when resetPasswordForEmail was
  // called. Exchanging here on the server (instead of inside the client component)
  // reliably reads that same-browser verifier cookie and sets the session cookie
  // before the page renders — which is exactly what avoids the
  // "PKCE code verifier not found in storage" error.
  const code = searchParams.get('code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    const url = new URL(request.url);
    url.searchParams.delete('code');
    if (error) {
      url.searchParams.set('error', 'invalid_link');
    }

    const response = NextResponse.redirect(url.toString());
    pendingCookies.forEach(({ name, value, options }) =>
      response.cookies.set(name, value, options)
    );
    return response;
  }

  // Refresh session if expired
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Redirect to login if not authenticated and trying to access protected routes
  const protectedPaths = ['/library', '/settings', '/home'];
  const isProtectedRoute = protectedPaths.some((path) =>
    request.nextUrl.pathname.startsWith(path)
  );

  if (!user && isProtectedRoute && !publicLibrary) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    const personalLibrary = request.nextUrl.pathname === '/library' && searchParams.get('tab') === 'mine';
    url.searchParams.set('redirect', personalLibrary ? '/library?tab=mine' : request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
