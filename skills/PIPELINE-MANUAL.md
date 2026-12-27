# 人物 Skill 批注生产管线 · 使用手册

> 版本 1.2 · 更新 2026-12-26 · 适用项目：Marginia（万物皆可批注）
> 关联文档：[批注协议](./ANNOTATION-PROTOCOL.md) · [上游 Skill 来源与许可](./SOURCES.md) · [进度记录](./PIPELINE-PROGRESS.md) · [审核报告](../docs/AI-ANNOTATION-I18N-AUDIT-REPORT.md)

## 0. 一句话概览

把「站内某人的原创语料」蒸馏成**可核查的 Persona Skill**，再用该 Skill 的洞察去做**自评（`self`）与同领域互评（`peer`）**，最后精确锚定到真实段落、幂等写入生产库。**导入新资料后，重跑增量强化即可让 Skill 随语料持续变强，已发布批注不丢失、不错位。**

```
新资料入库 ──► ① 蒸馏 Skill ──► ② 候选匹配 ──► ③ 精撰与逐字校验 ──► ④ 幂等入库
                  ▲                                  │                    │
                  └────────── reinforce --check / --reinforce ─────────────┘
                                     (manifest.json 基线 + 差异报告)
```

## 1. 环境与凭据

| 项 | 值 |
|---|---|
| Node | 22+（本项目当前跑 v22.23.4） |
| 依赖 | `npm install`（用到 `@supabase/supabase-js`） |
| 生产凭据 | `scripts/.env.production`：`NEXT_PUBLIC_SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY` |
| 本地凭据 | `.env.local`（仅 `annotate-with-skills.mjs --local` 使用） |
| 工作目录 | 所有命令均在仓库根目录执行 |
| 外部模型 | **不依赖**。全链路为确定性本地计算；阶段 ③ 由人工精撰（可后续接 LLM） |

> ⚠️ `scripts/.env.production` 含 service role key，不要提交、不要打印明文。

## 2. 目录与数据契约

| 路径 | 角色 | 谁写入 |
|---|---|---|
| `scripts/skill-pipeline/roster.json` | **唯一配置源**：人物、作者名、领域、颜色、互注关系、时间边界、是否手工精撰 | 人工 |
| `scripts/skill-pipeline/manifest.json` | **语料基线**：每人文档 ID→标题索引、指纹、蒸馏时间、原则数 | `reinforce-skill-pipeline.mjs` |
| `scripts/skill-pipeline/curated-comments.json` | **精撰批注内容源**：36 条（24 条原发布 + 12 条按说话人过滤新原则重审） | 人工 |
| `scripts/skill-pipeline/drafts/generated-<slug>.json` | 阶段 ② 候选证据（**不可直接发布**） | `generate-skill-annotations.mjs` |
| `scripts/skill-pipeline/drafts/new-<slug>.json` | 强化时筛出的「未发布候选」 | `reinforce-skill-pipeline.mjs` |
| `scripts/skill-pipeline/backups/` | 重蒸前的 `insights.json` 备份 | `reinforce-skill-pipeline.mjs` |
| `scripts/skill-annotations/*.json` | **发布规格**：`buffett-munger.json` + `distilled-<slug>.json` | 人工 / `build-curated-annotations.mjs` |
| `scripts/backups/generic-ai-annotations-*.jsonl` | 泛化号清理前全量备份（可回滚） | `cleanup-generic-ai-readers.mjs` |
| `skills/distilled/<slug>/{SKILL.md, insights.json, persona.json}` | 蒸馏产出：原则、原文出处、账号人设 | `distill-person-skills.mjs` |
| `skills/distilled/INDEX.md` | 全量蒸馏索引（始终反映全部人物，不受 `--only` 截断） | `distill-person-skills.mjs` |
| `skills/*.md` + `skills/{warren-buffett,buffett-framework,charlie-munger,buffett-munger-evidence}/` | 抓取自 GitHub 的上游 Skill 资产 | 人工抓取，见 `SOURCES.md` |

**`curated-comments.json` 单条格式**（`document` / `paragraph_hint` / `persona` 自足，`ref` 仅作溯源，因此草稿下标漂移不会破坏已发布内容）：

```json
{
  "ref": "generated-duan-yongping.json#0",
  "mode": "self",
  "persona": "duan-yongping",
  "document": "bookhub://bookhub/insights/Duan_Yongping/理念/做对的事.md",
  "paragraph_hint": "In 2011, Alibaba CEO D",
  "highlight": "when you discover an error, correct it ASAP regardless of cost being always minimal",
  "comment": "我讲「做对的事」时反复举这个例子……",
  "comment_en": "I keep coming back to this example when I talk about 'doing the right things.' ..."
}
```

**发布规格单条格式**（`scripts/skill-annotations/*.json`）：

```json
{
  "persona": "duan-yongping",
  "mode": "self",
  "document": "bookhub://...",
  "paragraph_hint": "段落前 20 字，用于消除同文重复段落歧义",
  "highlight": "paragraph.content 中逐字出现的片段",
  "comment": "中文批注正文（不含免责后缀，入库脚本自动追加）",
  "comment_en": "英文原语重写版（可选；有则前端显示「中文 / EN」切换）"
}
```

## 3. 标准作业流程（SOP）

### SOP A · 新资料导入后强化已有 Skill（最常用）

1. **导入新资料**：用项目现有 `scripts/import-*.mjs` 将新文档写入生产库（`visibility='public'`、`status='published'`，标题不含「资料页」或 `index`，否则会被蒸馏过滤）。
2. **检查语料变化**（只读，不写任何文件）：

```bash
node scripts/reinforce-skill-pipeline.mjs --check
```

输出表格列出每位人物的语料文档数、增量、原则数、**新增文档标题**、是否需重蒸。若 `新增文档合计：0 篇` 则可停在这里。

3. **执行强化**（可单人 `--only <slug>`，也可全量）：

```bash
node scripts/reinforce-skill-pipeline.mjs --reinforce --only duan-yongping
# 或全量：
node scripts/reinforce-skill-pipeline.mjs --reinforce
```

该命令自动完成：
- 备份旧 `insights.json` 到 `scripts/skill-pipeline/backups/<slug>.insights.before-<ts>.json`
- 重跑 ① 蒸馏，更新 `skills/distilled/<slug>/{SKILL.md, insights.json, persona.json}` 与 `INDEX.md`
- 重跑 ② 候选匹配，产生 `drafts/generated-<slug>.json`
- 运行 `build-curated-annotations.mjs --dry-run`，**逐字校验所有已发布精撰批注仍有效**
- 筛出未发布候选 → `drafts/new-<slug>.json`
- 合并更新 `manifest.json` 基线（`--only` 不会截断其他人的基线）

4. **从新候选中挑精撰**：打开 `drafts/new-<slug>.json`，把值得写的新洞察按第 2 节格式追加到 `curated-comments.json`（务必带上 `document` / `paragraph_hint` / `persona`；`ref` 填来源草稿下标即可）。
5. **校验并发布**：

```bash
node scripts/build-curated-annotations.mjs --dry-run
node scripts/build-curated-annotations.mjs
node scripts/annotate-with-skills.mjs --dry-run
node scripts/annotate-with-skills.mjs
node scripts/reconcile-annotation-counts.mjs
```

6. **复核基线并留痕**：`node scripts/reinforce-skill-pipeline.mjs --check` 应显示 `语料无变化，无需重蒸`；随后在 `skills/PIPELINE-PROGRESS.md` 的「变更日志」追加一行（新语料数、新原则数、新增批注数）。

> 若只想用新词典/新参数重蒸、语料并无变化：加 `--force`，如
> `node scripts/reinforce-skill-pipeline.mjs --reinforce --force --only elad-gil`。
> 批量重蒸建议**不带 `--only`**，以保持蒸馏阶段跨作者 IDF 一致性。

---

### SOP B · 新增一位人物

1. 在 `scripts/skill-pipeline/roster.json` 的 `persons` 追加一条：

```json
{
  "slug": "new-person",
  "username": "ai_skill_newperson",
  "display_name": "新人物",
  "author_keys": ["站内 documents.author 字段值"],
  "domain": "business-investing",
  "role": "身份 · 视角标签",
  "color": "#XXXXXX",
  "emoji": "🎯",
  "skill": "distilled:new-person-corpus",
  "skill_source": "distilled:marginia-corpus",
  "time_boundary": "以站内公开文本为界；不替本人对新事件表态",
  "curated_annotations": false,
  "peers": ["buffett", "munger"]
}
```

2. 确保同领域 `peers` 已在 roster 中，且 `domain` 属于 `domains` 字典。
3. 跑蒸馏 + 候选：`node scripts/distill-person-skills.mjs --only new-person` → `node scripts/generate-skill-annotations.mjs --only new-person`。
4. 检查 `skills/distilled/new-person/SKILL.md`，确认原则有原文出处、无版式噪音；再按 SOP A 第 4–5 步精撰并发布。
5. 更新基线：`node scripts/reinforce-skill-pipeline.mjs --snapshot`。

> 前端无需新增组件：`annotate-with-skills.mjs` 动态加载 `skills/distilled/*/persona.json`，`ai_metadata.is_simulated_persona` 自动触发「Skill 批注」徽章与免责提示；当批注带 `comment_en` 时，`annotation-card.tsx` 在展开态显示「中文 / EN」切换（迁移见 `supabase/migrations/20261226000000_annotation_comment_en.sql`）。

#### 访谈语料的说话人过滤（可选配置，推荐用于访谈/播客人物）

若某作者的语料是多人访谈转录（段落形如 `:::lang chs Elon Musk: ... :::`、`EM: ... CA: ...`），在 `roster.json` 对应人物下加：

```json
"speaker_filter": {
  "allow": ["Elon Musk", "EM", "MUSK"],
  "strip_filler": true,
  "drop_leading_unattributed": true
},
"extra_stop_en": ["think", "well", "yeah", "probably", "got", "like"],
"extra_stop_zh": ["知道", "事实上", "觉得"],
"concept_lexicon": ["first principles", "reusable", "starship", "ai safety", "compute"]
```

- `allow`：本人说话人白名单（大小写/空格不敏感）；非白名单说话人（采访者、嘉宾）整段丢弃，`>>` 与段内其他说话人切换点之后的内容截断。
- `drop_leading_unattributed`：丢弃无说话人标记的粘连转录，避免把采访者提问当成本人观点。
- `strip_filler`：仅在概念统计与洞察打分时剥离 `um/uh/you know/I mean`、重复词与舞台标记，`quote` 引文仍保留原文以便逐字核查；同时提高判断句与领域概念词的权重。
- `extra_stop_en` / `extra_stop_zh` / `concept_lexicon`：仅对该人物生效的扩展停用词与领域概念词表；开启 `speaker_filter` 时，原则标题只取有概念锚点的聚类，避免 `think × got × probably` 类口语标题。
- 蒸馏脚本 `distill-person-skills.mjs` 与候选生成器 `generate-skill-annotations.mjs` 共用同一套白名单；`insights.json` 会记录 `speaker_filter` 快照，`SKILL.md` 会写明归属边界。
- 重蒸命令：`node scripts/distill-person-skills.mjs --only <slug>` → `node scripts/generate-skill-annotations.mjs --only <slug>` → `node scripts/reinforce-skill-pipeline.mjs --snapshot`。已发布精撰批注不受影响。

---

### SOP C · 巴菲特 / 芒格手工精撰批注

这两位使用 GitHub 上游 Skill（`roster.json` 中 `curated_annotations: true`），不走规则草稿，内容源是 `scripts/skill-annotations/buffett-munger.json`：

```bash
node scripts/annotate-with-skills.mjs --dry-run
node scripts/annotate-with-skills.mjs
```

修改 JSON 后重跑即可；脚本会清理 `ai_skill_buffett` / `ai_skill_munger` 的旧批注并整批重插，不触碰其他人。

---

### SOP D · 全量重跑（重建所有 Skill + 校验发布）

```bash
node scripts/distill-person-skills.mjs
node scripts/generate-skill-annotations.mjs
node scripts/build-curated-annotations.mjs --dry-run
node scripts/annotate-with-skills.mjs --dry-run
node scripts/annotate-with-skills.mjs
node scripts/reconcile-annotation-counts.mjs
node scripts/reinforce-skill-pipeline.mjs --snapshot
```

> `generate-skill-annotations.mjs` 只处理 `curated_annotations !== true` 的人物；`--only` 同理。

## 4. 四阶段脚本速查

| 阶段 | 脚本 | 参数 | 输入 | 输出 | 写库 |
|---|---|---|---|---|---|
| ① 蒸馏 | `distill-person-skills.mjs` | `--only <slug>` | roster + 生产库本人段落 | `skills/distilled/*/` + `INDEX.md` | 否 |
| ② 候选 | `generate-skill-annotations.mjs` | `--only <slug>` | `insights.json` + 生产库段落 | `drafts/generated-<slug>.json` | 否 |
| ③ 精撰校验 | `build-curated-annotations.mjs` | `--dry-run` | `curated-comments.json` + drafts + 生产库 | `scripts/skill-annotations/distilled-<slug>.json` | 否 |
| ④ 入库 | `annotate-with-skills.mjs` | `--dry-run` / `--local` | `scripts/skill-annotations/*.json` + `persona.json` | Supabase profiles / annotations | **是** |
| 强化 | `reinforce-skill-pipeline.mjs` | `--check` / `--snapshot` / `--reinforce` / `--only` / `--force` | roster + manifest + 生产库 | 备份、重蒸、新候选、基线 | 仅通过调用 ④ |
| 对账 | `reconcile-annotation-counts.mjs` | — | `annotations` 实际行数 | 修正 documents/paragraphs 计数 | **是** |
| 历史清理 | `cleanup-generic-ai-readers.mjs` | `--dry-run` / `--backup <path>` / `--keep-roles` | 泛化 AI 账号 | 备份 jsonl + 删除旧账号 | **是（一次性）** |

## 5. 质量红线

1. **证据锚定**：每条原则附真实《文档名》+ 段落序号；每条批注的 `highlight` 必须是目标段落逐字子串（脚本强校验 `content.indexOf(highlight) >= 0`）。
2. **不发布草稿**：`drafts/generated-*.json` 与 `new-*.json` 只是候选证据，**禁止**直接拷进 `scripts/skill-annotations/` 发布——规则生成的文本会有模板腔与概念错配。
3. **self / peer 按正文署名**：以文章实际署名作者为准，不以 `documents.author` 字段为准（如《2014 Vice Chairman's Thoughts》归在巴菲特名下，但署名 Charles Munger → 芒格 `self`、巴菲特 `peer`）。
4. **时间边界**：不替已故人物（芒格 2023-11-28 后）表态；不把后来认知穿越回当年自注。
5. **免责后缀**：入库脚本自动给每条批注追加 `（AI 依据公开资料与 Skill 模拟，非本人原话）`，英文版追加 `(AI simulation based on public materials and Skill, not the person's actual words)`，并写入 `ai_metadata.disclaimer`；禁止伪造本人原话。
6. **同领域优先**：`peers` 只在相近领域内配置，不强行让投资人物评自我成长文章。
7. **一人一段**：同一人物不重复批注同一段落；同一段允许两位人物形成「自注 + 互注」对话。

## 6. 幂等、触发器和回滚

- 生产库有触发器 `update_annotation_counts()`，**增删改批注会自动维护 `documents.annotation_count` 与 `paragraphs.annotation_count`**。任何脚本都**不要手工加减**这两个字段；如发现偏差，跑 `reconcile-annotation-counts.mjs` 按真实行数对账。
- `annotate-with-skills.mjs` 幂等策略：只删除自己拥有的 `ai_skill_*` 账号的批注后整批重插；连续重跑次数稳定，不影响真人用户。
- `reinforce-skill-pipeline.mjs` 每次重蒸前备份 `insights.json`；回滚只需 `cp scripts/skill-pipeline/backups/<slug>.insights.before-<ts>.json skills/distilled/<slug>/insights.json` 后重跑 `--snapshot`。
- 44 个泛化 AI 号（2682 条模板批注）的删除备份在 `scripts/backups/generic-ai-annotations-2026-12-25T06-48-15-048Z.jsonl`，需要时可按行恢复。

## 7. 故障排查

| 症状 | 原因 | 处理 |
|---|---|---|
| `paragraphs: canceling statement due to statement timeout` | Supabase 偶发语句超时 | 直接重跑；`build-curated-annotations.mjs` 用 45s fetch 超时 + 3 次重试 + 4 文档/500 行分批，`annotate-with-skills.mjs` 用 45s + 3 次重试 + 10 文档/1000 行分批 |
| `hint matched N paragraphs`（N≠1） | `paragraph_hint` 不够唯一 | 把 hint 加长到段落前 20–30 字，或用该段特有的连续片段 |
| `highlight not found verbatim` | 目标段落变动 / 抄写有全半角或空格差异 | 从生产库重新复制逐字片段；中文引号 `’` 与英文 `'` 必须一致 |
| 重生成草稿后 `ref` 下标对不上 | ② 的输出顺序变化 | 现有 36 条已带 `document` / `paragraph_hint` / `persona` 自足字段，不受影响；新增条目务必填这三字段 |
| `INDEX.md` 只剩一个人 | 旧版 `--only` 会覆盖索引 | 已修复为全量扫描；重跑任意 `distill-person-skills.mjs` 即恢复 |
| `--check` 把其他人报成「新增」 | 旧版 `--only` 覆盖 manifest | 已改为合并写入；跑 `--snapshot` 重建完整基线 |
| `annotation_count` 与真实批注数不符 | 旧脚本手工加减与触发器叠加 | `node scripts/reconcile-annotation-counts.mjs` |
| 前端没显示「Skill 批注」徽章 | `ai_metadata.is_simulated_persona` 缺失 | 检查 `persona.json` 与 `annotate-with-skills.mjs` 的 profiles upsert |

## 8. 后续扩展位

- **接入 LLM 自动化阶段 ③**：当前人工精撰质量最高。若接入外部模型，输入应为「原则原句 + 真实出处 + 目标段落 + `self`/`peer` 约束」，输出仍须经 `build-curated-annotations.mjs` 逐字校验后才能进 `curated-comments.json`。
- **上游 Skill 版本跟进**：`skills/SOURCES.md` 记录了 GitHub 仓库与抓取日期；上游更新时可只替换对应目录，再重跑 `annotate-with-skills.mjs`。
- **跨语言批注**：`generate-skill-annotations.mjs` 已内置中英概念别名对齐（`CONCEPT_ALIASES`），扩词表即可覆盖更多双语作者。


## 双语排版规则（所有抓取 / 翻译 / 导入都适用）
- 中英双语正文必须「一段中文、一段英文」交替：`:::lang chs` 中文段 `:::` → `:::lang eng` 对应英文段 `:::` → 下一对。
- 不允许整篇中文块 + 整篇英文块分开排。图片、视频、代码等共享内容用 `:::lang common`，跟在所属段落后面。
- 原文本来就是中文的长文按原文收录（不做对照）；只有一侧写完（如「English translation pending」）时不硬配。
- 导入脚本已内置：`import-bookhub4.mjs`、`import-kol-articles.mjs` 导入前都会过 `scripts/lib/bilingual-layout.mjs` 的 `interleaveMarkdown()`。
- 每次导入后必须复查：
  ```bash
  NO_PROXY='*' node scripts/check-bilingual-layout.mjs        # 退出码 1 = 有分开排的文档
  NO_PROXY='*' node scripts/interleave-bilingual.mjs --align  # 只调段落顺序、补语言标记，正文和批注不动
  ```
