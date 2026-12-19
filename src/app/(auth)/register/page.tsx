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
import { Loader2, Mail, Lock, User } from 'lucide-react';

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !username || !password || !confirmPassword) {
      toast.error('请填写所有字段');
      return;
    }

    if (username.length < 3) {
      toast.error('用户名至少需要 3 个字符');
      return;
    }

    if (password.length < 6) {
      toast.error('密码至少需要 6 个字符');
      return;
    }

    if (password !== confirmPassword) {
      toast.error('两次输入的密码不一致');
      return;
    }

    setLoading(true);

    const supabase = createClient();

    // profiles.username is UNIQUE and the handle_new_user trigger inserts it
    // from user_metadata. A duplicate makes signUp fail with an opaque "{}"
    // message, so check it first and show a clear error instead.
    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', username)
      .maybeSingle();

    if (existing) {
      toast.error('用户名已被占用，请换一个');
      setLoading(false);
      return;
    }

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          username,
          display_name: username,
        },
      },
    });

    if (error) {
      // The trigger can still fail for other reasons (e.g. a race); Supabase
      // may return message "{}" which is meaningless to the user.
      const message = error.message && error.message !== '{}'
        ? error.message
        : '注册失败，请稍后重试或更换用户名';
      toast.error(message);
      setLoading(false);
      return;
    }

    toast.success('注册成功！请登录。');
    router.push('/login');
  };

  return (
    <div className="w-full">
      {/* Glass card */}
      <div className="rounded-2xl border border-border/50 bg-card/80 p-8 shadow-2xl backdrop-blur-xl">
        <div className="mb-6 text-center">
          <h2 className="text-xl font-semibold text-foreground">创建账户</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            加入 Marginia，开启知识社交之旅
          </p>
        </div>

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

          <div className="space-y-2">
            <Label htmlFor="username" className="text-foreground/80">
              用户名
            </Label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="username"
                type="text"
                placeholder="your_username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="border-border bg-muted/50 pl-10 text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/40"
                autoComplete="username"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="password" className="text-foreground/80">
              密码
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
            <Label htmlFor="confirm-password" className="text-foreground/80">
              确认密码
            </Label>
            <PasswordInput
              id="confirm-password"
              icon={<Lock className="h-4 w-4" />}
              placeholder="再次输入密码"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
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
                注册中...
              </>
            ) : (
              '注册'
            )}
          </Button>
        </form>
      </div>

      {/* Login link */}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        已有账户？{' '}
        <Link
          href="/login"
          className="font-medium text-primary transition-colors hover:text-primary/90"
        >
          登录
        </Link>
      </p>
    </div>
  );
}
