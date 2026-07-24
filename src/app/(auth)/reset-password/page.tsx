'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, Lock } from 'lucide-react';

type Status = 'loading' | 'ready' | 'error';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<Status>('loading');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      // PKCE flow: the reset link lands here with ?code=...
      const code = new URL(window.location.href).searchParams.get('code');
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          setStatus('error');
          setErrorMsg(error.message || '重置链接无效或已过期，请重新申请。');
          return;
        }
        setStatus('ready');
        return;
      }
      // Legacy implicit flow: tokens arrive in the URL hash fragment.
      const hash = new URLSearchParams(window.location.hash.substring(1));
      const access_token = hash.get('access_token');
      const refresh_token = hash.get('refresh_token');
      if (access_token && refresh_token) {
        const { error } = await supabase.auth.setSession({
          access_token,
          refresh_token,
        });
        if (error) {
          setStatus('error');
          setErrorMsg(error.message || '重置链接无效或已过期，请重新申请。');
          return;
        }
        setStatus('ready');
        return;
      }
      setStatus('error');
      setErrorMsg('重置链接无效或已过期，请重新申请。');
    })();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (password.length < 6) {
      toast.error('密码至少 6 个字符');
      return;
    }
    if (password !== confirm) {
      toast.error('两次输入的密码不一致');
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success('密码已重置，请用新密码登录');
    router.push('/login');
  };

  return (
    <div className="w-full">
      <div className="rounded-2xl border border-border/50 bg-card/80 p-8 shadow-2xl backdrop-blur-xl">
        <div className="mb-6 text-center">
          <h2 className="text-xl font-semibold text-foreground">设置新密码</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            请输入你的新密码
          </p>
        </div>

        {status === 'loading' ? (
          <div className="flex items-center justify-center py-8 text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            验证重置链接中...
          </div>
        ) : status === 'error' ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-destructive">{errorMsg}</p>
            <Link
              href="/forgot-password"
              className="font-medium text-primary transition-colors hover:text-primary/90"
            >
              重新申请重置
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password" className="text-foreground/80">
                新密码
              </Label>
              <PasswordInput
                id="password"
                icon={<Lock className="h-4 w-4" />}
                placeholder="至少 6 个字符"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="border-border bg-muted/50 text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/40"
                autoComplete="new-password"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm" className="text-foreground/80">
                确认新密码
              </Label>
              <PasswordInput
                id="confirm"
                icon={<Lock className="h-4 w-4" />}
                placeholder="再次输入密码"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="border-border bg-muted/50 text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/40"
                autoComplete="new-password"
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
                  保存中...
                </>
              ) : (
                '重置密码'
              )}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
