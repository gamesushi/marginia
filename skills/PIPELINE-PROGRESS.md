# 人物 Skill 批注管线 · 进度记录

> 版本 1.3 · 记录日期 2026-12-26 · 状态：✅ 生产运行（72 条中/EN 双语 Skill 批注已发布）
> 使用方式见 [PIPELINE-MANUAL.md](./PIPELINE-MANUAL.md)；执行规则见 [ANNOTATION-PROTOCOL.md](./ANNOTATION-PROTOCOL.md)。

> 📌 2026-12-26 已执行 `20261226000000_annotation_comment_en.sql` 并幂等发布 72 条双语批注，计数器对账 0 mismatch；前端展开态提供「中文 / EN」切换。

## 1. 当前状态速览

| 指标 | 数值 | 说明 |
|---|---:|---|
| 生产库批注总数 | **78** | 72 条 Skill 批注（中/EN 双版）+ 6 条真人批注 |
| 人物 Skill 账号 | **8** | 全部 `is_ai=true`，带 `ai_metadata.is_simulated_persona` 与免责声明 |
| 覆盖文档 | **32 篇**（Skill） | 自注 40 / 互注 32（含巴菲特×芒格 36 条 + 蒸馏人物 36 条）；含真人共 35 篇 |
| 语料基线 | **799 篇** | 8 位人物公开已发布文档（见 `manifest.json`） |
| 蒸馏原则 | **69 条** | 全部锚定真实《文档名》+ 段落序号 |
| 上游 GitHub Skill | **4 套 / 75 文件** | 来源与许可见 `SOURCES.md` |
| 泛化号清理 | **44 账号 / 2682 条** | 已备份，可回滚 |
| 计数器一致性 | **0 mismatch / 0 stale nonzero** | 触发器自动维护，`reconcile-annotation-counts.mjs` 已对账 |
| 免责后缀覆盖 | **100%** | 72/72 中文 + 72/72 英文原语版均含「非本人原话」免责 |
| 双语覆盖 | **72/72** | `comment_en` 非空率 100%，按各人物英文原始语料重写（非直译） |
| 工程质量 | **tsc / eslint 0 error** | 改动脚本与组件全部通过 |

## 2. 里程碑

| # | 里程碑 | 状态 | 产出 |
|---|---|---|---|
| M0 | 摸清现有批注架构 + 检索 GitHub 人物 Skill | ✅ | 确认 200 篇巴菲特/芒格主文档、44 个泛化 AI 号、2688 条旧批注；筛选 5 个候选仓库，收录 4 个 |
| M1 | 上游 Skill 资产入库 + 批注协议 | ✅ | `skills/{warren-buffett,buffett-framework,charlie-munger,buffett-munger-evidence}/`、`SOURCES.md`、`ANNOTATION-PROTOCOL.md` |
| M2 | 巴菲特 × 芒格自注与互注 | ✅ | `scripts/skill-annotations/buffett-munger.json` 36 条，精确高亮偏移，保留真实分歧 |
| M3 | 前端 Skill 身份标识 | ✅ | `annotation-card.tsx` 显示「Skill 批注」徽章与免责 tooltip；`types.ts` 补 `is_ai`/`ai_metadata` |
| M4 | 清理泛化 AI 读者号 | ✅ | `cleanup-generic-ai-readers.mjs`；备份 `scripts/backups/generic-ai-annotations-2026-12-25T06-48-15-048Z.jsonl` |
| M5 | 人物洞察 → Skill 蒸馏管线 | ✅ | `distill-person-skills.mjs` + `roster.json`；8 位人物 69 条带出处原则，`skills/distilled/` |
| M6 | 自评/互评候选匹配与精撰发布 | ✅ | `generate-skill-annotations.mjs` → `curated-comments.json` → `build-curated-annotations.mjs` → `annotate-with-skills.mjs`，新增 24 条已发布批注 |
| M7 | 触发器计数偏差修复 | ✅ | 移除脚本手工加减；新增 `reconcile-annotation-counts.mjs`（修 27 篇文档 / 192 个段落） |
| M8 | **管线路径一致性与 ref 自足化** | ✅ | 草稿统一入 `drafts/`；精撰条目补 `document`/`paragraph_hint`/`persona`，草稿下标漂移不再破坏已发布内容 |
| M9 | **新资料增量强化机制** | ✅ | `manifest.json` 基线 + `reinforce-skill-pipeline.mjs`（`--check`/`--snapshot`/`--reinforce`/`--force`），演练通过 |
| M10 | 使用手册与进度记录 | ✅ | `PIPELINE-MANUAL.md`、本文档 |
| M11 | **访谈语料按说话人过滤重蒸** | ✅ | `roster.json` 增 `speaker_filter`/`extra_stop_*`/`concept_lexicon`；蒸馏与候选生成器共用白名单；马斯克 89645 段 → 1458 段本人发言，10 条原则全部锚定真实概念 |
| M12 | **12 条候选重审 + 批注英文原语版发布** | ✅ | 12 条重审（6 保留 / 6 实质修订）并入 `curated-comments.json`；72 条按各人物英文原始语料重写 `comment_en`（非直译）；迁移 `20261226000000_annotation_comment_en.sql`、管线透传、前端「中文 / EN」切换已上线，72/72 逐字高亮与双语免责校验通过 |

## 3. 已发布批注分布

| Persona | 账号 | Skill 来源 | 已发布 | 模式 |
|---|---|---|---:|---|
| 沃伦·巴菲特 | `ai_skill_buffett` | 上游 `warren-buffett` + `buffett-framework` + 蒸馏语料 | 19 | 自注 + 互注 |
| 查理·芒格 | `ai_skill_munger` | 上游 `charlie-munger` + 蒸馏语料 | 17 | 自注 + 互注 |
| 段永平 | `ai_skill_duan` | 站内 120 篇语料蒸馏 | 6 | 自评 2 / 互评 4 |
| 黄峥 | `ai_skill_huang` | 站内 10 篇语料蒸馏 | 6 | 自评 3 / 互评 3 |
| 张一鸣 | `ai_skill_zhang` | 站内 3 篇语料蒸馏 | 6 | 自评 3 / 互评 3 |
| Dan Koe | `ai_skill_dankoe` | 站内 264 篇语料蒸馏 | 6 | 自评 3 / 互评 3 |
| 埃隆·马斯克 | `ai_skill_elon` | 站内 199 篇语料蒸馏（说话人白名单） | 6 | 自评 3 / 互评 3（中/EN 双版） |
| Elad Gil | `ai_skill_elad` | 站内 3 篇语料蒸馏 | 6 | 自评 3 / 互评 3（中/EN 双版） |

## 4. 语料基线（`manifest.json`）

| 人物 | 领域 | 文档 | 原则 | 签名概念（前 5） |
|---|---|---:|---:|---|
| 沃伦·巴菲特 | 商业与投资 | 191 | 10 | laughter / float / terrific / laughs / walter |
| 查理·芒格 | 商业与投资 | 9 | 10 | 约翰 / interviewer / 罗森塔尔 / 译者注 / derue |
| 段永平 | 商业与投资 | 120 | 10 | moat / 护城河 / 平常心 / 生意模式 / compound |
| 黄峥 | 商业与投资 | 10 | 5 | 劣币驱逐良币 / 幸福之路 / 资本主义的极致 / 比方说 / 同时 |
| 张一鸣 | 商业与投资 | 3 | 4 | 组织 / 字节跳动 / 创业家 / 读书 / 微博 |
| Dan Koe | 自我成长与创作 | 264 | 10 | 意义 / 行动 / 环境 / 视频 / 身体 |
| 埃隆·马斯克 | 科技与 AI | 199 | 10 | rocket / starship / consciousness / engineering / models |
| Elad Gil | 科技与 AI | 3 | 10 | risk / document / data / labor / spans |

> ⚠️ 巴菲特、芒格、Elad Gil 的签名词仍含少量语料噪音（访谈人名、口语词）。可参照手册 SOP B 的「说话人过滤」为对应人物加 `speaker_filter` / `extra_stop_*` / `concept_lexicon` 后 `--reinforce --force --only <slug>` 重蒸；已发布精撰批注不受影响。马斯克已于 M11 完成治理。

## 5. 遗留与下一步

| 优先级 | 事项 | 状态 | 说明 |
|---|---|---|---|
| P1 | 持续导入新资料后跑增量强化 | ⏳ | 标准命令：`--check` → `--reinforce --only <slug>` → 精撰（含 `comment_en`） → `build` → `annotate` |
| P2 | 全局搜索支持 `comment_en` | ⏳ | `search-command.tsx` 目前仅匹配 `comment`，英文摘要检索待扩展 |
| P2 | 清理其余人物签名词噪音并重蒸 | ⏳ | 马斯克已完成（M11）；巴菲特/芒格/Elad Gil 可按同一配置模式治理 |
| P2 | 接入外部 LLM 批量生成阶段 ③ | ⏳ | 本机 claude CLI 未登录、codex 达用量上限；接入后仍走同一逐字校验与入库 |
| P3 | 追踪上游 GitHub Skill 新版本 | ⏳ | 见 `SOURCES.md` 抓取日期，更新后只需替换对应目录并重跑入库 |
| P3 | 扩人物（如 Noah、Ben Kol、段/黄同领域 KOL） | ⏳ | 按手册 SOP B 在 `roster.json` 加配置即可 |

## 6. 变更日志（追加式）

| 时间 | 版本 | 变更 | 影响 |
|---|---|---|---|
| 2026-12-25 14:23 | 0.1 | 抓取 4 套 GitHub 巴菲特/芒格 Skill，建立 `SOURCES.md` 与 `ANNOTATION-PROTOCOL.md` | 75 个资产文件 |
| 2026-12-25 14:26 | 0.2 | 发布巴菲特×芒格 36 条自注/互注 + 前端 Skill 徽章 | 生产库 +36 条 |
| 2026-12-25 16:12 | 1.0 | 清理 44 个泛化号（2682 条，已备份）；建成四阶段蒸馏与批注管线；发布 24 条蒸馏人物批注；修复触发器重复计数 | 生产库 66 条，计数器 0 mismatch |
| 2026-12-25 16:25 | 1.1 | 统一草稿目录、精撰条目自足定位、新增 `manifest.json` 基线 + `reinforce-skill-pipeline.mjs` 增量强化机制、修复 `--only` 对索引与基线的截断 | 支持新资料持续强化，已发布批注零风险 |
| 2026-12-25 21:30 | 1.2 | 访谈语料按说话人白名单过滤（`speaker_filter`）+ 人物级停用词/概念词表；马斯克重蒸并刷新基线 | 马斯克 10 条原则全为本人发言，签名概念去口语化；其他 7 人产出未变 |
| 2026-12-26 08:55 | 1.3 | 12 条候选按新原则重审并并入单一内容源；72 条批注补英文原语版 `comment_en` 与英文免责后缀；新增迁移、管线透传与前端「中文 / EN」切换；生产库完成加列与幂等发布 | 生产库 78 条（72 双语 + 6 真人），计数器 0 mismatch，72/72 双语免责覆盖 |

## 变更日志 · 2026-12-26 全站批注（M13）
- 新增 4 位上游人物 Skill（纳瓦尔、塔勒布、卡帕西、保罗·格雷厄姆），补入张一鸣、马斯克上游版；路由配置 `tag-routing.json`。
- 新增 `plan-bulk-annotations.mjs`、`validate-bulk-annotations.mjs`、`bulk/BRIEF.md`；162 批由子智能体精撰并通过离线校验。
- 入库脚本改为先插新后删旧（失败回滚新插行），`documents` 查询分块。
- 生产发布：批注 72 → 1628 条（自注 802 / 互评 826，双语 100%），覆盖 973 篇文章，12 个人物账号；对账 0 偏差。
- 未覆盖：镜像页中无干净正文的文章（见 `plan-bulk-annotations.mjs --stats`）。

## 变更日志 · 2026-12-26 镜像页补抓（M14）
- 新增 `scripts/refetch-mirror-pages.mjs`（jina → 直连 → Wayback）；`import-external-links.mjs` 加 `--only`，`--refresh` 遇到已有批注的文档会跳过。
- 153 个无批注镜像页重抓：47 篇导入正文（43 篇马斯克 Reddit 问答经浏览器取 JSON，另有 NYT、arXiv、TokPortal、NYU 4 篇）。
- 其余 106 篇无可用正文（封锁 / 登录墙 / 404 / 扫描版 PDF / Wayback 限速），保持原样；旧缓存备份在 `scripts/external-pages/_prev/`。
- 第二轮批注 9 批 74 条，入库后共 1702 条，覆盖 1016 篇；对账 0 偏差。

## 变更日志 · 2026-12-26 X 高阅读长文（M15）
- 新增 `scripts/x-longform/`：浏览器搜索收集 → `fetch-x-articles.mjs`（fxtwitter 全文 + 作者档案）→ `author-queue.mjs`（作者补抓队列）。
- 搜索 7 组关键词 + 3 位作者「文章」页试补抓：643 篇长文（≥5 万阅读 635 篇），403 位作者；全文存 `scripts/x-articles/`。
- 尚未入库，入库需中文译稿后走 `import-kol-articles.mjs`。

## 变更日志 · 2026-12-26 X 长文翻译导入（M16）
- 按阅读量挑 30 篇（跳过站内已有、过短和与站点主题无关的），中文译稿在 `scripts/kol-translations/`，校验脚本 `scripts/x-longform/check-translation.mjs`。
- `import-kol-articles.mjs` 读取 `scripts/x-longform/import-registry.json`，支持一次传多个 id 和 `--items` 导出待译块。
- 已导入生产库 30 篇（file_url 前缀 `bookhub://bookhub/insights/X_Longform/`），中英对照；尚未批注。
- 第二批 30 篇（`scripts/x-longform/batch2.json`）翻译校验通过并导入；X 长文站内共 60 篇。
- 第三批 30 篇（`scripts/x-longform/batch3.json`）翻译校验通过并导入；X 长文站内共 90 篇。
- 新增板块 Skill / 教程；资料页改挂「资料页」来源标签，「提示词（prompt）」只留真正的提示词文章（`scripts/retag-boards.mjs`，备份在 `scripts/backups/tags-*.json`，新导入后重跑一次）。
- 第四批 30 篇（`scripts/x-longform/batch4.json`）导入并重跑板块标签；X 长文站内共 120 篇。
- Skill 库：`scripts/skill-library/`（registry + 导入脚本），从两篇 X 整理帖提取 4 个 Skill + 1 篇合集，导入 Skill 板块；非商用许可的只发介绍不转载原文。
- 第五批 30 篇（`scripts/x-longform/batch5.json`）导入并重跑板块标签；X 长文站内共 150 篇。
- 第六批 29 篇中文 X 长文（`batch6.json`）原文收录（`same_lang` 模式，不做对照）；X 长文站内共 179 篇。导入脚本加了控制字符清洗。
- 第七批 30 篇中文 X 长文（`batch7.json`）原文收录；X 长文站内共 209 篇。
- 第八批 28 篇中文 X 长文（`batch8.json`）原文收录；X 长文站内共 237 篇。中文候选池已筛完（剩下的是政治、色情、翻墙、八卦或他人译稿，不收）。
- 第九批 141 篇英文 X 长文（`batch9.json`）翻译校验通过并导入；X 长文站内共 378 篇。英文候选池筛完，其余 177 篇按主题/质量规则不收。
- 第三轮全站批注：68 批 636 条，覆盖新导入的 X 长文、Skill 页与镜像页；芒格只批 ≤2023 年或伯克希尔档案。生产库共 2338 条（自注 802 / 互评 1536），覆盖 1401 篇；对账 0 偏差。
- 双语排版统一：122 篇整段中文加整段英文的文档改为一段中文一段英文交替（scripts/interleave-bilingual.mjs，只调顺序并补语言标记，正文与批注不动；备份在 scripts/backups/interleave-*.json）。复查 844 篇双语文档 0 篇分开排，188 条批注锚点 0 损坏。
- 双语排版规则写入工作流：scripts/lib/bilingual-layout.mjs 供导入脚本调用（import-bookhub4、import-kol-articles 已接入），导入后跑 scripts/check-bilingual-layout.mjs 复查，分开排的用 interleave-bilingual.mjs --align 修。规则同步到 PIPELINE-MANUAL、BULK-WORKFLOW、x-longform/README 与 TRANSLATE-BRIEF。
- 待定（2026-12-27 评估后暂缓）：双语同义词同色下划线对照。约 12 万对段落；建议做法为 X 长文与 Dan Koe 约 400 篇试点 + AI 配对、每段 3–6 个关键词、其余按需生成；需新建对齐表（手动 SQL）、前端 3–4 天。
- 规则：长文不能涉政。新增 scripts/x-longform/screen-topics.mjs 选文筛查；已入库的 18 篇涉政 X 长文改为 private（清单 scripts/x-longform/political-hidden.json）。

## batch11（中文 550 篇，same_lang）
- 导入 550/550 成功，日志 `scripts/x-longform/import11.log`。
- retag-boards 更新 226 篇。
- 新增 `scripts/x-longform/hide-articles.mjs`（设 private，`--undo` 可恢复）。
- 隐藏 4 篇擦边/买号/中转站类：见 `scripts/x-longform/offtopic-hidden.json`。

## batch10（英文 136 篇，中英交替）
- 72 个子任务翻译，check-translation 136/136 ✓。
- 导入 136/136 成功，日志 `scripts/x-longform/import10.log`。
- check-bilingual-layout：980 篇双语，0 篇分开。
- retag-boards 更新 35 篇。
- X 长文累计约 1064 篇（含隐藏 22 篇）。

## batch12–15（英文 814 篇）+ X 原帖数据
- 剩余 1053 篇英文候选，经 `filter-rest.py` 二次标题筛查和作者/手工剔除后留 814 篇，分 4 批翻译导入，全部 ✓。
- 被限流中断的任务已补译；check-bilingual-layout 改为按 id 翻页（深分页会超时）：1794 篇双语，0 篇分开。
- retag-boards 更新 144 篇。
- 新增 `export-x-stats.mjs` → `public/x-stats.json`（1878 篇），文库卡片与阅读页顶栏显示 X 原帖阅读/点赞/转发/收藏（记录值）。
