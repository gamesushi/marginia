# Marginia 人物 Skill 资产 · 来源与许可

本目录存放用于「同领域名人 Skill 批注」的人物 Skill。全部为**抓取自 GitHub 的开源 Agent Skill**，按上游仓库原样保留（含 `SKILL.md`、参考文档、许可证），不做改写；批注任务专属的执行规则另见 [ANNOTATION-PROTOCOL.md](./ANNOTATION-PROTOCOL.md)。

> 重要：这些 Skill 是基于公开资料提炼的**视角模拟工具**，不是巴菲特或芒格本人，也不是其授权发言。所有生成的批注必须携带 AI 模拟标识，不得冒充本人原话。

| 本地目录 | 上游仓库 | 版本 / 抓取日期 | 用途 | 许可 |
|---|---|---|---|---|
| `warren-buffett/` | https://github.com/wuwangzhang1216/warren-buffett-skill | v1.0.1，研究截止 2026-12-01，抓取 2026-12-25 | **巴菲特主 Skill**：证据政策、能力圈、护城河、所有者收益、资本配置、案例库、来源目录 | MIT（原创内容；引用的股东信/财报适用各自权利条款） |
| `buffett-framework/` | https://github.com/Qiyd81/buffett-skills | 抓取 2026-12-25 | **巴菲特分析框架补充**：8 问快筛、护城河五类型、管理层三维评估、估值三法、四条卖出标准、行业手册 | 上游仓库未提供 LICENSE 文件；仅作内部参考，未转载正文入产品 |
| `charlie-munger/` | https://github.com/alchaincyf/munger-skill | v2.0.0（女娲.skill 蒸馏），抓取 2026-12-25 | **芒格主 Skill**：第一人称思维操作系统、8 招式、6 心智模型、17 张案例卡、25 种误判心理学、表达 DNA、常见误读与边界 | MIT © 2026 Huashu (花叔) |
| `buffett-munger-evidence/` | https://github.com/muhaibao/buffett-munger-evidence-skill | v0.3.2，抓取 2026-12-25 | **双人归属与证据规则**：区分巴菲特/芒格各自观点、原话核验、反例检索、时间边界（芒格 2023-11-28 后不代为表态） | MIT |

## 取舍说明

- 另考察了 `VictorVVedtion/trading-skills`（68 位交易大师，含 `warren-buffett`，偏交易择时与风控门槛），与股东信批注场景不契合，未收录。
- 芒格 Skill 的 `SKILL.md` 末尾「版本检查」节为 Claude Code 场景设计，在本项目中作为静态资产使用，不执行。
- 上游 Skill 面向「回答问题」，本项目新增 [ANNOTATION-PROTOCOL.md](./ANNOTATION-PROTOCOL.md) 将其转换为「针对段落写批注」的执行协议。

## 2026-12-26 增补（全站批注工作流）

均抓取自 `alchaincyf` 名下 [女娲.skill](https://github.com/alchaincyf/nuwa-skill) 蒸馏的人物 Skill，MIT © 2026 Huashu (花叔)；已去除 `assets/` 与图片，保留 `SKILL.md`、`references/`、`examples/`、`LICENSE`。

| 本地目录 | 上游仓库 | 用途 |
|---|---|---|
| `zhang-yiming-skill/` | https://github.com/alchaincyf/zhang-yiming-skill | 张一鸣：补强站内蒸馏版（组织 / 产品 / 全球化 / 人才） |
| `elon-musk-skill/` | https://github.com/alchaincyf/elon-musk-skill | 马斯克：补强站内蒸馏版（工程 / 成本 / 第一性原理） |
| `naval-skill/` | https://github.com/alchaincyf/naval-skill | 新增互评人物：自我成长领域（杠杆 / 特定知识） |
| `taleb-skill/` | https://github.com/alchaincyf/taleb-skill | 新增互评人物：财经领域（风险 / 反脆弱） |
| `karpathy-skill/` | https://github.com/alchaincyf/karpathy-skill | 新增互评人物：科技与 AI 领域 |
| `paul-graham-skill/` | https://github.com/alchaincyf/paul-graham-skill | 新增互评人物：创业 / 写作 |

新增 4 位人物的账号定义在 `skills/upstream-personas/<slug>/persona.json`（仅 peer 模式，站内无其本人语料，不做蒸馏）。
