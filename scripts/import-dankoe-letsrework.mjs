// One-off import of 3 newly-translated Dan Koe articles from
// https://dankoe.letsrework.com (found missing vs the existing 261-article set).
//
// Mirrors scripts/import-dankoe.mjs exactly (## Meta parse, splitWall,
// splitMarkdown, chapter/paragraph rows, OWNER_ID, tags) so the reader and
// library grouping render identically. The only difference: file_url uses the
// real letsrework.com article URL (idempotent dedup key), not chesterlee.cn.
//
// Usage: node scripts/import-dankoe-letsrework.mjs [--dry]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SOURCE = fileURLToPath(new URL('../content/dankoe/letsrework', import.meta.url));
const OWNER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const AUTHOR = 'Dan Koe';
const FOLDER = 'Dan Koe';
const CATEGORY = 'business';

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry');

// Production credentials (same file used by import-buffett-2026.mjs).
function loadEnv() {
  const env = {};
  const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
    if (process.env[k]) env[k] = process.env[k];
  }
  return env;
}

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

function splitWall(text, { threshold = 300, target = 200, max = 320 } = {}) {
  const chars = [...text];
  if (chars.length <= threshold) return [text];
  const sents = [];
  let cur = '';
  for (let i = 0; i < chars.length; i++) {
    cur += chars[i];
    if (/[。！？!?…]/.test(chars[i])) {
      while (i + 1 < chars.length && /[”』」）)】\s]/.test(chars[i + 1])) { cur += chars[i + 1]; i++; }
      sents.push(cur); cur = '';
    }
  }
  if (cur) sents.push(cur);
  const chunks = [];
  let buf = '';
  for (const s of sents) {
    if (buf && [...buf].length + [...s].length > max) { chunks.push(buf); buf = s; }
    else { buf += s; if ([...buf].length >= target) { chunks.push(buf); buf = ''; } }
  }
  if (buf) chunks.push(buf);
  return chunks.length ? chunks : [text];
}

function stripMeta(text) {
  const meta = {};
  let body = text.replace(/^---\n[\s\S]*?\n---\n?/, '');
  body = body.replace(/##\s*Meta\s*\n([\s\S]*?)(?=\n##\s|\n---\s*\n|$)/, (_, block) => {
    for (const line of block.split('\n')) {
      const m = line.match(/^\s*-\s*([^:：]+)[:：]\s*(.+?)\s*$/);
      if (m) meta[m[1].trim()] = m[2].trim();
    }
    return '';
  });
  body = body.replace(/^\s*---\s*$/gm, '');
  return { meta, body: body.trim() };
}

function splitMarkdown(text) {
  const blocks = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chapters = [];
  let current = null;
  const push = (title) => {
    current = { title, order_index: chapters.length, paragraphs: [] };
    chapters.push(current);
  };
  const add = (content) => {
    if (!current) push('导读');
    current.paragraphs.push({ content, order_index: current.paragraphs.length });
  };
  for (const b of blocks) {
    const h2 = b.match(/^##\s+(.+)$/);
    if (h2) { push(h2[1].trim()); continue; }
    if (/^#\s+/.test(b)) continue;
    if (b.startsWith('!') || b.startsWith('>')) { add(b); continue; }
    if (b.startsWith('|')) { add(b); continue; }
    for (const chunk of splitWall(b)) add(chunk);
  }
  const out = chapters.filter((c) => c.paragraphs.length > 0);
  out.forEach((c, i) => { c.order_index = i; });
  if (out.length === 0) return [{ title: '正文', order_index: 0, paragraphs: [{ content: ' ', order_index: 0 }] }];
  return out;
}

function parseFile(file) {
  const text = readFileSync(join(SOURCE, file), 'utf8');
  const title = text.match(/^#\s*(.+)$/m)?.[1]?.trim() || file.replace(/\.md$/, '');
  const { meta, body } = stripMeta(text);
  const date = meta['Date'] || '';
  const englishTitle = meta['English Title'] || '';
  const source = meta['Source'] || '';
  const descParts = [];
  if (englishTitle) descParts.push(englishTitle);
  if (date) descParts.push(date);
  return {
    file, title, date, englishTitle, source,
    description: descParts.join(' · ') || 'Dan Koe 文集',
    fileUrl: source,
    body,
    size: statSync(join(SOURCE, file)).size,
    chapters: splitMarkdown(body),
  };
}

async function main() {
  const files = readdirSync(SOURCE).filter((f) => f.endsWith('.md')).sort();
  const docs = files.map(parseFile);
  console.log(`=== IMPORT DAN KOE (letsrework) dry=${DRY} ===`);
  console.log(`source files: ${files.length}`);
  for (const d of docs) {
    const p = d.chapters.reduce((a, c) => a + c.paragraphs.length, 0);
    console.log(`  · ${d.title} [${d.date}] ${d.chapters.length}ch/${p}p  ${d.fileUrl}`);
  }
  if (DRY) { console.log('\nDRY RUN — nothing written.'); return; }

  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('missing production credentials');
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  console.log(`target: ${url}`);

  let ok = 0, skip = 0, fail = 0;
  for (const d of docs) {
    try {
      if (!d.fileUrl) throw new Error('missing Source meta (dedup key)');
      const { data: ex, error: exErr } = await sb.from('documents').select('id')
        .eq('file_url', d.fileUrl).limit(1);
      if (exErr) throw new Error(`lookup: ${exErr.message}`);
      if (ex?.[0]) { console.log(`  SKIP exists: ${d.title}`); skip++; continue; }

      const { data: docRow, error } = await sb.from('documents').insert({
        user_id: OWNER_ID,
        title: d.title,
        description: d.description,
        author: AUTHOR,
        format: 'markdown',
        visibility: 'public',
        folder: FOLDER,
        category: CATEGORY,
        tags: ['dan-koe', '商业', '个人成长', ...(d.date ? [d.date.slice(0, 4)] : [])],
        file_url: d.fileUrl,
        file_size: d.size,
        language: 'zh',
        is_parsed: true,
        chapter_count: d.chapters.length,
      }).select('id').single();
      if (error) throw new Error(`doc: ${error.message}`);

      let paraTotal = 0;
      for (const ch of d.chapters) {
        const { data: chRow, error: chErr } = await sb.from('chapters').insert({
          document_id: docRow.id, order_index: ch.order_index, title: ch.title,
          paragraph_count: ch.paragraphs.length,
        }).select('id').single();
        if (chErr) throw new Error(`chapter "${ch.title}": ${chErr.message}`);
        const rows = ch.paragraphs.map((p) => ({
          chapter_id: chRow.id, document_id: docRow.id, order_index: p.order_index,
          content: p.content, content_hash: sha256(p.content), word_count: p.content.length,
        }));
        for (let i = 0; i < rows.length; i += 500) {
          const { error: pErr } = await sb.from('paragraphs').insert(rows.slice(i, i + 500));
          if (pErr) throw new Error(`paragraphs "${ch.title}" [${i}]: ${pErr.message}`);
        }
        paraTotal += rows.length;
      }
      console.log(`  OK: ${d.title} — ${paraTotal} paragraphs (id=${docRow.id})`);
      ok++;
    } catch (e) {
      fail++;
      console.error(`  ! ${d.file}: ${e.message}`);
    }
  }
  console.log(`\nRESULT ok=${ok} skip=${skip} fail=${fail} (of ${docs.length})`);
  if (fail) process.exitCode = 1;
}

main().then(() => console.log('DONE')).catch((e) => { console.error('FATAL', e); process.exit(1); });
