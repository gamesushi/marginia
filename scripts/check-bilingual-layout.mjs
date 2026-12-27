/**
 * check-bilingual-layout.mjs — 只读：找出中英分开排（不是一段中文一段英文交替）的双语文档
 * 每次抓取 / 翻译 / 导入之后都要跑。发现分开排时退出码为 1，并写出
 * scripts/skill-pipeline/bulk/lang-separated.json，接着跑：
 *   node scripts/interleave-bilingual.mjs --align
 * 规则说明见 scripts/lib/bilingual-layout.mjs。
 */
import fs from 'fs';
const env = Object.fromEntries(fs.readFileSync('scripts/.env.production', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.SUPABASE_SERVICE_ROLE_KEY;
async function all(path) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let j;
    for (let a = 0; a < 4; a++) {
      try {
        const r = await fetch(`${U}/rest/v1/${path}`, { headers: { apikey: K, Authorization: `Bearer ${K}`, Range: `${from}-${from + 999}`, 'Range-Unit': 'items' }, signal: AbortSignal.timeout(60000) });
        j = await r.json(); if (Array.isArray(j)) break;
      } catch {}
    }
    out.push(...j); if (j.length < 1000) break;
  }
  return out;
}
const rows = [];
for (const [lang, pat] of [['c', 'chs'], ['e', 'eng']]) {
  const r = await all(`paragraphs?select=document_id,chapter_id,order_index&content=like.${encodeURIComponent(`:::lang ${pat}*`)}&order=id`);
  for (const x of r) rows.push({ ...x, lang });
  console.error(lang, r.length);
}
const chapters = await all('chapters?select=id,order_index,paragraph_count');
const chCount = new Map(chapters.map((c) => [c.id, c.paragraph_count]));
const chOrder = new Map(chapters.map((c) => [c.id, c.order_index]));
const byDoc = new Map();
for (const r of rows) { if (!byDoc.has(r.document_id)) byDoc.set(r.document_id, []); byDoc.get(r.document_id).push(r); }
const docs = await all('documents?select=id,title,author,file_url');
const meta = new Map(docs.map((d) => [d.id, d]));
const bad = [];
for (const [id, list] of byDoc) {
  list.sort((a, b) => (chOrder.get(a.chapter_id) ?? 0) - (chOrder.get(b.chapter_id) ?? 0) || a.order_index - b.order_index);
  // 每个语言块覆盖的段落数 = 到下一个语言块开头（同章）或章末的距离
  const size = { c: 0, e: 0 }, blocks = { c: 0, e: 0 };
  for (let i = 0; i < list.length; i++) {
    const x = list[i], nx = list[i + 1];
    const end = nx && nx.chapter_id === x.chapter_id ? nx.order_index : (chCount.get(x.chapter_id) ?? x.order_index + 1);
    size[x.lang] += Math.max(1, end - x.order_index); blocks[x.lang]++;
  }
  if (!blocks.c || !blocks.e) continue;
  let sw = 0; for (let i = 1; i < list.length; i++) if (list[i].lang !== list[i - 1].lang) sw++;
  const avg = (size.c + size.e) / (blocks.c + blocks.e);
  // 分开排：大块（平均每块 >4 段）且切换次数很少
  if (avg > 4 && sw <= 6) bad.push({ id, sw, blocks, size, avg: +avg.toFixed(1), ...meta.get(id) });
}
const src = {};
for (const b of bad) { const k = (b.file_url || '').split('/').slice(0, 5).join('/'); src[k] = (src[k] || 0) + 1; }
console.log('bilingual docs', [...byDoc.values()].filter((l) => l.length >= 6).length, 'separated', bad.length);
console.log(Object.entries(src).sort((a, b) => b[1] - a[1]));
fs.writeFileSync('scripts/skill-pipeline/bulk/lang-separated.json', JSON.stringify(bad, null, 1));
for (const b of bad.slice(0, 15)) console.log(b.avg, JSON.stringify(b.blocks), b.sw, b.author, '|', b.title.slice(0, 40), '|', b.file_url);
if (bad.length) process.exitCode = 1;
