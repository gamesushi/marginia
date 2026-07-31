// Import the 4 Zelda BotW CEDEC-2017 Chinese-translation articles (公众号「游戏寿司」)
// into marginia as 4 independent documents, categorised under `gaming`.
//
//   - author = '游戏寿司（寿司君）', folder = '塞尔达传说',
//     tags = ['zelda','gaming','开发'], category = 'gaming', visibility = 'public'
//   - one "正文" chapter per doc; paragraphs split at CJK sentence boundaries.
//   - idempotent: skips docs whose file_url (the WeChat URL) already exists.
//
// Needs scripts/.env.local with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
//   node scripts/import-zelda.mjs

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SOURCE = fileURLToPath(new URL('../content/zelda', import.meta.url));
const OWNER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const AUTHOR = '游戏寿司（寿司君）';

const raw = readFileSync(new URL('./.env.local', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

// Rewrite local relative image refs (images/01/...) to public web paths
// (/zelda/images/01/...). The repo md keeps relative refs for local VS Code
// viewing; only the copy stored in the DB is rewritten so marginia renders
// images from its own static `public/` dir (no Storage bucket needed).
const IMAGE_REWRITE = (text) => text.replace(/\]\(images\//g, '](/zelda/images/');

// --- wall splitter (mirrors import-huangzheng.mjs) ---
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

// Split a document into chapters at `##` headings so the reader's TOC sidebar
// mirrors the original article's section structure. Everything before the
// first `##` (title, source link, hero image, intro) becomes a 导读 chapter.
// The `#` H1 is dropped — it is already the document title.
function splitMarkdown(text) {
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
  const blocks = body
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
    if (/^#\s+/.test(b)) continue; // H1 == document title
    if (b.startsWith('!') || b.startsWith('>')) { add(b); continue; }
    for (const chunk of splitWall(b)) add(chunk);
  }

  const out = chapters.filter((c) => c.paragraphs.length > 0);
  out.forEach((c, i) => { c.order_index = i; });
  if (out.length === 0) return [{ title: '正文', order_index: 0, paragraphs: [{ content: ' ', order_index: 0 }] }];
  return out;
}

async function importDocs() {
  console.log('\n=== IMPORT ZELDA (游戏寿司 CEDEC 译文) ===');
  let ok = 0, skip = 0, fail = 0;
  for (const file of readdirSync(SOURCE).filter((f) => f.endsWith('.md')).sort()) {
    const text = IMAGE_REWRITE(readFileSync(join(SOURCE, file), 'utf8'));
    const title = text.match(/^#\s*(.+)$/m)?.[1]?.trim() || file;
    const fileUrl = (text.match(/原文链接：(\S+)/) || [null, `zelda://${file}`])[1];
    const size = Buffer.byteLength(text, 'utf8');

    const { data: ex } = await sb.from('documents').select('id').eq('file_url', fileUrl).limit(1);
    if (ex?.[0]) { console.log(`  ~ skip (exists): ${title}`); skip++; continue; }

    const parsedChapters = splitMarkdown(text);

    const { data: docRow, error } = await sb
      .from('documents')
      .insert({
        user_id: OWNER_ID,
        title,
        description: 'CEDEC 2017 任天堂演讲中文译文（游戏寿司）',
        author: AUTHOR,
        format: 'markdown',
        visibility: 'public',
        folder: '塞尔达传说',
        category: 'gaming',
        tags: ['zelda', 'gaming', '开发'],
        file_url: fileUrl,
        file_size: size,
        language: 'zh',
        is_parsed: true,
        chapter_count: parsedChapters.length,
      })
      .select('id')
      .single();
    if (error) { console.error(`DOC FAIL ${title}: ${error.message}`); fail++; continue; }

    for (const ch of parsedChapters) {
      const { data: chRow, error: chErr } = await sb
        .from('chapters')
        .insert({ document_id: docRow.id, order_index: ch.order_index, title: ch.title, paragraph_count: ch.paragraphs.length })
        .select('id')
        .single();
      if (chErr) { console.error(`CH FAIL ${title}: ${chErr.message}`); continue; }
      const paraRows = ch.paragraphs.map((p) => ({
        chapter_id: chRow.id,
        document_id: docRow.id,
        order_index: p.order_index,
        content: p.content,
        content_hash: sha256(p.content),
        word_count: p.content.length,
      }));
      const { error: pErr } = await sb.from('paragraphs').insert(paraRows);
      if (pErr) console.error(`PARA FAIL ${title}: ${pErr.message}`);
    }
    ok++;
    console.log(`  + ${title}  [${parsedChapters.length} chapters]  (${fileUrl.slice(0, 40)}…)`);
    for (const ch of parsedChapters) console.log(`      · ${ch.title} (${ch.paragraphs.length}p)`);
  }
  console.log(`DOCS ok=${ok} skip=${skip} fail=${fail}`);
}

importDocs().then(() => console.log('\nDONE')).catch((e) => { console.error('FATAL', e); process.exit(1); });
