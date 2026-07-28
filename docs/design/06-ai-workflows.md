# 6. Marginia AI Workflow / Topic 系统 / 推荐系统设计

> 与 BestBlogs 的实现差异：BestBlogs 用 Dify 可视化编排；Marginia 用 **代码内工作流**（NestJS + BullMQ + AI Provider Layer），提示词作为版本化文件存放于 `packages/prompts/`。理由：全 TS 栈、可单测、可 diff review、免维护额外平台。其「分段→综合→反思→改进」「初评-深析两级」「反思必附 updateReason」的设计思想全部继承。

## 1. 内容流水线总览（状态机驱动）

```
PENDING → EXTRACTED → FILTERED → ANALYZED → TAGGED → CLUSTERED → PUBLISHED / INDEXED
                         ↓ (score < 30)                              REJECTED
任何步骤异常 → FAILED（记录 pipeline_error，指数退避重试 ≤3 次，仍败进人工队列）
```

每个箭头 = 一个 BullMQ 任务，幂等键 = `contentId + step`。状态即可见性：只有 `PUBLISHED` 进精选，`INDEXED` 可被搜索与订阅流消费。

### 各媒介的进入路径

| 来源 | 提取方式 | 特殊处理 |
|---|---|---|
| RSS 文章 | Readability → 失败降级 Firecrawl/Crawl4AI | 全文 feed 直接用 |
| Newsletter | 邮件 HTML → Markdown | 剥离页眉页脚/推广块 |
| YouTube | 字幕 API → 无字幕则 ASR | 章节时间戳保留进 transcript_raw |
| Podcast | 音频下载 → ASR（Whisper 类） | 转录后走同一分析流 |
| Twitter/X | Thread 展开合并为单文档 | 短推聚合到 story，不单独深析 |
| Web Capture | 用户提交 URL → Firecrawl | 归入用户私有 inbox 源 |

## 2. Workflow A：AI 初筛（廉价守门）

- **输入只有元信息**：标题、来源名、来源分类、语言、发布时间、摘要截断 ≤200 字 —— 不取全文，用最便宜模型（DeepSeek）
- 中/英文分提示词；CO-STAR 结构
- 输出：`{ ignore, reason, value(0-100), summary, language }`
- `value ≥ FILTER_MIN_SCORE`（app_configs，默认 30，可按来源 quality_hint 调节）放行
- 硬规则前置（不花 token）：黑名单域名、标题党词表、字数 < 300、重复 URL

## 3. Workflow B：深度分析（六维评分核心）

```
正文 Markdown
 ├ ≤6000 字符 → 单次全文分析
 └ >6000 字符 → 按 Markdown 结构分段（段 ≤3000）
      → [并发] 每段分析：核心内容 50-80 字 / 观点 2-3 / 潜在金句 2-3 / 标签 2-4
      → 综合汇总：一句话总结 + TLDR + 详细摘要 + 主要观点 3-5（带解释）+ 金句 3-5（带 why）
 → 领域识别：9 类领域概率分布 JSON → mainCategory
 → 六维标签生成：topic / industry / company / product / person / technology（3-10 个，归一到 tags 字典）
 → 六维评分（见 §3.1）
 → 反思节点：LLM 扮演评审专家，逐项审核以上输出（全面性/准确性/一致性）
 → 改进节点：结合反思输出最终 JSON；任何修改必须带 *UpdateReason（审计）
 → 落库 content_analyses（版本化）+ 回写 contents.overall_score
```

### 3.1 六维评分体系

| 维度 | 权重 | 考察点 |
|---|---|---|
| Topic Score 选题价值 | 20% | 主题重要性、时效性、与目标读者（开发者/产品/创作者/研究者）的相关度 |
| Content Score 内容质量 | 20% | 信息准确性、论据充分性、信息增量（是否一手/独家） |
| Depth Score 深度 | 20% | 分析深度、体系化程度、能否引发进一步思考 |
| Practical Score 实用性 | 15% | 可操作性、方案具体度、代码/数据/案例质量 |
| Innovation Score 创新性 | 15% | 观点原创性、方法新颖度、对趋势的洞察 |
| Expression Score 表达质量 | 10% | 结构、逻辑、可读性、术语准确 |

```
overall = 0.2·topic + 0.2·content + 0.2·depth + 0.15·practical + 0.15·innovation + 0.1·expression
        + adjustment(±5)   // 稀缺性/热点回应加分；营销味/浅显/技术错误减分
```

每维输出 0-100 + 一句话理由（`score_reasons`），阅读器雷达图与「为什么这个分」都能展示——评分也要可解释。

阈值（app_configs）：`FILTER_MIN_SCORE=30`（进分析）｜`INDEX_MIN_SCORE=45`（可搜索）｜`FEATURED_MIN_SCORE=60`（进精选）｜`BRIEF_CANDIDATE_SCORE=75`（早报候选）。

## 4. Workflow C：翻译

- **两级策略**：标题 + 一句话 + TLDR 在分析后立即翻译（成本低、列表页刚需）；全文翻译**懒执行**——首个用户请求时生成并缓存，之后共享
- 翻译时注入领域术语库（glossaries）：AI/游戏/编程/商业/产品设计五套
- 沉浸式阅读：按段落对齐存储（Markdown 块级映射），前端双栏同步滚动
- 三语双向：zh ⇄ en ⇄ ja

## 5. Workflow D：Topic 聚类与事件聚合

### 5.1 两个不同的概念

| | Topic（主题） | Story（事件） |
|---|---|---|
| 生命周期 | 长期（AI Agent、Godot、游戏出海） | 短期（某场发布会、某次收购） |
| 成因 | 标签共现 + 编辑校准 | 向量相似 + 时间窗聚类 |
| 价值 | 领域跟踪、发展脉络、SEO | 去重（一事多报合并） |

### 5.2 Story 聚类（增量式）

```
新内容 CLUSTERED 步骤：
1. 取 embedding，在「近 72h 活跃 story 簇心」中找最近邻
2. cosine ≥ 0.82 且发布时间窗重叠 → 归入该 story，更新簇心与 last_seen
3. 否则暂为独立条目；夜间 Job 对近 72h 未归簇内容跑一次 HDBSCAN 补聚
4. story 成员 ≥2 时触发：AI 生成事件标题 + 跨来源综合摘要；评分最高者设 is_primary
5. 内容大厅/早报默认展示 primary + 「N 个来源报道」折叠 → 避免重复阅读
```

### 5.3 Topic 生成与维护

```
候选发现（周 Job）：
  tag 共现图 + 近 30 天内容量 ≥ N 的 tag 组合 → 候选 Topic
生成（每候选一次）：
  AI 起名 + 写简介 + 绑定 hero tags → status='auto'
维护（日 Job）：
  新内容按 tag/向量双路归入 topic_contents
  时间线：当 topic 新增高分内容或 story 时，AI 判断是否构成里程碑 → topic_timeline
编辑校准（admin）：
  合并同义 Topic / 改名 / 精修简介 / hidden 低质 Topic → status='curated'
```

Topic 页组装：简介 + 时间线 + 高分内容 + 最新 story + 相关人物/公司（tag kind 过滤）+ 延伸阅读（Topic 向量相似）。

## 6. Workflow E：早报 / 回顾 / 周刊生成

### 6.1 公共早报（每日 06:00 Job）

```
候选：近 24h PUBLISHED 且 score ≥ BRIEF_CANDIDATE_SCORE
去重：同 story 只取 primary
多样性约束：单来源 ≤2 条；类别覆盖 ≥3 类；zh/en 均衡
选目 8-12 条 → AI 生成导语（当日主线）+ 关键词
产物：Web 页 + Markdown + RSS 输出；（Phase 2+）TTS 音频 + 分享海报
```

### 6.2 个人早报（Pro，每日 06:30 分批 Job）

```
候选池 = 关注源近 24h 内容（不限精选线，但 ≥ INDEX_MIN_SCORE）
        ∪ 关注 Topic 新增高分内容
        ∪ 公共精选池 top（补位）
排序 = 0.35·质量分 + 0.35·兴趣匹配(user_embedding × content_embedding)
     + 0.2·来源偏好(该源历史行为) + 0.1·新鲜度
硬过滤：已读、not_interested（内容/来源/标签三级）
每条写入 brief_items.reason（selectionReason）与 candidate_source
不足 8 条 → 公共精选补位并标记 fallbackApplied
触达：Web + 邮件（delivery log + 重试 + 双 Provider 兜底）
首份早报：开通/试用 Pro 后立即触发 bootstrap Job（激活时刻，不等次日）
```

### 6.3 我的回顾（Pro，每日 21:00）

当日 read_history + bookmarks + highlights → 统计卡（篇数/时长/主题分布）+ AI 三句话总结「今天你关注了什么」+ 稍后读提醒。

### 6.4 精选周刊（每周五）

一周 PUBLISHED 内容二次提纯（不是每日合集）：按 Topic 组织章节，AI 初稿 + 编辑校准后发布。

## 7. Workflow F：AI 阅读助手（7 动作）

| 动作 | 上下文 | 输出 |
|---|---|---|
| Summarize | 全文（或选段） | 结构化摘要 |
| Explain | 选中文本 + 上下文窗口 | 术语/概念解释（适配用户语言） |
| Ask | 全文 + 会话历史 | 带原文引用的回答（引用段落锚点，防幻觉） |
| Translate | 选段 | 即时翻译（不占全文翻译配额，占助手池） |
| Compare | 本文 + 用户指定的 1-3 篇（Pro） | 观点对照表：共识/分歧/证据 |
| Timeline | 全文（或 Topic 上下文） | 结构化时间线 JSON → 前端渲染 |
| Mind Map | 全文 | 层级结构 JSON → 前端渲染（可导出） |

约束：全部 SSE 流式；回答必须可溯源（引用原文段落）；会话存 `ai_conversations`；7 动作共享 `ai_assistant` 配额池。

## 8. 推荐系统设计

### 8.1 原则

1. 用户先选择（关注源/Topic/兴趣标签），AI 在范围内排序 —— 不做全库黑盒投喂
2. 每条推荐带四字段解释契约（candidateSource/selectionReason/personalized/fallbackApplied）
3. 不开放手动调权；负反馈（不感兴趣）必须立即生效
4. 推荐永不绕过质量线与可见性边界

### 8.2 画像构建（可解释兴趣画像）

```
显式层：onboarding 选的 3-8 个兴趣标签（user_interests, source='explicit'）
行为层：behavior_events 加权 → 标签权重学习（source='learned'）
        view=+0.5  read完成=+1  bookmark=+3  highlight=+4  share=+3
        not_interested=−5  unfollow 源=源偏好清零
        时间衰减：半衰期 30 天
向量层：近 90 天行为加权平均 content_embedding → user_embedding（夜间更新）
展示层：设置页可查看「系统理解的我」：兴趣方向 + 权重条 + 来源偏好，可删除 learned 项
```

### 8.3 多路召回 + 统一重排（For You / 今日推荐）

```
召回（并行，各带 candidateSource 标记）:
  R1 关注源新内容            (following)
  R2 关注 Topic 新内容        (topic)
  R3 兴趣标签匹配精选         (interest_tag)
  R4 向量相似（user_embedding kNN）(semantic)
  R5 全站热门（探索补位，≤20%）(trending)
过滤: 已读 / not_interested / 可见性 / score ≥ INDEX_MIN_SCORE / 同 story 去重
重排: 0.3·质量 + 0.3·兴趣匹配 + 0.15·来源偏好 + 0.15·新鲜度 + 0.1·多样性惩罚(MMR)
解释: 取贡献最大的召回路生成 selectionReason
输出模块: 今日推荐 / 深度阅读(长文+高深度分) / 趋势内容 / 长文推荐
```

### 8.4 降级链

个性化服务超时/画像不足（新用户）→ 兴趣标签匹配 → 公共精选，逐级回退且 `fallbackApplied: true`。冷启动用户直接消费公共精选 + onboarding 兴趣标签过滤，不装作个性化。

## 9. 提示词工程规范

- 所有提示词存 `packages/prompts/`，一提示词一文件，frontmatter 记 `version / model / temperature / schema`
- 输出一律 JSON Schema 约束（Provider 层强制 structured output），解析失败重试 1 次后进 FAILED
- 中英内容分提示词变体；修改提示词 = 改代码，走 PR review
- 金标准测试集：每类 workflow 维护 10-20 篇标注样本，提示词变更跑回归对比（评分漂移 >10 分需说明）
