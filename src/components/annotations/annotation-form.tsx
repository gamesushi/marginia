'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { AnnotationVisibility } from '@/lib/types';

const COLORS = [
  { value: '#FBBF24', class: 'bg-amber-400' },
  { value: '#34D399', class: 'bg-emerald-400' },
  { value: '#60A5FA', class: 'bg-blue-400' },
  { value: '#F472B6', class: 'bg-pink-400' },
  { value: '#A78BFA', class: 'bg-violet-400' },
];

interface AnnotationFormProps {
  privateOnly?: boolean;
  submitting?: boolean;
  highlightedText: string;
  onSubmit: (comment: string, visibility: AnnotationVisibility) => void;
  onCancel: () => void;
  selectedColor: string;
  onColorChange: (color: string) => void;
}

export function AnnotationForm({
  privateOnly = false,
  submitting = false,
  highlightedText,
  onSubmit,
  onCancel,
  selectedColor,
  onColorChange,
}: AnnotationFormProps) {
  const [comment, setComment] = useState('');
  const [visibility, setVisibility] = useState<AnnotationVisibility>('private');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-md mx-4 rounded-2xl bg-card border border-border p-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-medium">添加批注</h3>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onCancel}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Highlighted text quote */}
        <div
          className="mb-4 px-3 py-2 rounded-lg bg-muted/50 border-l-3 text-sm italic text-muted-foreground line-clamp-3"
          style={{ borderLeftColor: selectedColor }}
        >
          &ldquo;{highlightedText}&rdquo;
        </div>

        {/* Comment textarea */}
        <Textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="写下你的想法..."
          rows={4}
          className="mb-3 resize-none"
          autoFocus
        />

        {/* Color picker */}
        <div className="flex items-center gap-2 mb-3">
          <span className="text-xs text-muted-foreground">颜色</span>
          {COLORS.map((color) => (
            <button
              key={color.value}
              className={cn(
                'h-5 w-5 rounded-full transition-all',
                color.class,
                selectedColor === color.value
                  ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background scale-110'
                  : 'hover:scale-110'
              )}
              onClick={() => onColorChange(color.value)}
            />
          ))}
        </div>

        {/* Visibility */}
        <div className="flex items-center gap-2 mb-4">
          <span className="text-xs text-muted-foreground">可见性</span>
          {[
            { value: 'public' as const, label: '公开' },
            { value: 'followers' as const, label: '仅关注者' },
            { value: 'private' as const, label: '私密' },
          ].filter(opt => !privateOnly || opt.value === 'private').map((opt) => (
            <Button
              key={opt.value}
              variant={visibility === opt.value ? 'default' : 'outline'}
              size="sm"
              className={cn(
                'h-7 text-xs',
                visibility === opt.value && 'bg-primary/20 text-primary hover:bg-primary/30'
              )}
              onClick={() => setVisibility(opt.value)}
            >
              {opt.label}
            </Button>
          ))}
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onCancel}>
            取消
          </Button>
          <Button
            size="sm"
            disabled={submitting}
            onClick={() => onSubmit(comment, privateOnly ? 'private' : visibility)}
            className="bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            {submitting ? '保存中…' : visibility === 'private' ? '保存私密批注' : '发布批注'}
          </Button>
        </div>
      </div>
    </div>
  );
}
