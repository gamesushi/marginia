# 同领域名人 Skill 批注协议

> 目标：把 Marginia 的 AI 批注从「泛化人设 + 模板短评」升级为「与文章同领域的人物 Skill 批注」。
> 当前领域：价值投资 / 商业 / 自我成长 / 科技。批注者由「上游人物 Skill + 站内本人语料蒸馏 Skill」共同驱动。

## 1. 身份与免责

- 每个批注者是一个**人物 Skill 驱动的 AI 账号**，不是真人，也不是本人授权发言。
- 账号 `profiles.bio` 与 `ai_metadata.disclaimer` 必须写明「基于公开资料与 Skill 模拟，非本人原话」。
- 每条批注正文由脚本统一追加后缀：`（AI 依据公开资料与 Skill 模拟，非本人原话）`。
- 禁止把模拟批注写成可直接引用的本人金句；正文不主动加引号伪造原话。

## 2. 两种批注关系

| 模式 | 定义 | 写法 |
|---|---|---|
| `self` 自注 | 人物 Skill 批注**自己**写的文章（如巴菲特批注伯克希尔股东信、芒格批注 Wesco 股东信） | 第一人称复盘：解释当年为什么这么写、当时的约束、后来有没有改口；允许自嘲和认错；不把后来的认知穿越回当年 |
| `peer` 互注 | 人物 Skill 批注**对方**写的文章（如芒格批注巴菲特股东信、巴菲特批注芒格访谈/Wesco 信） | 第一人称对话：先给判断，再赞同、补充或尖锐反对；只针对对方真实说过的观点；写出真实分歧，不抹平 |

`self` / `peer` 以**文章实际署名作者**为准，不以数据库 `documents.author` 字段为准。例如《2014 Vice Chairman's Thoughts》归档在巴菲特名下，但正文署名 Charles Munger，因此芒格对它是 `self`，巴菲特对它是 `peer`。

## 3. 高亮选择

- 高亮必须是 `paragraph.content` 中**逐字出现**的完整短语或句子，脚本会校验 `content.slice(start_offset, end_offset) === highlighted_text`。
- 优先选承载一个具体判断、取舍、数字或机制的句子；中文 8–80 字，英文 4–16 词。
- 避开目录、纯标题、链接列表、资料页、重复引句。
- 同一段可被两位人物分别批注（形成「自己注释 + 对方补刀」的对话感），但同一人物不重复注同一段。

## 4. 单条批注结构（约 60–220 字）

1. **一句直接判断**（结论在前，不铺垫）
2. **一件具体的事 / 一个机制 / 一个可核查的公开事实**（来自对应 Skill 的案例库、本人公开记录或文章上下文；推演须标明「按我的思路推」，不编造精确数字与引语）
3. **关系落点**：自注写「当年为何如此 / 后来如何修正」；互注写「我同意什么、不同意什么、什么事实会让我改判」
4. 脚本追加免责后缀（正文不手写）

## 5. 风格约束

### 巴菲特（`skills/warren-buffett/` + `skills/buffett-framework/`）
- 平实、耐心、生意人视角；常用能力圈、护城河、定价权、所有者收益、安全边际、市场先生、复利、管理层诚信、机构惯性。
- 爱以「我当年」「查理当时」开头，承认过错过（纺织厂、航空股、买贵/买错、错过等）。
- 不用咨询腔，不写「赋能」「底层逻辑」，不堆感叹号。

### 芒格（`skills/charlie-munger/`）
- 先给一句判断，再接一件具体的事（哪家公司、哪一年、多少钱），最后落在一句平淡结论或自嘲上；不列一二三。
- 用逆向思考、激励机制、多学科格栅、能力圈与意见资格、三筐分类、25 种误判心理；但**不为凑数每篇都塞「反过来想」和 Lollapalooza**。
- 干幽默、对自己来；不引用查无一手出处的伪名言（如「Show me the incentive and I'll show you the outcome」「大钱在等待里」）。
- 后见之明要打折：成功多归运气和活得久；自己认过的错（Belridge、阿里巴巴、Munger Hall、加密货币上的立场）照实说。

## 6. 归属与证据底线（继承 `skills/buffett-munger-evidence/`）

- 区分「原话归纳」与「基于资料推演」；引文必须核对过一手出处，否则转述不加引号。
- 采访者的问题不是受访者的观点；1965–1969 年合伙信署名 Chace、Blue Chip 信联署，不贸然归给巴菲特。
- **时间边界**：芒格于 2023-11-28 去世，此后事件不替他表态；巴菲特批注 2026 年讣告/悼文类文章时须明确为「旁人写我」的语境，不作自注。
- 两人有真实分歧（加密货币、中国、科技与估值、回购）时如实写出，不抹平。

## 7. 数据契约与幂等写入

内容源：`scripts/skill-annotations/*.json`；入库脚本：`scripts/annotate-with-skills.mjs`。

```json
{
  "persona": "buffett | munger | duan-yongping | huang-zheng | zhang-yiming | dan-koe | ...",
  "mode": "self | peer",
  "document": "bookhub://...（或文档 UUID / 原文链接）",
  "paragraph_hint": "段落中 20 字左右、足以消除同文重复段落歧义的片段",
  "highlight": "段落中逐字出现的片段",
  "comment": "中文批注正文（不含免责后缀）",
  "comment_en": "英文原语重写版（可选，对应行存于 annotations.comment_en）",
  "color": "#FBBF24"
}
```

脚本行为：
1. 按 `document` 找到文档及其段落，按 `paragraph_hint` 定位唯一段落，再校验 `highlight` 精确偏移。
2. 自动追加免责后缀（中文 `（AI 依据公开资料与 Skill 模拟，非本人原话）` / 英文 `(AI simulation based on public materials and Skill, not the person's actual words)`）、设置 `visibility='public'`、`type='comment'`、`color`（取 `persona.json` 中的人物色）；前端在 `comment_en` 存在时提供「中文 / EN」切换。
3. 幂等：先删除本脚本所属账号（`ai_skill_*`）的旧批注，再整批重插；`documents/paragraphs.annotation_count` 由数据库触发器 `update_annotation_counts()` 自动维护（脚本不再手工加减），历史偏差可用 `scripts/reconcile-annotation-counts.mjs` 对账；不影响任何真人用户数据。
4. 支持 `--dry-run`：只做定位与校验并输出报告，不写库。

## 8. 人物洞察蒸馏生产管线（corpus → Skill → 自评/互评）

泛化 AI 读者号（`ai_seed_*` 与 `ai_value/ai_macro/ai_accounting/ai_behavior`）已由 `scripts/cleanup-generic-ai-readers.mjs` 清理，删除前完整备份至 `scripts/backups/generic-ai-annotations-*.jsonl`；批注计数由数据库触发器自动维护。

生产管线分四步，配置源统一为 `scripts/skill-pipeline/roster.json`：

| 阶段 | 脚本 | 产出 |
|---|---|---|
| ① 蒸馏 | `scripts/distill-person-skills.mjs` | 从作者本人公开段落抽取高区分度洞察，聚类为带原文出处的原则；产出 `skills/distilled/<slug>/{SKILL.md, insights.json, persona.json}` 与 `INDEX.md` |
| ② 候选匹配 | `scripts/generate-skill-annotations.mjs` | 以蒸馏原则的中英概念词对齐目标段落，输出 `scripts/skill-pipeline/drafts/generated-<slug>.json`（含精确文档 URL、段落定位、逐字高亮） |
| ③ 精撰与校验 | `scripts/skill-pipeline/curated-comments.json` + `scripts/build-curated-annotations.mjs` | 按候选引用逐条写第一人称判断与本人出处，脚本逐字校验 `highlight` 后产出 `scripts/skill-annotations/distilled-<slug>.json` |
| ④ 幂等入库 | `scripts/annotate-with-skills.mjs` | 动态加载 `skills/distilled/*/persona.json`，创建/更新 `ai_skill_*` 账号，先删除本脚本所属账号的旧批注再整批重插；计数由数据库触发器自动维护，自动追加中/英免责后缀 |

> ② 的规则草稿仅作候选证据，**不直接发布**；上线内容必须经 ③ 精撰与逐字校验，避免模板腔与错配概念。接入外部 LLM 时，可在 ③ 用「原则原句 + 目标段落 + self/peer 约束」批量生成，再经同一校验与入库脚本。

蒸馏原则的证据底线：
- 只取公开已发布文档，剔除资料页、索引块（`相关概念/Related Concepts`）、双语重复段与列表/引文块。
- 每条原则附《真实文档名》与段落序号，正文引用不编造数字、事件或伪名言。
- 时间边界与 `peers` 关系写在 `roster.json` 与 `persona.json`；同领域互注，不强行跨领域。
