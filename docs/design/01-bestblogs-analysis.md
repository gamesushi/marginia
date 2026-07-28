# 1. BestBlogs 架构分析报告

> 分析对象：`book/margin/BestBlogs/`（`ginobefun/bestblogs-monorepo` 的对外内容镜像）
> 覆盖：docs/（13 份核心文档）、openapi/（v2 五模块）、cli/、skills/（25 原语）、flows/（Dify Workflow）、archive/、opml/
> 分析日期：2026-07-12

## 1. 产品定位分析

### 1.1 一句话定位

**BestBlogs 是 AI 驱动的私人阅读助手**，帮助用户建立「稳定、可信、个性化的高质量信息输入」。

它明确拒绝三种定位：内容聚合器、追热点的算法推荐流、泛化 AI 工具箱。其核心产品是**策展**——质量判断、优先级排序、噪音过滤、跨语言理解和个性化匹配。

### 1.2 核心产品哲学（值得 Marginia 全盘继承）

| 信念 | 展开 |
|---|---|
| 策展本身就是产品 | 内容到处都有，判断力稀缺；AI 提供规模，人定义品味 |
| AI 放大判断力，不替代判断力 | 明确拒绝「AI 替我读完所以我不用读了」类功能 |
| 用户先选择来源，AI 再帮助筛选 | 个性化建立在用户主动关注之上，不做黑盒投喂 |
| 个性化必须可解释 | 每条推荐说明来源、匹配原因、个性化依据 |
| 不以时间消耗为目标 | 北极星是「每天打开我的早报的 Pro 用户数」，不是停留时长 |
| 读得更少，判断更稳，理解更快 | 节省的是筛选时间，保留的是思考时间 |

### 1.3 产品结构：双端 + 横切 + 开放

```
公共策展层（信任入口，展示判断力）        我的空间（Pro 价值兑现）
├─ 每日早报（Daily Briefing）            ├─ 我的早报（My Brief，北极星承载）
├─ 精选周刊（Featured Weekly）           ├─ 我的关注（Following）
├─ 主题解读（Topic Page）                ├─ 我的阅读（My Reading：收藏/划线/历史/笔记）
└─ 内容广场（Explore，登录后）           └─ 我的回顾（Daily Review，日终闭环）

横切能力：AI 伴读 · 沉浸式翻译 · 可解释推荐 · 行为驱动学习
开放调用层：RSS · OpenAPI v2 · CLI · Agent Skills（长期：MCP）
```

关键洞察：**两端共用同一个「公共质量池」**。公共层负责获客与信任，我的空间负责留存与变现，内容基础设施只建一套。早报（Brief）是「一前一后节奏」的前端，回顾（Review）是后端，形成每日闭环。

3.0 方向「主题早报」：用户用自然语言定制多份早报（"每天帮我跟踪 AI 编程工具进展"），系统转成来源、关键词、实体、排除条件与排序偏好。这是 Marginia「Topic + 个性化早报」可以直接对标的形态。

## 2. 系统架构分析

### 2.1 五层架构

| 层 | 职责 | 核心问题 |
|---|---|---|
| 内容与质量层 | 采集、清洗、过滤、AI 分析、翻译、审核、状态机、公共质量池 | 什么内容值得进入体系？可在哪些场景消费？ |
| 个人阅读层 | 早报/关注/阅读/回顾、兴趣画像、行为学习、推荐解释 | 对这个用户，今天什么真正值得读？ |
| AI 协助层 | 摘要、翻译、解释、提问、章节跳转、跨文章关联 | 如何降低理解成本，且不替代判断？ |
| 开放调用层 | RSS/OpenAPI/CLI/Agent 接口、API Key、限流、配额 | 哪些能力足够稳定可以外放？ |
| 运行支撑层 | 存储、搜索、缓存、锁、调度、Feature Flag、观测、降级 | 用最简单的结构支撑前四层 |

### 2.2 技术基线与取舍（单人团队约束下的克制）

- **Java 21 + Spring Boot 3 + MongoDB（业务真相）+ Elasticsearch（读模型/向量召回）+ Redis（缓存/分布式锁/限流）**
- **刻意不引入消息队列**：异步任务用 Job + DB 状态机 + 分布式锁 + 幂等支撑，并明文写下「重新评估的触发条件」
- **worker 不独立部署**：作为库被 admin-api 承载，同样写明拆分触发条件
- Next.js App Router 前端；Mobile（React Native + Expo）暂缓，「以信号驱动而非日历驱动」

> 对 Marginia 的启示：架构文档最有价值的部分不是画了几层，而是**每个「暂不做」都附带触发条件**。Marginia 同样应从单体 + 状态机起步，把 MQ、独立 worker、微服务全部列为「条件触发」项。

### 2.3 运行单元与信任边界

monorepo：`app`（用户 Web）/ `admin`（管理端）/ `api`（用户 API）/ `admin-api`（管理 API + Job 宿主）/ `worker`（任务库）/ `common`（共享领域模型）。

API 按调用方划分 8 类信任边界（Web/Mobile/Admin/OpenAPI/RSS/第三方回调/邮件公开端点/内部回调），**新增 API 必须先归类再定鉴权、限流、配额策略**——这是很好的安全实践。

### 2.4 核心领域边界（红线）

1. **公共/私有内容边界**：私有来源内容不得进入公共早报、广场、搜索、公共 API；可见性字段可冗余，业务语义必须单一来源。
2. **公共质量池边界**：内容状态机（`FlowStatusEnum`）既是任务推进机制，也是公共可见性边界；未完成处理不得进入公共消费入口。
3. **Free/Pro 边界**：服务层集中守门（`ProFeatureHelper`）；前端不作权限真相；配额用「用户可感知的动作次数」表达（今天还剩几次），不暴露 token。
4. **AI 能力边界**：AI 可以过滤/摘要/翻译/评分辅助，不可以替用户判断、绕过可见性、绕过 Pro 权限、生成无法溯源的公共事实断言。

## 3. 内容处理流水线分析

### 3.1 主链路

```
外部来源 → 抓取/导入 → 预处理 → 初评过滤 → 深度分析 → 翻译 → 审核/人工校准 → 公共质量池/私人来源池
```

由 DB 状态机驱动，每一步可重试、可降级、可观测；低质量内容尽早过滤以节省后续 AI 成本。

### 3.2 初评流程（ArticleFilterFlow，Dify）

- 输入：**只有元信息 + 截断摘要（≤200 字符）**——不取全文，成本极低
- 中英文文章走不同模型与提示词（CO-STAR 框架）
- 输出：`{ ignore, reason, value(0-100), summary, language }`
- `value ≥ FILTER_MIN_SCORE_ARTICLE`（默认 30）才放行进入分析阶段
- 初评分与终评分同尺度（0-100），便于全链路对齐

### 3.3 深度分析流程（ArticleAnalysisFlow，Dify）——七步流水线

```
获取元数据+全文 → 长度判断（>6000 字符则按 Markdown 结构分段，段≤3000）
→ ①分段分析（每段：核心内容/观点/潜在金句/标签）     [iteration 节点]
→ ②综合汇总（一句话总结/摘要/主要观点 3-5/金句 3-5/标签 3-10）
→ ③领域识别 + 标签生成（领域概率分布 JSON + mainDomain + tags）
→ ④评分（多维评分 + 理由）
→ ⑤检查反思（LLM 扮演评审专家，逐项审核前四步输出）
→ ⑥优化改进（结合反思反馈输出最终 JSON，含 *UpdateReason 字段）
→ 回写应用（按评分决定是否继续后续处理：翻译、入池）
```

**关键设计**：
- **反思-改进（Reflection）两步**显著提升输出质量，且每次修改必须给出 `updateReason`，可审计；
- 标签维度：主题 / 技术领域 / 应用产品 / 公司平台名人 / 趋势，即后来的「六维兴趣标签体系」（v2.4.2 起废弃二级分类，单层 8 领域 + 六维标签承担细粒度分类）；
- 输出为严格 JSON，直接入库。

### 3.4 评分体系（实际权重）

| 维度 | 分值 | 考察点 |
|---|---|---|
| 内容深度 | 0-30 | 分析深度、原创性、启发性 |
| 相关性 | 0-30 | 与核心领域和目标读者的关联（AI 最高权重，分级明确） |
| 写作质量 | 0-20 | 结构、准确性、专业性、可读性 |
| 实用性与创新性 | 0-20 | 可操作性、创新度、行业影响 |
| 综合调整 | ±10 | 加分：稀缺性/热点回应/高质量实例/引用；减分：营销/浅显/泛泛/技术错误 |

总分 0-100。**相关性占 30 分**是策展型产品的关键：不追求「客观好文」，追求「对目标读者有价值」。

### 3.5 早报与周刊生成机制

- **公共早报**（`GlobalBriefJob`）：每日从公共质量池选目 → 编辑导语（editorIntro）+ 关键词 + 图文 Markdown + **播客音频（TTS）** + 分享海报，多形态分发（Web/Email/RSS/播客/社交）
- **个人早报**（`UserBriefJob`）：Pro 用户逐人生成，基于关注源 + 兴趣画像 + 行为；多节点任务协调 + 分布式锁 + 幂等；`ProBriefBootstrapJob` 负责开通 Pro 后的首份早报（激活时刻）
- **邮件触达**：per-recipient 投递日志（`bb_message_delivery_log`）+ 失败重试 + webhook 回写 + 多 Provider 兜底（Sendflare 默认 + Resend 备用）
- **精选周刊**：不是每日早报合集，而是一周内容的**二次提纯**，独立编排
- 连续阅读天数（streak）内建在 brief 接口中，做轻度习惯养成

## 4. 六维兴趣标签与 Topic 系统

- 内容分类 = 单层 8 个 Domain（粗粒度）+ 六维兴趣标签（细粒度：主题/技术/应用产品/公司/人物/趋势方向）
- 兴趣标签同时服务三件事：内容组织、搜索召回、用户画像匹配（`selectionReason: "匹配兴趣: AI Coding"`）
- **主题解读（Topic Page）**：围绕事件/领域/人物/组织/产品对比，把碎片内容组织成「可理解、可追踪、可延展」的结构化页面——即 Marginia 的 Topic 系统原型
- 搜索：ES 混合检索（BM25 + kNN 向量融合），返回 `relevanceScore`；向量召回可通过开关降级到基础检索

## 5. 个性化推荐分析

- **兴趣画像来源**：显式声明（onboarding 选 3-8 个兴趣标签）+ 关注源 + 行为（阅读/收藏/划线/不感兴趣/取消关注）
- **不开放手动调权**——偏好只通过自然行为塑造
- **回退链**：`my_brief → public_brief_fallback`，Pro 不可用/内容不足时降级到公共精选，且 `fallbackApplied: true` 明示
- **可解释契约（Agent Native 的核心）**：所有候选内容统一携带四字段：

| 字段 | 含义 |
|---|---|
| `candidateSource` | 召回来源：`my_brief` / `public_brief` / `for_you` / `following` / `public_brief_fallback` |
| `selectionReason` | ≤50 字自然语言理由 |
| `personalized` | 是否个性化 |
| `fallbackApplied` | 是否降级回退 |

这个契约同时服务 UI 透明度、用户信任和 Agent 消费，是 BestBlogs 最值得抄的单点设计。

## 6. OpenAPI / CLI / Skills 三层开放体系

```
OpenAPI v2（稳定原语，X-API-KEY） ← CLI（@bestblogs/cli，全命令 --json） ← Agent Skills（SKILL.md，shell out 到 CLI）
```

### 6.1 OpenAPI v2 设计要点

- 5 模块按**用户旅程**组织：Auth → Intake（画像）→ Discover（发现）→ Read（阅读）→ Capture（留存），而非按资源表组织
- 统一响应包络：`{ success, code, message, requestId, data }`；统一分页 `{ currentPage, pageSize, totalCount, pageCount, dataList }`
- 鉴权三级：API Key / API Key + Pro；独立限流（`OpenApiRateLimitFilter`）+ 每日配额（`OpenApiDailyQuotaFilter`）
- 公开简报走 CDN 缓存（约 1h 延迟），明确写进文档

### 6.2 CLI 架构（TypeScript）

```
src/
├ api/          client + endpoints + zod types（契约单一来源）
├ commands/     auth/intake/discover/read/capture/explain/brief/topics/trending
├ orchestration/ 编排级命令（discoverToday 的多源回退链）
├ render/       pretty 输出与错误渲染（--json 时原样透传）
├ utils/        normalize
└ config.ts     ~/.bestblogs/config.json + 环境变量覆盖
```

- 错误契约：结构化 `{code, httpStatus, message, retryable}` + 分类退出码（1 通用/2 认证/3 权限/4 not-found/5 限流/6 5xx）
- `read deep` 是编排命令：拉 meta + markdown + **自动回传已读行为**——Agent 阅读也产生行为信号

### 6.3 Agent Skills 架构

- 每个 skill 一份 SKILL.md：frontmatter（name + 富触发词 description）→ 何时使用 → 原语清单（与 CLI 一一对应）→ 前置检查 → 带 `--json` 的动作示例 → 错误处理 → 组合建议
- 25 个稳定原语，5 个 skill（profile/discover/read/capture/explain）
- **不依赖 MCP**：任何能 shell out 的 agent 都可用；MCP 列为长期能力
- 版本策略：`skills-vX.Y.Z`，与 CLI major 对齐但可独立发布

## 7. 用户权限与订阅体系

- **Free 是独立可用的产品**（不是试用版）；Pro 是「完整私人阅读助手工作流」（不是加量包）
- 三档能力切分：Pro Only（我的早报/邮件触达/自定义视图/我的回顾）｜Free 限额 + Pro 10×（关注源数、AI 伴读 3→30 次/天、翻译 3→30 次/天）｜Free 全开（公共策展层、基础关注、基础沉淀）
- 配额四原则：用户可感知（次数不是 token）、按日重置、同类能力共享配额池、运营动态配置
- 升级触点全部基于「真实触达能力天花板」，明确禁止弹窗轰炸、标题党、强制升级
- 试用：新用户 7 天 / 老用户 14 天，因此不做「早报预览版」以保持付费边界清晰

## 8. RSS 数据模型（OPML 资产）

- 订阅源按媒介分文件维护：Articles / Podcasts / Videos / Twitters / ALL，共 300+ 源
- OPML 内按领域分组（AI/编程/产品/商业…），每源带 `xmlUrl + htmlUrl + title`
- 微信公众号通过 wechat2rss 转 RSS 接入——非标准源统一「先转 RSS 再入管线」，采集层只面对一种协议

## 9. 开发工作流分析（12-WORKFLOW）

- **两条路径**：大需求 `/feat`（规划→立项→开发→评审→归档五阶段）、小改动 `/fix`（三阶段）；发现改动超预期立即升级
- **以日为单位发布**：每日一条 `vX.Y.Z` 发布分支，日终 `/release` 统一评审 + 双语 changelog + PR 合 main
- **多角度评审**：6 角色（PM/架构/代码/QA/运维/设计）+ 2 个阻塞式一致性守护（代码↔文档、ConfigKey 三处对齐）+ `/verify` 硬门禁
- 文档体系 1-13 编号，各司其职，冲突处理规则明确（术语以 TERMINOLOGY 为准、产品以 PRODUCT 为准…）

## 10. Marginia 应当继承与差异化的清单

### 直接继承的设计思想

1. 五层架构 + 双端入口 + 统一质量池
2. 内容状态机 = 处理进度 + 可见性边界（一物两用）
3. 初评（廉价元信息过滤）→ 深析（分段-综合-反思-改进）两级 AI 流水线
4. 0-100 同尺度评分贯穿全链路；相关性权重占大头
5. 可解释推荐四字段契约
6. OpenAPI 按用户旅程分模块；统一响应包络；CLI `--json` + Skills shell-out 三层开放
7. Free/Pro 服务端集中守门 + 动作次数配额
8. 「暂不做 X」全部附触发条件的架构决策记录方式
9. 公共/私有可见性红线

### Marginia 的差异化定位

| 维度 | BestBlogs | Marginia |
|---|---|---|
| 定位重心 | 私人阅读助手（读得更少更准） | 知识发现 + **研究平台**（信息→结构化知识） |
| 内容大厅 | 登录后开放（#908 后收敛） | **免登录开放**，作为核心获客入口 |
| Topic | 编辑式主题解读为主 | **自动聚类 Topic + 事件聚合去重**为一等公民 |
| 知识沉淀 | 收藏/划线/历史 | Library 全文可搜 + 批注引擎（复用现有 margin 段落批注资产）+ 思维导图/时间线 |
| AI 助手 | 伴读（摘要/提问/解释） | 增加 Compare（观点比较）/ Timeline / Mind Map |
| 领域 | AI/编程/产品/商业为主 | 增加游戏、动漫、影视、设计等泛兴趣领域 |
| 技术栈 | Java + MongoDB + ES | TypeScript 全栈：NestJS + PostgreSQL(+pgvector) + Redis + Meilisearch + MinIO |
| 开放层 | OpenAPI + CLI + Skills，MCP 为长期 | **MCP Server 提前到 Phase 4 一等交付** |
