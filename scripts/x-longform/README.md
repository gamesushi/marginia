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

## 三、以后补抓作者的其他长文
```bash
node scripts/x-longform/author-queue.mjs            # 看到期作者
node scripts/x-longform/author-queue.mjs --js       # 生成浏览器脚本（打开 /<handle>/articles 收集）
# 浏览器运行 → 合并下载的 candidates → fetch-x-articles.mjs
node scripts/x-longform/author-queue.mjs --mark h1,h2
```
补抓间隔：最高阅读 ≥1000 万每 7 天，≥100 万每 14 天，其余每 30 天。
