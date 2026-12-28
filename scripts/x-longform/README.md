# X 高阅读长文 · 抓取与作者补抓

> 2026-12-26 建立。只抓取、不入库；入库走现有 `scripts/import-kol-articles.mjs`（需先写中文译稿）。

## 文件
| 文件 | 内容 |
|---|---|
| `candidates.json` | 待抓的推文 id（浏览器搜索或作者「文章」页收集） |
| `articles.json` | 长文索引：标题、作者、阅读 / 点赞 / 收藏、语言、日期、字数、`high_read` |
| `authors.json` | 作者档案：简介、粉丝、网站、已抓长文 id、`best_views`、`crawl`（上次 / 下次补抓） |
| `../x-articles/fx_<id>.json` | 长文全文原始数据（fxtwitter），`extract-x-article.mjs` 与 `import-kol-articles.mjs` 直接读 |

「高阅读」= 阅读量 ≥ 5 万（`--min-views` 可改）。

## 一、搜高阅读长文（需已登录 x.com 的浏览器）
在 x.com 搜索页运行收集脚本，搜索词形如 `url:x.com/i/article min_faves:2000 lang:en`，
滚动收集带「文章」标记的推文 id，下载为 `marginia-x-candidates.json`，合并进 `candidates.json`。

## 二、抓全文与作者
```bash
NO_PROXY='*' node scripts/x-longform/fetch-x-articles.mjs
```

## 二·五、导入并复查双语排版
```bash
NO_PROXY='*' node scripts/import-kol-articles.mjs <id> [<id> ...]
NO_PROXY='*' node scripts/check-bilingual-layout.mjs || NO_PROXY='*' node scripts/interleave-bilingual.mjs --align
NO_PROXY='*' node scripts/retag-boards.mjs
```

## 三、以后补抓作者的其他长文
```bash
node scripts/x-longform/author-queue.mjs            # 看到期作者
node scripts/x-longform/author-queue.mjs --js       # 生成浏览器脚本（打开 /<handle>/articles 收集）
# 浏览器运行 → 合并下载的 candidates → fetch-x-articles.mjs
node scripts/x-longform/author-queue.mjs --mark h1,h2
```
补抓间隔：最高阅读 ≥1000 万每 7 天，≥100 万每 14 天，其余每 30 天。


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


## 选文规则：长文不能涉政
- 不收：政治、选举、政党与领导人、战争与地缘冲突、国际关系、贸易战与关税政策、移民与族群议题、政治评论；也不收色情、八卦、翻墙/VPN、绕过平台规则、币圈喊单。
- 宏观经济、债务周期、央行数据这类纯经济分析可以收；拿不准就不收。
- 选文前先跑筛查，命中的逐篇人工确认：
  ```bash
  node scripts/x-longform/screen-topics.mjs --file <候选 id 列表.json>
  ```
- 已入库但涉政的文章改为 `visibility='private'`（不删，批注保留），清单在 `scripts/x-longform/political-hidden.json`。

## X 原帖数据（阅读 / 点赞 / 转发 / 收藏）
- 每次导入后跑：`NO_PROXY='*' node scripts/x-longform/export-x-stats.mjs`，写 `public/x-stats.json`（按 document id）。
- 文库卡片和阅读页顶栏读这个文件显示原帖数据；数值是抓取时的记录，不是实时。
- 更新文件后要重新部署才生效。
