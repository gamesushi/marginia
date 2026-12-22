'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Tags,
  Search,
  Trash2,
  Pencil,
  Loader2,
  Plus,
  AlertTriangle,
  Check,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import type { TagStat } from '@/app/api/admin/tags/route';
import {
  DIMENSIONS,
  mergeGroups,
  type TagDimension,
  type TagMetaMap,
} from '@/lib/tag-taxonomy';

interface DocOption {
  id: string;
  title: string;
  tags: string[] | null;
}

export default function AdminTagsPage() {
  const [tags, setTags] = useState<TagStat[]>([]);
  const [meta, setMeta] = useState<TagMetaMap>({});
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  // Rename state
  const [renameTag, setRenameTag] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Delete confirm
  const [confirmTag, setConfirmTag] = useState<string | null>(null);

  // Create/assign state
  const [createOpen, setCreateOpen] = useState(false);
  const [createTag, setCreateTag] = useState('');
  const [createDim, setCreateDim] = useState<TagDimension>('topic');
  const [docQ, setDocQ] = useState('');
  const [docOptions, setDocOptions] = useState<DocOption[]>([]);
  const [selectedDocs, setSelectedDocs] = useState<Set<string>>(new Set());
  const [docLoading, setDocLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/tags');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '加载失败');
      setTags((json.tags as TagStat[]) || []);
      setMeta((json.meta as TagMetaMap) || {});
    } catch (e) {
      toast.error('加载标签失败', {
        description: e instanceof Error ? e.message : '请重试',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  // Search documents for the assign dialog.
  useEffect(() => {
    if (!createOpen) return;
    const timer = setTimeout(() => {
      setDocLoading(true);
      const params = new URLSearchParams();
      if (docQ.trim()) params.set('q', docQ.trim());
      fetch(`/api/admin/documents?${params.toString()}`)
        .then((r) => r.json())
        .then((j) => setDocOptions((j.documents as DocOption[]) || []))
        .catch(() => setDocOptions([]))
        .finally(() => setDocLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [createOpen, docQ]);

  async function doRename(from: string) {
    const to = renameValue.trim();
    if (!to || to === from) return;
    setBusy(from);
    try {
      const res = await fetch('/api/admin/tags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '重命名失败');
      toast.success(`已把「${from}」重命名为「${to}」，影响 ${json.changed} 篇文档`);
      setRenameTag(null);
      setRenameValue('');
      await load();
    } catch (e) {
      toast.error('重命名失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setBusy(null);
    }
  }

  async function doSetDimension(tag: string, dimension: TagDimension) {
    if (meta[tag]?.dimension === dimension) return;
    setBusy(tag);
    try {
      const res = await fetch('/api/admin/tags', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag, dimension }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '保存维度失败');
      toast.success(`已把「${tag}」归入「${DIMENSIONS.find((d) => d.key === dimension)?.label}」`);
      await load();
    } catch (e) {
      toast.error('保存维度失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setBusy(null);
    }
  }

  async function doDelete(tag: string) {
    setBusy(tag);
    try {
      const res = await fetch('/api/admin/tags', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '删除失败');
      toast.success(`已从 ${json.changed} 篇文档移除「${tag}」`);
      setConfirmTag(null);
      await load();
    } catch (e) {
      toast.error('删除失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setBusy(null);
    }
  }

  async function doCreate() {
    const tag = createTag.trim();
    if (!tag) return;
    if (selectedDocs.size === 0) {
      toast.error('请至少选择一篇文档');
      return;
    }
    setBusy('create');
    try {
      const res = await fetch('/api/admin/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag, dimension: createDim, document_ids: Array.from(selectedDocs) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '添加失败');
      toast.success(`已给 ${json.changed} 篇文档添加「${tag}」`);
      setCreateOpen(false);
      setCreateTag('');
      setSelectedDocs(new Set());
      setDocQ('');
      await load();
    } catch (e) {
      toast.error('添加失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setBusy(null);
    }
  }

  // Dimension resolution from persisted metadata merged with built-in defaults.
  const DIM_ORDER = [...DIMENSIONS.map((d) => d.label), '未分类'];
  const mergedGroups = mergeGroups(meta);
  const dimKeyOf = (tag: string): TagDimension | null =>
    mergedGroups.find((g) => g.tags.includes(tag))?.key ?? null;
  const dimOf = (tag: string): string => {
    const key = dimKeyOf(tag);
    return key ? DIMENSIONS.find((d) => d.key === key)?.label || '未分类' : '未分类';
  };
  const filtered = tags
    .filter((s) => s.tag.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => {
      const d = DIM_ORDER.indexOf(dimOf(a.tag)) - DIM_ORDER.indexOf(dimOf(b.tag));
      return d !== 0 ? d : b.count - a.count;
    });
  // Per-dimension totals.
  const dimTotals = new Map<string, number>();
  for (const s of tags) {
    const d = dimOf(s.tag);
    dimTotals.set(d, (dimTotals.get(d) || 0) + 1);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Tags className="h-6 w-6 text-primary" />
            标签管理
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            管理全库文档标签（{tags.length} 个标签）。重命名或删除会同步更新所有文档。
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4 mr-1" />
          新增标签
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索标签…"
            className="pl-10"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {DIM_ORDER.filter((d) => dimTotals.has(d)).map((d) => (
            <Badge key={d} variant="secondary" className="text-[11px]">
              {d} {dimTotals.get(d)}
            </Badge>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
          <AlertTriangle className="h-10 w-10 mb-3 opacity-40" />
          {q ? '没有匹配的标签' : '还没有标签'}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">标签</th>
                <th className="text-left font-medium px-3 py-2.5">维度</th>
                <th className="text-left font-medium px-3 py-2.5">文档数</th>
                <th className="text-right font-medium px-4 py-2.5">操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => {
                const isBusy = busy === s.tag;
                if (confirmTag === s.tag) {
                  return (
                    <tr key={s.tag} className="border-t border-border/70 bg-rose-500/5">
                      <td colSpan={4} className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>
                            确认从全部 <b>{s.count}</b> 篇文档移除标签「{s.tag}」？此操作不可撤销。
                          </span>
                          <Button size="sm" variant="destructive" disabled={isBusy} onClick={() => void doDelete(s.tag)}>
                            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : '确认删除'}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmTag(null)}>
                            取消
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                }
                if (renameTag === s.tag) {
                  return (
                    <tr key={s.tag} className="border-t border-border/70 bg-accent/30">
                      <td colSpan={4} className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-muted-foreground">重命名为</span>
                          <Input
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void doRename(s.tag);
                              if (e.key === 'Escape') setRenameTag(null);
                            }}
                            className="h-8 w-56"
                            autoFocus
                          />
                          <Button size="sm" disabled={isBusy || !renameValue.trim()} onClick={() => void doRename(s.tag)}>
                            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setRenameTag(null)}>
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                }
                return (
                  <tr key={s.tag} className="border-t border-border/70 hover:bg-accent/30">
                    <td className="px-4 py-2.5 font-medium">{s.tag}</td>
                    <td className="px-3 py-2.5">
                      <select
                        value={dimKeyOf(s.tag) ?? ''}
                        disabled={isBusy}
                        onChange={(e) => void doSetDimension(s.tag, e.target.value as TagDimension)}
                        className="h-7 rounded-md border border-border bg-background px-1.5 text-[11px] text-foreground disabled:opacity-50"
                        title="修改维度"
                      >
                        <option value="" disabled>未分类</option>
                        {DIMENSIONS.map((d) => (
                          <option key={d.key} value={d.key}>{d.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{s.count}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => {
                            setRenameTag(s.tag);
                            setRenameValue(s.tag);
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                          title="重命名"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setConfirmTag(s.tag)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                          title="删除"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setCreateOpen(false)}>
          <div
            className="w-full max-w-lg rounded-xl border border-border bg-background p-5 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">新增标签并应用到文档</h2>
              <button onClick={() => setCreateOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="text-sm text-muted-foreground">标签名</label>
              <Input
                value={createTag}
                onChange={(e) => setCreateTag(e.target.value)}
                placeholder="例如：AI 前沿"
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-sm text-muted-foreground">所属维度</label>
              <select
                value={createDim}
                onChange={(e) => setCreateDim(e.target.value as TagDimension)}
                className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground"
              >
                {DIMENSIONS.map((d) => (
                  <option key={d.key} value={d.key}>{d.label}</option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">决定该标签在前台书库筛选条中归入哪一组。</p>
            </div>
            <div>
              <label className="text-sm text-muted-foreground">选择要打上该标签的文档（已选 {selectedDocs.size} 篇）</label>
              <Input
                value={docQ}
                onChange={(e) => setDocQ(e.target.value)}
                placeholder="按标题搜索文档…"
                className="mt-1"
              />
              <div className="mt-2 max-h-64 overflow-y-auto rounded-md border border-border divide-y divide-border">
                {docLoading ? (
                  <div className="p-3 text-sm text-muted-foreground">加载中…</div>
                ) : docOptions.length === 0 ? (
                  <div className="p-3 text-sm text-muted-foreground">没有匹配的文档</div>
                ) : (
                  docOptions.map((d) => (
                    <label
                      key={d.id}
                      className="flex items-start gap-2 p-2 text-sm cursor-pointer hover:bg-accent/40"
                    >
                      <input
                        type="checkbox"
                        checked={selectedDocs.has(d.id)}
                        onChange={(e) => {
                          setSelectedDocs((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(d.id);
                            else next.delete(d.id);
                            return next;
                          });
                        }}
                        className="mt-0.5"
                      />
                      <span className="line-clamp-1">{d.title}</span>
                    </label>
                  ))
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCreateOpen(false)}>取消</Button>
              <Button disabled={!createTag.trim() || selectedDocs.size === 0 || busy === 'create'} onClick={() => void doCreate()}>
                {busy === 'create' ? <Loader2 className="h-4 w-4 animate-spin" /> : '添加'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
