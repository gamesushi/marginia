'use client';

import { useState, useEffect, useCallback } from 'react';
import { FolderTree, Plus, Trash2, Loader2, Check, X, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import type { Category } from '@/lib/types';

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [confirmSlug, setConfirmSlug] = useState<string | null>(null);

  // new-category form
  const [slug, setSlug] = useState('');
  const [label, setLabel] = useState('');
  const [description, setDescription] = useState('');
  const [position, setPosition] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/categories');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '加载失败');
      setCategories((json.categories as Category[]) || []);
    } catch (e) {
      toast.error('加载分类失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  async function patch(slug: string, body: Record<string, unknown>) {
    setBusySlug(slug);
    try {
      const res = await fetch(`/api/admin/categories/${slug}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '更新失败');
      setCategories((prev) => prev.map((c) => (c.slug === slug ? { ...c, ...json.category } : c)));
    } catch (e) {
      toast.error('更新失败', { description: e instanceof Error ? e.message : '请重试' });
      void load();
    } finally {
      setBusySlug(null);
    }
  }

  async function remove(slug: string) {
    setBusySlug(slug);
    try {
      const res = await fetch(`/api/admin/categories/${slug}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '删除失败');
      setCategories((prev) => prev.filter((c) => c.slug !== slug));
      setConfirmSlug(null);
      toast.success('分类已删除');
    } catch (e) {
      toast.error('删除失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setBusySlug(null);
    }
  }

  async function add() {
    const body = {
      slug: slug.trim().toLowerCase(),
      label: label.trim(),
      description: description.trim(),
      position: position === '' ? 0 : Number(position),
    };
    if (!body.slug || !body.label) {
      toast.error('标识和名称必填');
      return;
    }
    setBusySlug('__new__');
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '创建失败');
      setCategories((prev) => [...prev, json.category as Category]);
      setSlug(''); setLabel(''); setDescription(''); setPosition('');
      toast.success('分类已添加');
    } catch (e) {
      toast.error('创建失败', { description: e instanceof Error ? e.message : '请重试' });
    } finally {
      setBusySlug(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <FolderTree className="h-6 w-6 text-primary" />
          分类管理
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          新增、重命名或停用公共书库的分类
        </p>
      </div>

      {/* Add form */}
      <div className="rounded-xl border border-border bg-card/40 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-2">
          <label className="text-xs text-muted-foreground">标识 (slug)</label>
          <Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="e.g. design" />
        </div>
        <div className="sm:col-span-2">
          <label className="text-xs text-muted-foreground">名称</label>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="设计" />
        </div>
        <div className="sm:col-span-5">
          <label className="text-xs text-muted-foreground">描述</label>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="可选" />
        </div>
        <div className="sm:col-span-1">
          <label className="text-xs text-muted-foreground">排序</label>
          <Input
            type="number"
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            placeholder="0"
          />
        </div>
        <div className="sm:col-span-2">
          <Button className="w-full" onClick={add} disabled={busySlug === '__new__'}>
            {busySlug === '__new__' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            添加
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      ) : categories.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
          <AlertTriangle className="h-10 w-10 mb-3 opacity-40" />
          暂无分类
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">名称</th>
                <th className="text-left font-medium px-3 py-2.5">标识</th>
                <th className="text-left font-medium px-3 py-2.5">描述</th>
                <th className="text-left font-medium px-3 py-2.5 w-20">排序</th>
                <th className="text-left font-medium px-3 py-2.5 w-24">启用</th>
                <th className="text-right font-medium px-4 py-2.5">操作</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => {
                const busy = busySlug === c.slug;
                return (
                  <tr key={c.slug} className="border-t border-border/70 hover:bg-accent/30">
                    <td className="px-4 py-2">
                      <Input
                        value={c.label}
                        disabled={busy}
                        onChange={(e) =>
                          setCategories((prev) =>
                            prev.map((x) => (x.slug === c.slug ? { ...x, label: e.target.value } : x))
                          )
                        }
                        onBlur={() => patch(c.slug, { label: c.label })}
                        className="h-8"
                      />
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{c.slug}</td>
                    <td className="px-3 py-2">
                      <Input
                        value={c.description}
                        disabled={busy}
                        onChange={(e) =>
                          setCategories((prev) =>
                            prev.map((x) =>
                              x.slug === c.slug ? { ...x, description: e.target.value } : x
                            )
                          )
                        }
                        onBlur={() => patch(c.slug, { description: c.description })}
                        className="h-8"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        value={c.position}
                        disabled={busy}
                        onChange={(e) =>
                          setCategories((prev) =>
                            prev.map((x) =>
                              x.slug === c.slug ? { ...x, position: Number(e.target.value) } : x
                            )
                          )
                        }
                        onBlur={() => patch(c.slug, { position: c.position })}
                        className="h-8 w-16"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <button
                        onClick={() => patch(c.slug, { active: !c.active })}
                        disabled={busy}
                        className={
                          'inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium transition-colors ' +
                          (c.active
                            ? 'bg-emerald-500/15 text-emerald-600'
                            : 'bg-muted text-muted-foreground')
                        }
                      >
                        {c.active ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                        {c.active ? '启用' : '停用'}
                      </button>
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end">
                        {confirmSlug === c.slug ? (
                          <Button size="sm" variant="destructive" disabled={busy} onClick={() => remove(c.slug)}>
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : '确认'}
                          </Button>
                        ) : (
                          <button
                            onClick={() => setConfirmSlug(c.slug)}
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
