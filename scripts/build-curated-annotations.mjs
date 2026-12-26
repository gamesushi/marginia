/**
 * build-curated-annotations.mjs — 把精撰批注与蒸馏候选精确绑定
 *
 * 读取 scripts/skill-pipeline/curated-comments.json，以自足的 document + paragraph_hint
 * 定位目标段落（ref 仅作溯源；缺失时回退到草稿下标），用精撰 comment 与 highlight 覆盖，
 * 并从生产库逐字校验 highlight 确实落在目标段落内，输出 scripts/skill-annotations/distilled-<slug>.json。
 * 因此重蒸 / 重生成草稿导致下标漂移时，已发布精撰批注不会错位。
 *
 * 用法：
 *   node scripts/build-curated-annotations.mjs --dry-run
 *   node scripts/build-curated-annotations.mjs
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DRAFT_DIR = join(HERE, 'skill-pipeline', 'drafts');
const SPEC_DIR = join(ROOT, 'scripts', 'skill-annotations');
const DRY_RUN = process.argv.includes('--dry-run');

function loadEnv(file) {
  const raw = readFileSync(file, 'utf8');
  const out = {};
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const env = loadEnv(join(HERE, '.env.production'));
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
  global: { fetch: (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(45000) }) },
});
async function withRetry(fn, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { if (i === tries - 1) throw e; }
  }
}

const curated = JSON.parse(readFileSync(join(HERE, 'skill-pipeline', 'curated-comments.json'), 'utf8'));
const cache = new Map();
function loadSpec(file) {
  if (!cache.has(file)) cache.set(file, JSON.parse(readFileSync(join(DRAFT_DIR, file), 'utf8')));
  return cache.get(file);
}

function resolve(c) {
  if (c.document && c.paragraph_hint && c.persona) return c;
  const [file, idxStr] = c.ref.split('#');
  const base = loadSpec(file)[Number(idxStr)];
  if (!base) throw new Error(`bad ref ${c.ref}`);
  return { ...base, mode: c.mode, highlight: c.highlight, comment: c.comment };
}

const items = curated.map(resolve);

// Resolve documents & paragraphs and validate exact highlight offsets
const docKeys = [...new Set(items.map((i) => i.document))];
const { data: docs, error } = await sb.from('documents').select('id,title,author,file_url')
  .in('file_url', docKeys.filter((k) => k.startsWith('bookhub://')));
if (error) throw new Error(`documents: ${error.message}`);
const docByUrl = new Map((docs || []).map((d) => [d.file_url, d]));
const { data: extraDocs } = await sb.from('documents').select('id,title,author,file_url')
  .in('file_url', docKeys.filter((k) => !k.startsWith('bookhub://')));
(extraDocs || []).forEach((d) => docByUrl.set(d.file_url, d));

const missing = docKeys.filter((k) => !docByUrl.has(k));
if (missing.length) throw new Error(`documents not found: ${missing.join(', ')}`);

const docIds = [...new Set(docKeys.map((k) => docByUrl.get(k).id))];
const paragraphs = [];
for (let i = 0; i < docIds.length; i += 4) {
  for (let off = 0; off < 100000; off += 500) {
    const { data, error: pe } = await withRetry(() => sb.from('paragraphs')
      .select('id,document_id,order_index,content')
      .in('document_id', docIds.slice(i, i + 4)).order('id', { ascending: true }).range(off, off + 499));
    if (pe) throw new Error(`paragraphs: ${pe.message}`);
    paragraphs.push(...(data || []));
    if (!data || data.length < 500) break;
  }
}
const parasByDoc = new Map();
for (const p of paragraphs) {
  if (!parasByDoc.has(p.document_id)) parasByDoc.set(p.document_id, []);
  parasByDoc.get(p.document_id).push(p);
}

for (const it of items) {
  const doc = docByUrl.get(it.document);
  const cand = (parasByDoc.get(doc.id) || []).filter((p) => (p.content || '').includes(it.paragraph_hint));
  if (cand.length !== 1) throw new Error(`${it.persona}: hint matched ${cand.length} paragraphs in ${doc.title}: ${it.paragraph_hint}`);
  const pos = cand[0].content.indexOf(it.highlight);
  if (pos < 0) throw new Error(`${it.persona}: highlight not found verbatim in ${doc.title}\n  HL: ${it.highlight}\n  PARA: ${cand[0].content.slice(0, 260)}`);
}
console.log(`validated ${items.length} curated annotations across ${docIds.length} documents`);

if (DRY_RUN) {
  for (const it of items) console.log(`[${it.persona}/${it.mode}] ${docByUrl.get(it.document).title} | HL: ${it.highlight.slice(0, 60)}`);
  console.log('\n[DRY RUN] no files written');
  process.exit(0);
}

const byPersona = new Map();
for (const it of items) {
  const clean = {
    persona: it.persona, mode: it.mode, document: it.document,
    paragraph_hint: it.paragraph_hint, highlight: it.highlight, comment: it.comment,
    ...(it.comment_en ? { comment_en: it.comment_en } : {}),
  };
  if (!byPersona.has(it.persona)) byPersona.set(it.persona, []);
  byPersona.get(it.persona).push(clean);
}
for (const [slug, arr] of byPersona) {
  const out = join(SPEC_DIR, `distilled-${slug}.json`);
  writeFileSync(out, JSON.stringify(arr, null, 2));
  console.log(`  → ${out} (${arr.length})`);
}
