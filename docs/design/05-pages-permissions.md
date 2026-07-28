# 5. Marginia 页面结构 & 权限系统设计

## 1. 页面结构（Next.js App Router）

### 1.1 路由树

```
app/
├ (public)/                        # 免登录，SSR/ISR，SEO 主战场
│ ├ page.tsx                       # 首页 = 内容大厅·精选（未登录）/ 我的早报入口（已登录）
│ ├ latest/                        # 最新
│ ├ trending/                      # 热门（today/week/month tab）
│ ├ c/[category]/                  # 分类浏览（ai/programming/game/product/startup/business/anime/film/design）
│ ├ topic/                         # Topic 广场
│ │ └ [slug]/                      # Topic 页：简介+时间线+相关内容+人物/公司+延伸阅读
│ ├ story/[id]/                    # 事件聚合页：综合摘要+各来源报道
│ ├ read/[id]/                     # 内容详情（阅读器）
│ ├ brief/                         # 公共每日早报（含历史归档 /brief/[date]）
│ ├ weekly/ └ [id]/                # 精选周刊
│ ├ search/                        # 搜索结果（全文/标签/Topic/作者 tab）
│ ├ pricing/ · about/ · changelog/
├ (auth)/
│ ├ login/ · register/ · onboarding/   # onboarding：选兴趣→关注推荐源→完成
├ (me)/                            # 登录后（客户端导航为主）
│ ├ home/                          # 我的空间总览（今日早报卡 + 关注流 + 回顾入口）
│ ├ brief/                         # 我的早报（Pro；Free 显示锁定态+公共早报）
│ ├ following/                     # 我的订阅：关注流 + 来源管理（文件夹/标签/健康状态）
│ │ └ sources/ · add/              # 添加来源（URL 探测/OPML 导入/目录浏览）
│ ├ library/                       # Library：收藏/划线/笔记/历史 4 tab + 全文搜索
│ ├ review/ └ [date]/              # 我的回顾（Pro）
│ ├ topics/                        # 我关注的 Topic
│ └ settings/                      # 账户/兴趣画像/邮件偏好/API Keys/订阅管理
└ admin/                           # 管理端（角色守卫）：审核队列/源管理/Topic 校准/参数配置/看板
```

### 1.2 核心页面设计要点

**阅读器 `/read/[id]`**（产品核心界面，参考 Readwise Reader + Linear 的信息密度）

```
┌──────────────────────────────────────────────────────────┐
│ 顶栏：来源·作者·时间·评分徽标 | 收藏 划线色板 分享 原文 ↗   │
├────────────────┬─────────────────────┬───────────────────┤
│ 左：章节大纲    │ 中：正文             │ 右：AI 面板（可收起）│
│  （长文/转录）  │  沉浸式翻译=双栏模式  │  一句话+TLDR       │
│                │  （原文左译文右       │  关键观点/金句      │
│                │   同步滚动）         │  六维评分雷达图     │
│                │                     │  Ask 输入框         │
│                │                     │  相似内容/所属Topic │
└────────────────┴─────────────────────┴───────────────────┘
划词浮层：高亮 · 笔记 · Explain · 翻译选段 · 复制
移动端：右面板变为底部抽屉；翻译双栏变为段落交替对照
```

**Topic 页 `/topic/[slug]`**：头部（名称+简介+关注按钮+统计）→ 时间线（里程碑节点，横向/纵向自适应）→ 最新动态（story 卡片，聚合去重）→ 高分内容 → 相关人物/公司/产品（tag chips）→ 延伸阅读。

**我的早报 `/me/brief`**：日期导航 + 导语 + 关键词 + 8-12 条排序卡片（每条含 selectionReason 徽标：「关注的来源」「匹配兴趣: xx」「今日热点」）+ 底部「为什么是这些内容」解释折叠区。

**内容卡片（全站统一组件）**：封面缩略 | 标题（译题优先，hover 显原题）| 一句话摘要 | 来源·时间·阅读时长·评分徽标 | 类型图标（文/视/播/推）| 推荐解释徽标（个性化场景）。

### 1.3 UI 风格基线

- 深色模式优先设计，浅色完整支持（`next-themes`）
- 极简高密度：参考 Linear 的层级/间距纪律、Readwise Reader 的阅读排版、Notion 的中性色
- 字体：中文系统栈 + `Inter`；正文阅读栏宽 65-75ch
- shadcn/ui + Tailwind；图表（评分雷达/时间线）用轻量 SVG 自绘

## 2. 权限系统设计

### 2.1 角色模型

| 角色 | 说明 |
|---|---|
| `anonymous` | 内容大厅全量只读 |
| `user`（Free） | + Library、订阅（限额）、AI 低配额 |
| `user`（Pro） | + 早报/回顾、高配额、高级搜索、OpenAPI 高配额 |
| `editor` | + 内容审核、Topic 校准、源管理 |
| `admin` | + 参数配置、用户管理、全部看板 |

### 2.2 能力矩阵（服务端唯一真相）

| 能力 | anonymous | Free | Pro | 守门方式 |
|---|---|---|---|---|
| 内容大厅/Topic/搜索（基础） | ✅ | ✅ | ✅ | 公共可见性 QueryBuilder |
| 阅读详情 + AI 分析展示 | ✅ | ✅ | ✅ | 同上 |
| 收藏/划线/笔记/历史 | — | ✅ | ✅ | 登录守卫 |
| 关注来源 | — | ≤20 源 | 无限 | `PlanGuard` + 计数 |
| 私有源添加 | — | ≤5 | 无限 | 同上 |
| AI 阅读助手（7 动作共享池） | — | 3 次/天 | 30 次/天 | `QuotaService`（Redis 计数 + PG 落账）|
| 沉浸式翻译（全文） | — | 3 次/天 | 30 次/天 | 同上 |
| Compare/跨文章助手 | — | — | ✅ | `PlanGuard('pro')` |
| 我的早报（Web+Email） | — | — | ✅ | 同上 |
| 我的回顾 | — | — | ✅ | 同上 |
| 语义搜索/时间范围/多条件 | — | 基础关键词 | ✅ | 参数级守门 |
| OpenAPI 调用 | — | 200 次/天 | 2000 次/天 | API Key 配额过滤器 |

### 2.3 实现要点（NestJS）

```ts
// 1. 集中守门：唯一允许判断 Pro 的地方（对齐 BestBlogs ProFeatureHelper）
@Injectable() class PlanService {
  async assertPro(userId: string, feature: ProFeature): Promise<void>;
  async tier(userId: string): Promise<'free'|'pro'>;   // plans 表 + trial 判断，Redis 缓存 60s
}

// 2. 守卫与装饰器
@RequirePro('my_brief')      // Controller 级注解 → PlanGuard 调 PlanService
@Quota('ai_assistant')       // QuotaGuard：Redis INCR 当日键，超限抛 QUOTA_EXCEEDED（附 resetAt）

// 3. 前端只做体验 gating（锁定态 UI + 升级引导），一切以 /me/plan 返回为准
```

规则：

1. Controller 不写内联权限逻辑；全部走 Guard + PlanService。
2. 配额语义 = 用户可感知动作次数，按日（用户时区）重置；`ai_assistant` 与 `translate` 各自成池，池内 7 个动作共享。
3. 配额上限存 `app_configs`（`QUOTA_AI_FREE=3` 等），运营可调；前端文案从同一接口取数，避免两处漂移。
4. 试用：新用户 Pro 试用 7 天（注册即赠，`plans.status='trial'`）；试用与付费走同一 `tier()` 判断。
5. 升级触点只做四类：Pro 入口锁定态、配额用尽提示、能力天花板场景提示、定价页。禁止弹窗轰炸。

### 2.4 内容可见性（再次强调红线）

- `sources.visibility` 是唯一语义来源，`contents.visibility` 为查询冗余
- 公共入口只消费 `public + PUBLISHED/INDEXED`；私有源内容只进 owner 的订阅流/早报/Library
- OpenAPI 默认同公共入口；带 Key 时额外可见该用户私有数据
- RSS 个人 feed 用不可枚举 token（`/rss/me/{token}`），可重置

### 2.5 商业模式落地

| | Free | Pro（¥25/月 或 ¥199/年，早鸟折扣运营层定） |
|---|---|---|
| 定位 | 独立可用的知识发现产品 | 完整「AI 先读 + 个人工作流」 |
| 价值锚 | 内容大厅 + Topic + Library | 我的早报（北极星）+ AI 助手 + 翻译 + 回顾 |

北极星指标：**每天打开「我的早报」的 Pro 用户数**（Web 或 Email 打开任一）。
卫星指标：Pro D7/D30 留存、关注源数、AI 助手/翻译使用次数、回顾打开率、收藏划线量。
反指标（不可为拉指标而做）：推送轰炸、标题党、降低精选线、删除退订/不感兴趣入口。
