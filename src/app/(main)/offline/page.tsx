'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Download,
  Trash2,
  BookOpen,
  HardDrive,
  WifiOff,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  listOfflineDocuments,
  deleteOfflineDocument,
  clearAllOffline,
  getStorageEstimate,
  type OfflineDocumentSummary,
} from '@/lib/offline-db';
import { downloadDocumentOffline } from '@/lib/offline-sync';
import { useOnline } from '@/hooks/use-online';
import { bookTitle } from '@/components/documents/book-cover';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function OfflinePage() {
  const online = useOnline();
  const [docs, setDocs] = useState<OfflineDocumentSummary[]>([]);
  const [usage, setUsage] = useState<{ usage: number; quota: number }>({ usage: 0, quota: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, est] = await Promise.all([listOfflineDocuments(), getStorageEstimate()]);
      setDocs(list);
      setUsage(est);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleRemove = useCallback(
    async (id: string, title: string) => {
      try {
        await deleteOfflineDocument(id);
        toast.success(`已移除《${title}》的本地副本`);
        await refresh();
      } catch {
        toast.error('移除失败');
      }
    },
    [refresh]
  );

  const handleClearAll = useCallback(async () => {
    if (!window.confirm('确定要删除全部已保存的离线文章吗？此操作不可撤销。')) return;
    try {
      await clearAllOffline();
      toast.success('已清空全部离线文章');
      await refresh();
    } catch {
      toast.error('清空失败');
    }
  }, [refresh]);

  const handleRefresh = useCallback(
    async (id: string, title: string) => {
      if (!online) {
        toast.error('当前离线，无法更新');
        return;
      }
      setRefreshingId(id);
      const toastId = toast.loading(`正在更新《${title}》…`);
      try {
        const result = await downloadDocumentOffline(id);
        if (result.ok) {
          toast.success('已更新到最新版本', { id: toastId });
          await refresh();
        } else {
          toast.error(result.reason || '更新失败', { id: toastId });
        }
      } finally {
        setRefreshingId(null);
      }
    },
    [online, refresh]
  );

  const usedPct = usage.quota > 0 ? Math.min(100, (usage.usage / usage.quota) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="editorial text-2xl font-bold tracking-tight md:text-3xl">离线书架</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            把文章保存到本地，随时随地离线阅读，不受网络限制。
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          nativeButton={false}
          render={
            <Link href="/library?tab=public">
              <BookOpen className="h-4 w-4 mr-1.5" />
              去书库添加
            </Link>
          }
        />
      </div>

      {!online && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
          <WifiOff className="h-4 w-4 shrink-0" />
          当前处于离线状态，你仍可阅读下方已保存的文章。
        </div>
      )}

      {/* Storage usage */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            <HardDrive className="h-4 w-4 text-primary" />
            本地存储
          </div>
          <span className="text-xs tabular-nums text-muted-foreground">
            {formatBytes(usage.usage)}
            {usage.quota > 0 && ` / ${formatBytes(usage.quota)}`}
          </span>
        </div>
        {usage.quota > 0 && (
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${usedPct}%` }} />
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          已保存 {docs.length} 篇文章。存储由浏览器管理，清除浏览器数据会移除这些文章。
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-muted/50" />
          ))}
        </div>
      ) : docs.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
          <Download className="h-10 w-10 text-muted-foreground/50" />
          <h2 className="mt-4 text-lg font-medium">还没有离线文章</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            在书库或阅读页点击下载图标，即可把文章保存到这里供离线阅读。
          </p>
          <Button
            className="mt-5"
            size="sm"
            nativeButton={false}
            render={<Link href="/library?tab=public">浏览书库</Link>}
          />
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-muted-foreground">已保存的文章 ({docs.length})</h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearAll}
              className="text-destructive hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5 mr-1.5" />
              全部清空
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {docs.map((d) => (
              <div
                key={d.id}
                className="group flex items-start gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/document/${d.id}`}
                    className="block font-semibold leading-snug hover:text-primary"
                    title={d.title}
                  >
                    <span className="line-clamp-2">{bookTitle(d.title)}</span>
                  </Link>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{d.author}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span>{formatBytes(d.size)}</span>
                    <span>{d.paragraphCount} 段</span>
                    <span>{d.annotationCount} 批注</span>
                    <span>{formatDate(d.savedAt)}</span>
                    {d.hasPdf && (
                      <span className="rounded bg-muted px-1.5 py-0.5 uppercase">{d.format}</span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => void handleRefresh(d.id, d.title)}
                    disabled={!online || refreshingId === d.id}
                    title="更新到最新版"
                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary hover:text-primary-foreground disabled:opacity-40"
                  >
                    {refreshingId === d.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRemove(d.id, d.title)}
                    title="移除本地副本"
                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive hover:text-destructive-foreground"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
