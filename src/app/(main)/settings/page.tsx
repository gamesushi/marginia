'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { useTheme, THEME_ACCENTS, ACCENT_LABELS, ACCENT_SWATCH } from '@/components/providers/theme-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Save, LogOut, Sun, Moon, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';

export default function SettingsPage() {
  const { user, profile, signOut } = useAuth();
  const { mode, accent, setMode, setAccent } = useTheme();
  const router = useRouter();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNew, setConfirmNew] = useState('');
  const [changing, setChanging] = useState(false);

  // Seed the form from the profile once it loads (and when switching account),
  // adjusting state during render rather than in an effect
  const [seededProfileId, setSeededProfileId] = useState<string | null>(null);
  if (profile && profile.id !== seededProfileId) {
    setSeededProfileId(profile.id);
    setDisplayName(profile.display_name || '');
    setUsername(profile.username || '');
    setBio(profile.bio || '');
    setAvatarUrl(profile.avatar_url || '');
  }

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);

    const supabase = createClient();
    const { error } = await supabase
      .from('profiles')
      .update({
        display_name: displayName,
        username,
        bio,
        avatar_url: avatarUrl,
      })
      .eq('id', user.id);

    if (error) {
      toast.error('保存失败', { description: error.message });
    } else {
      toast.success('设置已保存');
    }
    setSaving(false);
  };

  const handleSignOut = async () => {
    await signOut();
    router.push('/');
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 6) {
      toast.error('密码至少 6 个字符');
      return;
    }
    if (newPassword !== confirmNew) {
      toast.error('两次输入的密码不一致');
      return;
    }
    setChanging(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setChanging(false);
    if (error) {
      toast.error('修改失败', { description: error.message });
      return;
    }
    toast.success('密码已修改');
    setNewPassword('');
    setConfirmNew('');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <h1 className="text-2xl font-bold">设置</h1>

      {/* Profile section */}
      <div className="space-y-4">
        <h2 className="text-lg font-medium">个人资料</h2>

        <div className="grid gap-4">
          <div className="space-y-2">
            <Label htmlFor="displayName">显示名称</Label>
            <Input
              id="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="你的显示名称"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="username">用户名</Label>
            <Input
              id="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="唯一用户名"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="bio">个人简介</Label>
            <Textarea
              id="bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="介绍一下自己..."
              rows={3}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="avatar">头像 URL</Label>
            <Input
              id="avatar"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>
        </div>

        <Button
          onClick={handleSave}
          disabled={saving}
          className="bg-primary text-primary-foreground hover:bg-primary/90"
        >
          <Save className="h-4 w-4 mr-2" />
          {saving ? '保存中...' : '保存更改'}
        </Button>
      </div>

      <Separator />

      {/* Theme section */}
      <div className="space-y-4">
        <h2 className="text-lg font-medium">外观与主题</h2>

        <div className="space-y-3">
          <Label>外观</Label>
          <div className="flex gap-3">
            {[
              { value: 'light' as const, icon: Sun, label: '浅色' },
              { value: 'dark' as const, icon: Moon, label: '深色' },
            ].map((t) => (
              <Button
                key={t.value}
                variant={mode === t.value ? 'default' : 'outline'}
                size="sm"
                onClick={() => setMode(t.value)}
              >
                <t.icon className="h-4 w-4 mr-1.5" />
                {t.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <Label>主题色</Label>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {THEME_ACCENTS.map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setAccent(a)}
                className={cn(
                  'flex flex-col items-center gap-1.5 rounded-lg border p-2 transition-colors',
                  accent === a
                    ? 'border-primary bg-accent'
                    : 'border-border hover:bg-accent'
                )}
              >
                <span
                  className="h-6 w-6 rounded-full ring-1 ring-black/10"
                  style={{ backgroundColor: ACCENT_SWATCH[a] }}
                />
                <span
                  className={cn(
                    'text-[10px]',
                    accent === a ? 'text-primary' : 'text-muted-foreground'
                  )}
                >
                  {ACCENT_LABELS[a]}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <Separator />

      {/* Notification section */}
      <div className="space-y-4">
        <h2 className="text-lg font-medium">通知设置</h2>

        <div className="space-y-3">
          {[
            { label: '新回复通知', defaultChecked: true },
            { label: '点赞通知', defaultChecked: true },
            { label: '新粉丝通知', defaultChecked: true },
            { label: '文档被批注通知', defaultChecked: false },
          ].map((item) => (
            <div key={item.label} className="flex items-center justify-between">
              <Label className="text-sm">{item.label}</Label>
              <Switch defaultChecked={item.defaultChecked} />
            </div>
          ))}
        </div>
      </div>

      <Separator />

      {/* Change password section */}
      <div className="space-y-4">
        <h2 className="text-lg font-medium">修改密码</h2>
        <div className="grid gap-4">
          <div className="space-y-2">
            <Label htmlFor="newPassword">新密码</Label>
            <PasswordInput
              id="newPassword"
              icon={<Lock className="h-4 w-4" />}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="至少 6 个字符"
              autoComplete="new-password"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmNew">确认新密码</Label>
            <PasswordInput
              id="confirmNew"
              icon={<Lock className="h-4 w-4" />}
              value={confirmNew}
              onChange={(e) => setConfirmNew(e.target.value)}
              placeholder="再次输入密码"
              autoComplete="new-password"
            />
          </div>
        </div>
        <Button
          onClick={handleChangePassword}
          disabled={changing}
          className="bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {changing ? '修改中...' : '修改密码'}
        </Button>
      </div>

      <Separator />

      {/* Account section */}
      <div className="space-y-4">
        <h2 className="text-lg font-medium">账号</h2>
        <p className="text-sm text-muted-foreground">
          {user?.email}
        </p>
        <Button variant="outline" onClick={handleSignOut}>
          <LogOut className="h-4 w-4 mr-2" />
          退出登录
        </Button>
      </div>
    </div>
  );
}
