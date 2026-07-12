'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { slugify } from '@/lib/wiki';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Plus, BookMarked, Users, BookOpen } from 'lucide-react';
import type { Document, WikiSpace } from '@/lib/types';

export default function WikiIndexPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [spaces, setSpaces] = useState<WikiSpace[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const fetchSpaces = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('wiki_spaces')
      .select('*, document:documents(id, title)')
      .order('updated_at', { ascending: false })
      .limit(60);
    setSpaces((data || []) as WikiSpace[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void (async () => { await fetchSpaces(); })();
  }, [fetchSpaces]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">共笔 Wiki</h1>
          <p className="text-sm text-muted-foreground mt-1">
            公共书库的协作知识库 · 书架 → 页面 · 人人可编辑，历史可回滚
          </p>
        </div>
        {user && (
          <Button
            onClick={() => setCreateOpen(true)}
            className="bg-amber-500 hover:bg-amber-600 text-black"
          >
            <Plus className="h-4 w-4 mr-2" />
            新建书架
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : spaces.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <BookMarked className="h-16 w-16 text-muted-foreground/30 mb-4" />
          <h3 className="text-lg font-medium mb-2">还没有 Wiki 书架</h3>
          <p className="text-sm text-muted-foreground mb-6 max-w-sm">
            创建第一个书架，为公共书库的书建立共笔知识页
          </p>
          {user && (
            <Button
              onClick={() => setCreateOpen(true)}
              className="bg-amber-500 hover:bg-amber-600 text-black"
            >
              <Plus className="h-4 w-4 mr-2" />
              新建书架
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {spaces.map((space) => (
            <div
              key={space.id}
              onClick={() => router.push(`/wiki/${space.slug}`)}
              className={cn(
                'group cursor-pointer rounded-xl border border-border/50 bg-card p-4',
                'transition-all duration-300 hover:border-amber-500/30',
                'hover:shadow-lg hover:shadow-amber-500/5 hover:-translate-y-0.5'
              )}
            >
              <div className="flex items-start gap-3 mb-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-amber-500/10">
                  <BookMarked className="h-6 w-6 text-amber-500" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium text-sm leading-tight line-clamp-2 group-hover:text-amber-400 transition-colors">
                    {space.title}
                  </h3>
                  {space.document && (
                    <p className="text-xs text-muted-foreground mt-1 truncate flex items-center gap-1">
                      <BookOpen className="h-3 w-3 shrink-0" />
                      {space.document.title}
                    </p>
                  )}
                </div>
              </div>
              {space.description && (
                <p className="text-xs text-muted-foreground line-clamp-2 mb-3">
                  {space.description}
                </p>
              )}
              <div className="flex items-center gap-2">
                {space.is_community && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1">
                    <Users className="h-2.5 w-2.5" />
                    社区共笔
                  </Badge>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <CreateSpaceDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={fetchSpaces}
      />
    </div>
  );
}

function CreateSpaceDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [publicDocs, setPublicDocs] = useState<Document[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const supabase = createClient();
    supabase
      .from('documents')
      .select('id, title')
      .eq('visibility', 'public')
      .order('annotation_count', { ascending: false })
      .limit(50)
      .then(({ data }) => setPublicDocs((data || []) as Document[]));
  }, [open]);

  const handleCreate = async () => {
    if (!user || !title.trim()) return;
    setSaving(true);
    const supabase = createClient();
    const slug = slugify(title);

    const { data: space, error } = await supabase
      .from('wiki_spaces')
      .insert({
        slug,
        title: title.trim(),
        description,
        owner_id: user.id,
        document_id: documentId || null,
        is_community: true,
        visibility: 'public',
      })
      .select()
      .single();

    setSaving(false);
    if (error || !space) {
      toast.error('创建失败', {
        description: error?.message.includes('duplicate')
          ? '已存在同名书架，换个标题试试'
          : error?.message,
      });
      return;
    }
    toast.success('书架已创建');
    setTitle('');
    setDescription('');
    setDocumentId('');
    onOpenChange(false);
    onCreated();
    router.push(`/wiki/${space.slug}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>新建 Wiki 书架</DialogTitle>
          <DialogDescription>
            书架是一组页面的空间，社区成员都能协作编辑
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label htmlFor="wiki-title">标题</Label>
            <Input
              id="wiki-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：《置身事内》共读笔记"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wiki-desc">描述（可选）</Label>
            <Textarea
              id="wiki-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="这个书架收录什么内容..."
              rows={2}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wiki-doc">绑定公共书（可选）</Label>
            <select
              id="wiki-doc"
              value={documentId}
              onChange={(e) => setDocumentId(e.target.value)}
              className={cn(
                'w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm',
                'focus:outline-none focus:ring-1 focus:ring-ring'
              )}
            >
              <option value="">不绑定</option>
              {publicDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              取消
            </Button>
            <Button
              onClick={handleCreate}
              disabled={!title.trim() || saving}
              className="bg-amber-500 hover:bg-amber-600 text-black"
            >
              {saving ? '创建中...' : '创建'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
