# 4. Marginia API 设计（OpenAPI + MCP）

> 借鉴 BestBlogs OpenAPI v2 的三个核心决策：
> ① 按**用户旅程**组织模块（Auth → Intake → Discover → Read → Library → …），不按数据库表组织；
> ② 统一响应包络 + 统一分页 + 结构化错误契约；
> ③ 开放层只暴露**稳定原语**，MCP/CLI 只是 OpenAPI 之上的薄包装。

## 1. 通用规范

- Base URL：`/api/v1`（Web BFF 与 OpenAPI 共用领域服务，路由分离：`/openapi/v1` 走 API Key）
- 鉴权：Web 用 Session Cookie（JWT）；OpenAPI/MCP 用 Header `X-API-KEY: mgk_xxx`
- 响应包络：

```json
{ "success": true, "code": null, "message": null, "requestId": "req_x", "data": { } }
```

- 分页：`{ "page", "pageSize", "totalCount", "pageCount", "items": [] }`
- 错误码：`UNAUTHORIZED(401) / FORBIDDEN_PRO(403) / NOT_FOUND(404) / QUOTA_EXCEEDED(429) / RATE_LIMITED(429) / INTERNAL(500)`，body 带 `retryable: boolean`
- 内容对象统一为 **ContentMeta**（对齐 BestBlogs ResourceMeta）：

```json
{
  "id": "c_8f3ka2", "type": "article", "title": "", "displayTitle": "",
  "oneSentence": "", "summary": "", "url": "", "readUrl": "/read/c_8f3ka2",
  "coverUrl": "", "sourceId": "", "sourceName": "", "author": "",
  "language": "en", "category": "ai", "tags": [{"kind":"technology","name":"RAG"}],
  "score": 92, "readMinutes": 8, "publishedAt": "2026-07-11T08:00:00Z",
  "candidateSource": "for_you", "selectionReason": "匹配兴趣: AI Agent",
  "personalized": true, "fallbackApplied": false
}
```

推荐类接口**必须**返回末行四个解释字段。

## 2. 模块一览（7 模块）

| 模块 | 前缀 | 职责 |
|---|---|---|
| Auth | `/auth`, `/me` | 注册登录、用户信息、Plan 状态、API Key 管理 |
| Intake | `/intake` | 兴趣标签库、画像声明、Onboarding、推荐源 |
| Discover | `/discover` | 精选/最新/热门/分类、早报、For You、搜索、周刊 |
| Topic | `/topics` | Topic 列表/详情/时间线/相关内容、事件（story） |
| Read | `/contents` | 内容元信息、正文 Markdown、翻译、AI 助手、相似推荐 |
| Library | `/library` | 收藏、划线、笔记、历史、Library 搜索 |
| Subscription | `/sources`, `/follows` | 来源发现/添加/OPML 导入、关注管理、订阅流 |

## 3. 关键端点

### 3.1 Auth

```
POST /auth/register | POST /auth/login | POST /auth/logout
GET  /me                        → 用户信息 + tier + onboarded
GET  /me/plan                   → { tier, status, trialEndsAt, quotas: {aiAssistant: {limit,used}, translate: {...}} }
GET/POST/DELETE /me/api-keys    → OpenAPI 密钥管理
```

### 3.2 Intake（冷启动）

```
GET  /intake/tags?limit=60           → 兴趣标签库（六维，带热度）
GET  /me/interests                   → 当前画像（explicit + learned 只读展示）
PUT  /me/interests                   → 设置兴趣 { tagIds: [] }（3-8 个）
GET  /intake/recommended-sources     → 按兴趣推荐的订阅源
POST /me/onboarding/follow           → 批量关注 { sourceIds: [] }
POST /me/onboarding/complete
```

### 3.3 Discover（内容大厅 + 早报）

```
GET /discover/featured?category=&page=        → 精选（PUBLISHED，按 score×时间衰减）
GET /discover/latest?category=&type=&page=    → 最新（含 INDEXED）
GET /discover/trending?period=today|week|month → 热门（阅读/收藏/分享加权）
GET /discover/search?q=&lang=&category=&from=&to=&semantic=true
     → 混合搜索（Meilisearch BM25 + 向量融合），返回 relevanceScore
GET /discover/briefs/public/today?locale=zh   → 公共早报（免登录，CDN 缓存）
GET /discover/briefs/public/latest
GET /me/briefs/today                          → 我的早报（Pro；403 时提示回退公共早报）
GET /me/briefs/history?page=
GET /me/feeds/for-you?page=&category=&timeFilter=   → 个性化流（Pro，带解释字段）
GET /me/feeds/following?sourceId=&page=             → 订阅流
GET /discover/weekly?page= | GET /discover/weekly/{id}  → 精选周刊
GET /me/reviews/today | GET /me/reviews/{date}      → 我的回顾（Pro）
```

### 3.4 Topic

```
GET /topics?kind=&sort=active|hot&page=    → Topic 列表
GET /topics/{slug}                         → 简介 + 统计 + 核心标签 + 相关人物/公司（tag 关联）
GET /topics/{slug}/contents?page=          → 相关内容（按相关度/时间）
GET /topics/{slug}/timeline                → 发展时间线
GET /topics/{slug}/related                 → 延伸阅读（相似 Topic）
GET /stories/{id}                          → 事件详情（主内容 + 各来源报道 + 综合摘要）
POST /me/topics/{slug}/follow | DELETE …   → 关注 Topic（进入早报候选）
```

### 3.5 Read（阅读 + AI 助手）

```
GET  /contents/{id}                        → ContentMeta + 分析结果（摘要/观点/金句/六维分）
GET  /contents/{id}/markdown               → 正文（含 frontmatter；OpenAPI 侧可直接喂 LLM）
GET  /contents/{id}/translation?lang=zh    → 译文（懒生成：无缓存则排队，202 + 轮询）
GET  /contents/{id}/similar?limit=5        → 相似内容（向量）
POST /contents/{id}/read                   → 回传阅读行为 { readSeconds, progress }
POST /contents/{id}/assistant              → AI 阅读助手（配额守门，SSE 流式）
     body: { action: "summarize|explain|ask|translate|compare|timeline|mindmap",
             question?, selection?, compareWith?: [contentId] }
     → compare/timeline/mindmap 返回结构化 artifact JSON
```

### 3.6 Library

```
GET/POST /me/bookmarks | PUT/DELETE /me/bookmarks/{contentId}   （add 幂等）
GET /me/bookmarks/{contentId}/check
GET/POST /me/highlights | PUT/DELETE /me/highlights/{id}
GET /me/highlights?contentId=              → 按内容取划线
GET /me/notes                              → note 非空的划线
GET /me/history | DELETE /me/history/{contentId} | DELETE /me/history
GET /me/library/search?q=                  → 个人知识库全文搜索（收藏+划线+笔记）
```

### 3.7 Subscription

```
GET  /sources/discover?url=                → URL 一键探测（RSS 自动发现/平台适配）
POST /me/sources                           → 添加私有源 { url, type? }
POST /me/sources/import-opml               → OPML 导入
GET  /sources/catalog?category=            → 公共源目录
POST /me/follows/{sourceId} | DELETE …     → 关注/取关
GET  /me/follows?folder=                   → 我的关注（含文件夹/星标）
PUT  /me/follows/{sourceId}                → 移动文件夹/星标
GET  /me/sources/{id}/health               → 抓取状态/最近错误
```

## 4. OpenAPI（外部开放层）

`/openapi/v1/*` 复用上述 Discover/Topic/Read/Library 端点子集，差异：

- 鉴权：`X-API-KEY`；scopes：`read`（默认）/`write`（收藏/划线需要）
- 治理：独立限流（60 req/min）+ 每日配额（Free 200 / Pro 2000 次）+ 调用审计
- **只暴露公共可见内容与该 Key 用户的私有数据**；不暴露推荐内部决策、审核状态
- 版本策略：URL 版本号；废弃端点保留 ≥ 90 天并在响应头加 `Deprecation`

## 5. MCP Server 设计（margin-mcp）

薄包装 OpenAPI，stdio + Streamable HTTP 两种传输。工具全部对应稳定原语：

| Tool | 映射端点 | 说明 |
|---|---|---|
| `discover_content` | `/discover/featured|latest|trending` | 参数 view/category/period/limit |
| `get_daily_brief` | `/discover/briefs/public/today` 或 `/me/briefs/today` | 自动按 Key 的 Pro 状态回退，`fallbackApplied` 透传 |
| `search_content` | `/discover/search` | 混合搜索 |
| `search_topics` | `/topics` + `/topics/{slug}` | Topic 检索与详情 |
| `read_article` | `/contents/{id}` + `/markdown` + 自动回传 read | 编排级（对齐 `read deep`）|
| `summarize_article` | `/contents/{id}/assistant` action=summarize | 走配额 |
| `ask_article` | `/contents/{id}/assistant` action=ask | 走配额 |
| `bookmark_article` | `POST /me/bookmarks` | 需 write scope |

设计约束：

1. 每个 tool 的 description 写清触发场景与返回结构（Agent Native）；
2. 推荐类返回保留四个解释字段，让 Agent 能回答「为什么是这条」；
3. 错误结构化：`{code, message, retryable}`，配额耗尽返回明确的 `QUOTA_EXCEEDED` 与重置时间；
4. MCP 不引入任何 OpenAPI 没有的能力（先原语后组合原则）。

## 6. 内部 API（Admin）

`/admin/v1/*`，管理员角色 + 审计：内容审核队列（promote/demote/reject/pin）、源管理（增删/暂停/质量标记）、Topic 校准（合并/改名/hidden）、参数配置 CRUD（app_configs）、流水线看板（状态计数/失败重试）、AI 成本看板。
