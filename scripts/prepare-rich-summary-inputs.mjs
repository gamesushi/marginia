/**
 * Prepare full-article skeleton excerpts (head + middle + tail + key points)
 * for rewriting high-information Chinese summaries across the whole library.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const OUT_DIR = new URL('./rich-summary-inputs/', import.meta.url);
mkdirSync(OUT_DIR, { recursive: true });
const BATCH_SIZE = 40;
const BUDGET = 1900;
const MAX_LINE = 180;

async function fetchAll(table, select) {
  const rows = [];
  let lastId = '';
  for (;;) {
    let q = sb.from(table).select(select).order('id').limit(1000);
    if (lastId) q = q.gt('id', lastId);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) break;
    lastId = data[data.length - 1].id;
  }
  return rows;
}

function cleanLine(s) {
  return String(s || '')
    .replace(/^:::\s*lang\s+\S+\s*$/i, '')
    .replace(/^:::\s*$/, '')
    .replace(/^---+\s*$/, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#+\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNoise(line) {
  if (!line) return true;
  if (line.startsWith(':::') || line.startsWith('---')) return true;
  if (/^https?:\/\/\S+$/.test(line)) return true;
  if (/^原文信息[：:]/.test(line) || /^- (标题|作者|发表日期|原文链接)[：:]/.test(line)) return true;
  if (/^本站站内镜像|^\*\*原文链接\*\*|^\*\*抓取状态\*\*|^站内镜像|^抓取状态/.test(line)) return true;
  if (/^[\d.,%+\-—\s]+$/.test(line)) return true;
  if (line.length < 4 && !/^[一二三四五六七八九十]+[、.]/.test(line)) return true;
  return false;
}

function extractLines(paragraphs) {
  const allLines = paragraphs.flatMap((p) => String(p || '').split('\n'));
  const hasChinese = allLines.some((l) => /^:::\s*lang\s+(chs|zh|common)/i.test(l.trim()));
  const picked = [];
  let lang = '';
  for (const rawLine of allLines) {
    const l = rawLine.trim();
    const m = l.match(/^:::\s*lang\s+(\S+)/i);
    if (m) {
      lang = m[1].toLowerCase();
      continue;
    }
    if (/^:::\s*$/.test(l)) {
      lang = '';
      continue;
    }
    if (hasChinese && (lang === 'eng' || lang === 'en' || lang === 'jpn' || lang === 'ja')) continue;
    picked.push(l);
  }
  return picked.map(cleanLine).filter((l) => !isNoise(l));
}

function score(line) {
  let s = 0;
  if (/\d/.test(line)) s += 2;
  if (/核心|关键|本质|结论|因此|所以|意味着|方法|步骤|建议|原则|第一|第二|第三|最后|总结|相反|而是|不是|必须|应该|导致|帮助|决定|影响/.test(line)) s += 3;
  if (line.length >= 20 && line.length <= 150) s += 2;
  if (line.length < 45 && !/[。！？.!?]$/.test(line)) s += 2; // likely a heading
  return s;
}

function skeleton(lines) {
  if (!lines.length) return '';
  const n = lines.length;
  const selected = new Set();

  // Head: first 12 lines (or all if short)
  for (let i = 0; i < Math.min(n, 12); i++) selected.add(i);

  // Split into 3 body zones and pick top-scoring lines from each zone
  const zoneCount = 3;
  for (let z = 0; z < zoneCount; z++) {
    const from = Math.floor((n * z) / zoneCount);
    const to = Math.floor((n * (z + 1)) / zoneCount);
    const candidates = [];
    for (let i = from; i < to; i++) {
      if (!selected.has(i)) candidates.push({ i, s: score(lines[i]) });
    }
    candidates.sort((a, b) => b.s - a.s || a.i - b.i);
    for (const c of candidates.slice(0, 4)) selected.add(c.i);
  }

  // Tail: last 4 lines
  for (let i = Math.max(0, n - 4); i < n; i++) selected.add(i);

  const idxs = [...selected].sort((a, b) => a - b);
  const out = [];
  let chars = 0;
  for (const i of idxs) {
    if (chars >= BUDGET) break;
    const t = lines[i].length > MAX_LINE ? `${lines[i].slice(0, MAX_LINE)}…` : lines[i];
    out.push(t);
    chars += t.length + 3;
  }
  return out.join(' / ').slice(0, BUDGET);
}

console.log('loading documents...');
const docs = await fetchAll('documents', 'id,title,description,author,tags,format,chapter_count');
console.log('documents', docs.length);

console.log('loading paragraphs...');
const paras = await fetchAll('paragraphs', 'id,document_id,order_index,content');
console.log('paragraphs', paras.length);

paras.sort((a, b) => a.document_id.localeCompare(b.document_id) || (a.order_index ?? 0) - (b.order_index ?? 0));
const byDoc = new Map();
for (const p of paras) {
  if (!byDoc.has(p.document_id)) byDoc.set(p.document_id, []);
  byDoc.get(p.document_id).push(String(p.content || ''));
}

const items = docs.map((d) => {
  const lines = byDoc.get(d.id) || [];
  return {
    id: d.id,
    title: d.title,
    author: d.author || '',
    tags: (d.tags || []).slice(0, 8),
    paragraphs: lines.length,
    skeleton: skeleton(extractLines(lines)),
  };
});

const totalBatches = Math.ceil(items.length / BATCH_SIZE);
for (let i = 0; i < totalBatches; i++) {
  const batch = items.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE);
  const file = new URL(`batch-${String(i + 1).padStart(3, '0')}.json`, OUT_DIR);
  writeFileSync(file, JSON.stringify(batch, null, 2));
}
writeFileSync(new URL('./index.json', OUT_DIR), JSON.stringify({
  total: items.length,
  batches: totalBatches,
  batchSize: BATCH_SIZE,
  budget: BUDGET,
  emptySkeletons: items.filter((x) => !x.skeleton).length,
}, null, 2));
console.log('wrote', totalBatches, 'batches; empty skeletons', items.filter((x) => !x.skeleton).length);
