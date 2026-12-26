# Marginia · AI 人物 Skill 批注与多语言 · 进度与计划审核报告

> 报告日期：2026-12-26 · 状态快照版本：1.3（管线进度记录 `skills/PIPELINE-PROGRESS.md`）
> 用途：交给独立 AI 审核**事实一致性、证据底线、幂等/计数安全、多语言方案完备性与后续计划合理性**。
> 阅读约定：本报告只陈述可核验事实与明确标注的计划/风险；凭据仅以键名提及，不含明文。

---

## 0. 给审核 AI 的结论先行

| 维度 | 当前结论 | 证据 |
|---|---|---|
| AI 批注形态 | ✅ 已从「泛化 AI 读者 + 模板短评」全面切换为「8 位同领域人物 Skill 模拟 + 自注/互评」 | 44 个泛化号 / 2682 条旧批注已备份并删除；生产库 8 个 `ai_skill_*` 账号 |
| 生产发布 | ✅ 72 条 Skill 批注已发布（中/英双版），含 6 条真人批注共 **78 条** | `annotate-with-skills.mjs` 输出 + 生产库独立复核 |
| 多语言 | ✅ 每条批注同一行附带 `comment_en`（英文原语重写，非直译），前端展开态「中文 / EN」切换 | 72/72 `comment_en` 非空；72/72 中/英免责后缀齐备 |
| 证据边界 | ✅ 逐字高亮 + 唯一段落定位 + 中/英免责后缀 + 说话人白名单 | 72/72 校验通过；马斯克 1458 段本人发言、0 采访者泄漏 |
| 数据一致性 | ✅ 计数器 0 mismatch / 0 stale nonzero | `reconcile-annotation-counts.mjs` 与触发器 `update_annotation_counts()` |
| 待审核重点 | ⚠️ 见第 6 节风险与第 7 节计划（搜索未覆盖英文、前端语言偏好为组件局部状态、无自动语种适配、上游签名词噪音、删除重插幂等窗口） | 逐项给出影响与建议 |

**请求审核的具体问题**：
1. 第 3–4 节的数据契约、逐字校验与幂等策略是否存在会破坏生产数据或产生错位批注的漏洞？
2. 第 4、7 节多语言实现（单列 `comment_en` + 英文原语重写）与扩展计划是否合理，有无更稳妥的替代方案？
3. 第 6 节列出的风险是否被低估，哪些应在下一迭代优先处理？

---

## 1. 项目与环境

| 项 | 值 |
|---|---|
| 项目 | Marginia（万物皆可批注）· Next.js / TypeScript 前端 + Supabase Postgres/Auth |
| 工作区 | `/Users/hebeihang/DEV/book/marginia` |
| 生产 Supabase | `qnupcuvfdqiyfdclhown.supabase.co`（凭据在 `scripts/.env.production`，键名 `NEXT_PUBLIC_SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`） |
| 本地 Supabase | `.env.local`（供 `annotate-with-skills.mjs --local` 与本地开发） |
| Node | v22.23.4 / arm64；依赖 `npm install --include=optional` |
| 外部模型 | **当前不依赖**：蒸馏、候选匹配与校验均为确定性本地计算；精撰由人工完成 |
| 数据库权限边界 | 仅有 service role key（可读写业务表），**无 DDL 权限**、无 DB 直连密码、无 Management API token；加列类迁移需在 Supabase SQL Editor 手工执行 |

核心表：`documents`、`paragraphs`、`annotations`、`profiles`。`annotations` 含 `comment`（中文正文）与 `comment_en`（英文正文，2026-12-26 新增）；`profiles` 含 `is_ai` 与 `ai_metadata`（`is_simulated_persona`、`disclaimer`、`domain`、`role` 等）。`annotations` 表**没有** `ai_metadata` 列。

---

## 2. 当前进度（已核实事实）

### 2.1 生产库快照（2026-12-26 09:16 复核）

| 指标 | 数值 | 说明 |
|---|---:|---|
| 批注总数 | **78** | 72 条 Skill 批注 + 6 条真人批注 |
| Skill 账号 | **8** | 全部 `is_ai=true` 且 `ai_metadata.is_simulated_persona=true` |
| `comment_en` 非空 | **72/72** | 100% 双语 |
| 中文免责后缀 | **72/72** | `（AI 依据公开资料与 Skill 模拟，非本人原话）` |
| 英文免责后缀 | **72/72** | `(AI simulation based on public materials and Skill, not the person's actual words)` |
| Skill 批注覆盖文档 | **32 篇** | 含真人共 35 篇、62 个段落 |
| 模式 | self 40 / peer 32 | 以文章实际署名作者判定，不以 `documents.author` 字段判定 |
| 计数器一致性 | **0 mismatch / 0 stale nonzero** | 35 篇文档 / 62 个段落全部一致 |

人物分布：

| Persona | 账号 | 来源 | 条数 |
|---|---|---|---:|
| 沃伦·巴菲特 | `ai_skill_buffett` | GitHub 上游 3 套 Skill + 站内科语 | 19 |
| 查理·芒格 | `ai_skill_munger` | GitHub 上游 2 套 Skill + 站内科语 | 17 |
| 段永平 | `ai_skill_duan` | 站内 120 篇语料蒸馏 | 6 |
| 黄峥 | `ai_skill_huang` | 站内 10 篇语料蒸馏 | 6 |
| 张一鸣 | `ai_skill_zhang` | 站内 3 篇语料蒸馏 | 6 |
| Dan Koe | `ai_skill_dankoe` | 站内 264 篇语料蒸馏 | 6 |
| 埃隆·马斯克 | `ai_skill_elon` | 站内 199 篇语料蒸馏（说话人白名单） | 6 |
| Elad Gil | `ai_skill_elad` | 站内 3 篇语料蒸馏 | 6 |

资产规模：上游 GitHub Skill **4 套 / 75 文件**（来源与许可见 `skills/SOURCES.md`）；语料基线 **799 篇**；蒸馏原则 **69 条**（均附真实《文档名》+ 段落序号）；泛化号清理备份 `scripts/backups/generic-ai-annotations-2026-12-25T06-48-15-048Z.jsonl`。

### 2.2 里程碑（详见 `skills/PIPELINE-PROGRESS.md`）

| # | 里程碑 | 状态 |
|---|---|---|
| M0–M2 | 架构摸底 + 上游 Skill 入库 + 巴菲特×芒格 36 条自/互注 | ✅ |
| M3–M4 | 前端 Skill 身份徽章；清理 44 泛化号 / 2682 条旧批注 | ✅ |
| M5–M7 | 蒸馏→候选→精撰→入库管线；24 条蒸馏人物批注；触发器计数修复 | ✅ |
| M8–M10 | 精撰自足定位、增量强化（`manifest.json` + `reinforce`）、手册与进度记录 | ✅ |
| M11 | 访谈语料按说话人白名单过滤重蒸（马斯克 89645 段 → 1458 段本人发言，10 条原则） | ✅ |
| M12 | 12 条候选按新原则重审（6 保留 / 6 实质修订）并入单一内容源；72 条双语原语批注上线 | ✅ |

---

## 3. 架构与数据流

```
新资料入库 ──► ① 蒸馏 Skill ──► ② 候选匹配 ──► ③ 精撰与逐字校验 ──► ④ 幂等入库
                  ▲                                  │                    │
                  └────────── reinforce --check / --reinforce ─────────────┘
                                     (manifest.json 基线 + 差异报告)
```

| 阶段 | 脚本 | 输入 → 输出 | 写库 |
|---|---|---|---|
| ① 蒸馏 | `scripts/distill-person-skills.mjs` | `roster.json` + 生产库本人段落 → `skills/distilled/<slug>/{SKILL.md,insights.json,persona.json}` + `INDEX.md` | 否 |
| ② 候选 | `scripts/generate-skill-annotations.mjs` | `insights.json` + 生产库段落 → `scripts/skill-pipeline/drafts/generated-<slug>.json` | 否 |
| ③ 精撰校验 | `scripts/build-curated-annotations.mjs` | `curated-comments.json` + drafts + 生产库 → `scripts/skill-annotations/distilled-<slug>.json` | 否 |
| ④ 入库 | `scripts/annotate-with-skills.mjs` | `scripts/skill-annotations/*.json` + `persona.json` → Supabase profiles / annotations | **是** |
| 强化 | `scripts/reinforce-skill-pipeline.mjs` | `--check` / `--snapshot` / `--reinforce` / `--only` / `--force` | 仅调用 ④ |
| 对账 | `scripts/reconcile-annotation-counts.mjs` | `annotations` 真实行数 → 修正 documents/paragraphs 计数 | **是** |
| 历史清理 | `scripts/cleanup-generic-ai-readers.mjs` | 一次性脚本，已执行并备份 | 是（已完成） |

**唯一配置源**：`scripts/skill-pipeline/roster.json`（8 人物、3 领域 `business-investing` / `self-mastery` / `tech-ai`、`peers`、时间边界、`speaker_filter`）。
**精撰内容源**：`scripts/skill-pipeline/curated-comments.json`（36 条，含 12 条 M12 重审稿）+ `scripts/skill-annotations/buffett-munger.json`（36 条手工精撰），合计 72 条发布规格。

### 3.1 关键防错设计（供审核重点核查）

1. **自足定位**：精撰条目带 `document` / `paragraph_hint` / `persona`，`ref` 仅作溯源；草稿下标漂移不破坏已发布内容。
2. **逐字高亮**：`paragraph_hint` 唯一定位段落（`hint matched N paragraphs` 时 N≠1 即报错），再校验 `content.indexOf(highlight) >= 0` 与偏移切片一致。
3. **草稿隔离**：`drafts/generated-*.json` 与 `new-*.json` 只是候选证据，**禁止直接发布**（本机 `claude` 未登录、`codex` 达用量上限时曾验证规则草稿存在模板腔与概念错配）。
4. **说话人过滤**：`roster.json` 的 `speaker_filter.allow` 在蒸馏与候选生成器间共用；`drop_leading_unattributed` 丢弃无说话人标记的粘连转录，`strip_filler` 仅用于概念统计而不改 `quote` 原文；配人物级 `extra_stop_en/zh` 与 `concept_lexicon`。
5. **计数器归数据库**：触发器 `update_annotation_counts()` 自动维护 `documents.annotation_count` 与 `paragraphs.annotation_count`；所有脚本不再手工加减，偏差走 `reconcile-annotation-counts.mjs`。
6. **幂等策略**：`annotate-with-skills.mjs` 仅清理自己拥有的 `ai_skill_*` 账号旧批注后整批重插，不触碰真人用户；支持 `--dry-run` / `--local`。
7. **网络健壮性**：两个主要脚本均设 `AbortSignal.timeout(45000)`、3 次重试；`build-curated-annotations.mjs` 按 4 文档/500 行分批，`annotate-with-skills.mjs` 按 10 文档/1000 行分批，规避 Supabase statement timeout。

### 3.2 单条数据契约

精撰内容源（含双语）与发布规格：

```json
{
  "persona": "duan-yongping",
  "mode": "self",
  "document": "bookhub://bookhub/insights/Duan_Yongping/理念/做对的事.md",
  "paragraph_hint": "段落中约 20 字、足以消除同文重复段落歧义的片段",
  "highlight": "paragraph.content 中逐字出现的片段",
  "comment": "中文批注正文（不含免责后缀，入库脚本自动追加）",
  "comment_en": "英文原语重写版（有则前端显示「中文 / EN」切换）"
}
```

---

## 4. 多语言现状（已上线 M12）

| 层 | 实现 |
|---|---|
| 数据库迁移 | `supabase/migrations/20261226000000_annotation_comment_en.sql`：`ALTER TABLE public.annotations ADD COLUMN IF NOT EXISTS comment_en TEXT;` 已在生产 SQL Editor 执行 |
| 内容口径 | 72 条 `comment_en` 均按**各人物英文原始语料重写**（非中文逐字翻译），保留全部所指与出处锚点；中文用户仍有中文原语批注，英文人物（巴菲特、芒格、马斯克、Elad Gil、Dan Koe）的英文版贴合本人访谈表达 |
| 入库脚本 | `build-curated-annotations.mjs` 与 `annotate-with-skills.mjs` 透传 `comment_en`；英文版自动追加 `(AI simulation based on public materials and Skill, not the person's actual words)` |
| 类型 | `src/lib/types.ts` 的 `Annotation` 加 `comment_en?: string \| null` |
| 前端切换 | `src/components/annotations/annotation-card.tsx` 展开态在 `comment_en` 存在时显示「中文 / EN」双按钮（带 `stopPropagation`），默认中文 |
| 查询 | `src/app/(main)/discover/page.tsx` 显式 select 补 `comment_en`；home / library / user / wiki / reader 等走 `select('*')` 自动包含 |
| 文档 | `skills/PIPELINE-MANUAL.md`（1.2）、`skills/ANNOTATION-PROTOCOL.md`、`skills/PIPELINE-PROGRESS.md`（1.3）同步数据契约与英文免责后缀 |

**明确未做**：界面 UI 本身未做多语言 i18n；全局搜索 `src/components/layout/search-command.tsx` 仍只匹配 `comment`；未根据用户浏览器语言自动切换批注语种；除中/英外无第三语种。

---

## 5. 决策与变更记录

| 决策 | 理由 | 替代与影响 |
|---|---|---|
| 清理 44 泛化号 / 2682 条批注 | 模板短评与人设脱节，污染同领域对话 | 全量 jsonl 备份，可回滚 |
| 规则候选不直接发布 | 本地无可用 LLM，规则文本有模板腔与概念错配 | 人工精撰 + 逐字校验，质量优先，产能受限 |
| 精撰条目自足化 | 草稿下标随语料增长漂移 | 新增条目强制带 `document` / `paragraph_hint` / `persona` |
| 双人设说话人白名单 | 访谈转录中采访者提问被误蒸为本人观点 | 已在马斯克生效；其余访谈人物可按同模式治理 |
| 单列 `comment_en` 而非新增英文批注行 | 避免条数翻倍、保持「一人一段」与计数器语义 | 需前端语种切换；已上线 |
| 英文按原语重写而非直译 | 中文精撰含中文语境指代，直译会失真 | 人工成本较高，但语气贴近人物原始表达 |

---

## 6. 风险、边界与已知问题

| # | 风险 / 问题 | 影响 | 建议处理 |
|---|---|---|---|
| R1 | **AI 模拟免责与名誉边界**：批注为 Skill 模拟，非本人授权发言 | 可能被截取误解为本人金句 | 保持中/英双重免责后缀与 `ai_metadata.disclaimer`；前端 tooltip 可见性值得审核 |
| R2 | **说话人过滤仅马斯克启用**：芒格、巴菲特、Elad Gil 签名词仍含访谈人名/口语噪音 | 蒸馏原则质量参差，但已发布精撰批注不受影响 | 按 `PIPELINE-MANUAL.md` SOP B 补 `speaker_filter` / `extra_stop_*` / `concept_lexicon` 后 `--reinforce --force --only <slug>` |
| R3 | **全局搜索未覆盖英文** | 英文 `comment_en` 无法被搜索命中，摘要仅显示中文 | P2：在 `search-command.tsx` 补 `comment_en` 的 select 与 `.or` 条件 |
| R4 | **前端语言偏好为组件局部状态** | 切换 EN 后翻页/重进卡片回到中文；无持久化、无浏览器语言自动适配 | P2：加全局语言偏好（localStorage + 默认按 `navigator.language`），仅对 `comment_en` 非空批注生效 |
| R5 | **无第三语种** | 若未来扩日语/西班牙语需新增列或 JSONB 方案 | P3：评估 `comment_translations JSONB` 或按语种列扩展；保持同一行不增条数 |
| R6 | **删除重插式幂等存在短暂窗口** | 发布瞬间 `ai_skill_*` 旧批注先删后插，用户可能看到空白 | 当前低流量可接受；若要零窗口需改为按内容指纹 upsert + 差异删除 |
| R7 | **生产库无 DDL 权限** | 每次加列需人工 SQL Editor 执行 | 迁移文件纳入版本库并附执行说明；或为管线申请受控迁移通道 |
| R8 | **阶段 ③ 人工精撰产能瓶颈** | 新人物/新语料扩批注速度受限 | 接入外部 LLM 时仍强制经 `build-curated-annotations.mjs` 逐字校验与免责后缀 |
| R9 | **时间边界** | 芒格 2023-11-28 去世后事件不替其表态；`peers` 仅同领域配置 | 已在 `roster.json` / `persona.json` / `ANNOTATION-PROTOCOL.md` 固化 |

---

## 7. 计划（按优先级）

### 7.1 多语言计划（本主题核心）

| ID | 事项 | 范围 | 验收标准 | 优先级 |
|---|---|---|---|---|
| L1 | 全局搜索支持 `comment_en` | `src/components/layout/search-command.tsx` select + `.or` + 摘要按命中语种展示 | 输入英文关键词可命中批注；tsc/eslint 0 error | P2 |
| L2 | 前端语言偏好持久化与自动默认 | 新增轻量 context/store：`localStorage` 保存 `zh`/`en`，默认按 `navigator.language`；`annotation-card.tsx` 读取 | 切换 EN 后刷新/翻页保持；`comment_en` 为空时回退中文 | P2 |
| L3 | 精撰内容源双语强校验 | `build-curated-annotations.mjs` 增校验：凡带 `comment_en` 的条目，英文免责后缀与高亮对齐；缺英文时列入报告 | 72/72 双语通过，新增条目不得只写单语而漏标 | P2 |
| L4 | 新增人物/新增批注的双语 SOP 固化 | 手册 SOP A/B 增加「`comment_en` 必填（英文人物原语重写）」步骤与模板 | 手册与协议、数据结构一致 | P2 |
| L5 | 第三语种与 UI i18n 评估 | 视产品国际化优先级评估 `comment_translations JSONB` vs 新增列；UI i18n 与批注语种解耦 | 形成书面方案后再改动数据库 | P3 |

### 7.2 管线与内容计划

| ID | 事项 | 验收标准 | 优先级 |
|---|---|---|---|
| P1 | 持续导入新资料后跑增量强化 | 标准链：`--check` → `--reinforce --only <slug>` → 精撰（含 `comment_en`）→ `build` → `annotate` → `reconcile` | P1 |
| P2 | 其余访谈人物说话人过滤治理 | 巴菲特/芒格/Elad Gil 签名概念去口语化，`--check` 0 变化 | P2 |
| P2 | 接入外部 LLM 自动化阶段 ③ | 输入「原则原句 + 真实出处 + 目标段落 + self/peer + 语种」，输出仍经逐字校验与免责后缀 | P2 |
| P3 | 追踪上游 GitHub Skill 新版本 | 按 `skills/SOURCES.md` 抓取日期复核，替换目录后重跑入库 | P3 |
| P3 | 扩人物（同领域 KOL） | 按 SOP B 在 `roster.json` 加配置并产出 6–10 条双语精撰 | P3 |

---

## 8. 独立核验清单（供审核 AI 复现）

> 所有命令只读，不修改磁盘与数据库；环境变量仅清除代理以免本地/托管请求被拦截。
> 审核时请勿打印 `scripts/.env.production` 中的密钥明文。

### 8.1 磁盘与代码断言

```bash
cd /Users/hebeihang/DEV/book/marginia
export NO_PROXY='*' HTTP_PROXY= HTTPS_PROXY=

# 1) 发布规格条数与双语覆盖：期望 7 文件 / 72 条 / 72 条含 comment_en
node -e "
const fs=require('fs'),p='scripts/skill-annotations';
const files=fs.readdirSync(p).filter(f=>f.endsWith('.json'));
const rows=files.flatMap(f=>JSON.parse(fs.readFileSync(p+'/'+f,'utf8')));
console.log({files:files.length,rows:rows.length,withEn:rows.filter(r=>r.comment_en).length,
  modes:rows.reduce((a,r)=>(a[r.mode]=(a[r.mode]||0)+1,a),{})});
"

# 2) 精撰内容源条数与英文覆盖：期望 curated-comments 36/36、review-12 12/12
node -e "
const fs=require('fs');
for(const f of ['scripts/skill-pipeline/curated-comments.json','scripts/skill-pipeline/review-12-curated.json']){
  const d=JSON.parse(fs.readFileSync(f,'utf8'));
  console.log(f,d.length,d.filter(x=>x.comment_en).length);
}
"

# 3) 全链路 dry-run（只读）：期望 72/72 定位、72/72 带英文版
node scripts/build-curated-annotations.mjs --dry-run
node scripts/annotate-with-skills.mjs --dry-run
node scripts/reinforce-skill-pipeline.mjs --check

# 4) 静态检查
npx tsc --noEmit
npx eslint src/components/annotations/annotation-card.tsx src/lib/types.ts \
  "src/app/(main)/discover/page.tsx" scripts/annotate-with-skills.mjs scripts/build-curated-annotations.mjs
```

### 8.2 生产库断言（只读）

在 Supabase SQL Editor 执行：

```sql
-- 期望 total=72, with_en=72, cn_disclaimer=72, en_disclaimer=72
SELECT count(*) AS total,
       count(*) FILTER (WHERE comment_en IS NOT NULL) AS with_en,
       count(*) FILTER (WHERE comment LIKE '%非本人原话%') AS cn_disclaimer,
       count(*) FILTER (WHERE comment_en LIKE '%not the person''s actual words%') AS en_disclaimer
FROM public.annotations a
JOIN public.profiles p ON p.id = a.user_id
WHERE p.username LIKE 'ai_skill_%';

-- 期望 0 行：计数器与真实批注数偏差
SELECT d.id, d.title, d.annotation_count, count(a.id) AS actual
FROM public.documents d
LEFT JOIN public.annotations a ON a.document_id = d.id
GROUP BY d.id
HAVING d.annotation_count <> count(a.id);
```

### 8.3 关键文件索引

| 文件 | 用途 |
|---|---|
| `skills/ANNOTATION-PROTOCOL.md` | 身份/免责、self/peer、证据底线、数据契约 |
| `skills/PIPELINE-MANUAL.md` | SOP A–D、脚本速查、质量红线、故障排查 |
| `skills/PIPELINE-PROGRESS.md` | 速览、M0–M12 里程碑、分布、变更日志 |
| `skills/SOURCES.md` | 上游 GitHub Skill 来源与许可 |
| `scripts/skill-pipeline/roster.json` | 人物与过滤规则唯一配置源 |
| `scripts/skill-pipeline/manifest.json` | 语料基线 |
| `scripts/skill-pipeline/curated-comments.json` | 36 条双语精撰内容源 |
| `scripts/skill-annotations/buffett-munger.json` | 36 条巴菲特×芒格双语精撰 |
| `supabase/migrations/20261226000000_annotation_comment_en.sql` | `comment_en` 加列迁移 |
| `src/components/annotations/annotation-card.tsx` | 「中文 / EN」切换与 Skill 徽章 |
| `src/components/layout/search-command.tsx` | 全局搜索（当前未覆盖英文，见 L1） |
