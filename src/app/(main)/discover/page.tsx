'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Feather,
  MessagesSquare,
  MessageSquareText,
  UsersRound,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { annotationHref } from '@/lib/annotation-links';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { BookCover, bookTitle } from '@/components/documents/book-cover';
import type { Document, Annotation } from '@/lib/types';

type Note = Annotation & { document?: { title: string } };
const score = (a: Note) =>
  (a.likes_count || 0) * 2 + (a.replies_count || 0) * 1.5 + (a.views_count || 0);
const tabs = ['热门文献', '最新收录'] as const;

function Featured({ docs }: { docs: Document[] }) {
  const [index, setIndex] = useState(0);
  const doc = docs[index];
  return (
    <section
      className="lake flex min-h-[312px] flex-col justify-center px-6 pt-6 pb-40 md:min-h-[280px] md:px-[4%] md:py-8 lg:min-h-[308px]"
      aria-label="精选共读"
    >
      <div className="flex items-center gap-2 text-sm font-semibold tracking-[.16em]">
        <Feather size={17} />
        精选共读
      </div>
      <div className="md:w-[52%]" aria-live="polite">
        <h1 className="mt-3 line-clamp-2 text-[26px] leading-tight font-bold text-balance md:text-[clamp(26px,3vw,40px)]">
          <Link href={`/document/${doc.id}`}>{bookTitle(doc.title)}</Link>
        </h1>
        <p className="mt-3 flex flex-wrap items-center gap-x-3 text-sm">
          {doc.author && <span className="font-medium">{doc.author}</span>}
          <span className="opacity-75">
            {doc.annotation_count} 条批注 · {doc.view_count ?? doc.reader_count} 次阅读
          </span>
        </p>
        {doc.description && (
          <p className="mt-3 hidden max-w-[29em] text-sm leading-6 opacity-85 md:line-clamp-2">
            {doc.description}
          </p>
        )}
      </div>
      <div className="mt-5 flex items-center gap-2 sm:gap-7">
        <Link
          className="inline-flex h-11 items-center gap-2 shrink-0 rounded-full bg-[#155b4f] px-3 sm:px-5 text-sm font-medium text-white hover:bg-[#10473e]"
          href={`/document/${doc.id}`}
        >
          开始阅读 <ArrowRight size={16} />
        </Link>
        {docs.length > 1 && (
          <div className="flex items-center gap-1">
            <button
              aria-label="上一篇精选"
              className="grid size-9 place-items-center rounded-full border border-current/30 hover:bg-white/25"
              onClick={() => setIndex((index + docs.length - 1) % docs.length)}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="px-1 text-xs tabular-nums">
              {index + 1} / {docs.length}
            </span>
            <button
              aria-label="下一篇精选"
              className="grid size-9 place-items-center rounded-full border border-current/30 hover:bg-white/25"
              onClick={() => setIndex((index + 1) % docs.length)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export default function DiscoverPage() {
  const [tab, setTab] = useState<(typeof tabs)[number]>(tabs[0]);
  const [hot, setHot] = useState<Document[]>();
  const [recent, setRecent] = useState<Document[]>();
  const [notes, setNotes] = useState<Note[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const db = createClient();
    const controller = new AbortController();
    const documents = (column: string) =>
      db
        .from('documents')
        .select('id,title,author,description,reader_count,view_count,annotation_count,format')
        .eq('visibility', 'public')
        .eq('status', 'published')
        .order(column, { ascending: false })
        .order('id')
        .limit(12)
        .abortSignal(controller.signal);
    const load = async (column: string, show: (docs: Document[]) => void) => {
      const result = await documents(column);
      if (controller.signal.aborted) return;
      if (result.error) setFailed(true);
      show((result.data ?? []) as Document[]);
    };
    void load('annotation_count', setHot);
    void load('created_at', setRecent);
    void db
      .from('annotations')
      .select(
        'id,document_id,highlighted_text,comment,views_count,likes_count,replies_count,profile:profiles(display_name,username,avatar_url),document:documents(title),wiki_page:wiki_pages(slug, wiki_spaces:wiki_spaces(slug))',
      )
      .eq('visibility', 'public')
      .order('likes_count', { ascending: false })
      .limit(80)
      .abortSignal(controller.signal)
      .then((annotations) => {
        if (controller.signal.aborted) return;
        const notes = ((annotations.data ?? []) as unknown as Note[])
          .filter((a) => annotationHref(a))
          .sort((a, b) => score(b) - score(a))
          .slice(0, 6);
        setNotes(notes);
        if (annotations.error) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  if (!hot)
    return (
      <div aria-label="正在加载文献" className="space-y-6">
        <link rel="preload" as="image" href="/reading-lake-sm.webp" fetchPriority="high" />
        <Skeleton className="lake h-76 rounded-2xl" />
        <Skeleton className="h-40" />
      </div>
    );
  const featured = hot.slice(0, 4);
  const docs = tab === tabs[0] ? hot : recent;
  return (
    <div className="space-y-7 pb-10 md:space-y-10">
      {failed && (
        <p role="alert">
          部分内容加载失败。
          <button className="underline" onClick={() => location.reload()}>
            重新加载
          </button>
        </p>
      )}
      {featured.length ? <Featured docs={featured} /> : <h1 className="text-3xl font-bold">发现</h1>}
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2.2fr)_minmax(290px,1fr)] lg:gap-10">
        <section className="min-w-0">
          <div className="mb-5 flex items-center gap-3 sm:gap-5 border-b">
            {tabs.map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
                className="border-b-[3px] border-transparent pb-3 text-sm font-semibold text-muted-foreground aria-pressed:border-primary aria-pressed:text-foreground sm:text-xl"
              >
                {t}
              </button>
            ))}
            <a
              href="#popular-notes"
              className="pb-3 text-sm font-semibold text-muted-foreground sm:text-xl lg:hidden"
            >
              热门批注
            </a>
            <Link
              href="/library?tab=public"
              className="ml-auto flex items-center gap-1 pb-3 text-sm text-primary hover:underline"
            >
              <span className="hidden sm:inline">全部</span>书库 <ChevronRight size={15} />
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 md:gap-4">
            {docs?.map((doc) => (
              <Link
                key={doc.id}
                href={`/document/${doc.id}`}
                prefetch={false}
                className="group flex min-w-0 gap-4 rounded-2xl border bg-card p-4 transition hover:border-primary/50 hover:shadow-sm"
              >
                <BookCover document={doc} />
                <div className="flex min-w-0 flex-1 flex-col py-1">
                  <h2
                    className="line-clamp-2 leading-snug font-semibold group-hover:text-primary"
                    title={doc.title}
                  >
                    {bookTitle(doc.title)}
                  </h2>
                  <p className="mt-1.5 truncate text-sm text-muted-foreground">{doc.author}</p>
                  <p className="mt-auto flex flex-wrap items-center gap-1.5 pt-2 text-xs text-muted-foreground">
                    <MessageSquareText size={14} />
                    {doc.annotation_count} 批注 <UsersRound className="ml-2" size={14} />
                    {doc.view_count ?? doc.reader_count} 阅读
                  </p>
                </div>
              </Link>
            ))}
          </div>
          {!docs && <Skeleton className="h-36" />}
          {docs?.length === 0 && <p className="py-8 text-muted-foreground">暂无公开文献</p>}
        </section>
        <aside id="popular-notes" className="min-w-0 scroll-mt-24">
          <h2 className="flex items-center gap-2 border-b pb-3 text-xl font-semibold">
            <MessagesSquare className="text-primary" size={21} />
            热门批注
          </h2>
          <div className="divide-y">
            {notes?.map((note) => {
              const name = note.profile?.display_name || note.profile?.username || '读者';
              return (
                <Link
                  key={note.id}
                  href={annotationHref(note)!}
                  prefetch={false}
                  className="group block space-y-2.5 py-5"
                >
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Avatar className="size-7">
                      <AvatarImage src={note.profile?.avatar_url || ''} />
                      <AvatarFallback className="bg-primary/10 text-xs text-primary">
                        {name[0]}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate">{name}</span>
                    <ArrowUpRight
                      size={16}
                      className="ml-auto shrink-0 text-muted-foreground group-hover:text-primary"
                    />
                  </div>
                  <blockquote className="line-clamp-2 border-l-[3px] border-[#dba55e] pl-3 text-sm leading-6 text-muted-foreground">
                    {note.highlighted_text}
                  </blockquote>
                  {note.comment && <p className="line-clamp-2 text-sm leading-6">{note.comment}</p>}
                  <p className="truncate text-xs text-primary group-hover:underline">
                    {note.document ? '《' + bookTitle(note.document.title) + '》' : '共笔 Wiki'} ·
                    查看原文
                  </p>
                </Link>
              );
            })}
            {!notes && <Skeleton className="mt-4 h-32" />}
            {notes?.length === 0 && <p className="py-8 text-muted-foreground">暂无公开批注</p>}
          </div>
          <Link
            href="/wiki"
            className="flex items-center gap-2 rounded-xl bg-muted p-4 text-sm font-semibold hover:text-primary"
          >
            <BookOpen size={18} />
            浏览共笔 Wiki <ArrowRight size={16} className="ml-auto" />
          </Link>
        </aside>
      </div>
    </div>
  );
}
