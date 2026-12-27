// Bulk import from /Users/hebeihang/Documents/bookhub-4/content
//   - insights/<Person>/**/*.md  -> documents table (folder = Person, format=markdown)
//   - wiki/**/*.md                -> wiki_spaces(investment) + wiki_pages
//
// RUN LOCALLY — never on Vercel.
// Requires scripts/.env.local with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
//
// Usage: node scripts/import-bookhub4.mjs
// Re-runnable: skips documents/wiki_pages that already exist (matched by file uuid / slug).

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { interleaveMarkdown } from './lib/bilingual-layout.mjs';

const SOURCE = '/Users/hebeihang/Documents/bookhub-4/content';
const INSIGHTS_DIR = join(SOURCE, 'insights');
const WIKI_DIR = join(SOURCE, 'wiki');
const SEED_USER_ID = '676cda6d-6bc1-4870-bbff-93821875c6f9';
const MAX_BYTES = 45 * 1024 * 1024;

// ---- env ----
const raw = readFileSync(new URL('./.env.local', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// force GC every N docs to keep memory flat during large bulk imports
const gc = globalThis.gc;
let _gcCounter = 0;
function maybeGC() {
  _gcCounter++;
  if (gc && _gcCounter % 20 === 0) gc();
}

function sha256(s) {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}

// parse YAML frontmatter (minimal: handles `key: value` and `key: 'value'`)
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

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === '.DS_Store') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full);
    else if (entry.toLowerCase().endsWith('.md')) yield full;
  }
}

// ---- markdown splitter ----
// Insight docs use `:::lang chs` / `:::lang eng` / `:::lang jpn` fenced blocks
// for trilingual text. The reader (chapter-section.buildRenderUnits) re-groups
// consecutive `:::lang … :::` paragraphs back into a single language unit and
// toggles them via langMode. To preserve those markers we must NOT split on
// `## ` headings (they live *inside* the lang blocks — e.g. Duan Yongping
// essays). Instead we emit one "正文" chapter and split the body by blank
// lines, so every `:::lang`, its content and the closing `:::` survive as their
// own paragraph.
function splitMarkdown(text) {
  const { body } = parseFrontmatter(text);
  const raw = body.trim();
  const paras = raw
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((c, idx) => ({ content: c, order_index: idx }));
  if (paras.length === 0) paras.push({ content: ' ', order_index: 0 });
  return [{ title: '正文', order_index: 0, paragraphs: paras }];
}

// ---- import insights ----
//
// Each insight doc becomes a `documents` row with:
//   author  = Chinese person name (what the library groups by / PERSON_ORDER)
//   tags    = ['insight', 'bookhub']
//             → 'insight' makes it show in the 洞察 section;
//             → 'bookhub' makes the reader render its raw Markdown (incl.
//               the `:::lang` bilingual blocks).
//   folder  = NULL (insight docs keep their own person→category tree, derived
//             from file_url, not the generic `folder` column)
//   file_url = synthetic `bookhub://bookhub/insights/<Person>/<Category>/…`
//              URI. The reader does NOT fetch this (body lives in paragraphs);
//              it only exists so library/page.tsx `categoryOf()` can extract
//              the <Category> segment for the sub-folder grouping.
//
// English person-folder slug → Chinese display name (must match PERSON_ORDER
// in src/app/(main)/library/page.tsx exactly).
const PERSON_CN = {
  Warren_Buffett: '沃伦·巴菲特',
  Charles_Munger: '查理·芒格',
  Duan_Yongping: '段永平',
};

async function importInsights() {
  console.log('\n=== INSIGHTS ===');
  let total = 0,
    ok = 0,
    skip = 0,
    fail = 0;

  for (const file of walk(INSIGHTS_DIR)) {
    total++;
    const text = readFileSync(file, 'utf8');
    const { meta } = parseFrontmatter(text);
    const title = meta.title_chs || meta.title || basename(file, '.md');

    // person = first path segment under insights/  (e.g. Warren_Buffett)
    const rel = relative(INSIGHTS_DIR, file); // Warren_Buffett/Buffett_Partnership_Letters/RanRan/xxx.md
    const person = rel.split('/')[0];
    const cnName = PERSON_CN[person] || person;
    // Unique per source file — encodes the full path, so distinct files that
    // happen to share a title (e.g. Buffett's yearly "上半年的表现" letters)
    // are NOT merged. Used as the idempotent re-run key.
    const fileUrl = `bookhub://bookhub/insights/${rel}`;

    // idempotent re-run: match by file_url (NOT title — titles collide)
    const { data: ex } = await sb
      .from('documents')
      .select('id')
      .eq('file_url', fileUrl)
      .limit(1);
    if (ex?.[0]) {
      skip++;
      continue;
    }

    if (statSync(file).size > MAX_BYTES) {
      console.warn(`SKIP >45MB: ${file}`);
      fail++;
      continue;
    }

    const { data: docRow, error: dbErr } = await sb
      .from('documents')
      .insert({
        user_id: SEED_USER_ID,
        title,
        description: '',
        author: cnName,
        format: 'markdown',
        visibility: 'public',
        folder: null,
        tags: ['insight'],
        file_url: fileUrl,
        file_size: statSync(file).size,
        language: 'zh',
        is_parsed: true,
        chapter_count: 1,
      })
      .select('id')
      .single();
    if (dbErr) {
      console.error(`DB FAIL ${title}: ${dbErr.message}`);
      fail++;
      continue;
    }

    // parse + write chapters/paragraphs (keeps :::lang markers intact)
    // 双语排版规则：一段中文一段英文（见 scripts/lib/bilingual-layout.mjs）
    const chapters = splitMarkdown(interleaveMarkdown(text));
    for (const ch of chapters) {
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
      if (chErr) continue;
      const paraRows = ch.paragraphs.map((p) => ({
        chapter_id: chRow.id,
        document_id: docRow.id,
        order_index: p.order_index,
        content: p.content,
        content_hash: sha256(p.content),
        word_count: p.content.length,
      }));
      await sb.from('paragraphs').insert(paraRows);
    }
    ok++;
    maybeGC();
    if (ok % 25 === 0) console.log(`  ...insights imported ${ok}`);
  }
  console.log(`INSIGHTS total=${total} ok=${ok} skip=${skip} fail=${fail}`);
}

// ---- import wiki ----
async function importWiki() {
  console.log('\n=== WIKI ===');
  // ensure space
  let spaceId;
  const { data: existingSpace } = await sb.from('wiki_spaces').select('id').eq('slug', 'investment').limit(1);
  if (existingSpace?.[0]) {
    spaceId = existingSpace[0].id;
  } else {
    const { data: sp, error } = await sb
      .from('wiki_spaces')
      .insert({
        slug: 'investment',
        title: '投资知识库',
        description: '段永平 / 巴菲特 / 芒格 相关人物、概念与公司名词解释',
        is_community: false,
        visibility: 'public',
      })
      .select('id')
      .single();
    if (error) {
      console.error('SPACE FAIL', error.message);
      return;
    }
    spaceId = sp.id;
  }
  console.log('wiki space id:', spaceId);

  let total = 0,
    ok = 0,
    skip = 0,
    fail = 0;
  for (const file of walk(WIKI_DIR)) {
    total++;
    const text = readFileSync(file, 'utf8');
    const { meta, body } = parseFrontmatter(text);
    const slug = basename(file, '.md');
    const title = meta.title_chs || meta.title || slug;

    const { data: ex } = await sb.from('wiki_pages').select('id').eq('space_id', spaceId).eq('slug', slug).limit(1);
    if (ex?.[0]) {
      skip++;
      continue;
    }

    const { error } = await sb.from('wiki_pages').insert({
      space_id: spaceId,
      slug,
      title,
      body_markdown: body.trim(),
      author_id: SEED_USER_ID,
      is_published: true,
    });
    if (error) {
      console.error(`WIKI FAIL ${slug}: ${error.message}`);
      fail++;
      continue;
    }
    ok++;
    maybeGC();
    if (ok % 25 === 0) console.log(`  ...wiki imported ${ok}`);
  }
  console.log(`WIKI total=${total} ok=${ok} skip=${skip} fail=${fail}`);
}

async function main() {
  await importInsights();
  // Wiki already imported (185 pages) and importWiki is idempotent; re-enable
  // by passing WIKI=1 if you ever need to top it up.
  if (process.env.WIKI === '1') await importWiki();
  console.log('\nALL DONE');
}
main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
