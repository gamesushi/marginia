'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  BookOpen,
  Search,
  Trash2,
  Loader2,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import type { Category, Document, DocumentStatus, VisibilityType } from '@/lib/types';

const STATUS_OPTS: { value: DocumentStatus; label: string }[] = [
  { value: 'published', label: '已上架' },
  { value: 'pending_review', label: '待审核' },
  { value: 'rejected', label: '已拒绝' },
];
const VIS_OPTS: { value: VisibilityType; label: string }[] = [
  { value: 'public', label: '公开' },
  { value: 'unlisted', label: '未公开' },
  { value: 'private', label: '私有' },
];

export default function AdminDocumentsPage() {
  const [docs, setDocs] = useState<Document[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (q.trim()) params.set('q', q.trim());
      const [docsRes, catRes] = await Promise.all([
        fetch(`/api/admin/documents?${params.toString()}`),
        fetch('/api/categories'),
      ]);
      const docsJson = await docsRes.json();
      const catJson = await catRes.json();
      if (!docsRes.ok) throw new Error(docsJson.error || '加载失败');
      setDocs((docsJson.documents as Document[]) || []);
      setCategories((catJson.categories as Category[]) || []);
    } catch (e) {
      toast.error('加载文档失败', {
        description: e instanceof Error ? e.message : '请重试',
      });
    } finally {
      setLoading(false);
    }
  }, [q, status]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  async function patch(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/documents/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '更新失败');
      setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, ...json.document } : d)));
      toast.success('已更新');
    } catch (e) {
      toast.error('更新失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/documents/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '删除失败');
      setDocs((prev) => prev.filter((d) => d.id !== id));
      setConfirmId(null);
      toast.success('文档已删除');
    } catch (e) {
      toast.error('删除失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BookOpen className="h-6 w-6 text-primary" />
          文档管理
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          查看、编辑或下架任何文档（审核员权限）
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-56">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="按标题搜索…"
            className="pl-10"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-md border border-border bg-background px-2 py-2 text-sm"
        >
          <option value="">全部状态</option>
          {STATUS_OPTS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          刷新
        </Button>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      ) : docs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
          <AlertTriangle className="h-10 w-10 mb-3 opacity-40" />
          没有匹配的文档
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">标题</th>
                <th className="text-left font-medium px-3 py-2.5">分类</th>
                <th className="text-left font-medium px-3 py-2.5">状态</th>
                <th className="text-left font-medium px-3 py-2.5">可见性</th>
                <th className="text-left font-medium px-3 py-2.5">提交人</th>
                <th className="text-right font-medium px-4 py-2.5">操作</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((doc) => {
                const owner = doc.profile as
                  | { username?: string; display_name?: string }
                  | null
                  | undefined;
                const ownerName = owner?.display_name || owner?.username || '未知';
                const busy = busyId === doc.id;
                return (
                  <tr key={doc.id} className="border-t border-border/70 hover:bg-accent/30">
                    <td className="px-4 py-2.5 max-w-sm">
                      <div className="font-medium line-clamp-1">{doc.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(doc.created_at).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={doc.category || ''}
                        disabled={busy}
                        onChange={(e) => patch(doc.id, { category: e.target.value })}
                        className="rounded-md border border-border bg-background px-2 py-1 text-xs"
                      >
                        <option value="">（未分类）</option>
                        {categories.map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.label}
                          </option>
                        ))}
                        {doc.category && !categories.some((c) => c.slug === doc.category) && (
                          <option value={doc.category}>{doc.category}（已失效）</option>
                        )}
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={doc.status || 'published'}
                        disabled={busy}
                        onChange={(e) => patch(doc.id, { status: e.target.value })}
                        className="rounded-md border border-border bg-background px-2 py-1 text-xs"
                      >
                        {STATUS_OPTS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={doc.visibility || 'public'}
                        disabled={busy}
                        onChange={(e) => patch(doc.id, { visibility: e.target.value })}
                        className="rounded-md border border-border bg-background px-2 py-1 text-xs"
                      >
                        {VIS_OPTS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{ownerName}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <a
                          href={`/document/${doc.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                          title="查看"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                        {confirmId === doc.id ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busy}
                            onClick={() => remove(doc.id)}
                          >
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : '确认删除'}
                          </Button>
                        ) : (
                          <button
                            onClick={() => setConfirmId(doc.id)}
                            disabled={busy}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                            title="删除"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
