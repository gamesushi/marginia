/**
 * Prepare compact content excerpts for every production document so summaries
 * can be authored in batches without loading the full 88k-paragraph corpus.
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

const OUT_DIR = new URL('./summary-inputs/', import.meta.url);
mkdirSync(OUT_DIR, { recursive: true });
const BATCH_SIZE = 80;
const MAX_EXCERPT = 520;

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

console.log('loading documents...');
const docs = await fetchAll('documents', 'id,title,description,author,tags,file_url,format,chapter_count');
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

function cleanLine(s) {
  return String(s || '')
    .replace(/^:::\s*lang\s+\S+\s*$/i, '')
    .replace(/^:::\s*$/, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#+\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNoise(line) {
  if (!line) return true;
  if (line.startsWith(':::') || line.startsWith('---')) return true;
  if (/^https?:\/\/\S+$/.test(line)) return true;
  if (/^原文信息[：:]/.test(line) || /^- (标题|作者|发表日期|原文链接)[：:]/.test(line)) return true;
  if (/^本站站内镜像|^\*\*原文链接\*\*|^\*\*抓取状态\*\*/.test(line)) return true;
  return false;
}

function excerpt(paragraphs) {
  // Paragraphs may contain multi-line `:::lang` fences. Flatten to lines first
  // so language state tracks correctly across every block.
  const allLines = paragraphs.flatMap((p) => String(p || '').split('\n'));
  const hasChinese = allLines.some((l) => /^:::\s*lang\s+(chs|zh)/i.test(l.trim()));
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

  const clean = picked.map(cleanLine).filter((l) => !isNoise(l));
  if (!clean.length) return '';

  const head = [];
  let chars = 0;
  for (const l of clean) {
    if (chars >= MAX_EXCERPT) break;
    const t = l.length > 260 ? `${l.slice(0, 260)}…` : l;
    head.push(t);
    chars += t.length;
  }
  return head.join(' / ').slice(0, MAX_EXCERPT);
}

const items = docs.map((d) => {
  const lines = byDoc.get(d.id) || [];
  return {
    id: d.id,
    title: d.title,
    author: d.author || '',
    tags: (d.tags || []).slice(0, 8),
    description: (d.description || '').slice(0, 120),
    paragraphs: lines.length,
    excerpt: excerpt(lines),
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
  emptyExcerpts: items.filter((x) => !x.excerpt).length,
}, null, 2));
console.log('wrote', totalBatches, 'batches; empty excerpts', items.filter((x) => !x.excerpt).length);
