// One-off import of the Noah "How to escape the rat race" bilingual article
// into PRODUCTION Supabase, under 洞察 → 成长 → KOL 合集 → Noah | Anti Bear Thesis.
//
// Mirrors scripts/import-buffett-2026.mjs exactly (frontmatter parse,
// splitMarkdown, chapter/paragraph rows, SEED_USER_ID, tags) so the reader
// renders bilingual :::lang blocks identically to the Max KOL article.
//
// Usage: node scripts/import-noah-kol.mjs [--dry]
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const INSIGHTS_DIR = '/Users/hebeihang/Documents/bookhub-4/content/insights';
const SEED_USER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const MAX_BYTES = 45 * 1024 * 1024;
const DRY = process.argv.includes('--dry');

const REL = 'Noah_Anti_Bear_Thesis/KOL合集/How_to_escape_the_rat_race.md';
const AUTHOR_CN = 'Noah | Anti Bear Thesis';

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
    if (km) {
      let v = km[2].trim();
      v = v.replace(/^['"]|['"]$/g, '').replace(/^'(.*)'$/, '$1');
      meta[km[1]] = v;
    }
  }
  return { meta, body: text.slice(m[0].length) };
}
function splitMarkdown(text) {
  const { body } = parseFrontmatter(text);
  const paras = body.trim().split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((c, idx) => ({ content: c, order_index: idx }));
  if (paras.length === 0) paras.push({ content: ' ', order_index: 0 });
  return [{ title: '正文', order_index: 0, paragraphs: paras }];
}

async function main() {
  const file = `${INSIGHTS_DIR}/${REL}`;
  const text = readFileSync(file, 'utf8');
  const { meta } = parseFrontmatter(text);
  const title = meta.title_chs || meta.title || REL.split('/').pop().replace(/\.md$/, '');
  const fileUrl = `bookhub://bookhub/insights/${REL}`;
  const chapters = splitMarkdown(text);
  const paraTotal = chapters.reduce((a, c) => a + c.paragraphs.length, 0);

  console.log(`=== IMPORT NOAH KOL dry=${DRY} ===`);
  console.log(`title: ${title}`);
  console.log(`author: ${AUTHOR_CN}`);
  console.log(`file_url: ${fileUrl}`);
  console.log(`chapters: ${chapters.length}, paragraphs: ${paraTotal}, size: ${statSync(file).size}`);
  if (DRY) { console.log('\nDRY RUN — nothing written.'); return; }

  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: ex } = await sb.from('documents').select('id').eq('file_url', fileUrl).limit(1);
  if (ex?.[0]) { console.log(`\nSKIP (exists): ${title} id=${ex[0].id}`); return; }

  const { data: docRow, error: dbErr } = await sb.from('documents').insert({
    user_id: SEED_USER_ID,
    title,
    description: meta.title || '',
    author: AUTHOR_CN,
    format: 'markdown',
    visibility: 'public',
    folder: null,
    tags: ['insight', 'bookhub'],
    file_url: fileUrl,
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
  console.log(`\nOK: ${title} — ${total} paragraphs (id=${docRow.id})`);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
