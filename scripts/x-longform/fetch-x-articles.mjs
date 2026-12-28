/**
 * fetch-x-articles.mjs — 抓取 X 长文（X Articles）与作者信息（不写数据库）
 *
 * 输入：scripts/x-longform/candidates.json  [{ id, handle, q?, source? }]
 *        （由浏览器在 x.com 搜索 / 作者 Articles 页收集）
 * 处理：逐条调用 api.fxtwitter.com/status/<id>，只保留真正的 X Article，
 *        阅读量 ≥ --min-views（默认 50000）的才算「高阅读」。
 * 输出：
 *   scripts/x-articles/fx_<id>.json          原始 payload（与 import-kol-articles.mjs 共用）
 *   scripts/x-longform/articles.json         长文索引：标题、作者、阅读/点赞/收藏、日期、字数
 *   scripts/x-longform/authors.json          作者档案：简介、粉丝、已抓文章、下次补抓时间
 *
 * 用法：
 *   node scripts/x-longform/fetch-x-articles.mjs [--min-views 50000] [--refresh]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const FX_DIR = join(HERE, '..', 'x-articles');
const argv = process.argv;
const MIN_VIEWS = argv.includes('--min-views') ? Number(argv[argv.indexOf('--min-views') + 1]) : 50000;
const REFRESH = argv.includes('--refresh');
mkdirSync(FX_DIR, { recursive: true });

const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : d);
const candidates = readJson(join(HERE, 'candidates.json'), []);
const articles = readJson(join(HERE, 'articles.json'), {});
const authors = readJson(join(HERE, 'authors.json'), {});
// 已确认不是长文的 id 记下来，下次不再请求
const NOT_ART = new Set(readJson(join(HERE, 'not-articles.json'), []));
const saveAll = () => { writeFileSync(join(HERE, 'articles.json'), JSON.stringify(articles, null, 1)); writeFileSync(join(HERE, 'authors.json'), JSON.stringify(authors, null, 1)); writeFileSync(join(HERE, 'not-articles.json'), JSON.stringify([...NOT_ART])); };
const sleep = (t) => new Promise((r) => setTimeout(r, t));

async function fx(id) {
  const cache = join(FX_DIR, `fx_${id}.json`);
  if (existsSync(cache) && !REFRESH) return JSON.parse(readFileSync(cache, 'utf8'));
  for (let a = 0; a < 3; a++) {
    try {
      const r = await fetch(`https://api.fxtwitter.com/status/${id}`, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'marginia-reader/1.0' } });
      if (r.status === 429) { await sleep(10000 * (a + 1)); continue; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j.tweet?.article) writeFileSync(cache, JSON.stringify(j, null, 1));
      return j;
    } catch (e) { if (a === 2) throw e; await sleep(3000); }
  }
  return null;
}

function articleText(a) {
  return (a.content?.blocks || []).map((b) => b.text || '').join('\n');
}

let kept = 0, notArticle = 0, low = 0, failed = 0;
let seen = 0;
for (const c of candidates) {
  if (articles[c.id] && !REFRESH) continue;
  if (NOT_ART.has(c.id)) { notArticle++; continue; }
  const wasCached = existsSync(join(FX_DIR, `fx_${c.id}.json`));
  if (++seen % 100 === 0) { saveAll(); console.log(`progress ${seen}`); }
  try {
    const j = await fx(c.id);
    const t = j?.tweet;
    if (!t?.article) { notArticle++; if (j) NOT_ART.add(c.id); continue; }
    const text = articleText(t.article);
    const words = (text.match(/[A-Za-z]+/g) || []).length + (text.match(/[\u4e00-\u9fff]/g) || []).length;
    const au = t.author || {};
    const rec = {
      id: t.id, url: t.url, title: t.article.title, handle: au.screen_name, author: au.name,
      lang: t.lang, created_at: t.article.created_at || t.created_at,
      views: t.views ?? null, likes: t.likes, bookmarks: t.bookmarks, retweets: t.retweets,
      words, blocks: (t.article.content?.blocks || []).length,
      high_read: (t.views ?? 0) >= MIN_VIEWS, found_by: c.source || c.q || 'search',
      fetched_at: new Date().toISOString(),
    };
    if (!rec.high_read) low++;
    articles[rec.id] = rec;
    const key = (au.screen_name || c.handle || '').toLowerCase();
    const prev = authors[key] || { article_ids: [], crawl: { status: 'pending', last_crawled: null, next_crawl: null } };
    authors[key] = {
      ...prev,
      handle: au.screen_name, name: au.name, id: au.id, url: au.url,
      description: au.description, location: au.location, website: au.website?.url || null,
      followers: au.followers, following: au.following, joined: au.joined, avatar_url: au.avatar_url,
      article_ids: [...new Set([...(prev.article_ids || []), rec.id])],
      best_views: Math.max(prev.best_views || 0, rec.views || 0),
      updated_at: new Date().toISOString(),
    };
    kept++;
  } catch (e) { failed++; console.log(`✗ ${c.id} ${e.message}`); }
  if (!wasCached || REFRESH) await sleep(1200);
}

saveAll();
const hi = Object.values(articles).filter((a) => a.high_read);
console.log(`candidates ${candidates.length} · articles ${kept} (high-read ≥${MIN_VIEWS}: ${hi.length} total) · below threshold ${low} · not article ${notArticle} · failed ${failed}`);
console.log(`authors ${Object.keys(authors).length}`);
