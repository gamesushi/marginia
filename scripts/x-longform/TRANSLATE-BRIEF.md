# X 长文翻译任务书

仓库根目录：`/Users/hebeihang/DEV/book/marginia`（shell 先 cd 过去）。**不要连数据库，不要改其他文件。**

## 输入
`scripts/x-longform/items/<id>.json`：`{ id, title, items: [{ i, kind, text }] }`。
`kind` 为 `text`（正文块，可能带 `# `、`## `、`- `、`1. `、`> ` 前缀和 `[文字](链接)`）或 `markdown`（代码 / 提示词 / 表格块）。

## 输出
`scripts/kol-translations/<id>.json`：

```json
{
  "title_chs": "中文标题",
  "description": "一句话中文简介（40–90 字，说清这篇讲什么、给谁看）",
  "translations": { "<i>": "该块的中文译文", "...": "..." }
}
```

## 规则
- 每个 item 的 `i` 都要有一条译文，键是字符串形式的 `i`。
- 忠实、通顺的简体中文。不删减，不加评论，不总结。
- 保留块前缀（`# `、`## `、`- `、`1. `、`> `），保留 Markdown 格式（粗体、斜体）。
- 链接写成 `[中文文字](原链接)`，**URL 一字不改**。
- `markdown` 块：表格就翻成中文表格（保留 `|` 结构）；代码或提示词不要翻，只写一句中文说明它是什么（如「以下是作者使用的提示词原文。」）。
- 人名、公司名、产品名第一次出现可保留英文，后面用通行中文译名或原文。数字、单位、日期照抄。
- 日文原文同样译成简体中文。
- 写文件请用脚本（如 Python `json.dump(..., ensure_ascii=False)`），避免手写 JSON 转义出错。长文可分几次追加写入同一个字典再保存。

## 自检
```
node scripts/x-longform/check-translation.mjs <id> [<id> ...]
```
全部 ✓ 才算完成。最后只回复：每篇 id、块数、是否 ✓。
