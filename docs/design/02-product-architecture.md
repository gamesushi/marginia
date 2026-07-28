# 2. Marginia 产品架构设计 & 系统架构图

## 1. 产品定义

**Marginia 是 AI 驱动的知识发现、阅读、收藏与研究平台。**

它不是 RSS Reader。传统阅读工具回答「我订阅了什么」，Marginia 回答：

- 今天什么最值得读？（发现）
- 某个领域最近发生了什么？（跟踪）
- 哪些观点值得关注？这些内容之间有什么联系？（理解）
- 一个主题的发展脉络是什么？（研究）

核心机制：**AI 先阅读，用户后阅读。** 每篇内容入库即经过 AI 初筛、六维评分、摘要、观点提取、标签化、Topic 聚类，用户面对的是已被结构化的知识，而非原始信息流。

最终目标：把海量信息转化为结构化知识。

### 1.1 三条产品红线（永远不做）

1. 不以停留时长为优化目标；不做无限滚动成瘾流。
2. AI 不替用户完成阅读、理解与判断；不做「替你读完」。
3. 精选池质量门槛不为增长让步；个性化不做黑盒，不开放手动调权。

## 2. 产品结构：三层 + 横切 + 开放

```
┌─────────────────────────────────────────────────────────┐
│ 内容大厅（免登录，核心获客入口）                            │
│   精选 · 最新 · 热门 · Topic 浏览 · 分类浏览 · 搜索        │
├─────────────────────────────────────────────────────────┤
│ 我的空间（登录 / Pro）                                     │
│   我的订阅 · 我的阅读 · 我的早报 · 我的回顾 · Library      │
├─────────────────────────────────────────────────────────┤
│ 研究层（Marginia 差异化）                                    │
│   Topic 页 · 事件聚合 · 时间线 · 观点比较 · 思维导图        │
├─────────────────────────────────────────────────────────┤
│ 横切能力                                                   │
│   AI 阅读助手 · 沉浸式翻译 · 可解释推荐 · 行为学习          │
├─────────────────────────────────────────────────────────┤
│ 开放调用层                                                 │
│   OpenAPI · MCP Server · RSS 输出 · 浏览器扩展             │
└─────────────────────────────────────────────────────────┘
```

与 BestBlogs 的关键差异：**内容大厅免登录全开**（BestBlogs 收敛为登录后），因为 Marginia 把「公共知识资产 + SEO + Topic 页」作为增长主引擎；质量门槛靠精选池状态机保证，而非登录墙。

## 3. 核心用户旅程

```
访客：搜索/分享进入 Topic 页或文章页 → 浏览内容大厅 → 注册
新用户：Onboarding（选 3-8 个兴趣方向 + 关注推荐源）→ 首份早报（激活时刻）
日常：早晨我的早报 → 点开深读（AI 助手/翻译伴随）→ 收藏/划线/笔记 → 晚间我的回顾
研究：Topic 页跟踪领域 → 事件聚合去重 → 时间线/比较/导图 → Library 沉淀
Agent：MCP / OpenAPI 调用 discover → read → bookmark 全链路
```

## 4. 系统架构图

### 4.1 总体架构

```mermaid
flowchart TB
    subgraph Sources["外部内容来源"]
        RSS[RSS/Atom]
        NL[Newsletter<br/>Substack/Beehiiv/Ghost]
        YT[YouTube]
        POD[Podcast<br/>RSS/小宇宙]
        TW[Twitter/X]
        WEB[Web Capture<br/>URL/浏览器扩展]
    end

    subgraph Crawler["Crawling Service（独立服务）"]
        SCHED[抓取调度器<br/>per-source cron + 退避]
        FETCH[抓取器<br/>Playwright/Firecrawl/Crawl4AI]
        EXTRACT[正文提取/转录<br/>Readability + ASR]
    end

    subgraph Pipeline["AI 内容流水线（状态机驱动）"]
        FILTER[AI 初筛<br/>0-100 廉价过滤]
        ANALYZE[深度分析<br/>六维评分/摘要/观点/金句]
        TRANS[翻译<br/>zh/en/ja + 术语库]
        TAG[六维标签<br/>Topic/Industry/Company/Product/Person/Tech]
        CLUSTER[Topic 聚类 + 事件聚合]
    end

    subgraph Core["margin-api（NestJS 单体，模块化）"]
        AUTH[Auth 模块]
        DISCOVER[Discover 模块]
        READ[Read 模块]
        TOPIC[Topic 模块]
        LIB[Library 模块]
        SUB[Subscription 模块]
        BRIEF[Brief 模块<br/>早报/回顾/周刊]
        RECO[Recommendation 模块]
        AISVC[AI Provider Layer<br/>OpenAI/Claude/Gemini/DeepSeek]
        GATE[权限/配额守门<br/>PlanGuard + QuotaService]
    end

    subgraph Store["存储层"]
        PG[(PostgreSQL + pgvector<br/>业务真相)]
        REDIS[(Redis<br/>缓存/锁/限流/队列)]
        MEILI[(Meilisearch<br/>搜索读模型)]
        MINIO[(MinIO<br/>音频/封面/海报/原文快照)]
    end

    subgraph Clients["客户端"]
        NEXT[margin-web<br/>Next.js App Router]
        ADMIN[margin-admin<br/>审核/运营/配置]
        MCP[margin-mcp<br/>MCP Server]
        OPENAPI[OpenAPI<br/>X-API-KEY]
    end

    Sources --> SCHED --> FETCH --> EXTRACT --> FILTER
    FILTER -->|value ≥ 阈值| ANALYZE --> TRANS --> TAG --> CLUSTER -->|入精选池| PG
    FILTER -->|reject| PG
    Pipeline <--> AISVC

    Core --> PG
    Core --> REDIS
    Core --> MEILI
    Core --> MINIO
    PG -.CDC/同步任务.-> MEILI

    NEXT --> Core
    ADMIN --> Core
    MCP --> Core
    OPENAPI --> Core
```

### 4.2 运行单元（借鉴 BestBlogs 的克制原则）

| 单元 | 形态 | 说明 |
|---|---|---|
| `margin-web` | Next.js 应用 | 内容大厅 + 我的空间 + 阅读器；SSR/ISR 服务 SEO |
| `margin-api` | NestJS 单体 | 用户 API + OpenAPI + 领域服务；权限/配额唯一真相 |
| `margin-worker` | NestJS 内嵌模块（**不独立部署**） | 抓取调度、流水线 Job、早报生成、邮件发送；BullMQ(Redis) 驱动 |
| `margin-admin` | Next.js 应用（Phase 1 可先用 API + 简单页面） | 内容审核、源管理、参数配置、看板 |
| `margin-mcp` | 独立轻量进程 | 包一层 OpenAPI，Phase 4 交付 |

**条件触发的演进项**（学 BestBlogs：先写下触发条件，不提前做）：

| 暂不做 | 触发条件 |
|---|---|
| 独立 Crawling 微服务 | 抓取资源消耗影响 API 稳定性，或需要独立扩容/异构运行时（如需要大量 Playwright 实例） |
| Kafka/RabbitMQ | BullMQ + DB 状态机无法支撑峰值；同一事件需多消费者可靠处理 |
| 读写分离/分库 | 单库 QPS/存储成为瓶颈 |
| Elasticsearch 替换 Meilisearch | 需要复杂聚合分析或 Meilisearch 向量/过滤能力不足 |
| Mobile App | Web 早报工作流留存验证成立 |

### 4.3 数据流：内容从抓取到推荐

```
RSS 轮询（新条目）
  → raw_item 落库（status=PENDING）
  → 正文提取 → content 创建（status=EXTRACTED）
  → AI 初筛（元信息+摘要，0-100）→ ≥30 放行 / <30 REJECTED
  → 深度分析（分段→综合→六维评分→反思→改进）→ ANALYZED
  → 摘要翻译（标题+TLDR 先行；全文翻译按需/懒执行）→ 标签生成
  → embedding 写入 pgvector → Topic 归属 + 事件聚类 → CLUSTERED
  → overall ≥ 精选线（默认 60）→ PUBLISHED 入精选池；否则 INDEXED（可搜索不精选）
  → Meilisearch 索引同步
  → 早报候选 / For You 召回 / Topic 页时间线
```

### 4.4 信任边界（新增 API 必须先归类）

| 类型 | 调用方 | 鉴权 |
|---|---|---|
| Web 用户 API | margin-web（BFF 代理） | Session JWT + CSRF |
| OpenAPI | 外部开发者/Agent | `X-API-KEY` + 限流 + 每日配额 |
| MCP | Agent 客户端 | API Key（透传 OpenAPI 边界） |
| Admin API | margin-admin | 管理员角色 + 操作审计 |
| RSS 输出 | 阅读器 | 公共只读 或 token 化个人 feed，防枚举 |
| Webhook/回调 | 支付、邮件 Provider | 签名校验 |

## 5. 功能模块 → 入口映射

| 模块 | 免登录 | Free | Pro |
|---|---|---|---|
| 内容大厅（精选/最新/热门/分类/搜索） | ✅ | ✅ | ✅ |
| Topic 页浏览 | ✅ | ✅ | ✅ |
| 文章详情 + AI 摘要/观点/金句展示 | ✅ | ✅ | ✅ |
| 收藏/划线/笔记/历史（Library） | — | ✅ | ✅ |
| 我的订阅（RSS 等来源管理） | — | 限 20 源 | 无限 |
| AI 阅读助手（7 动作） | — | 3 次/天 | 30 次/天 |
| 沉浸式翻译 | — | 3 次/天 | 30 次/天 |
| 我的早报（Web + Email） | — | — | ✅ |
| 我的回顾 | — | — | ✅ |
| 高级搜索（语义/时间范围/多条件） | — | 基础 | ✅ |
| OpenAPI / MCP | — | 只读低配额 | 全量高配额 |

详细权限矩阵见 [05-pages-permissions.md](05-pages-permissions.md)。

## 6. AI Provider Layer

统一抽象，支持 OpenAI / Claude / Gemini / DeepSeek，可按任务动态路由：

```ts
interface AIProvider {
  chat(req: ChatRequest): Promise<ChatResponse>;      // 结构化输出用 JSON schema
  embed(texts: string[]): Promise<number[][]>;
  transcribe?(audio: Blob): Promise<Transcript>;       // ASR，Podcast/YouTube
}

// 任务级路由（参数配置表驱动，运营可调）
const routing = {
  filter:      { provider: 'deepseek', model: 'deepseek-chat' },        // 高频廉价
  analyze:     { provider: 'anthropic', model: 'claude-sonnet-5' },     // 质量优先
  reflect:     { provider: 'anthropic', model: 'claude-sonnet-5' },
  translate:   { provider: 'deepseek',  model: 'deepseek-chat' },
  assistant:   { provider: 'anthropic', model: 'claude-sonnet-5' },     // 面向用户
  embed:       { provider: 'openai',    model: 'text-embedding-3-small' },
  cluster_name:{ provider: 'anthropic', model: 'claude-haiku-4-5' },
};
```

治理要求：每次调用记录 token 成本入 `ai_call_log`；按任务类型设日成本上限；失败自动降级到备选 Provider；面向用户的 AI 能力全部走配额守门。

## 7. 非功能要求

- **可观测**：流水线各状态数量看板、Job 失败率、AI 成本日报、邮件投递率
- **降级**：AI 分析失败不阻塞基础阅读；Meilisearch 不可用降级 PG 全文检索；向量召回可开关
- **幂等**：所有 Job 带幂等键；早报生成、邮件发送不可重复副作用
- **SEO**：内容大厅、Topic 页、文章页 SSG/ISR + 结构化数据（Article/FAQ schema）
- **深色模式优先**、PC/移动响应式（Tailwind 断点体系）
