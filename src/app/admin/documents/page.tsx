'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  BookOpen,
  Search,
  Trash2,
  Loader2,
  ExternalLink,
  AlertTriangle,
  Tag,
  X,
  Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import type { Document, DocumentStatus, VisibilityType } from '@/lib/types';
import type { TagStat } from '@/app/api/admin/tags/route';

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
  const [tagStats, setTagStats] = useState<TagStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [tag, setTag] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // Per-document tag editor: which doc is open, and its draft tag list / filter.
  const [editId, setEditId] = useState<string | null>(null);
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');
  const [tagFilter, setTagFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (q.trim()) params.set('q', q.trim());
      if (tag) params.set('tag', tag);
      const [docsRes, tagsRes] = await Promise.all([
        fetch(`/api/admin/documents?${params.toString()}`),
        fetch('/api/admin/tags'),
      ]);
      const docsJson = await docsRes.json();
      const tagsJson = await tagsRes.json();
      if (!docsRes.ok) throw new Error(docsJson.error || '加载失败');
      setDocs((docsJson.documents as Document[]) || []);
      if (tagsRes.ok) setTagStats((tagsJson.tags as TagStat[]) || []);
    } catch (e) {
      toast.error('加载文档失败', {
        description: e instanceof Error ? e.message : '请重试',
      });
    } finally {
      setLoading(false);
    }
  }, [q, status, tag]);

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

  function openTagEditor(doc: Document) {
    setEditId(doc.id);
    setDraftTags([...(doc.tags || [])]);
    setNewTag('');
    setTagFilter('');
  }

  async function saveTags(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/documents/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags: draftTags }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '保存失败');
      setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, ...json.document } : d)));
      setEditId(null);
      toast.success('标签已保存');
    } catch (e) {
      toast.error('保存失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setBusyId(null);
    }
  }

  const editDoc = docs.find((d) => d.id === editId);
  // Tags available to pick from: all known tags + whatever is on this doc.
  const knownTags = Array.from(
    new Set([...tagStats.map((s) => s.tag), ...(editDoc ? editDoc.tags || [] : [])])
  ).sort((a, b) => a.localeCompare(b, 'zh'));
  const filteredKnown = knownTags.filter((t) =>
    t.toLowerCase().includes(tagFilter.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BookOpen className="h-6 w-6 text-primary" />
          文档管理
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          查看、编辑标签或下架任何文档（审核员权限）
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
        <select
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          className="rounded-md border border-border bg-background px-2 py-2 text-sm max-w-48"
        >
          <option value="">全部标签</option>
          {tagStats.map((s) => (
            <option key={s.tag} value={s.tag}>
              {s.tag}（{s.count}）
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
                <th className="text-left font-medium px-3 py-2.5">标签</th>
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
                const editing = editId === doc.id;
                return (
                  <tr key={doc.id} className="border-t border-border/70 hover:bg-accent/30 align-top">
                    <td className="px-4 py-2.5 max-w-sm">
                      <div className="font-medium line-clamp-1">{doc.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(doc.created_at).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 min-w-64">
                      {editing ? (
                        <div className="space-y-2 min-w-72" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-wrap gap-1.5">
                            {draftTags.map((t) => (
                              <span
                                key={t}
                                className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs"
                              >
                                {t}
                                <button
                                  type="button"
                                  onClick={() => setDraftTags((p) => p.filter((x) => x !== t))}
                                  className="hover:text-destructive"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                            {draftTags.length === 0 && (
                              <span className="text-xs text-muted-foreground">尚未添加标签</span>
                            )}
                          </div>
                          <Input
                            value={tagFilter}
                            onChange={(e) => setTagFilter(e.target.value)}
                            placeholder="筛选现有标签…"
                            className="h-7 text-xs"
                          />
                          <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                            {filteredKnown
                              .filter((t) => !draftTags.includes(t))
                              .slice(0, 40)
                              .map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => setDraftTags((p) => [...p, t])}
                                  className="rounded-full border px-2 py-0.5 text-xs hover:bg-accent"
                                >
                                  + {t}
                                </button>
                              ))}
                          </div>
                          <div className="flex gap-1">
                            <Input
                              value={newTag}
                              onChange={(e) => setNewTag(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && newTag.trim()) {
                                  e.preventDefault();
                                  if (!draftTags.includes(newTag.trim())) {
                                    setDraftTags((p) => [...p, newTag.trim()]);
                                  }
                                  setNewTag('');
                                }
                              }}
                              placeholder="新建标签，回车添加"
                              className="h-7 text-xs"
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2"
                              disabled={!newTag.trim() || busy}
                              onClick={() => {
                                if (!draftTags.includes(newTag.trim())) {
                                  setDraftTags((p) => [...p, newTag.trim()]);
                                }
                                setNewTag('');
                              }}
                            >
                              <Plus className="h-3 w-3" />
                            </Button>
                          </div>
                          <div className="flex gap-1">
                            <Button size="sm" className="h-7" disabled={busy} onClick={() => void saveTags(doc.id)}>
                              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : '保存'}
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7" onClick={() => setEditId(null)}>
                              取消
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => openTagEditor(doc)}
                          className="flex flex-wrap gap-1 text-left group"
                          title="点击编辑标签"
                        >
                          {(doc.tags || []).length === 0 ? (
                            <span className="text-xs text-muted-foreground group-hover:text-foreground">
                              <Tag className="inline h-3 w-3 mr-1" />添加标签
                            </span>
                          ) : (
                            (doc.tags || []).map((t) => (
                              <Badge key={t} variant="secondary" className="text-[10px] px-1.5 py-0">
                                {t}
                              </Badge>
                            ))
                          )}
                        </button>
                      )}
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
