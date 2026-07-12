'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { useTheme } from '@/components/providers/theme-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Save, LogOut, Sun, Moon, BookOpen } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';

export default function SettingsPage() {
  const { user, profile, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const router = useRouter();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [saving, setSaving] = useState(false);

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
          className="bg-amber-500 hover:bg-amber-600 text-black"
        >
          <Save className="h-4 w-4 mr-2" />
          {saving ? '保存中...' : '保存更改'}
        </Button>
      </div>

      <Separator />

      {/* Theme section */}
      <div className="space-y-4">
        <h2 className="text-lg font-medium">阅读偏好</h2>

        <div className="space-y-3">
          <Label>主题</Label>
          <div className="flex gap-3">
            {[
              { value: 'light' as const, icon: Sun, label: '浅色' },
              { value: 'dark' as const, icon: Moon, label: '深色' },
              { value: 'sepia' as const, icon: BookOpen, label: '护眼' },
            ].map((t) => (
              <Button
                key={t.value}
                variant={theme === t.value ? 'default' : 'outline'}
                size="sm"
                onClick={() => setTheme(t.value)}
                className={cn(
                  theme === t.value && 'bg-amber-500 hover:bg-amber-600 text-black'
                )}
              >
                <t.icon className="h-4 w-4 mr-1.5" />
                {t.label}
              </Button>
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
