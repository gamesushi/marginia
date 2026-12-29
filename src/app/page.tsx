import Link from 'next/link';
import { ArrowRight, BookOpen, Highlighter, MessagesSquare } from 'lucide-react';
import { Navbar } from '@/components/layout/navbar';
import { Navigation } from '@/components/layout/mobile-nav';
import { REGISTRATION_ENABLED } from '@/lib/access';

const paths = [
  {
    title: '找一篇文献',
    icon: BookOpen,
    href: '/library?tab=public',
    description: '按主题浏览公共书库，或搜索标题与作者。',
  },
  {
    title: '从批注读起',
    icon: Highlighter,
    href: '/discover',
    description: '选择一条热门批注，回到它所在的原文段落。',
  },
  {
    title: '参与共笔',
    icon: MessagesSquare,
    href: '/wiki',
    description: '在 Wiki 对照不同读者的理解，补充你的看法。',
  },
];

export default function LandingPage() {
  return (
    <>
      <link rel="preload" as="image" href="/reading-lake-sm.webp" fetchPriority="high" />
      <Navbar />
      <main className="page-width pb-mobile-nav pt-5 md:pt-8">
        <section className="lake px-6 pt-8 pb-40 md:px-[5%] md:py-20">
          <p className="editorial text-xl font-semibold">Marginia</p>
          <h1 className="mt-4 text-3xl leading-snug font-bold lg:text-5xl">万物皆可批注</h1>
          <p className="mt-4 max-w-sm leading-7 md:w-[45%]">
            精读一篇文献，随手留下私密笔记。想和他人交流时，再分享你的批注。
          </p>
          <div className="mt-6 flex items-center gap-6">
            <Link
              className="inline-flex items-center gap-2 rounded-full bg-[#155b4f] px-5 py-3 text-sm text-white hover:bg-[#10473e]"
              href="/discover"
            >
              发现文献 <ArrowRight size={16} />
            </Link>
            {REGISTRATION_ENABLED && (
              <Link href="/register" className="text-sm font-semibold hover:underline">
                创建账号
              </Link>
            )}
          </div>
        </section>
        <section className="my-8 grid gap-4 md:grid-cols-3">
          {paths.map(({ title, icon: Icon, href, description }) => (
            <Link
              key={href}
              href={href}
              className="rounded-2xl border bg-card p-6 hover:border-primary/60"
            >
              <h2 className="flex items-center gap-3 text-lg font-semibold">
                <Icon className="text-primary" size={22} />
                {title}
                <ArrowRight className="ml-auto text-muted-foreground" size={17} />
              </h2>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>
            </Link>
          ))}
        </section>
      </main>
      <Navigation mobile />
    </>
  );
}
