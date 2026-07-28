# 7. Marginia 工程计划：目录结构 / MVP 拆分 / 路线图 / Sprint / 初始化方案

## 1. 项目目录结构（pnpm monorepo + Turborepo）

```
margin/
├ apps/
│ ├ web/                        # Next.js 15+ App Router（内容大厅 + 我的空间 + 阅读器）
│ │ ├ app/                      #   路由树见 05 文档
│ │ ├ components/               #   ui/(shadcn) content/ reader/ topic/ brief/ library/ layout/
│ │ ├ hooks/  lib/  stores/     #   TanStack Query hooks · api client · Zustand
│ │ └ …
│ ├ api/                        # NestJS 单体
│ │ ├ src/
│ │ │ ├ modules/
│ │ │ │ ├ auth/  intake/  discover/  topic/  read/  library/  subscription/
│ │ │ │ ├ brief/  review/  recommendation/  openapi/  admin/
│ │ │ │ └ pipeline/            #   流水线各 step 的 processor（BullMQ consumer）
│ │ │ ├ domain/                #   领域服务：PlanService QuotaService VisibilityQueryBuilder …
│ │ │ ├ infra/                 #   prisma/ redis/ meilisearch/ minio/ mail/ 适配器
│ │ │ ├ ai/                    #   AI Provider Layer（openai/anthropic/gemini/deepseek + 路由 + 成本记账）
│ │ │ └ jobs/                  #   cron 调度：fetch/brief/review/topic/cleanup
│ │ └ prisma/schema.prisma     #   （03 文档 SQL 的 Prisma 表达）
│ ├ crawler/                    # 抓取执行器（Playwright/Firecrawl 适配器；先作为 api 内模块，独立化见触发条件）
│ └ mcp/                        # MCP Server（Phase 4，薄包装 OpenAPI）
├ packages/
│ ├ shared/                     # zod schemas + 类型（API 契约单一来源，web/api/mcp 共用）
│ ├ prompts/                    # 版本化提示词（filter/analyze/translate/topic/brief/assistant）
│ └ config/                     # eslint/tsconfig/tailwind preset 共享
├ docs/design/                  # 本设计文档集
├ docker-compose.yml            # postgres+pgvector · redis · meilisearch · minio · mailpit
├ turbo.json  pnpm-workspace.yaml
└ .env.example
```

要点：`packages/shared` 的 zod schema 是 Web ↔ API ↔ MCP 的契约单一来源（对齐 BestBlogs「CLI types.ts 即契约」）；`crawler` 初期是 api 内的 BullMQ worker 模块，仅当抓取资源影响 API 稳定性时才拆独立进程。

## 2. MVP 功能拆分（Phase 1）

**MVP 目标**：跑通「RSS 采集 → AI 评分/摘要 → 精选池 → 内容大厅（免登录）→ 注册/收藏」最小闭环，验证「AI 先读」的价值感。

| # | 功能块 | 包含 | 明确不包含（后续 Phase） |
|---|---|---|---|
| M1 | 基础设施 | monorepo 初始化、docker-compose、Prisma schema、CI（lint+typecheck+test） | k8s、多环境 |
| M2 | RSS 采集 | 源 CRUD、OPML 导入（运营侧）、定时抓取、正文提取、raw_items 去重 | Newsletter/YT/Podcast/X |
| M3 | AI 流水线 | 初筛 → 深析（分段/综合/六维评分/反思改进）→ 标签 → 状态机 + 重试 + 成本记账 | 翻译、聚类 |
| M4 | 内容大厅 | 精选/最新/分类/详情页（SSR+SEO）、Meilisearch 关键词搜索、热门（简版：计数排序） | 语义搜索、Topic 页 |
| M5 | 用户系统 | 注册登录、onboarding（选兴趣）、/me/plan 骨架（全 free） | 支付、Pro 门禁 |
| M6 | 收藏 | 收藏/取消、Library 收藏列表、阅读历史 | 划线笔记、Library 搜索 |
| M7 | 运营最小面 | 审核队列（promote/reject）、app_configs 管理、流水线状态看板（简表） | 完整 admin |

MVP 验收：50+ 公共 RSS 源稳定运转；日入库 ≥100 篇且初筛淘汰率可观测；大厅首屏 LCP < 2.5s；一条内容从抓取到上架 < 30 分钟。

## 3. 开发路线图

```
Phase 1  MVP（上表 M1-M7）                              ~6 周
Phase 2  阅读深化：Topic 系统 · story 聚类 · AI 翻译（沉浸式双栏）
         · AI 阅读助手（Summarize/Explain/Ask/Translate）
         · 语义搜索 · 划线/笔记 · 我的订阅（用户自有 RSS + 私有源红线）   ~6 周
Phase 3  多媒介 + 个性化变现：Newsletter/YouTube/Podcast/X 采集
         · 我的早报 + 邮件触达 · 我的回顾 · For You · Pro 支付与配额
         · Compare/Timeline/MindMap · 精选周刊                        ~8 周
Phase 4  开放生态：OpenAPI（Key/限流/配额）· MCP Server · RSS 输出
         · 浏览器扩展（稍后读采集）· 开发者文档                        ~4 周
```

阶段切换以信号驱动（学 BestBlogs）：Phase 2→3 需看到大厅回访与收藏行为成立；Phase 3→4 需看到早报打开率与 Pro 转化成立。

## 4. Sprint 任务规划（Phase 1，双周 × 3）

### Sprint 1（周 1-2）：地基 + 采集

- [ ] S1.1 monorepo 脚手架（pnpm+turbo+ts 严格模式+eslint/prettier）
- [ ] S1.2 docker-compose：pg16+pgvector / redis / meilisearch / minio / mailpit
- [ ] S1.3 Prisma schema（用户/来源/内容/分析/标签/配置 全量建表）+ 种子脚本
- [ ] S1.4 NestJS 骨架：模块划分、统一响应包络、异常过滤器、requestId 中间件
- [ ] S1.5 RSS 抓取：调度器（fetch_interval+退避）、解析、raw_items 幂等入库
- [ ] S1.6 正文提取：Readability → Firecrawl 降级链；content_texts 落库
- [ ] S1.7 运营导入 30-50 个源（参考 BestBlogs OPML 的领域分组法，自选源）
- 验收：源持续产出 EXTRACTED 内容，job_log 可查

### Sprint 2（周 3-4）：AI 流水线 + 搜索

- [ ] S2.1 AI Provider Layer（4 Provider + 任务路由 + structured output + ai_call_log）
- [ ] S2.2 提示词包：filter / segment / synthesize / classify+tags / score / reflect+improve（中英双版）
- [ ] S2.3 流水线编排：BullMQ 队列 + 状态机迁移 + 重试 + FAILED 人工队列
- [ ] S2.4 六维评分落库 + 阈值判定（REJECTED/INDEXED/PUBLISHED）
- [ ] S2.5 标签归一（tags 字典 + aliases）+ content_tags
- [ ] S2.6 Meilisearch 索引同步任务 + 全量重建脚本
- [ ] S2.7 金标准测试集（20 篇标注样本）+ 流水线集成测试
- 验收：投入真实源 48h，抽查 30 篇：评分/摘要/标签人工认可率 ≥80%

### Sprint 3（周 5-6）：内容大厅 + 用户 + 收藏

- [ ] S3.1 Next.js 应用骨架：布局、主题（深色优先）、shadcn 组件库、内容卡片
- [ ] S3.2 大厅页：精选/最新/分类/热门（ISR）+ 搜索页
- [ ] S3.3 内容详情页：正文渲染 + AI 面板（摘要/观点/金句/雷达图）+ SEO 结构化数据
- [ ] S3.4 认证（better-auth 或 Supabase Auth）+ onboarding 选兴趣流程
- [ ] S3.5 收藏/历史 API + Library 页
- [ ] S3.6 admin 最小面：审核队列 + app_configs + 流水线看板
- [ ] S3.7 部署（单 VPS docker compose 或 Fly.io）+ 域名 + 监控（Uptime + 错误上报）
- 验收：MVP 验收标准全过，邀请 10 个种子用户

### Phase 2 起的 Sprint 主题（每双周一主题，届时细化）

S4 Topic 系统 → S5 story 聚类 + 语义搜索 → S6 翻译 + 阅读助手（前 4 动作）→ S7 划线笔记 + 我的订阅 → S8 早报引擎 → S9 Pro 支付 + 配额 → S10 多媒介采集（逐源型推进）→ …

## 5. 开发工作流约定（借鉴 BestBlogs WORKFLOW）

- 分支：`main` 保护；feature 分支 + PR；变更含 schema/提示词时 PR 描述必须写迁移与回归影响
- 提交前门禁：typecheck + lint + 单测；流水线相关变更必须跑金标准回归
- 文档一致性：改 API → 同步 `04-api-design.md`；改表 → 同步 `03-data-model.md`；新配置键 → `app_configs` 种子 + admin 页同步（三处齐）
- Issue 模板含「待人工验证」段，发布前聚合为验证清单

## 6. 工程初始化方案（可直接执行）

### 6.1 与现有 margin 批注平台的关系（先决策）

现状：`book/margin` 根目录已是批注平台（Next.js 16 + Supabase，Document/Chapter/Paragraph + 段落批注，已跑通）。

| 方案 | 做法 | 评价 |
|---|---|---|
| A. 新目录起 monorepo（**推荐**） | 在 `book/margin-platform/`（或将现仓库改造为 monorepo，把现有代码移入 `apps/annotate/`）初始化本设计 | 两产品生命周期独立；批注引擎日后以包形式反哺 Library 划线能力 |
| B. 在现仓库直接扩展 | 现 Next.js 里加采集/流水线 | 混淆两套领域模型与技术栈（Supabase vs NestJS+Prisma），不推荐 |

以下按方案 A 描述（目录名以实际决定为准）。

### 6.2 初始化步骤

```bash
# 1. 脚手架
mkdir margin-platform && cd margin-platform && git init
pnpm init && pnpm add -D turbo typescript prettier
mkdir -p apps/{web,api} packages/{shared,prompts,config}

# 2. 应用
pnpm create next-app@latest apps/web --ts --tailwind --app --src-dir  # Next.js 用当前最新（15+/16）
pnpm dlx @nestjs/cli new apps/api --package-manager pnpm --strict

# 3. 基础设施
cat > docker-compose.yml   # postgres(pgvector/pgvector:pg16) redis:7 getmeili/meilisearch minio mailpit
docker compose up -d

# 4. 数据层
cd apps/api && pnpm add prisma @prisma/client && pnpm dlx prisma init
# 按 docs/design/03-data-model.md 编写 schema.prisma → prisma migrate dev

# 5. 队列与核心依赖
pnpm add bullmq ioredis meilisearch @aws-sdk/client-s3 zod
pnpm add @anthropic-ai/sdk openai @google/genai            # AI Provider Layer
pnpm add rss-parser @mozilla/readability jsdom             # 采集
# web 侧
cd ../web && pnpm add @tanstack/react-query zustand next-themes
pnpm dlx shadcn@latest init

# 6. 契约包
# packages/shared：zod schema（ContentMeta / 响应包络 / 分页）；web、api 引用同一来源
```

### 6.3 环境变量清单（.env.example）

```
DATABASE_URL=postgres://margin:margin@localhost:5432/margin
REDIS_URL=redis://localhost:6379
MEILI_HOST=http://localhost:7700  MEILI_MASTER_KEY=dev
S3_ENDPOINT=http://localhost:9000  S3_BUCKET=margin  S3_KEY=…  S3_SECRET=…
OPENAI_API_KEY= / ANTHROPIC_API_KEY= / GEMINI_API_KEY= / DEEPSEEK_API_KEY=
AI_ROUTING_JSON=        # 任务→模型路由覆盖（默认见 02 文档 §6）
MAIL_PROVIDER=mailpit   # 生产 resend|…，双 Provider 兜底
AUTH_SECRET=
```

### 6.4 第一周即建立的三条纪律

1. **可见性 QueryBuilder 先行**：任何内容查询从第一天就走统一 Builder，红线不补课。
2. **成本记账先行**：AI Provider Layer 从第一个调用起写 `ai_call_log`，日成本看板是流水线扩容的前提。
3. **提示词即代码**：进 `packages/prompts/` 走 PR，配金标准回归，杜绝「在平台上随手改提示词」。

---

## 附：交付物索引对照

| 用户要求 | 位置 |
|---|---|
| 1 BestBlogs 架构分析报告 | 01 文档 |
| 2 产品架构 / 3 系统架构图 | 02 文档 |
| 4 数据库 ER 图 | 03 文档 |
| 5 API 设计（含 MCP） | 04 文档 |
| 6 页面结构 / 7 权限系统 | 05 文档 |
| 8 AI Workflow / 9 Topic 系统 / 10 推荐系统 | 06 文档 |
| 11 目录结构 / 12 MVP / 13 路线图 / 14 Sprint / 15 初始化方案 | 本文档 |
