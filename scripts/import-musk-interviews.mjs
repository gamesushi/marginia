// Import Elon Musk Archive Interviews (198 long-form conversations) into
// PRODUCTION Supabase as one document per interview, with :::lang chs / eng
// blocks so the reader's language switch works like the rest of the library.
//
// Sources:
//   scripts/musk-interviews-index.json       — archive index (198 entries)
//   scripts/musk-interviews/<id>.json         — cached en + archive zh transcript
//   scripts/musk-interview-translations/<id>.json — local translations where
//                                                 archive has no zh text
//   scripts/musk-interview-titles-zh.json     — Chinese titles
//
// Usage:
//   node scripts/import-musk-interviews.mjs --dry
//   node scripts/import-musk-interviews.mjs --limit 5
//   node scripts/import-musk-interviews.mjs --refresh
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const DRY = process.argv.includes('--dry');
const REFRESH = process.argv.includes('--refresh');
const LIMIT_ARG = process.argv.indexOf('--limit');
const LIMIT = LIMIT_ARG >= 0 ? Number(process.argv[LIMIT_ARG + 1]) || 0 : 0;
const ONLY_ARG = process.argv.indexOf('--only');
const ONLY = ONLY_ARG >= 0 ? process.argv[ONLY_ARG + 1] : null;

const SEED_USER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const TAGS = ['采访', '马斯克'];
const TODAY = new Date().toISOString().slice(0, 10);
const ARCHIVE = 'https://elonmuskarchive.org';

const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Missing production credentials in scripts/.env.production');
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

function sha256(s) { return createHash('sha256').update(s, 'utf8').digest('hex'); }
function paragraphsOf(text) {
  return (text || '').split('\n').map((s) => s.trim()).filter(Boolean);
}
function clean(s) {
  // Transcript text is one paragraph per line; strip anything that could
  // accidentally open a frontmatter / heading / language fence.
  return String(s || '').replace(/\r/g, '').replace(/^:::lang\b.*$/gm, '').trim();
}

const index = JSON.parse(readFileSync(new URL('./musk-interviews-index.json', import.meta.url), 'utf8'));
const entries = index.entries || index;
const titlesZh = JSON.parse(readFileSync(new URL('./musk-interview-titles-zh.json', import.meta.url), 'utf8'));

function buildMarkdown(entry, en, zh) {
  const titleZh = titlesZh[entry.id] || entry.title;
  const fullTitle = `马斯克访谈｜${titleZh}（${entry.date}）`;
  const sourceLabel = entry.sourceLabel || entry.source || 'Elon Musk Archive';
  const pageUrl = entry.pageUrl || entry.url || `${ARCHIVE}/video/${entry.id}`;
  const out = [
    '---',
    `title_chs: ${fullTitle}`,
    `title: ${entry.title}`,
    'type: article',
    'author: 埃隆·马斯克',
    `date: '${entry.date}'`,
    'publish: true',
    `last_checked: '${TODAY}'`,
    'related: []',
    '---',
    '',
    '## 访谈信息',
    '',
    ':::lang common',
    `资料来源：Elon Musk Archive（${ARCHIVE}）。本篇长访谈发表于 ${entry.date}，原始出处：${sourceLabel}。`,
    ':::',
    '',
    ':::lang common',
    `[查看档案页面](${pageUrl})`,
    ':::',
    '',
    '## 访谈正文',
    '',
  ];

  const n = Math.max(en.length, zh.length);
  for (let i = 0; i < n; i++) {
    if (zh[i]) out.push(':::lang chs', zh[i], ':::', '');
    if (en[i]) out.push(':::lang eng', en[i], ':::', '');
  }
  return { md: out.join('\n').trim() + '\n', fullTitle };
}

/** Split generated Markdown into chapters, then language-tagged paragraphs. */
function splitMarkdown(text) {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '');
  const parts = body.split(/^##\s+(.*)$/m);
  const chapters = [];
  for (let i = 1; i < parts.length; i += 2) {
    const title = (parts[i] || '').trim();
    const section = (parts[i + 1] || '').trim();
    if (!section) continue;
    const paragraphs = section.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean)
      .map((content, order_index) => ({ content, order_index }));
    if (paragraphs.length) chapters.push({ title, order_index: chapters.length, paragraphs });
  }
  return chapters;
}

async function importOne(entry) {
  const cachePath = new URL(`./musk-interviews/${entry.id}.json`, import.meta.url);
  if (!existsSync(cachePath)) throw new Error(`missing cache ${entry.id}`);
  const j = JSON.parse(readFileSync(cachePath, 'utf8'));
  const en = paragraphsOf(j.en).map(clean);
  let zh = paragraphsOf(j.zh).map(clean);

  const trPath = new URL(`./musk-interview-translations/${entry.id}.json`, import.meta.url);
  if (!zh.length) {
    if (!existsSync(trPath)) throw new Error(`missing translation ${entry.id}`);
    const tr = JSON.parse(readFileSync(trPath, 'utf8'));
    zh = Array.from({ length: en.length }, (_, i) => clean(tr[String(i)]));
    if (zh.some((s) => !s)) throw new Error(`incomplete translation ${entry.id}`);
  }
  if (!en.length) throw new Error(`empty transcript ${entry.id}`);

  const { md, fullTitle } = buildMarkdown(entry, en, zh);
  const chapters = splitMarkdown(md);
  const paraTotal = chapters.reduce((a, c) => a + c.paragraphs.length, 0);
  if (process.argv.includes('--dump')) {
    console.log(`\n--- ${entry.id} ---\n${md.slice(0, 1800)}`);
  }
  if (DRY) return { id: entry.id, dry: true, paraTotal };
  const fileUrl = `bookhub://bookhub/insights/Elon_Musk/采访/${entry.id}.md`;

  const { data: existing } = await sb.from('documents').select('id').eq('file_url', fileUrl).limit(1);
  if (existing?.[0] && !REFRESH) {
    return { id: entry.id, skipped: true, docId: existing[0].id, paraTotal };
  }

  if (existing?.[0]) {
    const docId = existing[0].id;
    await sb.from('paragraphs').delete().eq('document_id', docId);
    await sb.from('chapters').delete().eq('document_id', docId);
    const { error: upErr } = await sb.from('documents').update({
      title: fullTitle,
      description: `${entry.date} · ${entry.sourceLabel || 'Elon Musk Archive'} · 中英双语全文`,
      tags: TAGS,
      file_size: Buffer.byteLength(md),
      chapter_count: chapters.length,
      is_parsed: true,
    }).eq('id', docId);
    if (upErr) throw new Error(`refresh ${entry.id}: ${upErr.message}`);
    await insertChapters(docId, chapters);
    return { id: entry.id, refreshed: true, docId, paraTotal };
  }

  const { data: doc, error: docErr } = await sb.from('documents').insert({
    user_id: SEED_USER_ID,
    title: fullTitle,
    description: `${entry.date} · ${entry.sourceLabel || 'Elon Musk Archive'} · 中英双语全文`,
    author: '埃隆·马斯克',
    format: 'markdown',
    visibility: 'public',
    folder: null,
    tags: TAGS,
    file_url: fileUrl,
    file_size: Buffer.byteLength(md),
    language: 'zh',
    is_parsed: true,
    chapter_count: chapters.length,
  }).select('id').single();
  if (docErr) throw new Error(`insert ${entry.id}: ${docErr.message}`);
  await insertChapters(doc.id, chapters);
  return { id: entry.id, docId: doc.id, paraTotal };
}

async function insertChapters(docId, chapters) {
  for (const ch of chapters) {
    const { data: chRow, error: chErr } = await sb.from('chapters').insert({
      document_id: docId,
      order_index: ch.order_index,
      title: ch.title,
      paragraph_count: ch.paragraphs.length,
    }).select('id').single();
    if (chErr) throw new Error(`chapter ${chErr.message}`);
    const rows = ch.paragraphs.map((p) => ({
      chapter_id: chRow.id,
      document_id: docId,
      order_index: p.order_index,
      content: p.content,
      content_hash: sha256(p.content),
      word_count: p.content.length,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error: pErr } = await sb.from('paragraphs').insert(rows.slice(i, i + 500));
      if (pErr) throw new Error(`paragraphs ${pErr.message}`);
    }
  }
}

async function main() {
  console.log(`=== IMPORT MUSK INTERVIEWS dry=${DRY} refresh=${REFRESH} limit=${LIMIT} only=${ONLY || '-'} ===`);
  let list = entries;
  if (ONLY) list = list.filter((e) => e.id === ONLY);
  if (LIMIT) list = list.slice(0, LIMIT);
  let ok = 0, skipped = 0, paras = 0;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    try {
      const r = await importOne(e);
      if (r.skipped) skipped++; else ok++;
      paras += r.paraTotal || 0;
      if ((i + 1) % 10 === 0 || i === list.length - 1) {
        console.log(`[${i + 1}/${list.length}] imported=${ok} skipped=${skipped} paragraphs=${paras} last=${e.id}`);
      }
    } catch (err) {
      console.error(`FAIL ${e.id}: ${err.message}`);
      process.exit(1);
    }
  }
  console.log(`\nDONE imported=${ok} skipped=${skipped} paragraphs=${paras}`);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
