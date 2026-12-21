// One-off import of Elad Gil's X Article "AI 10X acceleration in 2027"
// — Chinese/English bilingual — into PRODUCTION Supabase.
//
// Source: https://x.com/eladgil/status/2133665154470683001 (X Article
// 2133660391771426816). The cached fxtwitter payload lives in
// scripts/x-articles/fx_2133665154470683001.json; the bilingual markdown is
// stored in bookhub-4/content/insights/Elad_Gil/KOL合集/.
//
// Tags (tag mode, per user request): 洞察 / KOL 合集 / AI / Elad Gil.
//
// Usage: node scripts/import-eladgil-kol.mjs [--dry] [--refresh]
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const DRY = process.argv.includes('--dry');
const REFRESH = process.argv.includes('--refresh');
const SEED_USER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';

const INSIGHTS_DIR = '/Users/hebeihang/Documents/bookhub-4/content/insights';
const REL = 'Elad_Gil/KOL合集/AI_10X_acceleration_in_2027.md';
const FILE_URL = `bookhub://bookhub/insights/${REL}`;
const TITLE = 'AI 在 2027 年加速 10 倍';
const DESCRIPTION = 'Elad Gil 对 2027 年 AI 趋势的 30+ 条判断：指数型公司、智能体集群、理解/部署鸿沟、网络安全、生物医药、AI 品味与时间错位。中英双语，附原文链接。';
const AUTHOR = 'Elad Gil';
const TAGS = ['洞察', 'KOL 合集', 'AI', 'Elad Gil', 'insight', 'bookhub'];

const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Missing production credentials in scripts/.env.production');

function sha256(s) { return createHash('sha256').update(s, 'utf8').digest('hex'); }
function parseFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const km = line.match(/^([a-zA-Z_]+):\s*(.*)$/);
    if (km) meta[km[1]] = km[2].trim().replace(/^['"]|['"]$/g, '');
  }
  return { meta, body: text.slice(m[0].length) };
}

// Single chapter, blank-line separated paragraphs. `:::lang` fences are
// re-grouped by the reader's buildRenderUnits (identical to the Max/Deniz
// KOL articles). Inline `## 章节标题` lines render as Markdown headings.
function splitMarkdown(text) {
  const { body } = parseFrontmatter(text);
  const paras = body.trim().split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((content, order_index) => ({ content, order_index }));
  if (paras.length === 0) paras.push({ content: ' ', order_index: 0 });
  return [{ title: '', order_index: 0, paragraphs: paras }];
}

async function main() {
  const file = `${INSIGHTS_DIR}/${REL}`;
  const text = readFileSync(file, 'utf8');
  const chapters = splitMarkdown(text);
  const paraTotal = chapters.reduce((a, c) => a + c.paragraphs.length, 0);

  console.log('=== IMPORT ELAD GIL KOL dry=' + DRY + ' ===');
  console.log('title: ' + TITLE);
  console.log('author: ' + AUTHOR);
  console.log('tags: ' + TAGS.join(', '));
  console.log('file_url: ' + FILE_URL);
  console.log('chapters: ' + chapters.length + ', paragraphs: ' + paraTotal + ', size: ' + statSync(file).size);
  if (DRY) { console.log('\nDRY RUN — nothing written.'); return; }

  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: ex } = await sb.from('documents').select('id').eq('file_url', FILE_URL).limit(1);
  if (ex?.[0]) {
    if (!REFRESH) { console.log(`\nSKIP (exists): id=${ex[0].id} (use --refresh to rebuild)`); return; }
    const { error: delErr } = await sb.from('documents').delete().eq('id', ex[0].id);
    if (delErr) { console.error(`refresh delete failed: ${delErr.message}`); process.exit(1); }
    console.log(`REFRESH: removed old document ${ex[0].id}`);
  }

  const { data: docRow, error: dbErr } = await sb.from('documents').insert({
    user_id: SEED_USER_ID,
    title: TITLE,
    description: DESCRIPTION,
    author: AUTHOR,
    format: 'markdown',
    visibility: 'public',
    folder: null,
    tags: TAGS,
    file_url: FILE_URL,
    file_size: statSync(file).size,
    language: 'zh',
    is_parsed: true,
    chapter_count: chapters.length,
  }).select('id').single();
  if (dbErr) { console.error(`DB FAIL: ${dbErr.message}`); process.exit(1); }

  let total = 0;
  for (const ch of chapters) {
    const { data: chRow, error: chErr } = await sb.from('chapters').insert({
      document_id: docRow.id, order_index: ch.order_index, title: ch.title,
      paragraph_count: ch.paragraphs.length,
    }).select('id').single();
    if (chErr) { console.error(`chapter fail: ${chErr.message}`); continue; }
    const rows = ch.paragraphs.map((p) => ({
      chapter_id: chRow.id, document_id: docRow.id, order_index: p.order_index,
      content: p.content, content_hash: sha256(p.content), word_count: p.content.length,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error: pErr } = await sb.from('paragraphs').insert(rows.slice(i, i + 500));
      if (pErr) { console.error(`paragraphs fail [${i}]: ${pErr.message}`); process.exit(1); }
    }
    total += rows.length;
  }
  console.log(`\nOK: ${TITLE} — ${total} paragraphs (id=${docRow.id})`);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
