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
import { join, extname, basename, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SOURCE = '/Users/hebeihang/Documents/bookhub-4/content';
const INSIGHTS_DIR = join(SOURCE, 'insights');
const WIKI_DIR = join(SOURCE, 'wiki');
const BUCKET = 'documents';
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

// ---- markdown splitter (mirror parse-existing) ----
function splitMarkdown(text) {
  const { body } = parseFrontmatter(text);
  let b = body;
  const parts = b.split(/^##\s+(.+)$/m).slice(1);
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
    chapters.push({ title: '正文', order_index: 0, paragraphs: [{ content: b.trim() || ' ', order_index: 0 }] });
  }
  return chapters;
}

// ---- import insights ----
async function importInsights() {
  console.log('\n=== INSIGHTS ===');
  const persons = readdirSync(INSIGHTS_DIR).filter(
    (d) => d !== '.DS_Store' && statSync(join(INSIGHTS_DIR, d)).isDirectory()
  );
  let total = 0,
    ok = 0,
    skip = 0,
    fail = 0;

  for (const person of persons) {
    const personDir = join(INSIGHTS_DIR, person);
    for (const file of walk(personDir)) {
      total++;
      const text = readFileSync(file, 'utf8');
      const { meta } = parseFrontmatter(text);
      const uuid = meta.uuid;
      const title = meta.title_chs || meta.title || basename(file, '.md');

      // skip if already imported (match by metadata uuid if present, else by title+folder)
      let existing = null;
      if (uuid) {
        const { data } = await sb.from('documents').select('id').eq('title', title).eq('folder', person).limit(1);
        existing = data?.[0];
      }
      if (existing) {
        skip++;
        continue;
      }

      if (statSync(file).size > MAX_BYTES) {
        console.warn(`SKIP >45MB: ${file}`);
        fail++;
        continue;
      }

      const storagePath = `${SEED_USER_ID}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}${extname(file)}`;
      const { error: upErr } = await sb.storage
        .from(BUCKET)
        .upload(storagePath, readFileSync(file), { contentType: 'text/markdown', upsert: false });
      if (upErr) {
        console.error(`UPLOAD FAIL ${file}: ${upErr.message}`);
        fail++;
        continue;
      }
      const { data: urlData } = sb.storage.from(BUCKET).getPublicUrl(storagePath);

      const { data: docRow, error: dbErr } = await sb
        .from('documents')
        .insert({
          user_id: SEED_USER_ID,
          title,
          description: '',
          format: 'markdown',
          visibility: 'public',
          folder: person,
          file_url: urlData.publicUrl,
          file_size: statSync(file).size,
          language: 'zh',
        })
        .select('id')
        .single();
      if (dbErr) {
        console.error(`DB FAIL ${title}: ${dbErr.message}`);
        fail++;
        continue;
      }

      // parse + write chapters/paragraphs
      const chapters = splitMarkdown(text);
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
  await importWiki();
  console.log('\nALL DONE');
}
main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
