import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  // PKCE is required for password-reset email links: the reset email lands on
  // /reset-password?code=... and the PKCE code verifier is stored in a cookie by
  // this browser client when resetPasswordForEmail is called. The actual
  // exchangeCodeForSession(code) happens in the middleware (src/proxy.ts) on the
  // server, which reads that verifier cookie and sets the session cookie.
  // (Login/signup use the password flow and are unaffected by flowType.)
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { flowType: 'pkce' } }
  );
}
