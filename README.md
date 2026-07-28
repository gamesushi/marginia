# Marginia — 万物皆可批注

知识社交平台：阅读任何内容时，针对具体段落进行高亮、批注、讨论和知识沉淀。

微信读书（阅读）× Reddit（讨论）× Hypothesis（网页批注）的混合产品。

## 技术栈

- **前端**: Next.js 16 (App Router, Turbopack) + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui (Base UI)
- **后端**: Supabase (PostgreSQL + Auth + Storage)
- **解析**: epubjs（EPUB）+ 自研 Markdown/TXT 解析器（中英文章节识别）

## 核心架构

所有格式统一转换为 `Document → Chapter → Paragraph` 结构，批注通过
`paragraph_id + start_offset + end_offset` 定位——与字体、设备、分页无关，永不错位。

```
上传流程（客户端解析）:
  浏览器 parseDocument(file)      ← epub/md/txt 统一入口 (src/lib/parsers/)
    → POST /api/documents/upload  ← 原文件存 Supabase Storage
    → POST /api/documents/:id/parse ← 解析结果批量入库 (chapters + paragraphs)
```

## 本地开发

```bash
# 1. 启动本地 Supabase（需要 Docker，迁移自动应用）
npx supabase start

# 2. 将输出的 ANON_KEY 填入 .env.local（参考 .env.local.example）

# 3. 启动开发服务器
npm run dev

# （可选）AZW3/MOBI 上传依赖 Calibre 的 ebook-convert 做服务端转 EPUB
brew install calibre
```

数据库 schema 见 `supabase/migrations/`（`schema.sql` / `rls_policies.sql` / `storage.sql`
为同步的参考副本）。Supabase Studio: http://127.0.0.1:54323

## 目录速览

```
src/
├ app/(auth)/          登录 / 注册
├ app/(main)/          home / discover / library / document/[id] / user/[id] / settings
├ app/api/documents/   上传 + 解析入库 API
├ components/reader/   阅读器（工具栏、段落渲染、划词菜单、批注侧栏）
├ components/annotations/  批注卡片、表单、回复线程
├ hooks/               use-annotations / use-text-selection / use-reader-settings
└ lib/parsers/         epub / markdown / txt → ParsedDocument
```

## 支持格式

- **EPUB / Markdown / TXT** — 客户端解析为章节/段落，段落偏移批注
- **PDF** — pdfjs-dist 渲染（worker 副本在 `public/pdf.worker.min.mjs`，升级 pdfjs-dist 时需同步覆盖），
  批注用 `locator_type='pdf_rect'`：`page_number` + `rect_json`（页面尺寸的 0–1 归一化坐标），支持划词与框选
- **AZW3 / MOBI** — 服务端调用 Calibre `ebook-convert` 转成 EPUB 后走 EPUB 管线（需 `brew install calibre`）

## 权限模型

- 文档: `public` / `unlisted` / `private`（RLS 强制）
- 批注: `public` / `followers` / `private`（RLS 强制）

## 阅读器加载策略

段落按章节懒加载（`use-chapter-paragraphs.ts`）：打开文档只取前两章，
滚动接近未加载章节（提前 1200px）或从目录/批注跳转时按需拉取；
未加载章节以 `paragraph_count × 估算行高` 占位，保证滚动条和目录跳转位置稳定。
加载检测基于滚动位置计算而非 IntersectionObserver（后者在隐藏页面中不触发）。

## 已知待办

- Storage bucket 目前公开可读，私密文档的文件层隔离待做
- Wiki 页面正文暂无行内高亮渲染（讨论以侧栏线程呈现，定位偏移已入库）
- PDF 批注坐标为整段包围盒 + 逐行矩形，旋转页 / 竖排文本未处理
