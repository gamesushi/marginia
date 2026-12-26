// Mirror every external link as an internal document and rewrite links in the
// source paragraphs to /document/<new-id>.
//
// Reads:
//   scripts/external-links.json          — discovered links + source metadata
//   scripts/external-pages/<id>.json     — fetched readable content
//
// Usage:
//   node scripts/import-external-links.mjs --dry
//   node scripts/import-external-links.mjs --limit 5
//   node scripts/import-external-links.mjs --refresh
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const DRY = process.argv.includes('--dry');
const REFRESH = process.argv.includes('--refresh');
const ONLY_ARG = process.argv.indexOf('--only');
const ONLY = ONLY_ARG >= 0 ? new Set(process.argv[ONLY_ARG + 1].split(',')) : null;
const LIMIT_ARG = process.argv.indexOf('--limit');
const LIMIT = LIMIT_ARG >= 0 ? Number(process.argv[LIMIT_ARG + 1]) || 0 : 0;
const TODAY = new Date().toISOString().slice(0, 10);
const SEED_USER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const TAG = '资料页'; // 外站镜像归「来源」维度；「提示词（prompt）」板块只放真正的提示词文章
const PERSON_TAGS = new Set([
  '沃伦·巴菲特', '段永平', '查理·芒格', 'Dan Koe', '黄峥', '张一鸣',
  'Max | The Chart Guy', 'Deniz Sancar', 'Benjamin Chan',
  'Noah | Anti Bear Thesis', '马斯克', 'Elad Gil', 'draven',
]);

const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function sha256(s) { return createHash('sha256').update(s, 'utf8').digest('hex'); }
function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function cleanTitle(s, fallback) {
  const t = safeText(s).replace(/\*/g, '').replace(/\s+/g, ' ').trim();
  return (t || fallback).slice(0, 140);
}

function safeText(s) {
  return String(s || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
}

function splitText(text) {
  const blocks = [];
  let buf = '';
  const flush = () => {
    const t = buf.trim();
    if (t) blocks.push(t);
    buf = '';
  };
  for (const line of safeText(text).split('\n')) {
    const l = line.trim();
    if (!l) { flush(); continue; }
    // Never let mirrored text open a language block.
    if (/^:::lang\b/.test(l) || l === ':::') continue;
    if (buf && buf.length + l.length > 6000) flush();
    buf += (buf ? '\n' : '') + l;
    if (buf.length >= 6000) flush();
  }
  flush();
  return blocks;
}

function buildChapters(link, page) {
  const fetched = cleanTitle(page.title, '');
  const poorTitle = fetched.length < 10 || /^(untitled|home|just a moment|wARREN E)$/i.test(fetched);
  const title = cleanTitle(poorTitle ? (link.sources?.[0]?.title || link.host) : fetched, link.host);
  const intro = [
    ':::lang common',
    `本站站内镜像，原文照录。来源站点：${link.host}。原链接：[查看原文](${link.url})。抓取时间：${TODAY}。若原文含付费墙或动态内容，本页仅保留抓取时可见部分。`,
    ':::',
  ].join('\n');
  const blocks = page.status === 'ok'
    ? splitText(page.text)
    : ['原文抓取失败，原链接见上方「查看原文」。'];
  const chapters = [{ title: '中文导读', paragraphs: [intro] }];
  const CHUNK = 150;
  for (let i = 0; i < blocks.length; i += CHUNK) {
    chapters.push({
      title: blocks.length > CHUNK ? `原文（${i / CHUNK + 1}）` : '原文',
      paragraphs: blocks.slice(i, i + CHUNK).map((b) => `:::lang common\n${b}\n:::`),
    });
  }
  return { chapters, title };
}

async function fetchAllParagraphs(documentIds) {
  const rows = [];
  for (let i = 0; i < documentIds.length; i += 40) {
    const batch = documentIds.slice(i, i + 40);
    for (let from = 0; ; from += 500) {
      const { data, error } = await sb.from('paragraphs')
        .select('id,document_id,content,content_hash,word_count')
        .in('document_id', batch).ilike('content', '%http%').order('id').range(from, from + 499);
      if (error) throw new Error(error.message);
      rows.push(...data);
      if (data.length < 500) break;
    }
  }
  return rows;
}

async function insertChapters(docId, chapters) {
  for (let ci = 0; ci < chapters.length; ci++) {
    const ch = chapters[ci];
    const { data: chRow, error: chErr } = await sb.from('chapters').insert({
      document_id: docId, order_index: ci,
      title: ch.title, paragraph_count: ch.paragraphs.length,
    }).select('id').single();
    if (chErr) throw new Error(`chapter ${chErr.message}`);
    const rows = ch.paragraphs.map((content, order_index) => ({
      chapter_id: chRow.id, document_id: docId, order_index,
      content, content_hash: sha256(content), word_count: content.length,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error: pErr } = await sb.from('paragraphs').insert(rows.slice(i, i + 500));
      if (pErr) throw new Error(`paragraphs ${pErr.message}`);
    }
  }
}

async function main() {
  console.log(`=== IMPORT EXTERNAL LINKS dry=${DRY} refresh=${REFRESH} limit=${LIMIT} ===`);
  const { links } = JSON.parse(readFileSync(new URL('./external-links.json', import.meta.url), 'utf8'));
  let list = links;
  if (ONLY) list = list.filter((l) => ONLY.has(l.id));
  if (LIMIT) list = list.slice(0, LIMIT);
  const idToDoc = new Map();
  let created = 0, skipped = 0;

  for (const link of list) {
    const pagePath = new URL(`./external-pages/${link.id}.json`, import.meta.url);
    const page = existsSync(pagePath)
      ? JSON.parse(readFileSync(pagePath, 'utf8'))
      : { status: 'error', title: '', text: '', url: link.url };
    const { chapters, title } = buildChapters(link, page);
    const source = link.sources?.[0] || {};
    const personTag = (source.tags || []).find((t) => PERSON_TAGS.has(t));
    const tags = [TAG, personTag].filter(Boolean);
    const docTitle = `资料页｜${title}`;
    const fileUrl = `bookhub://bookhub/insights/External_Links/${link.id}.md`;

    if (DRY) {
      if (created < 3) console.log(`DRY ${link.id} ${docTitle} chapters=${chapters.length} tags=${tags.join(',')}`);
      idToDoc.set(link.id, 'dry-run-id');
      created++;
      continue;
    }

    const { data: existing } = await sb.from('documents').select('id').eq('file_url', fileUrl).limit(1);
    if (existing?.[0]) {
      if (!REFRESH) {
        idToDoc.set(link.id, existing[0].id);
        skipped++;
        continue;
      }
      const docId = existing[0].id;
      // 已有批注（含真人批注）的文档不重写正文，避免批注失去锚点
      const { count: annCount } = await sb.from('annotations').select('id', { count: 'exact', head: true }).eq('document_id', docId);
      if (annCount) { console.log(`skip refresh ${link.id}: ${annCount} annotations exist`); idToDoc.set(link.id, docId); skipped++; continue; }
      await sb.from('paragraphs').delete().eq('document_id', docId);
      await sb.from('chapters').delete().eq('document_id', docId);
      await sb.from('documents').update({
        title: docTitle, tags, chapter_count: chapters.length, is_parsed: true,
        file_size: chapters.reduce((a, c) => a + c.paragraphs.reduce((b, p) => b + Buffer.byteLength(p), 0), 0),
      }).eq('id', docId);
      await insertChapters(docId, chapters);
      idToDoc.set(link.id, docId);
      created++;
      continue;
    }

    const { data: doc, error: docErr } = await sb.from('documents').insert({
      user_id: SEED_USER_ID,
      title: docTitle,
      description: `外部资料站内镜像 · ${link.host} · 原链接：${link.url}`,
      author: source.author || null,
      format: 'markdown',
      visibility: 'public',
      folder: null,
      tags,
      file_url: fileUrl,
      file_size: chapters.reduce((a, c) => a + c.paragraphs.reduce((b, p) => b + Buffer.byteLength(p), 0), 0),
      language: 'zh',
      is_parsed: true,
      chapter_count: chapters.length,
    }).select('id').single();
    if (docErr) throw new Error(`insert ${link.id}: ${docErr.message}`);
    idToDoc.set(link.id, doc.id);
    created++;

    await insertChapters(doc.id, chapters);
  }
  console.log(`documents: created=${created} skipped=${skipped}`);
  if (DRY) { console.log('DRY RUN — no database writes.'); return; }
  if (ONLY) { console.log('--only 模式：不改写其他文档里的链接'); return; }

  const replacements = new Map();
  for (const link of list) {
    const id = idToDoc.get(link.id);
    if (id) replacements.set(link.url, `/document/${id}`);
  }
  const sourceDocIds = [...new Set(list.flatMap((l) => (l.sources || []).map((s) => s.document_id)))];
  const paragraphs = await fetchAllParagraphs(sourceDocIds);
  const mirrorIds = new Set(idToDoc.values());
  const updates = [];
  const backup = [];
  for (const p of paragraphs) {
    if (mirrorIds.has(p.document_id)) continue;
    let content = p.content;
    for (const [url, internal] of replacements) {
      const re = new RegExp(escapeRegExp(url) + '\\*?', 'g');
      if (re.test(content)) {
        content = content.replace(re, internal);
      }
    }
    if (content !== p.content) {
      updates.push({
        id: p.id, content,
        content_hash: sha256(content),
        word_count: content.length,
      });
      backup.push({ id: p.id, document_id: p.document_id, before: p.content, after: content });
    }
  }
  const backupDir = new URL('./link-backups/', import.meta.url);
  if (!existsSync(backupDir)) mkdirSync(backupDir, { recursive: true });
  writeFileSync(new URL(`./paragraph-links-${Date.now()}.json`, backupDir), JSON.stringify(backup, null, 2));
  console.log(`paragraphs to rewrite: ${updates.length}`);
  for (let i = 0; i < updates.length; i += 100) {
    for (const u of updates.slice(i, i + 100)) {
      const { error } = await sb.from('paragraphs').update({
        content: u.content, content_hash: u.content_hash, word_count: u.word_count,
      }).eq('id', u.id);
      if (error) throw new Error(`paragraph update ${error.message}`);
    }
  }
  console.log(`DONE rewritten=${updates.length}`);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
