'use client';

import { useState, useRef, useCallback } from 'react';
import { Upload, FileText, X, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { parseDocument, getUploadPipeline } from '@/lib/parsers/unified-parser';

const ACCEPTED_FORMATS = ['.epub', '.md', '.txt', '.markdown', '.pdf', '.azw3', '.mobi'];

interface UploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploadComplete?: () => void;
}

export function UploadDialog({ open, onOpenChange, onUploadComplete }: UploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((selectedFile: File) => {
    const ext = '.' + selectedFile.name.split('.').pop()?.toLowerCase();
    if (!ACCEPTED_FORMATS.includes(ext)) {
      toast.error('不支持的文件格式', {
        description: '目前支持 EPUB、Markdown、TXT、PDF、AZW3、MOBI 格式',
      });
      return;
    }
    setFile(selectedFile);
    if (!title) {
      setTitle(selectedFile.name.replace(/\.[^.]+$/, ''));
    }
  }, [title]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) handleFile(droppedFile);
  }, [handleFile]);

  const handleUpload = async () => {
    if (!file) return;

    setUploading(true);
    setProgress(10);

    try {
      const pipeline = getUploadPipeline(file.name);
      if (!pipeline) throw new Error('不支持的文件格式');

      // Text formats are parsed client-side first (epubjs requires browser
      // APIs); this also rejects broken files before anything is uploaded.
      // PDF is stored as-is; Kindle files are converted server-side.
      let parsed = pipeline === 'text' ? await parseDocument(file) : null;
      setProgress(30);

      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title || parsed?.title || file.name.replace(/\.[^.]+$/, ''));
      formData.append('description', description);
      formData.append('visibility', visibility);

      const uploadRes = await fetch('/api/documents/upload', {
        method: 'POST',
        body: formData,
      });

      if (!uploadRes.ok) {
        const err = await uploadRes.json();
        throw new Error(err.error || 'Upload failed');
      }

      const { id, document: uploaded } = await uploadRes.json();
      setProgress(60);

      if (pipeline === 'kindle') {
        // The server converted the file to EPUB — download the converted
        // copy and run it through the normal epub parsing pipeline
        const epubRes = await fetch(uploaded.file_url);
        if (!epubRes.ok) throw new Error('无法读取转换后的 EPUB 文件');
        const epubBlob = await epubRes.blob();
        const epubFile = new File([epubBlob], 'converted.epub', {
          type: 'application/epub+zip',
        });
        parsed = await parseDocument(epubFile);
        setProgress(80);
      }

      if (parsed) {
        // Store the parsed chapters/paragraphs (text + converted kindle)
        const parseRes = await fetch(`/api/documents/${id}/parse`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed),
        });

        if (!parseRes.ok) {
          const err = await parseRes.json().catch(() => ({}));
          throw new Error(err.error || '文档解析失败');
        }
      }

      setProgress(100);
      toast.success('文档上传成功！');
      
      // Reset form
      setFile(null);
      setTitle('');
      setDescription('');
      setVisibility('public');
      setProgress(0);
      onOpenChange(false);
      onUploadComplete?.();
    } catch (error) {
      console.error('Upload error:', error);
      toast.error('上传失败', {
        description: error instanceof Error ? error.message : '请稍后重试',
      });
    } finally {
      setUploading(false);
    }
  };

  const reset = () => {
    setFile(null);
    setTitle('');
    setDescription('');
    setProgress(0);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>上传文档</DialogTitle>
          <DialogDescription>
            支持 EPUB、Markdown、TXT、PDF、AZW3、MOBI 格式
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          {/* Drop zone */}
          {!file ? (
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => inputRef.current?.click()}
              className={cn(
                'flex flex-col items-center justify-center gap-3 p-8',
                'border-2 border-dashed rounded-xl cursor-pointer',
                'transition-all duration-200',
                dragOver
                  ? 'border-amber-500 bg-amber-500/10'
                  : 'border-border hover:border-amber-500/50 hover:bg-muted/30'
              )}
            >
              <Upload className={cn(
                'h-10 w-10 transition-colors',
                dragOver ? 'text-amber-500' : 'text-muted-foreground'
              )} />
              <div className="text-center">
                <p className="text-sm font-medium">
                  拖拽文件到此处，或点击选择
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  EPUB · Markdown · TXT · PDF · AZW3 · MOBI
                </p>
              </div>
              <input
                ref={inputRef}
                type="file"
                accept=".epub,.md,.markdown,.txt,.pdf,.azw3,.mobi"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
            </div>
          ) : (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border border-border/50">
              <FileText className="h-8 w-8 text-amber-500 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{file.name}</p>
                <p className="text-xs text-muted-foreground">
                  {(file.size / 1024).toFixed(1)} KB
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                onClick={(e) => { e.stopPropagation(); reset(); }}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Title */}
          <div className="space-y-2">
            <Label htmlFor="title">标题</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="文档标题"
            />
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description">描述（可选）</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="简要描述这篇文档..."
              rows={2}
            />
          </div>

          {/* Visibility */}
          <div className="space-y-2">
            <Label>可见性</Label>
            <div className="flex gap-2">
              {[
                { value: 'public', label: '公开' },
                { value: 'unlisted', label: '不公开' },
                { value: 'private', label: '私密' },
              ].map((opt) => (
                <Button
                  key={opt.value}
                  variant={visibility === opt.value ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setVisibility(opt.value)}
                  className={cn(
                    visibility === opt.value && 'bg-amber-500 hover:bg-amber-600 text-black'
                  )}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Progress bar */}
          {uploading && (
            <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-500 ease-out rounded-full"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={uploading}
            >
              取消
            </Button>
            <Button
              onClick={handleUpload}
              disabled={!file || uploading}
              className="bg-amber-500 hover:bg-amber-600 text-black"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  上传中...
                </>
              ) : (
                '上传'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
