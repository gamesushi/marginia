'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { cn } from '@/lib/utils';
import { Download, Loader2, Check, X, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import {
  offlineDocumentIds,
  OFFLINE_CHANGED_EVENT,
  notifyOfflineChanged,
} from '@/lib/offline-db';
import { downloadDocumentOffline } from '@/lib/offline-sync';
import { useOnline } from '@/hooks/use-online';

const CONCURRENCY = 3;

interface BatchOfflineButtonProps {
  /** Document ids in this group (e.g. all articles by one author). */
  ids: string[];
  /** Human label used in toasts, e.g. the person's name. */
  label: string;
  className?: string;
}

/**
 * Batch-save every document in a group (e.g. one author's articles) for
 * offline reading. Skips already-saved items, downloads with limited
 * concurrency, shows live progress and can be cancelled at any time.
 */
export function BatchOfflineButton({ ids, label, className }: BatchOfflineButtonProps) {
  const online = useOnline();
  const [savedCount, setSavedCount] = useState(0);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState(0);
  const [batchTotal, setBatchTotal] = useState(0);
  const [justFinished, setJustFinished] = useState(false);
  const cancelRef = useRef(false);

  const total = ids.length;
  // Stable key so a fresh `ids` array on each parent render doesn't retrigger
  // the (potentially large) saved-count scan.
  const idsKey = ids.join(',');

  // Recount how many of this group's docs are already saved.
  const recount = useCallback(async () => {
    const saved = await offlineDocumentIds().catch(() => new Set<string>());
    setSavedCount(idsKey.split(',').filter(id => saved.has(id)).length);
    setChecking(false);
  }, [idsKey]);

  useEffect(() => {
    // Defer past the effect body (microtask) so the lint rule for synchronous
    // setState-in-effect stays satisfied; behavior is unchanged.
    void Promise.resolve().then(recount);
    const handler = () => void recount();
    window.addEventListener(OFFLINE_CHANGED_EVENT, handler);
    return () => {
      window.removeEventListener(OFFLINE_CHANGED_EVENT, handler);
    };
  }, [recount]);

  const handleClick = useCallback(async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (busy) {
      cancelRef.current = true;
      return;
    }
    if (!online) {
      toast.error('当前处于离线状态，无法下载');
      return;
    }

    cancelRef.current = false;
    setBusy(true);
    setJustFinished(false);
    setDone(0);
    setFailed(0);
    setBatchTotal(0);

    // Determine which docs still need downloading.
    const saved = await offlineDocumentIds().catch(() => null);
    if (!saved) {
      setBusy(false);
      toast.error('无法读取离线书库，请检查浏览器存储权限');
      return;
    }
    const pending = ids.filter(id => !saved.has(id));
    setBatchTotal(pending.length);

    if (pending.length === 0) {
      setBusy(false);
      toast.success(`「${label}」的文章已全部保存到本地`);
      return;
    }

    const toastId = toast.loading(`正在批量保存「${label}」…`, {
      description: `共 ${pending.length} 篇待下载 · 已完成 0`,
    });

    let cursor = 0;
    let ok = 0;
    let fail = 0;

    const worker = async () => {
      while (!cancelRef.current) {
        const index = cursor++;
        if (index >= pending.length) return;
        const result = await downloadDocumentOffline(pending[index]);
        if (result.ok) ok++;
        else fail++;
        setDone(ok);
        setFailed(fail);
        toast.loading(`正在批量保存「${label}」…`, {
          id: toastId,
          description: `${ok + fail} / ${pending.length} 篇${fail ? ` · 失败 ${fail}` : ''}`,
        });
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, pending.length) }, () => worker())
    );

    notifyOfflineChanged();
    setBusy(false);
    setSavedCount((prev) => prev + ok);

    if (cancelRef.current) {
      toast.info(`已停止批量下载，本次保存了 ${ok} 篇`, { id: toastId });
    } else if (fail > 0) {
      toast.warning(`「${label}」完成：成功 ${ok} 篇，失败 ${fail} 篇`, { id: toastId });
    } else {
      toast.success(`「${label}」${ok} 篇文章已全部保存到本地`, { id: toastId });
      setJustFinished(true);
      window.setTimeout(() => setJustFinished(false), 2500);
    }
  }, [busy, online, ids, label]);

  if (total === 0) return null;

  const allSaved = !checking && savedCount >= total;
  const inProgress = done + failed;

  return (
    <button
      type="button"
      onClick={handleClick}
      title={
        busy
          ? '点击停止批量下载'
          : allSaved
            ? `「${label}」的 ${total} 篇已全部离线保存`
            : `批量保存「${label}」的全部 ${total} 篇文章（已保存 ${savedCount}）`
      }
      disabled={checking || (!online && !busy)}
      className={cn(
        'relative z-20 inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50',
        busy
          ? 'bg-primary/15 text-primary hover:bg-destructive/15 hover:text-destructive'
          : justFinished || allSaved
            ? 'text-emerald-600 hover:bg-muted'
            : 'text-muted-foreground hover:bg-primary hover:text-primary-foreground',
        className
      )}
    >
      {busy ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {inProgress}/{batchTotal}
          <X className="h-3 w-3 opacity-70" />
        </>
      ) : !online ? (
        <>
          <WifiOff className="h-3.5 w-3.5" />
          离线
        </>
      ) : allSaved || justFinished ? (
        <>
          <Check className="h-3.5 w-3.5" />
          {savedCount}/{total}
        </>
      ) : (
        <>
          <Download className="h-3.5 w-3.5" />
          批量下载 {savedCount > 0 ? `${savedCount}/${total}` : total}
        </>
      )}
    </button>
  );
}
