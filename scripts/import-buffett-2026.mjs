// One-off import of 4 newly-fetched Buffett documents (2025 letter + 2026 obituary set)
// into PRODUCTION Supabase. Idempotent: skips docs whose file_url already exists.
//
// Mirrors scripts/import-bookhub4.mjs exactly (frontmatter parse, splitMarkdown,
// chapter/paragraph rows, SEED_USER_ID, tags) so the reader renders identically.
//
// Usage: node scripts/import-buffett-2026.mjs
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SOURCE = '/Users/hebeihang/Documents/bookhub-4/content';
const INSIGHTS_DIR = `${SOURCE}/insights`;
// Production owner of the existing Buffett documents (differs from local seed user).
const SEED_USER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const MAX_BYTES = 45 * 1024 * 1024;

// Production credentials from scripts/.env.production
const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Missing production credentials in scripts/.env.production');
console.log('Target:', url);
const sb = createClient(url, key);

function sha256(s) {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}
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
  const raw = body.trim();
  const paras = raw.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((c, idx) => ({ content: c, order_index: idx }));
  if (paras.length === 0) paras.push({ content: ' ', order_index: 0 });
  return [{ title: '正文', order_index: 0, paragraphs: paras }];
}

// The four files to import (relative to insights/)
const FILES = [
  'Warren_Buffett/Berkshire_Hathaway_Letters/2025_Letter_to_Berkshire_Shareholders.md',
  'Warren_Buffett/News_Releases/2026_Thanksgiving_Message.md',
  'Warren_Buffett/News_Releases/2026_Official_Obituary.md',
  'Warren_Buffett/News_Releases/2026_Tribute_Great_American.md',
  'Max_The_Chart_Guy/KOL合集/How_to_grow_on_X_from_zero.md',
];
const PERSON_CN = {
  Warren_Buffett: '沃伦·巴菲特',
  Max_The_Chart_Guy: 'Max | The Chart Guy',
};

async function main() {
  let ok = 0, skip = 0, fail = 0;
  for (const rel of FILES) {
    const file = `${INSIGHTS_DIR}/${rel}`;
    const text = readFileSync(file, 'utf8');
    const { meta } = parseFrontmatter(text);
    const title = meta.title_chs || meta.title || rel.split('/').pop().replace(/\.md$/, '');
    const person = rel.split('/')[0];
    const cnName = PERSON_CN[person] || person;
    const fileUrl = `bookhub://bookhub/insights/${rel}`;

    const { data: ex } = await sb.from('documents').select('id').eq('file_url', fileUrl).limit(1);
    if (ex?.[0]) {
      console.log(`SKIP (exists): ${title}`);
      skip++;
      continue;
    }
    if (statSync(file).size > MAX_BYTES) {
      console.warn(`SKIP >45MB: ${file}`);
      fail++;
      continue;
    }

    const { data: docRow, error: dbErr } = await sb.from('documents').insert({
      user_id: SEED_USER_ID,
      title,
      description: '',
      author: cnName,
      format: 'markdown',
      visibility: 'public',
      folder: null,
      tags: ['insight', 'bookhub'],
      file_url: fileUrl,
      file_size: statSync(file).size,
      language: 'zh',
      is_parsed: true,
      chapter_count: 1,
    }).select('id').single();
    if (dbErr) {
      console.error(`DB FAIL ${title}: ${dbErr.message}`);
      fail++;
      continue;
    }

    const chapters = splitMarkdown(text);
    let paraTotal = 0;
    for (const ch of chapters) {
      const { data: chRow, error: chErr } = await sb.from('chapters').insert({
        document_id: docRow.id,
        order_index: ch.order_index,
        title: ch.title,
        paragraph_count: ch.paragraphs.length,
      }).select('id').single();
      if (chErr) { console.error(`  chapter fail: ${chErr.message}`); continue; }
      const paraRows = ch.paragraphs.map((p) => ({
        chapter_id: chRow.id,
        document_id: docRow.id,
        order_index: p.order_index,
        content: p.content,
        content_hash: sha256(p.content),
        word_count: p.content.length,
      }));
      const { error: pErr } = await sb.from('paragraphs').insert(paraRows);
      if (pErr) console.error(`  paragraphs fail: ${pErr.message}`);
      else paraTotal += paraRows.length;
    }
    console.log(`OK: ${title} — ${paraTotal} paragraphs (id=${docRow.id})`);
    ok++;
  }
  console.log(`\nDONE ok=${ok} skip=${skip} fail=${fail}`);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
