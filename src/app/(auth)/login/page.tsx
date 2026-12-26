'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, Mail, Lock } from 'lucide-react';
import { REGISTRATION_ENABLED } from '@/lib/access';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !password) {
      toast.error('请填写所有字段');
      return;
    }

    setLoading(true);

    const supabase = createClient();
    let loginEmail = email;

    // If the input isn't an email, treat it as a user ID or username and
    // resolve it to the underlying auth email via the server endpoint.
    const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!looksLikeEmail) {
      try {
        const res = await fetch('/api/auth/resolve-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: email, username: email }),
        });
        const data = await res.json();
        if (!res.ok || !data.email) {
          toast.error(data.error || '用户不存在');
          setLoading(false);
          return;
        }
        loginEmail = data.email;
      } catch {
        toast.error('无法解析用户，请使用邮箱登录');
        setLoading(false);
        return;
      }
    }

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      });

      if (error) {
        toast.error(error.message || '登录失败，请检查账号和密码');
        setLoading(false);
        return;
      }
    } catch (err) {
      // Network / Supabase unreachable (e.g. wrong host on LAN). Surface it
      // instead of failing silently so the user knows what went wrong.
      console.error('signInWithPassword failed:', err);
      const msg =
        err instanceof Error && /fetch|network|connection/i.test(err.message)
          ? '无法连接登录服务，请检查网络后重试'
          : '登录出错，请稍后重试';
      toast.error(msg);
      setLoading(false);
      return;
    }

    toast.success('登录成功');
    const next = new URLSearchParams(window.location.search).get('redirect');
    router.replace(next && ['/library?tab=mine', '/library', '/settings', '/discover'].includes(next) ? next : '/home');
    router.refresh();
  };

  return (
    <div className="w-full">
      {/* Glass card */}
      <div className="rounded-2xl border border-border/50 bg-card/80 p-8 shadow-2xl backdrop-blur-xl">
        <div className="mb-6 text-center">
          <h2 className="text-xl font-semibold text-foreground">欢迎回来</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            登录以继续使用 Marginia
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email" className="text-foreground/80">
              邮箱 / 用户名 / ID
            </Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="email"
                type="text"
                placeholder="you@example.com 或 用户名 或 用户ID"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="border-border bg-muted/50 pl-10 text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/40"
                autoComplete="username"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password" className="text-foreground/80">
                密码
              </Label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-primary transition-colors hover:text-primary/90"
              >
                忘记密码？
              </Link>
            </div>
            <PasswordInput
              id="password"
              icon={<Lock className="h-4 w-4" />}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="border-border bg-muted/50 text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/40"
              autoComplete="current-password"
            />
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="w-full bg-primary font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                登录中...
              </>
            ) : (
              '登录'
            )}
          </Button>
        </form>
      </div>

      {REGISTRATION_ENABLED && (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          还没有账户？{' '}
          <Link
            href="/register"
            className="font-medium text-primary transition-colors hover:text-primary/90"
          >
            注册
          </Link>
        </p>
      )}
    </div>
  );
}
