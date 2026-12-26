/**
 * reconcile-annotation-counts.mjs — 按 annotations 实际行数对账 documents/paragraphs 计数
 *
 * 背景：数据库触发器 update_annotation_counts() 会在批注增删改时自动维护计数；
 * 历史脚本曾手工加减造成重复计数。本脚本做一次性精确对账（幂等）。
 *
 * 用法：node scripts/reconcile-annotation-counts.mjs
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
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
  global: { fetch: (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(20000) }) },
});
async function pool(items, limit, fn) {
  let idx = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) await fn(items[idx++]);
  }));
}

const docActual = {}, paraActual = {};
for (let off = 0; off < 100000; off += 1000) {
  const { data, error } = await sb.from('annotations').select('document_id,paragraph_id')
    .order('id', { ascending: true }).range(off, off + 999);
  if (error) throw new Error(error.message);
  for (const a of data || []) {
    docActual[a.document_id] = (docActual[a.document_id] || 0) + 1;
    if (a.paragraph_id) paraActual[a.paragraph_id] = (paraActual[a.paragraph_id] || 0) + 1;
  }
  if (!data || data.length < 1000) break;
}
console.log(`actual annotations across ${Object.keys(docActual).length} docs, ${Object.keys(paraActual).length} paragraphs`);

// fix docs whose stored count differs (including stale non-zero docs with 0 annotations)
const docIds = new Set(Object.keys(docActual));
const { data: staleDocs } = await sb.from('documents').select('id,annotation_count').gt('annotation_count', 0).limit(5000);
for (const d of staleDocs || []) if (!docIds.has(d.id)) docActual[d.id] = 0;
let docFixed = 0;
await pool(Object.entries(docActual), 8, async ([id, count]) => {
  const { data: d } = await sb.from('documents').select('annotation_count').eq('id', id).single();
  if (d && (d.annotation_count || 0) !== count) {
    await sb.from('documents').update({ annotation_count: count }).eq('id', id);
    docFixed++;
  }
});
console.log(`documents fixed: ${docFixed}`);

const paraIds = new Set(Object.keys(paraActual));
const { data: staleParas } = await sb.from('paragraphs').select('id,annotation_count').gt('annotation_count', 0).limit(5000);
for (const p of staleParas || []) if (!paraIds.has(p.id)) paraActual[p.id] = 0;
let paraFixed = 0;
await pool(Object.entries(paraActual), 8, async ([id, count]) => {
  const { data: p } = await sb.from('paragraphs').select('annotation_count').eq('id', id).single();
  if (p && (p.annotation_count || 0) !== count) {
    await sb.from('paragraphs').update({ annotation_count: count }).eq('id', id);
    paraFixed++;
  }
});
console.log(`paragraphs fixed: ${paraFixed}`);
console.log('=== RECONCILED ===');
