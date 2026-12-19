# Marginia — 万物皆可批注

知识社交平台：阅读任何内容时，针对具体段落进行高亮、批注、讨论和知识沉淀。

微信读书（阅读）× Reddit（讨论）× Hypothesis（网页批注）的混合产品。

## 技术栈

- **前端**: Next.js 16 (App Router, Turbopack) + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui (Base UI)
- **后端**: Supabase (PostgreSQL + Auth + Storage)
- **解析**: epubjs（EPUB）+ 自研 Markdown/TXT 解析器（中英文章节识别）

## 核心架构

所有格式统一转换为 `Document → Chapter → Paragraph` 结构，批注通过
`paragraph_id + start_offset + end_offset` 定位。Wiki 引句和 PDF 选区的定位方式见下文。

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

数据库以 `supabase/migrations/` 的增量迁移为准。根目录下的 SQL 快照不包含全部权限变更。Supabase Studio: http://127.0.0.1:54323

## 目录速览

```
src/
├ app/(auth)/          登录 / 注册
├ app/(main)/          home / discover / library / wiki / user/[id] / settings
├ app/(reader)/        document/[id] 文本与 PDF 阅读器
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

- 新上传文档默认为私密。私密和不公开文档目前均限所有者读取，尚未实现持链接授权。改为公开后须重新审核，审核员仅有公开投稿的审核权限。
- documents 桶为私有，file_url 对站内文件只存所有者目录下的对象键。PDF 与转换后的 EPUB 由当前会话直接下载，公开且审核通过的文档允许访客读取。头像桶不变。
- 新划线和批注默认私密。选择公开或仅关注者可见时，读者仍须能读原文。非公开工作区的批注强制私密。私密和仅关注者批注不贡献公开批注计数。
- 动态和通知保存引用，读取时根据当前权限重新获取摘录。仅公开批注触发文档所有者通知。

### 升级既有环境

先备份数据库和文件清单。在隔离环境对照已应用版本，两个历史迁移共用 `20260725000000` 前缀，确认批注浏览数与公开审核两项均已应用。不要直接重放旧合并脚本。

在同一维护窗口内以事务应用 [私密阅读迁移](supabase/migrations/20261219000000_private_reading.sql) 并发布配套代码。迁移会转换符合站内命名规则的旧公开地址，收紧非公开文档及 Wiki 的旧批注可见性，清理动态和通知里的旧摘录并重新统计公开批注。原始批注与文件保留。迁移前已在公开文档中标为公开的旧划线无法自动判断用户意图，需单独复核。

用 [权限测试](tests/privacy.sql) 在一次性测试库验证不同身份。上线前确认无其他宽松的 Storage 策略，检查未转换的 PDF、外部来源地址及历史 CDN 缓存。验证旧公开地址无法下载，并用真实登录会话和访客分别回归文件读取。已下载的副本无法收回。回滚时保持文件桶私有。

## 批注跳转与 Wiki 讨论

首页、发现、个人页与搜索结果统一使用 `?annotation=<id>`，兼容旧的 `#annotation-<id>`。阅读器只在当前文档或 Wiki 页面内查找目标。若首批批注中没有目标，会按所属页面和批注 ID 额外查询。

- 文本按章节拉取段落。目标章节渲染后，滚动到高亮并展开对应批注。
- PDF 在页面尺寸可用后，定位到批注的第一个矩形。
- Wiki 以渲染后的可见文本高亮引句。重复引句按源码偏移和出现次序匹配，无法确定时保留讨论并提示核对。桌面使用侧栏，手机使用底部面板。
- 直链定位成功才记录阅读次数。同一页面实例中重复展开同一条批注不会重复计数。

### 本地回归测试

使用 Playwright 和模拟数据，在 1440px 和 390px 两种宽度下测试。无需真实数据库或账号。安装项目依赖后，在第一个终端运行以下命令。

```bash
npx playwright install chromium
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:59430 \
NEXT_PUBLIC_SUPABASE_ANON_KEY=offline-placeholder \
npm run dev -- --webpack --hostname 127.0.0.1 --port 36379
```

服务启动后在另一个终端运行 `npm run test:annotations`。测试会在浏览器内拦截模拟数据请求和批注写入，覆盖 Wiki 直链与回复、搜索、重复引句、保存重试、文本新旧链接、PDF 后页及跨文档无效链接。

同一服务下运行 `node --test tests/discovery.mjs`，检查五种屏宽、主题切换、作者搜索、跨页筛选和访客书库入口。

## 已知待办

- Wiki 历史批注未记录修订 ID。原文改动或旧数据已丢失重复引句的位置时，仍需人工核对
- PDF 批注坐标为整段包围盒 + 逐行矩形，旋转页 / 竖排文本未处理
