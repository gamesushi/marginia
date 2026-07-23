// Backfill parser: for every public document that has no chapters yet,
// download the file from Storage, split it into chapters/paragraphs, and
// write them to the `chapters` + `paragraphs` tables.
//
// RUN LOCALLY — never on Vercel.
// Requires scripts/.env.local with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
//
// Usage:
//   node scripts/parse-existing.mjs
//
// Safe to re-run: skips documents that already have chapters.

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// ---- load env ----
const envPath = new URL('./.env.local', import.meta.url);
const raw = readFileSync(envPath, 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// ---- pretty titles for insights (filename -> readable zh title) ----
const INSIGHT_TITLES = {
  '20260626_Anthropic_and_Claude': 'Anthropic 与 Claude 深度解析',
  '20260626_OpenAI': 'OpenAI 深度解析',
  '20260627_a16z_SequoiaCapital_YCombinator_Stripe': 'a16z、红杉、YC、Stripe 商业逻辑精读',
  '20260627_十字路口Crossing_42章经': '十字路口 Crossing · 42章经',
  '20260627_张小珺商业访谈录': '张小珺商业访谈录',
};

// ---- splitters (mirror src/lib/parsers) ----
function sha256(str) {
  return createHash('sha256').update(str, 'utf8').digest('hex');
}

function splitMarkdown(text) {
  // strip YAML frontmatter
  let body = text;
  const fm = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) body = body.slice(fm[0].length);
  // split by ## headings
  const parts = body.split(/^##\s+(.+)$/m).slice(1);
  const chapters = [];
  let order = 0;
  for (let i = 0; i < parts.length; i += 2) {
    const title = parts[i].trim() || `章节 ${order + 1}`;
    const content = (parts[i + 1] || '').trim();
    const paras = content
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((c, idx) => ({ content: c, order_index: idx }));
    if (paras.length === 0) paras.push({ content: content || ' ', order_index: 0 });
    chapters.push({ title, order_index: order++, paragraphs: paras });
  }
  if (chapters.length === 0) {
    chapters.push({
      title: '正文',
      order_index: 0,
      paragraphs: [{ content: body.trim() || ' ', order_index: 0 }],
    });
  }
  return chapters;
}

function splitTxt(text) {
  // try Chinese chapter markers: 第X章 / 第X节 / Chapter X
  const lines = text.split(/\r?\n/);
  const re = /^\s*(第[一二三四五六七八九十百千\d]+[章回节卷]|Chapter\s+\d+)\b/;
  const boundaries = [];
  lines.forEach((l, i) => {
    if (re.test(l)) boundaries.push(i);
  });
  let chapters = [];
  if (boundaries.length > 0) {
    for (let b = 0; b < boundaries.length; b++) {
      const start = boundaries[b];
      const end = b + 1 < boundaries.length ? boundaries[b + 1] : lines.length;
      const title = lines[start].trim().slice(0, 60);
      const body = lines.slice(start + 1, end).join('\n').trim();
      const paras = body
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((c, idx) => ({ content: c, order_index: idx }));
      if (paras.length) chapters.push({ title, order_index: chapters.length, paragraphs: paras });
    }
  }
  if (chapters.length === 0) {
    // auto-split by ~2000 chars to keep paragraphs manageable
    const chunks = [];
    let cur = '';
    for (const para of text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)) {
      if ((cur + para).length > 2000) {
        if (cur) chunks.push(cur);
        cur = para;
      } else cur += (cur ? '\n\n' : '') + para;
    }
    if (cur) chunks.push(cur);
    chapters = chunks.map((c, i) => ({
      title: `第 ${i + 1} 段`,
      order_index: i,
      paragraphs: [{ content: c, order_index: 0 }],
    }));
  }
  if (chapters.length === 0) {
    chapters.push({ title: '正文', order_index: 0, paragraphs: [{ content: text.trim() || ' ', order_index: 0 }] });
  }
  return chapters;
}

function splitContent(format, text) {
  if (format === 'markdown') return splitMarkdown(text);
  if (format === 'txt') return splitTxt(text);
  // epub: we don't have an epub parser in Node here; leave unparsed for now
  return null;
}

// ---- main ----
async function main() {
  // 1. fetch all public docs
  const { data: docs, error } = await sb
    .from('documents')
    .select('id, title, format, folder, file_url')
    .eq('visibility', 'public');
  if (error) throw error;
  console.log(`Found ${docs.length} public documents`);

  let done = 0;
  let skipped = 0;
  let noParser = 0;

  for (const doc of docs) {
    // skip if already parsed
    const { count } = await sb
      .from('chapters')
      .select('*', { count: 'exact', head: true })
      .eq('document_id', doc.id);
    if (count > 0) {
      skipped++;
      continue;
    }

    if (!['markdown', 'txt'].includes(doc.format)) {
      // epub/pdf handled elsewhere or by client; skip server-side
      noParser++;
      continue;
    }

    // derive storage path from public URL
    const url = new URL(doc.file_url);
    const path = decodeURIComponent(url.pathname.split('/documents/')[1]);
    if (!path) {
      console.warn(`SKIP no path: ${doc.title}`);
      continue;
    }
    const { data: blob, error: dlErr } = await sb.storage
      .from('documents')
      .download(path);
    if (dlErr || !blob) {
      console.warn(`SKIP download fail ${doc.title}: ${dlErr?.message}`);
      continue;
    }
    const text = await blob.text();
    const chapters = splitContent(doc.format, text);
    if (!chapters) {
      noParser++;
      continue;
    }

    // pretty title for insights
    let newTitle = null;
    if (doc.folder === 'insights' && INSIGHT_TITLES[doc.title]) {
      newTitle = INSIGHT_TITLES[doc.title];
    }

    // write chapters + paragraphs in a transaction-ish batch
    for (const ch of chapters) {
      const { data: chRow, error: chErr } = await sb
        .from('chapters')
        .insert({
          document_id: doc.id,
          order_index: ch.order_index,
          title: ch.title,
          paragraph_count: ch.paragraphs.length,
        })
        .select('id')
        .single();
      if (chErr) {
        console.error(`CH FAIL ${doc.title}/${ch.title}: ${chErr.message}`);
        continue;
      }
      const paraRows = ch.paragraphs.map((p) => ({
        chapter_id: chRow.id,
        document_id: doc.id,
        order_index: p.order_index,
        content: p.content,
        content_hash: sha256(p.content),
        word_count: p.content.length,
      }));
      const { error: pErr } = await sb.from('paragraphs').insert(paraRows);
      if (pErr) {
        console.error(`PARA FAIL ${doc.title}: ${pErr.message}`);
      }
    }

    // update title if needed
    if (newTitle) {
      await sb.from('documents').update({ title: newTitle }).eq('id', doc.id);
    }

    done++;
    if (done % 10 === 0) console.log(`  ...parsed ${done}`);
  }

  console.log(`\nDONE. parsed=${done} skipped(already)=${skipped} noParser(epub/pdf)=${noParser}`);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
