'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, Mail } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast.error('请输入邮箱');
      return;
    }

    setLoading(true);
    const supabase = createClient();
    // Always point the reset email back to the production site, never the
    // current origin. Otherwise triggering "forgot password" from a local dev
    // server (localhost:3000) bakes localhost into the email link and the
    // recipient can never reach the live app. NEXT_PUBLIC_SITE_URL is set to
    // the production domain in the deploy environment; falls back to the
    // current origin for local testing.
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${siteUrl}/reset-password`,
    });
    setLoading(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    setSent(true);
    toast.success('重置链接已发送到你的邮箱');
  };

  return (
    <div className="w-full">
      <div className="rounded-2xl border border-border/50 bg-card/80 p-8 shadow-2xl backdrop-blur-xl">
        <div className="mb-6 text-center">
          <h2 className="text-xl font-semibold text-foreground">找回密码</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            输入账号邮箱，我们将发送重置链接
          </p>
        </div>

        {sent ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-muted-foreground">
              如果邮箱{' '}
              <span className="font-medium text-foreground">{email}</span>{' '}
              存在，重置链接已发送。请查收邮件并点击链接设置新密码。
            </p>
            <Link
              href="/login"
              className="font-medium text-primary transition-colors hover:text-primary/90"
            >
              返回登录
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-foreground/80">
                邮箱
              </Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="border-border bg-muted/50 pl-10 text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/40"
                  autoComplete="email"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-primary font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  发送中...
                </>
              ) : (
                '发送重置链接'
              )}
            </Button>
          </form>
        )}
      </div>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        想起来了？{' '}
        <Link
          href="/login"
          className="font-medium text-primary transition-colors hover:text-primary/90"
        >
          返回登录
        </Link>
      </p>
    </div>
  );
}
