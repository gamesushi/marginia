'use client';

import { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, Check, X, Loader2, Clock, Ban } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { PUBLIC_CATEGORIES, categoryLabel } from '@/lib/categories';
import type { Document, DocumentStatus, Category } from '@/lib/types';

type Queue = 'pending' | 'rejected';

export default function ReviewPage() {
  const { user } = useAuth();
  const [moderator, setModerator] = useState<boolean | null>(null);
  const [docs, setDocs] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [queue, setQueue] = useState<Queue>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((j) => setCategories((j.categories as Category[]) || []))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    if (!user) return;
    const supabase = createClient();
    setLoading(true);
    const status = queue === 'pending' ? 'pending_review' : 'rejected';
    const { data } = await supabase
      .from('documents')
      .select('*, profile:profiles(username, display_name, avatar_url)')
      .eq('status', status)
      .order('submitted_at', { ascending: true, nullsFirst: true });
    setDocs((data as Document[]) || []);
    setLoading(false);
  }, [user, queue]);

  // Verify moderator role first.
  useEffect(() => {
    if (!user) return;
    const supabase = createClient();
    supabase
      .from('profiles')
      .select('is_moderator')
      .eq('id', user.id)
      .single()
      .then(({ data }) => setModerator(!!data?.is_moderator));
  }, [user]);

  useEffect(() => {
    if (moderator) void Promise.resolve().then(() => load());
  }, [moderator, load]);

  if (moderator === false) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <Ban className="h-14 w-14 text-muted-foreground/40 mb-4" />
        <h2 className="text-lg font-medium">无审核权限</h2>
        <p className="text-sm text-muted-foreground mt-1 max-w-sm">
          只有审核员（管理员）可以访问公共文档审核队列。
        </p>
      </div>
    );
  }

  if (moderator === null) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-40 rounded-xl" />
        ))}
      </div>
    );
  }

  async function review(id: string, action: 'approve' | 'reject', payload: Record<string, unknown> = {}) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/documents/${id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '操作失败');
      }
      toast.success(action === 'approve' ? '已通过，文档已上架公共书库' : '已拒绝该提交');
      await load();
    } catch (e) {
      toast.error('审核操作失败', {
        description: e instanceof Error ? e.message : '请重试',
      });
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount = queue === 'pending' ? docs.length : undefined;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            公共文档审核
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            公开提交的文档需审核通过后才会展示在公共书库
          </p>
        </div>
        <div className="flex items-center gap-1">
          {(
            [
              { key: 'pending' as const, label: '待审核', icon: Clock },
              { key: 'rejected' as const, label: '已拒绝', icon: Ban },
            ]
          ).map((t) => (
            <Button
              key={t.key}
              variant={queue === t.key ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setQueue(t.key)}
            >
              <t.icon className="h-4 w-4 mr-1.5" />
              {t.label}
              {t.key === 'pending' && pendingCount !== undefined && pendingCount > 0 && (
                <span className="ml-1.5 rounded-full bg-primary-foreground/20 px-1.5 text-xs">
                  {pendingCount}
                </span>
              )}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : docs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          {queue === 'pending' ? (
            <>
              <Check className="h-14 w-14 text-emerald-500/40 mb-4" />
              <h3 className="text-lg font-medium">待审核队列已清空</h3>
              <p className="text-sm text-muted-foreground mt-1">没有需要审核的公开提交了</p>
            </>
          ) : (
            <>
              <Ban className="h-14 w-14 text-muted-foreground/40 mb-4" />
              <h3 className="text-lg font-medium">没有已拒绝的提交</h3>
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {docs.map((doc) => (
            <ReviewCard
              key={doc.id}
              doc={doc}
              categories={categories}
              busy={busyId === doc.id}
              onApprove={(cat) => review(doc.id, 'approve', cat ? { category: cat } : {})}
              onReject={(note) => review(doc.id, 'reject', { review_note: note })}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ReviewCard({
  doc,
  categories,
  busy,
  onApprove,
  onReject,
}: {
  doc: Document;
  categories: Category[];
  busy: boolean;
  onApprove: (category?: string) => void;
  onReject: (note: string) => void;
}) {
  const [note, setNote] = useState('');
  const [cat, setCat] = useState(doc.category || categories[0]?.slug || PUBLIC_CATEGORIES[0].slug);
  const submitter = (doc.profile as { username?: string; display_name?: string } | undefined);
  const name = submitter?.display_name || submitter?.username || '未知用户';

  return (
    <div className="flex flex-col rounded-xl border border-border/50 bg-card/40 p-4 gap-3">
      <div className="min-w-0">
        <a
          href={`/document/${doc.id}`}
          className="font-medium hover:text-primary line-clamp-2"
          target="_blank"
          rel="noreferrer"
        >
          {doc.title}
        </a>
        <p className="text-xs text-muted-foreground mt-1 truncate">
          提交人 {name} · {categoryLabel(doc.category)}
        </p>
      </div>

      {doc.status === 'rejected' && doc.review_note && (
        <p className="text-xs text-rose-600 bg-rose-500/10 rounded-md px-2 py-1.5">
          拒绝原因：{doc.review_note}
        </p>
      )}

      {/* Category picker (used on approval) */}
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">分类</label>
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
        >
          {(categories.length ? categories : PUBLIC_CATEGORIES).map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-auto space-y-2">
        <Button
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
          size="sm"
          disabled={busy}
          onClick={() => onApprove(cat)}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          通过并上架
        </Button>
        {doc.status === 'pending_review' && (
          <div className="space-y-2">
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="拒绝原因（可选）"
              rows={2}
              className="text-sm"
            />
            <Button
              variant="outline"
              className="w-full border-rose-500/40 text-rose-600 hover:bg-rose-500/10"
              size="sm"
              disabled={busy}
              onClick={() => onReject(note)}
            >
              <X className="h-4 w-4" />
              拒绝
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
