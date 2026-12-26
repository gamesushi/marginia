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
