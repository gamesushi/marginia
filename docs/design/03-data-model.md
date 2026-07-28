# 3. Marginia 数据库设计（PostgreSQL 16 + pgvector）

> 原则（继承 BestBlogs）：PostgreSQL 是业务真相；Meilisearch 是可重建的读模型；Redis 只放缓存/锁/限流/队列，不放长期状态。
> 内容状态机字段 `pipeline_status` 一物两用：既是流水线进度，也是公共可见性边界。

## 1. ER 总览

```mermaid
erDiagram
    users ||--o{ source_follows : follows
    users ||--o{ bookmarks : saves
    users ||--o{ highlights : marks
    users ||--o{ read_history : reads
    users ||--o{ user_interests : declares
    users ||--o{ behavior_events : emits
    users ||--o{ briefs : receives
    users ||--o{ daily_reviews : receives
    users ||--o{ api_keys : owns
    users ||--|| plans : subscribes

    sources ||--o{ raw_items : produces
    sources ||--o{ source_follows : followed_by
    raw_items ||--|| contents : becomes

    contents ||--|| content_analyses : analyzed_as
    contents ||--o{ content_texts : has
    contents ||--o{ content_translations : translated_as
    contents ||--o{ content_tags : tagged_with
    tags ||--o{ content_tags : applied
    tags ||--o{ user_interests : matched

    contents ||--o{ topic_contents : grouped_into
    topics ||--o{ topic_contents : contains
    topics ||--o{ topic_timeline : has
    contents ||--o{ story_members : merged_into
    stories ||--o{ story_members : contains

    contents ||--o{ brief_items : selected_into
    briefs ||--o{ brief_items : contains

    contents ||--o{ bookmarks : bookmarked
    contents ||--o{ highlights : highlighted
    contents ||--o{ read_history : read
    contents ||--o{ ai_conversations : discussed
```

## 2. 用户与权限域

```sql
-- 用户（如用 Supabase Auth / better-auth，此表与 auth 表 1:1）
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  username      TEXT UNIQUE NOT NULL,
  display_name  TEXT,
  avatar_url    TEXT,
  ui_language   TEXT NOT NULL DEFAULT 'zh',          -- zh | en | ja
  role          TEXT NOT NULL DEFAULT 'user',        -- user | editor | admin
  onboarded_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 订阅计划（付费关系用「订阅」，来源关系用「关注」——术语纪律）
CREATE TABLE plans (
  user_id       UUID PRIMARY KEY REFERENCES users(id),
  tier          TEXT NOT NULL DEFAULT 'free',        -- free | pro
  status        TEXT NOT NULL DEFAULT 'active',      -- active | trial | past_due | canceled
  trial_ends_at TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  provider      TEXT,                                -- stripe | lemonsqueezy
  provider_ref  TEXT,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 配额使用（按日重置，动作次数计量；同类能力共享配额池）
CREATE TABLE quota_usage (
  user_id     UUID REFERENCES users(id),
  quota_key   TEXT NOT NULL,                         -- ai_assistant | translate | openapi_call
  used_on     DATE NOT NULL,
  used_count  INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, quota_key, used_on)
);

-- OpenAPI / MCP 密钥
CREATE TABLE api_keys (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  key_hash    TEXT NOT NULL,                         -- 只存哈希，前缀 mgk_
  key_prefix  TEXT NOT NULL,                         -- 展示用前 8 位
  name        TEXT NOT NULL DEFAULT 'default',
  scopes      TEXT[] NOT NULL DEFAULT '{read}',      -- read | write
  last_used_at TIMESTAMPTZ,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## 3. 来源与采集域

```sql
CREATE TABLE sources (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type          TEXT NOT NULL,        -- rss | newsletter | youtube | podcast | twitter | web
  visibility    TEXT NOT NULL DEFAULT 'public',  -- public | community | private ← 可见性红线起点
  owner_id      UUID REFERENCES users(id),       -- private/community 源的创建者
  title         TEXT NOT NULL,
  description   TEXT,
  site_url      TEXT,
  feed_url      TEXT,                 -- rss/podcast 的 xmlUrl；youtube channel feed；twitter list 标识
  icon_url      TEXT,
  language      TEXT,                 -- zh | en | ja | mixed
  category      TEXT,                 -- ai | programming | game | product | startup | business | anime | film | design
  quality_hint  SMALLINT DEFAULT 0,   -- 运营标记的来源质量基线，影响初筛阈值
  fetch_interval_minutes INT NOT NULL DEFAULT 60,
  last_fetched_at TIMESTAMPTZ,
  last_error    TEXT,
  error_streak  INT NOT NULL DEFAULT 0,           -- 连续失败次数，指数退避
  status        TEXT NOT NULL DEFAULT 'active',   -- active | paused | dead
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_sources_feed ON sources(feed_url) WHERE feed_url IS NOT NULL;

-- 用户关注（含个人组织：文件夹 + 自定义标签）
CREATE TABLE source_follows (
  user_id    UUID REFERENCES users(id),
  source_id  UUID REFERENCES sources(id),
  folder     TEXT,
  starred    BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, source_id)
);

-- 原始抓取条目（幂等去重锚点）
CREATE TABLE raw_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id    UUID NOT NULL REFERENCES sources(id),
  external_id  TEXT NOT NULL,          -- guid / video_id / tweet_id / url hash
  url          TEXT,
  title        TEXT,
  author       TEXT,
  published_at TIMESTAMPTZ,
  raw_payload  JSONB,                  -- 原始 entry，排障用
  fetched_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_id, external_id)
);
```

## 4. 内容域（核心）

```sql
CREATE TABLE contents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  short_id      TEXT UNIQUE NOT NULL,               -- 对外短 ID（URL 用），如 c_8f3ka2
  raw_item_id   UUID UNIQUE REFERENCES raw_items(id),
  source_id     UUID NOT NULL REFERENCES sources(id),
  visibility    TEXT NOT NULL DEFAULT 'public',     -- 冗余自 source，含义以 source 为准（红线）
  type          TEXT NOT NULL,                      -- article | video | podcast | tweet | web
  url           TEXT NOT NULL,
  title         TEXT NOT NULL,
  display_title TEXT,                               -- AI 优化标题（可空 = 用原题）
  author        TEXT,
  cover_url     TEXT,
  language      TEXT,                               -- zh | en | ja
  category      TEXT,                               -- 单层领域（9 类），AI 判定
  word_count    INT,
  duration_seconds INT,                             -- 音视频
  read_minutes  INT,
  published_at  TIMESTAMPTZ,

  -- 状态机：一物两用（流水线进度 + 可见性边界）
  pipeline_status TEXT NOT NULL DEFAULT 'PENDING',
  -- PENDING → EXTRACTED → FILTERED → ANALYZED → TAGGED → CLUSTERED
  --   → PUBLISHED（入精选池，公共可见）
  --   → INDEXED（可搜索、进订阅流，不进精选）
  --   → REJECTED（初筛淘汰）| FAILED（异常，可重试）
  pipeline_error  TEXT,
  filter_score    SMALLINT,                         -- 初筛 0-100
  overall_score   SMALLINT,                         -- 终评 0-100（冗余自 analyses，排序热路径）

  -- 热度计数（Redis 累积定期回写）
  view_count     INT NOT NULL DEFAULT 0,
  bookmark_count INT NOT NULL DEFAULT 0,
  share_count    INT NOT NULL DEFAULT 0,

  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_contents_pool ON contents (pipeline_status, published_at DESC);
CREATE INDEX idx_contents_score ON contents (pipeline_status, overall_score DESC);
CREATE INDEX idx_contents_category ON contents (category, pipeline_status, published_at DESC);

-- 正文/转录分表（大字段隔离，contents 保持窄表）
CREATE TABLE content_texts (
  content_id  UUID PRIMARY KEY REFERENCES contents(id),
  markdown    TEXT NOT NULL,           -- 统一正文格式；播客/视频为整理后的 transcript
  transcript_raw JSONB,                -- 带时间戳的原始转录（音视频）
  extracted_by TEXT                    -- readability | firecrawl | crawl4ai | asr
);

-- AI 分析结果（版本化：模型升级可重分析，保留历史）
CREATE TABLE content_analyses (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_id      UUID NOT NULL REFERENCES contents(id),
  version         INT NOT NULL DEFAULT 1,
  is_current      BOOLEAN NOT NULL DEFAULT true,

  one_sentence    TEXT,                -- 一句话总结（≤50 字）
  tldr            TEXT,                -- 3-5 条要点
  summary         TEXT,                -- 详细摘要
  key_points      JSONB,               -- [{point, explanation}] 3-10 条
  quotes          JSONB,               -- [{quote, why}] 金句 3-5 条

  -- 六维评分（各 0-100，加权得 overall）
  score_topic      SMALLINT,           -- 选题价值
  score_content    SMALLINT,           -- 内容质量
  score_depth      SMALLINT,           -- 深度
  score_practical  SMALLINT,           -- 实用性
  score_innovation SMALLINT,           -- 创新性
  score_expression SMALLINT,           -- 表达质量
  score_overall    SMALLINT,           -- 0-100 综合
  score_reasons    JSONB,              -- 各维评分理由（可解释）

  reflection      JSONB,               -- 反思节点输出（审计用）
  update_reasons  JSONB,               -- 改进节点的 *UpdateReason
  model           TEXT,                -- 生成模型标识
  prompt_version  TEXT,                -- 提示词版本（提示词即代码，需版本化）
  token_cost      INT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (content_id, version)
);

-- 翻译（标题/摘要先行，全文懒翻译）
CREATE TABLE content_translations (
  content_id   UUID REFERENCES contents(id),
  lang         TEXT NOT NULL,          -- zh | en | ja
  title        TEXT,
  one_sentence TEXT,
  summary      TEXT,
  markdown     TEXT,                   -- 全文译文，NULL = 尚未翻译（按需触发）
  glossary_id  UUID,                   -- 使用的术语库
  model        TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (content_id, lang)
);

-- 专业术语库（AI/游戏/编程/商业/产品设计）
CREATE TABLE glossaries (
  id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  domain   TEXT NOT NULL,
  entries  JSONB NOT NULL              -- [{term, zh, en, ja, note}]
);

-- 向量（pgvector；Topic 聚类/相似推荐/语义搜索共用）
CREATE TABLE content_embeddings (
  content_id UUID PRIMARY KEY REFERENCES contents(id),
  embedding  vector(1536) NOT NULL,
  model      TEXT NOT NULL
);
CREATE INDEX idx_embeddings_hnsw ON content_embeddings USING hnsw (embedding vector_cosine_ops);
```

## 5. 标签与 Topic 域

```sql
-- 六维实体标签（全局去重字典）
CREATE TABLE tags (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       TEXT NOT NULL,            -- topic | industry | company | product | person | technology
  slug       TEXT NOT NULL,
  name_zh    TEXT NOT NULL,
  name_en    TEXT,
  aliases    TEXT[] DEFAULT '{}',      -- 归一化用（"Claude Code"/"claude-code"）
  UNIQUE (kind, slug)
);

CREATE TABLE content_tags (
  content_id UUID REFERENCES contents(id),
  tag_id     UUID REFERENCES tags(id),
  confidence REAL DEFAULT 1.0,
  PRIMARY KEY (content_id, tag_id)
);
CREATE INDEX idx_content_tags_tag ON content_tags (tag_id);

-- Topic（自动聚类 + 编辑校准的主题页）
CREATE TABLE topics (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT UNIQUE NOT NULL,    -- ai-agent | openai | nintendo-switch-2
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'theme',  -- theme | event | company | person | product
  intro       TEXT,                    -- AI 生成 + 编辑校准的简介
  hero_tag_ids UUID[] DEFAULT '{}',    -- 关联的核心标签
  content_count INT NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'auto',   -- auto | curated | hidden
  last_active_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE topic_contents (
  topic_id   UUID REFERENCES topics(id),
  content_id UUID REFERENCES contents(id),
  relevance  REAL DEFAULT 1.0,
  PRIMARY KEY (topic_id, content_id)
);

-- Topic 时间线（AI 生成的发展脉络节点）
CREATE TABLE topic_timeline (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id   UUID NOT NULL REFERENCES topics(id),
  happened_on DATE NOT NULL,
  headline   TEXT NOT NULL,
  summary    TEXT,
  content_ids UUID[] DEFAULT '{}'
);

-- 事件聚合（同一事件多来源报道去重，story ≠ topic：story 是短生命周期事件簇）
CREATE TABLE stories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title       TEXT NOT NULL,           -- AI 生成的事件标题
  summary     TEXT,                    -- 跨来源综合摘要
  centroid    vector(1536),            -- 簇心，增量归簇用
  topic_id    UUID REFERENCES topics(id),
  first_seen  TIMESTAMPTZ NOT NULL,
  last_seen   TIMESTAMPTZ NOT NULL,
  member_count INT NOT NULL DEFAULT 1
);

CREATE TABLE story_members (
  story_id   UUID REFERENCES stories(id),
  content_id UUID REFERENCES contents(id),
  is_primary BOOLEAN NOT NULL DEFAULT false,   -- 簇内评分最高者为主内容
  similarity REAL,
  PRIMARY KEY (story_id, content_id)
);
```

## 6. 个人阅读域（Library）

```sql
CREATE TABLE bookmarks (
  user_id    UUID REFERENCES users(id),
  content_id UUID REFERENCES contents(id),
  note       TEXT,
  tags       TEXT[] DEFAULT '{}',      -- 用户私有标签
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, content_id)
);

-- 划线（文本锚点定位；可复用现有 margin 批注平台的偏移模型）
CREATE TABLE highlights (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  content_id  UUID NOT NULL REFERENCES contents(id),
  quote       TEXT NOT NULL,           -- 选中原文
  prefix      TEXT,                    -- 前 32 字符（重定位锚点）
  suffix      TEXT,
  note        TEXT,                    -- 我的想法
  color       TEXT DEFAULT 'yellow',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_highlights_user ON highlights (user_id, created_at DESC);

CREATE TABLE read_history (
  user_id      UUID REFERENCES users(id),
  content_id   UUID REFERENCES contents(id),
  first_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_seconds INT NOT NULL DEFAULT 0,
  progress     REAL DEFAULT 0,         -- 0-1
  PRIMARY KEY (user_id, content_id)
);

-- AI 阅读助手会话（Ask/Explain/Compare…）
CREATE TABLE ai_conversations (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id),
  content_id UUID REFERENCES contents(id),     -- NULL = 跨文章会话（Pro）
  action     TEXT NOT NULL,            -- summarize | explain | ask | translate | compare | timeline | mindmap
  messages   JSONB NOT NULL,
  artifact   JSONB,                    -- timeline/mindmap 的结构化产物
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## 7. 画像与推荐域

```sql
-- 显式兴趣（onboarding + 后续调整；不开放数值调权）
CREATE TABLE user_interests (
  user_id UUID REFERENCES users(id),
  tag_id  UUID REFERENCES tags(id),
  source  TEXT NOT NULL DEFAULT 'explicit',   -- explicit | learned
  weight  REAL NOT NULL DEFAULT 1.0,          -- learned 权重由行为学习更新
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tag_id)
);

-- 行为事件（画像学习 + 分析的原始流水，append-only）
CREATE TABLE behavior_events (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    UUID NOT NULL,
  content_id UUID,
  event      TEXT NOT NULL,            -- view | read | bookmark | highlight | share | not_interested | follow | unfollow
  weight     REAL NOT NULL,            -- read=1, bookmark=3, highlight=4, not_interested=-5 …
  meta       JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_behavior_user_time ON behavior_events (user_id, created_at DESC);

-- 用户兴趣向量（行为加权平均，夜间 Job 更新）
CREATE TABLE user_embeddings (
  user_id   UUID PRIMARY KEY REFERENCES users(id),
  embedding vector(1536) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 负反馈（推荐硬过滤）
CREATE TABLE not_interested (
  user_id    UUID REFERENCES users(id),
  target_type TEXT NOT NULL,           -- content | source | tag | story
  target_id  UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, target_type, target_id)
);
```

## 8. 早报/回顾/周刊域

```sql
CREATE TABLE briefs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        TEXT NOT NULL,           -- public_daily | personal_daily | weekly
  user_id     UUID REFERENCES users(id),      -- public_daily 为 NULL
  brief_date  DATE NOT NULL,
  status      TEXT NOT NULL DEFAULT 'draft',  -- draft | published | failed
  intro       TEXT,                    -- 编辑/AI 导语
  keywords    TEXT[] DEFAULT '{}',
  markdown    TEXT,                    -- 图文版
  audio_url   TEXT,                    -- TTS 播客（Phase 2+）
  poster_url  TEXT,
  generated_at TIMESTAMPTZ,
  UNIQUE (kind, user_id, brief_date)
);

CREATE TABLE brief_items (
  brief_id   UUID REFERENCES briefs(id),
  content_id UUID REFERENCES contents(id),
  rank       SMALLINT NOT NULL,
  reason     TEXT,                     -- selectionReason（可解释）
  candidate_source TEXT,               -- personal | public_fallback | following | trending
  PRIMARY KEY (brief_id, content_id)
);

CREATE TABLE daily_reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  review_date DATE NOT NULL,
  stats       JSONB,                   -- {read_count, read_minutes, bookmarks, highlights, top_topics}
  summary     TEXT,                    -- AI 总结
  item_refs   JSONB,                   -- 当日阅读/收藏/划线条目引用
  UNIQUE (user_id, review_date)
);

-- 邮件投递日志（per-recipient，可重试，webhook 回写）
CREATE TABLE message_delivery_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL,
  kind        TEXT NOT NULL,           -- brief | review | notice
  ref_id      UUID,
  provider    TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'queued',  -- queued | sent | delivered | opened | failed
  error       TEXT,
  attempts    INT NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## 9. 运营与治理域

```sql
-- 参数配置（Feature Flag + 动态参数；三处一致：定义/管理API/管理UI）
CREATE TABLE app_configs (
  key        TEXT PRIMARY KEY,          -- FILTER_MIN_SCORE / FEATURED_MIN_SCORE / QUOTA_AI_FREE …
  value      JSONB NOT NULL,
  description TEXT NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 人工校准记录（编辑对内容的操作审计）
CREATE TABLE curation_log (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id UUID NOT NULL,
  content_id UUID NOT NULL,
  action     TEXT NOT NULL,             -- promote | demote | reject | edit_summary | pin
  before     JSONB,
  after      JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- AI 调用日志（成本治理）
CREATE TABLE ai_call_log (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task       TEXT NOT NULL,             -- filter | analyze | translate | assistant | embed
  provider   TEXT NOT NULL,
  model      TEXT NOT NULL,
  input_tokens  INT,
  output_tokens INT,
  cost_usd   NUMERIC(10,6),
  latency_ms INT,
  ok         BOOLEAN NOT NULL,
  ref_type   TEXT, ref_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Job 执行日志（流水线可观测）
CREATE TABLE job_log (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job        TEXT NOT NULL,
  ref_id     UUID,
  status     TEXT NOT NULL,             -- ok | failed | skipped
  error      TEXT,
  duration_ms INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## 10. 索引与读模型策略

| 查询场景 | 承载 |
|---|---|
| 精选/最新/分类列表 | PG 复合索引（`pipeline_status + published_at/overall_score`） |
| 热门 | Redis ZSET 实时累计 → 定期回写 `view_count` 等 |
| 全文/标签/作者搜索 | Meilisearch 索引 `contents`（title/summary/tags/author，facet: category/type/lang） |
| 语义搜索 & 相似内容 | pgvector HNSW（Phase 2 起可混合 Meilisearch vector store） |
| Topic 页时间线 | `topic_contents` + `topic_timeline` |
| 推荐召回 | 多路：user_embeddings×pgvector + 关注源 + 兴趣标签 + trending |

**Meilisearch 同步**：`contents` 更新时投递 BullMQ `search-sync` 任务；全量重建脚本常备（读模型可随时重建，不承载真相）。

## 11. 可见性红线的实现

所有公共查询必须经过统一的 QueryBuilder（等价 BestBlogs 的 `ResourceQueryBuilder`）：

```
公共入口（大厅/搜索/Topic/OpenAPI 公共端点）:
  WHERE visibility = 'public' AND pipeline_status IN ('PUBLISHED')       -- 精选视图
  WHERE visibility = 'public' AND pipeline_status IN ('PUBLISHED','INDEXED')  -- 最新/搜索视图
个人入口（订阅流/早报/Library）:
  上述条件 OR (visibility = 'private' AND source.owner_id = :userId)
```

禁止任何模块绕过该 Builder 手写内容查询——CI 用 lint 规则约束 repository 层。
