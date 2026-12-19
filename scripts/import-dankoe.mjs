// Import the Dan Koe Chinese collection (261 articles, scraped from
// https://dankoe.chesterlee.cn/letters.html) into marginia.
//
//   - one document per article, folder = 'Dan Koe', category = 'business'
//   - `## Meta` block (Author / English Title / Date) is stripped from the body
//     and folded into description + tags; `---` rules are dropped.
//   - chapters split at `##`, paragraphs split at CJK sentence boundaries.
//   - idempotent: skips documents whose file_url already exists.
//
// Needs scripts/.env.local with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
//
//   node scripts/import-dankoe.mjs --dry            # plan only, no writes
//   node scripts/import-dankoe.mjs --limit 3        # first 3 articles
//   node scripts/import-dankoe.mjs --visibility private
//   node scripts/import-dankoe.mjs                  # full run (default private)

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SOURCE = fileURLToPath(new URL('../content/dankoe', import.meta.url));
const OWNER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const AUTHOR = 'Dan Koe';
const FOLDER = 'Dan Koe';
const CATEGORY = 'business';
const SITE = 'https://dankoe.chesterlee.cn/letters';

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const DRY = argv.includes('--dry');
const LIMIT = Number(flag('limit', 0)) || 0;
const VISIBILITY = flag('visibility', 'private');

// ---------- env ----------
function loadEnv() {
  const env = {};
  try {
    const raw = readFileSync(new URL('./.env.local', import.meta.url), 'utf8');
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {
    // scripts/.env.local is optional when credentials come from process.env
  }
  // process.env wins, so cloud credentials can be injected without editing the file.
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
    if (process.env[k]) env[k] = process.env[k];
  }
  return env;
}

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

// --- wall splitter (same behaviour as import-zelda.mjs) ---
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

// Strip the scraped `## Meta` block and stray horizontal rules.
function stripMeta(text) {
  const meta = {};
  let body = text.replace(/^---\n[\s\S]*?\n---\n?/, ''); // frontmatter, if any
  body = body.replace(/##\s*Meta\s*\n([\s\S]*?)(?=\n##\s|\n---\s*\n|$)/, (_, block) => {
    for (const line of block.split('\n')) {
      const m = line.match(/^\s*-\s*([^:：]+)[:：]\s*(.+?)\s*$/);
      if (m) meta[m[1].trim()] = m[2].trim();
    }
    return '';
  });
  body = body.replace(/^\s*---\s*$/gm, ''); // horizontal rules between sections
  return { meta, body: body.trim() };
}

// Split article body into chapters at `##`, H1 dropped (= document title).
function splitMarkdown(text) {
  const blocks = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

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
    if (b.startsWith('|')) { add(b); continue; } // keep tables in one paragraph
    for (const chunk of splitWall(b)) add(chunk);
  }

  const out = chapters.filter((c) => c.paragraphs.length > 0);
  out.forEach((c, i) => { c.order_index = i; });
  if (out.length === 0) return [{ title: '正文', order_index: 0, paragraphs: [{ content: ' ', order_index: 0 }] }];
  return out;
}

function parseFile(file) {
  const text = readFileSync(join(SOURCE, file), 'utf8');
  const slug = file.replace(/\.md$/, '');
  const title = text.match(/^#\s*(.+)$/m)?.[1]?.trim() || slug;
  const { meta, body } = stripMeta(text);
  const date = meta['Date'] || '';
  const englishTitle = meta['English Title'] || '';
  const descParts = [];
  if (englishTitle) descParts.push(englishTitle);
  if (date) descParts.push(date);
  return {
    file,
    slug,
    title,
    date,
    englishTitle,
    description: descParts.join(' · ') || 'Dan Koe 文集',
    fileUrl: `${SITE}/${slug}.html`,
    body,
    size: Buffer.byteLength(body, 'utf8'),
    chapters: splitMarkdown(body),
  };
}

async function main() {
  console.log(`=== IMPORT DAN KOE  (dry=${DRY} limit=${LIMIT || 'all'} visibility=${VISIBILITY}) ===`);
  const files = readdirSync(SOURCE).filter((f) => f.endsWith('.md')).sort();
  const targets = LIMIT ? files.slice(0, LIMIT) : files;
  console.log(`source files: ${files.length}, selected: ${targets.length}`);

  // parse everything up-front so dry-run needs no network
  const docs = targets.map(parseFile);
  const totalCh = docs.reduce((a, d) => a + d.chapters.length, 0);
  const totalP = docs.reduce((a, d) => a + d.chapters.reduce((x, c) => x + c.paragraphs.length, 0), 0);
  console.log(`planned: ${docs.length} documents, ${totalCh} chapters, ${totalP} paragraphs`);

  if (DRY) {
    const jsonOut = flag('json', '');
    if (typeof jsonOut === 'string' && jsonOut) {
      const plan = docs.map((d) => ({
        slug: d.slug,
        title: d.title,
        date: d.date,
        englishTitle: d.englishTitle,
        chars: [...d.body].length,
        size: d.size,
        chapters: d.chapters.length,
        paragraphs: d.chapters.reduce((a, c) => a + c.paragraphs.length, 0),
        fileUrl: d.fileUrl,
      }));
      writeFileSync(jsonOut, JSON.stringify(plan, null, 2), 'utf8');
      console.log(`plan written: ${jsonOut}`);
    }
    for (const d of docs.slice(0, 5)) {
      console.log(`  · ${d.title} [${d.date}] ${d.chapters.length}ch/${d.chapters.reduce((a, c) => a + c.paragraphs.length, 0)}p  ${d.fileUrl}`);
    }
    if (docs.length > 5) console.log(`  … ${docs.length - 5} more`);
    console.log('\nDRY RUN — nothing written.');
    return;
  }

  const env = loadEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('scripts/.env.local missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  }
  const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  console.log(`target: ${env.SUPABASE_URL}`);

  let ok = 0, skip = 0, fail = 0;
  const failures = [];

  for (const d of docs) {
    try {
      const { data: ex, error: exErr } = await sb
        .from('documents')
        .select('id')
        .eq('file_url', d.fileUrl)
        .eq('user_id', OWNER_ID)
        .limit(1);
      if (exErr) throw new Error(`lookup: ${exErr.message}`);
      if (ex?.[0]) { skip++; continue; }

      const { data: docRow, error } = await sb
        .from('documents')
        .insert({
          user_id: OWNER_ID,
          title: d.title,
          description: d.description,
          author: AUTHOR,
          format: 'markdown',
          visibility: VISIBILITY,
          folder: FOLDER,
          category: CATEGORY,
          tags: ['dan-koe', '商业', '个人成长', ...(d.date ? [d.date.slice(0, 4)] : [])],
          file_url: d.fileUrl,
          file_size: d.size,
          language: 'zh',
          is_parsed: true,
          chapter_count: d.chapters.length,
        })
        .select('id')
        .single();
      if (error) throw new Error(`doc: ${error.message}`);

      for (const ch of d.chapters) {
        const { data: chRow, error: chErr } = await sb
          .from('chapters')
          .insert({
            document_id: docRow.id,
            order_index: ch.order_index,
            title: ch.title,
            paragraph_count: ch.paragraphs.length,
          })
          .select('id')
          .single();
        if (chErr) throw new Error(`chapter "${ch.title}": ${chErr.message}`);

        const rows = ch.paragraphs.map((p) => ({
          chapter_id: chRow.id,
          document_id: docRow.id,
          order_index: p.order_index,
          content: p.content,
          content_hash: sha256(p.content),
          word_count: p.content.length,
        }));
        // Supabase has a per-request payload ceiling; chunk large chapters.
        for (let i = 0; i < rows.length; i += 500) {
          const { error: pErr } = await sb.from('paragraphs').insert(rows.slice(i, i + 500));
          if (pErr) throw new Error(`paragraphs "${ch.title}" [${i}]: ${pErr.message}`);
        }
      }

      ok++;
      if (ok % 10 === 0) console.log(`  … ${ok} done (skip=${skip} fail=${fail})`);
    } catch (e) {
      fail++;
      failures.push(`${d.slug}: ${e.message}`);
      console.error(`  ! ${d.slug}: ${e.message}`);
    }
  }

  console.log(`\nRESULT ok=${ok} skip=${skip} fail=${fail} (of ${docs.length})`);
  if (failures.length) {
    console.log('\nfailures:');
    for (const f of failures.slice(0, 30)) console.log(`  - ${f}`);
    if (failures.length > 30) console.log(`  … ${failures.length - 30} more`);
    process.exitCode = 1;
  }
}

main().then(() => console.log('\nDONE')).catch((e) => { console.error('FATAL', e.message); process.exit(1); });
