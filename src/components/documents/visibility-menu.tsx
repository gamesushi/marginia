'use client';

import { useState } from 'react';
import { Globe, EyeOff, Lock, Check, ChevronDown } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Document, VisibilityType } from '@/lib/types';

const OPTIONS: Array<{
  value: VisibilityType;
  label: string;
  icon: typeof Globe;
  desc: string;
}> = [
  { value: 'public', label: '公开', icon: Globe, desc: '审核通过后所有人可阅读' },
  { value: 'unlisted', label: '不公开', icon: EyeOff, desc: '不进入公共书库，目前仅本人可读' },
  { value: 'private', label: '私密', icon: Lock, desc: '仅你自己可见' },
];

export function VisibilityMenu({
  document,
  onChanged,
  className,
}: {
  document: Document;
  onChanged?: (v: VisibilityType) => void;
  className?: string;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Only the owner can change a document's visibility.
  if (!user || user.id !== document.user_id) return null;

  const current = OPTIONS.find((o) => o.value === document.visibility) ?? OPTIONS[0];
  const CurrentIcon = current.icon;

  async function change(v: VisibilityType) {
    if (v === document.visibility) {
      setOpen(false);
      return;
    }
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase
      .from('documents')
      .update({ visibility: v })
      .eq('id', document.id);
    setBusy(false);
    setOpen(false);
    if (error) {
      toast.error('更新可见性失败', { description: error.message });
      return;
    }
    toast.success(
      v === 'public'
        ? '已提交公共书库审核'
        : v === 'private'
          ? '已转为私密'
          : '已设为不公开'
    );
    onChanged?.(v);
  }

  return (
    <div className={cn('relative', className)}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="gap-1.5 text-muted-foreground hover:text-foreground"
      >
        <CurrentIcon className="h-4 w-4" />
        <span className="hidden sm:inline">{current.label}</span>
        <ChevronDown className="h-3.5 w-3.5" />
      </Button>

      {open && (
        <>
          {/* Backdrop closes the menu and swallows the click so the
              parent card's navigation handler doesn't fire. */}
          <div
            className="fixed inset-0 z-40"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
          />
          <div
            className="absolute right-0 z-50 mt-1 w-56 overflow-hidden rounded-lg border border-border bg-card p-1 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="px-2.5 py-1.5 text-xs font-medium text-muted-foreground">可见性</p>
            {OPTIONS.map((o) => {
              const Icon = o.icon;
              const active = o.value === document.visibility;
              return (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => change(o.value)}
                  className={cn(
                    'flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors',
                    active ? 'bg-primary/10 text-foreground' : 'hover:bg-muted/60'
                  )}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 font-medium">
                      {o.label}
                      {active && <Check className="h-3.5 w-3.5 text-primary" />}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{o.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
