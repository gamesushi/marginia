# 全站批注工作流（按标签路由到同领域人物 Skill）

> 版本 1.0 · 2026-12-26 · 关联：[PIPELINE-MANUAL](./PIPELINE-MANUAL.md) · [ANNOTATION-PROTOCOL](./ANNOTATION-PROTOCOL.md)

## 路由规则（`scripts/skill-pipeline/tag-routing.json`）
| 领域 | 文章标签 / 作者 | 批注人物池 |
|---|---|---|
| 财经 / 商业 / 投资 | 财经、商业；财经 KOL | 巴菲特、芒格、段永平、黄峥、张一鸣、塔勒布 |
| 个人成长 / 创作 | 个人成长、成长、传播；Dan Koe | Dan Koe、纳瓦尔、保罗·格雷厄姆 |
| 科技 / AI / 创业 | AI、采访、提示词；马斯克、Elad Gil | 马斯克、Elad Gil、卡帕西、保罗·格雷厄姆 |

- 作者本人在池里 → 本人 `self`，再配 1 位同领域 `peer`。
- 作者不在池里 → 两位 `peer`。
- 「资料页」外站镜像：一律 `peer`，且需 ≥3 个干净正文段落才批注。
- 2024 年后的文章不分配芒格。

## 流程
1. `node scripts/plan-bulk-annotations.mjs` 生成批次（`bulk/batches/`，每批 ≤6 篇）；`--stats` 只看统计。
2. 子智能体按 `scripts/skill-pipeline/bulk/BRIEF.md` 写 `bulk/out/out-NNN.json`。
3. `node scripts/validate-bulk-annotations.mjs [--batch NNN] [--merge]` 离线校验（逐字高亮、唯一段落、双语、引语须在原文、免责不手写、芒格时间边界），通过才合并成 `skill-annotations/bulk-NNN.json`。
4. `node scripts/annotate-with-skills.mjs --dry-run` → 正式发布（先插新、后删旧）→ `node scripts/reconcile-annotation-counts.mjs`。

## 新增人物 Skill（上游 MIT，见 SOURCES.md）
张一鸣、马斯克（补强）；纳瓦尔、塔勒布、卡帕西、保罗·格雷厄姆（新增，仅 peer，账号定义在 `skills/upstream-personas/`）。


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
