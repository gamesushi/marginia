# Marginia 设计文档集

> Marginia — AI 驱动的知识发现、阅读、收藏与研究平台。
> AI 先阅读，用户后阅读：回答「什么值得我读」，而不是「我订阅了什么」。

本目录是 Marginia 的完整产品与工程设计，基于对 `BestBlogs/`（参考项目）的深度分析产出。
只借鉴其设计思想、系统架构、工作流与数据模型；不复制品牌、文案、UI 与实现代码。

## 文档索引

| 文档 | 内容 | 对应交付物 |
|---|---|---|
| [01-bestblogs-analysis.md](01-bestblogs-analysis.md) | BestBlogs 架构分析报告 | 1 |
| [02-product-architecture.md](02-product-architecture.md) | Marginia 产品架构设计 + 系统架构图 | 2, 3 |
| [03-data-model.md](03-data-model.md) | 数据库 ER 图 + 全量表设计（PostgreSQL） | 4 |
| [04-api-design.md](04-api-design.md) | API 设计（OpenAPI 7 模块）+ MCP Server | 5 |
| [05-pages-permissions.md](05-pages-permissions.md) | 页面结构设计 + 权限/订阅体系设计 | 6, 7 |
| [06-ai-workflows.md](06-ai-workflows.md) | AI Workflow + 六维评分 + Topic 系统 + 聚类 + 推荐系统 | 8, 9, 10 |
| [07-engineering-plan.md](07-engineering-plan.md) | 项目目录结构 + MVP 拆分 + 路线图 + Sprint 规划 + 工程初始化方案 | 11–15 |

## 一页速览

```
外部来源 (RSS/Newsletter/YouTube/Podcast/X/Web)
   ↓ Crawling Service（Playwright / Firecrawl / Crawl4AI）
内容流水线：抓取 → 正文提取 → AI 初筛 → 六维评分 → 摘要/观点/金句 → 翻译 → 六维标签 → Topic 聚类 → 事件聚合
   ↓
精选池（Public Quality Pool，Marginia 的核心内容资产）
   ↓                                    ↓
内容大厅（免登录）                      开放调用层（OpenAPI / MCP / RSS）
  精选 · 最新 · 热门 · Topic · 分类 · 搜索
   ↓
我的空间（登录 / Pro）
  我的订阅 · 我的阅读 · 我的早报 · 我的回顾 · Library
   ↓
AI 横切能力：阅读助手（Summarize/Explain/Ask/Translate/Compare/Timeline/MindMap）· 沉浸式翻译 · 可解释推荐
```

## 三条不可破坏的边界（继承自 BestBlogs 的经验）

1. **公共/私有可见性红线**：用户私有订阅源的内容永不进入内容大厅、公共搜索、公共 API。
2. **服务端是权限唯一真相**：Free/Pro 门禁、配额、可见性全部由后端领域服务集中守门，前端只做体验 gating。
3. **可解释个性化**：每条推荐必须携带 `candidateSource / selectionReason / personalized / fallbackApplied` 四个解释字段；不做黑盒投喂，不开放手动调权。

## 与现有 margin 代码库的关系

当前 `book/margin` 仓库中已有一个批注平台（Next.js 16 + Supabase，Document/Chapter/Paragraph + 段落偏移批注）。
本设计将其视为 **Library / 批注引擎的既有资产**：Marginia 的「高亮、笔记、划线」能力可以复用其段落定位模型。
工程初始化方案（07 文档 §6）给出两种落地路径的对比与推荐。
