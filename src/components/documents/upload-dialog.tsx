'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { Upload, FileText, X, Loader2, FolderTree } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';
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
import { PUBLIC_CATEGORIES, DEFAULT_CATEGORY } from '@/lib/categories';
import type { Category } from '@/lib/types';

// Kindle (AZW3/MOBI) needs server-side Calibre, which isn't available on
// Vercel. Set NEXT_PUBLIC_DISABLE_KINDLE=true there to hide those formats.
const KINDLE_ENABLED = process.env.NEXT_PUBLIC_DISABLE_KINDLE !== 'true';
const ACCEPTED_FORMATS = KINDLE_ENABLED
  ? ['.epub', '.md', '.txt', '.markdown', '.pdf', '.azw3', '.mobi']
  : ['.epub', '.md', '.txt', '.markdown', '.pdf'];
const FORMAT_HINT = KINDLE_ENABLED
  ? 'EPUB · Markdown · TXT · PDF · AZW3 · MOBI'
  : 'EPUB · Markdown · TXT · PDF';

interface UploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploadComplete?: () => void;
}

export function UploadDialog({ open, onOpenChange, onUploadComplete }: UploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [folder, setFolder] = useState('');
  const [existingFolders, setExistingFolders] = useState<string[]>([]);
  const [visibility, setVisibility] = useState('public');
  const [category, setCategory] = useState(DEFAULT_CATEGORY);
  const [categories, setCategories] = useState<Category[]>([]);

  // Load the editable category list from the database (falls back to the
  // static PUBLIC_CATEGORIES until the request resolves).
  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((j) => setCategories((j.categories as Category[]) || []))
      .catch(() => {});
  }, []);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Pull existing folder names so the user can pick from a datalist.
  useEffect(() => {
    if (!open) return;
    const supabase = createClient();
    void supabase
      .from('documents')
      .select('folder')
      .not('folder', 'is', null)
      .then(({ data }) => {
        const set = new Set<string>();
        (data || []).forEach((r: { folder: string | null }) => {
          if (r.folder) set.add(r.folder);
        });
        setExistingFolders(Array.from(set).sort());
      });
  }, [open]);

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

      // Kindle (AZW3/MOBI) still goes through the server route, which runs
      // Calibre locally. Everything else is uploaded straight to Supabase
      // Storage from the browser to dodge Vercel's 4.5MB function body cap.
      let id: string;
      let uploaded: { file_url: string };

      if (pipeline === 'kindle') {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('title', title || parsed?.title || file.name.replace(/\.[^.]+$/, ''));
        formData.append('description', description);
        formData.append('visibility', visibility);
        formData.append('category', category);
        if (folder.trim()) formData.append('folder', folder.trim());

        const uploadRes = await fetch('/api/documents/upload', {
          method: 'POST',
          body: formData,
        });
        if (!uploadRes.ok) {
          const err = await uploadRes.json().catch(() => ({}));
          throw new Error(err.error || 'Upload failed');
        }
        const res = await uploadRes.json();
        id = res.id;
        uploaded = res.document;
        setProgress(60);
      } else {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('请先登录');

        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        // The DB enum is `document_format` ('markdown'), but files use the
        // '.md' extension — normalize both spellings to 'markdown'.
        const format = ext === 'md' || ext === 'markdown' ? 'markdown' : ext;
        const fileName = `${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

        const contentTypes: Record<string, string> = {
          epub: 'application/epub+zip',
          pdf: 'application/pdf',
          md: 'text/markdown',
          markdown: 'text/markdown',
          txt: 'text/plain',
        };

        setProgress(40);
        const { error: uploadError } = await supabase.storage
          .from('documents')
          .upload(fileName, file, {
            contentType: contentTypes[ext] || file.type || 'application/octet-stream',
            upsert: false,
          });
        if (uploadError) {
          console.error(uploadError);
          throw new Error('文件上传失败：' + uploadError.message);
        }

        const { data: urlData } = supabase.storage.from('documents').getPublicUrl(fileName);
        setProgress(60);

        const metaRes = await fetch('/api/documents/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName,
            fileUrl: urlData.publicUrl,
            title: title || parsed?.title || file.name.replace(/\.[^.]+$/, ''),
            description,
            visibility,
            folder: folder.trim(),
            category,
            format,
            fileSize: file.size,
          }),
        });
        if (!metaRes.ok) {
          const err = await metaRes.json().catch(() => ({}));
          throw new Error(err.error || '文档创建失败');
        }
        const res = await metaRes.json();
        id = res.id;
        uploaded = res.document;
      }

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
      toast.success(
        visibility === 'public'
          ? '已提交，等待审核通过后将在公共书库上架'
          : '文档上传成功！'
      );

      // Reset form
      setFile(null);
      setTitle('');
      setDescription('');
      setFolder('');
      setVisibility('public');
      setCategory(DEFAULT_CATEGORY);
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
            {FORMAT_HINT}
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
                  ? 'border-primary bg-primary/10'
                  : 'border-border hover:border-primary/50 hover:bg-muted/30'
              )}
            >
              <Upload className={cn(
                'h-10 w-10 transition-colors',
                dragOver ? 'text-primary' : 'text-muted-foreground'
              )} />
              <div className="text-center">
                <p className="text-sm font-medium">
                  拖拽文件到此处，或点击选择
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {FORMAT_HINT}
                </p>
              </div>
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPTED_FORMATS.join(',')}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
            </div>
          ) : (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border border-border/50">
              <FileText className="h-8 w-8 text-primary shrink-0" />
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

          {/* Folder */}
          <div className="space-y-2">
            <Label htmlFor="folder">文件夹（可选）</Label>
            <div className="relative">
              <FolderTree className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="folder"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="归入哪个文件夹，如 天涯神贴"
                className="pl-9"
                list="existing-folders"
              />
            </div>
            <datalist id="existing-folders">
              {existingFolders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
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
                    visibility === opt.value && 'bg-primary hover:bg-primary/90 text-primary-foreground'
                  )}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Category — required for public submissions (drives review + grouping) */}
          {visibility === 'public' && (
            <div className="space-y-2">
              <Label>
                分类 <span className="text-destructive">*</span>
              </Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(categories.length ? categories : PUBLIC_CATEGORIES).map((c) => (
                  <Button
                    key={c.slug}
                    type="button"
                    variant={category === c.slug ? 'default' : 'outline'}
                    size="sm"
                    title={c.description}
                    onClick={() => setCategory(c.slug)}
                    className={cn(
                      category === c.slug && 'bg-primary hover:bg-primary/90 text-primary-foreground'
                    )}
                  >
                    {c.label}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                公开文档需选择分类，提交后进入审核队列，通过后才在公共书库展示
              </p>
            </div>
          )}

          {/* Progress bar */}
          {uploading && (
            <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-500 ease-out rounded-full"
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
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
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
