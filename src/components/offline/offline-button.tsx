'use client';

import { useState, useEffect, useCallback } from 'react';
import { cn } from '@/lib/utils';
import { Download, Check, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  hasOfflineDocument,
  deleteOfflineDocument,
  OFFLINE_CHANGED_EVENT,
  notifyOfflineChanged,
} from '@/lib/offline-db';
import {
  downloadDocumentOffline,
  type DownloadProgress,
} from '@/lib/offline-sync';

const PHASE_LABEL: Record<DownloadProgress['phase'], string> = {
  document: '读取信息',
  chapters: '读取目录',
  paragraphs: '下载正文',
  annotations: '下载批注',
  file: '下载文件',
  warming: '准备离线',
  done: '完成',
};

interface OfflineButtonProps {
  documentId: string;
  /** 'icon' for compact card/toolbar use; 'full' for the manage page */
  variant?: 'icon' | 'full';
  className?: string;
  onChanged?: () => void;
}

/**
 * Toggle offline availability for a single document. Downloads the full
 * article into IndexedDB; when already saved, clicking removes the local copy.
 */
export function OfflineButton({
  documentId,
  variant = 'icon',
  className,
  onChanged,
}: OfflineButtonProps) {
  const [saved, setSaved] = useState(false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<DownloadProgress['phase'] | null>(null);

  useEffect(() => {
    let alive = true;
    const check = () => {
      hasOfflineDocument(documentId)
        .then((v) => { if (alive) setSaved(v); })
        .catch(() => undefined)
        .finally(() => { if (alive) setChecking(false); });
    };
    check();
    // Re-check when a batch download or another button changes offline state.
    window.addEventListener(OFFLINE_CHANGED_EVENT, check);
    return () => {
      alive = false;
      window.removeEventListener(OFFLINE_CHANGED_EVENT, check);
    };
  }, [documentId]);

  const handleClick = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (busy || checking) return;

      if (saved) {
        try {
          await deleteOfflineDocument(documentId);
          setSaved(false);
          toast.success('已移除本地副本');
          notifyOfflineChanged();
          onChanged?.();
        } catch {
          toast.error('移除失败');
        }
        return;
      }

      setBusy(true);
      setPhase('document');
      const id = toast.loading('正在保存到本地…', {
        description: '正在准备文章信息',
      });
      try {
        const result = await downloadDocumentOffline(documentId, (p) => {
          setPhase(p.phase);
          toast.loading('正在保存到本地…', {
            id,
            description: `${PHASE_LABEL[p.phase]}…`,
          });
        });
        if (result.ok) {
          setSaved(true);
          toast.success('已保存到本地，可离线阅读', { id });
          notifyOfflineChanged();
          onChanged?.();
        } else {
          toast.error(result.reason || '保存失败', { id });
        }
      } catch {
        toast.error('保存失败，请重试', { id });
      } finally {
        setBusy(false);
        setPhase(null);
      }
    },
    [busy, checking, saved, documentId, onChanged]
  );

  if (checking) {
    return variant === 'icon' ? (
      <span className={cn('inline-flex h-6 w-6 items-center justify-center', className)} />
    ) : null;
  }

  if (variant === 'full') {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60',
          saved
            ? 'bg-primary/10 text-primary hover:bg-destructive/10 hover:text-destructive'
            : 'bg-muted text-foreground hover:bg-primary hover:text-primary-foreground',
          className
        )}
        title={saved ? '点击移除本地副本' : '保存这篇文章以供离线阅读'}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : saved ? (
          <Trash2 className="h-3.5 w-3.5" />
        ) : (
          <Download className="h-3.5 w-3.5" />
        )}
        {busy && phase ? PHASE_LABEL[phase] : saved ? '已离线 · 移除' : '离线保存'}
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-label={saved ? '移除本地副本' : '保存到本地离线阅读'}
      title={busy && phase ? PHASE_LABEL[phase] : saved ? '已离线 · 点击移除' : '离线保存'}
      onClick={handleClick}
      disabled={busy}
      className={cn(
        'relative z-20 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs transition-colors disabled:opacity-60',
        saved ? 'text-primary hover:text-destructive' : 'text-muted-foreground hover:text-primary',
        className
      )}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : saved ? (
        <Check className="h-3.5 w-3.5" />
      ) : (
        <Download className="h-3.5 w-3.5" />
      )}
    </button>
  );
}
