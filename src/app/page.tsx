import Link from 'next/link';
import {
  BookOpen,
  Highlighter,
  Users,
  Sparkles,
  ArrowRight,
  FileText,
  MessageCircle,
  Share2,
} from 'lucide-react';
import { ThemeSwitcher } from '@/components/layout/theme-switcher';

export const metadata = {
  title: 'Marginia — 万物皆可批注',
  description:
    '阅读、高亮、批注、讨论 — 让知识流动起来。Marginia 是一个知识社交平台，让你的阅读笔记与世界连接。',
};

const features = [
  {
    icon: Highlighter,
    title: '智能批注',
    description: '对任意文本进行高亮、批注和评论，支持 EPUB、Markdown、TXT 等多种格式。',
  },
  {
    icon: Users,
    title: '社交阅读',
    description: '关注志同道合的读者，发现他们的精彩批注，让阅读不再孤独。',
  },
  {
    icon: MessageCircle,
    title: '深度讨论',
    description: '在段落级别展开讨论，让每一句话都可以成为思想碰撞的起点。',
  },
  {
    icon: Share2,
    title: '知识共享',
    description: '创建收藏集，分享你的阅读发现，构建属于你的知识图谱。',
  },
];

const steps = [
  {
    step: '01',
    icon: FileText,
    title: '上传文档',
    description: '上传你正在阅读的书籍或文章，支持多种主流格式。',
  },
  {
    step: '02',
    icon: Highlighter,
    title: '批注互动',
    description: '高亮精彩段落，写下你的感悟，与其他读者实时互动。',
  },
  {
    step: '03',
    icon: Sparkles,
    title: '发现知识',
    description: '浏览热门批注，关注优秀读者，让知识自然流动。',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground overflow-hidden">
      {/* Inline keyframes for gradient text animation */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes gradient-shift {
              0%, 100% {
                background-position: 0% 50%;
              }
              50% {
                background-position: 100% 50%;
              }
            }
            @keyframes float-up {
              0% {
                opacity: 0;
                transform: translateY(30px);
              }
              100% {
                opacity: 1;
                transform: translateY(0);
              }
            }
            @keyframes pulse-glow {
              0%, 100% {
                opacity: 0.4;
              }
              50% {
                opacity: 0.8;
              }
            }
            .gradient-text {
              background: linear-gradient(
                90deg,
                #a855f7,
                #f59e0b,
                #ec4899,
                #a855f7,
                #f59e0b
              );
              background-size: 300% 100%;
              -webkit-background-clip: text;
              background-clip: text;
              -webkit-text-fill-color: transparent;
              animation: gradient-shift 6s ease infinite;
            }
            .animate-float-up {
              animation: float-up 0.8s ease-out both;
            }
            .animate-float-up-delay-1 {
              animation: float-up 0.8s ease-out 0.2s both;
            }
            .animate-float-up-delay-2 {
              animation: float-up 0.8s ease-out 0.4s both;
            }
            .animate-float-up-delay-3 {
              animation: float-up 0.8s ease-out 0.6s both;
            }
          `,
        }}
      />

      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 border-t-2 border-primary border-b border-border bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-primary" />
            <span className="text-lg font-bold tracking-tight">Marginia</span>
          </Link>
          <div className="flex items-center gap-3">
            <ThemeSwitcher />
            <Link
              href="/login"
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              登录
            </Link>
            <Link
              href="/register"
              className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 hover:shadow-lg hover:shadow-primary/25"
            >
              注册
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-background via-background to-muted/60 px-6 pt-16">
        {/* Background glow effects — tinted with the active theme color */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/4 h-96 w-96 -translate-x-1/2 rounded-full bg-primary/20 blur-[128px]"
          style={{ animation: 'pulse-glow 4s ease-in-out infinite' }}
        />
        <div
          className="pointer-events-none absolute right-1/4 top-1/3 h-64 w-64 rounded-full bg-primary/15 blur-[100px]"
          style={{ animation: 'pulse-glow 5s ease-in-out infinite 1s' }}
        />

        <div className="relative z-10 mx-auto max-w-4xl text-center">
          <h1 className="gradient-text animate-float-up mb-6 text-5xl font-extrabold tracking-tight sm:text-6xl md:text-7xl lg:text-8xl">
            万物皆可批注
          </h1>
          <p className="animate-float-up-delay-1 mx-auto mb-10 max-w-2xl text-lg text-muted-foreground sm:text-xl">
            阅读、高亮、批注、讨论 — 让知识流动起来
          </p>
          <div className="animate-float-up-delay-2 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Link
              href="/discover"
              className="group flex items-center gap-2 rounded-full bg-primary px-8 py-3.5 text-base font-semibold text-primary-foreground transition-all hover:bg-primary/90 hover:shadow-xl hover:shadow-primary/25"
            >
              开始探索
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link
              href="/register"
              className="flex items-center gap-2 rounded-full border border-border px-8 py-3.5 text-base font-semibold text-foreground transition-all hover:border-primary/40 hover:bg-accent"
            >
              加入我们
            </Link>
          </div>
        </div>

        {/* Scroll indicator */}
        <div className="animate-float-up-delay-3 absolute bottom-10 flex flex-col items-center gap-2">
          <span className="text-xs text-muted-foreground">向下滚动</span>
          <div className="h-8 w-[1px] bg-gradient-to-b from-border to-transparent" />
        </div>
      </section>

      {/* Features Section */}
      <section className="relative border-t border-border bg-muted/30 px-6 py-28">
        <div className="mx-auto max-w-6xl">
          <div className="mb-16 text-center">
            <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-primary">
              核心功能
            </p>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              重新定义你的阅读体验
            </h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="group rounded-2xl border border-border bg-card p-6 backdrop-blur-xl transition-all duration-300 hover:border-primary/40 hover:bg-accent hover:shadow-lg hover:shadow-primary/5"
              >
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary/20">
                  <feature.icon className="h-6 w-6" />
                </div>
                <h3 className="mb-2 text-lg font-semibold">{feature.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="relative border-t border-border bg-background px-6 py-28">
        <div className="mx-auto max-w-4xl">
          <div className="mb-16 text-center">
            <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-primary">
              使用流程
            </p>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              三步开始你的知识之旅
            </h2>
          </div>
          <div className="grid gap-8 md:grid-cols-3">
            {steps.map((s, i) => (
              <div key={s.step} className="relative text-center">
                {/* Connector line */}
                {i < steps.length - 1 && (
                  <div className="pointer-events-none absolute right-0 top-10 hidden h-[1px] w-full translate-x-1/2 bg-gradient-to-r from-primary/40 to-transparent md:block" />
                )}
                <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-2xl border border-border bg-card">
                  <s.icon className="h-8 w-8 text-primary" />
                </div>
                <span className="mb-2 block text-xs font-bold uppercase tracking-widest text-primary/60">
                  Step {s.step}
                </span>
                <h3 className="mb-2 text-xl font-semibold">{s.title}</h3>
                <p className="text-sm text-muted-foreground">{s.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="relative border-t border-border bg-muted/30 px-6 py-28">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute bottom-0 left-1/2 h-64 w-[600px] -translate-x-1/2 rounded-full bg-primary/10 blur-[120px]" />
        </div>
        <div className="relative mx-auto max-w-2xl text-center">
          <h2 className="mb-4 text-3xl font-bold tracking-tight sm:text-4xl">
            准备好了吗？
          </h2>
          <p className="mb-8 text-lg text-muted-foreground">
            加入 Marginia，与数千名读者一起探索知识的边界。
          </p>
          <Link
            href="/register"
            className="group inline-flex items-center gap-2 rounded-full bg-primary px-10 py-4 text-lg font-semibold text-primary-foreground transition-all hover:bg-primary/90 hover:shadow-xl hover:shadow-primary/25"
          >
            免费注册
            <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-background px-6 py-12">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 md:flex-row">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" />
            <span className="font-bold">Marginia</span>
          </div>
          <div className="flex gap-8 text-sm text-muted-foreground">
            <Link href="/discover" className="transition-colors hover:text-foreground">
              发现
            </Link>
            <Link href="/about" className="transition-colors hover:text-foreground">
              关于
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-foreground">
              隐私政策
            </Link>
            <Link href="/terms" className="transition-colors hover:text-foreground">
              服务条款
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} Marginia. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
