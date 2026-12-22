// Discover non-media external links in all production documents.
// Writes scripts/external-links.json with stable ids and source metadata.
//
// Usage: node scripts/collect-external-links.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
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

// Source citations, social posts and embedded media stay external: they are
// references, not standalone resources/prompts to mirror on the site.
const SKIP_HOST = /pbs\.twimg\.com|video\.twimg\.com|elonmuskarchive\.org|x\.com|twitter\.com|youtube\.com|youtu\.be|berkshirehathaway\.com|weixin\.qq\.com|xueqiu\.com|finance\.yahoo\.com|wikipedia\.org|irs\.gov|bls\.gov|doi\.org|^127\.0\.0\.1$|^localhost$/;
const SKIP_EXT = /\.(jpe?g|png|gif|webp|svg|mp4|m3u8|webm|ico)(\?|$)/i;
const URL_RE = /https?:\/\/[^\s)>\]"']+/g;

const rows = [];
let lastId = '';
for (;;) {
  let query = sb.from('paragraphs')
    .select('id,document_id,content').ilike('content', '%http%').order('id').limit(500);
  if (lastId) query = query.gt('id', lastId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  rows.push(...data);
  if (data.length < 500) break;
  lastId = data[data.length - 1].id;
}

const docIds = [...new Set(rows.map((r) => r.document_id))];
const docs = {};
for (let i = 0; i < docIds.length; i += 50) {
  const { data } = await sb.from('documents').select('id,title,author,tags').in('id', docIds.slice(i, i + 50));
  for (const d of data || []) docs[d.id] = d;
}

const byUrl = new Map();
for (const r of rows) {
  for (const rawUrl of (r.content.match(URL_RE) || [])) {
    const url = rawUrl.replace(/[.,*]+$/, '');
    let host;
    try { host = new URL(url).hostname; } catch { continue; }
    if (SKIP_HOST.test(host) || SKIP_EXT.test(url)) continue;
    if (!byUrl.has(url)) {
      byUrl.set(url, {
        id: createHash('sha256').update(url).digest('hex').slice(0, 12),
        url,
        host,
        count: 0,
        sources: [],
      });
    }
    const item = byUrl.get(url);
    item.count++;
    const d = docs[r.document_id];
    if (d && !item.sources.some((s) => s.document_id === d.id)) {
      item.sources.push({ document_id: d.id, title: d.title, author: d.author, tags: d.tags || [] });
    }
  }
}

const links = [...byUrl.values()].sort((a, b) => b.count - a.count || a.url.localeCompare(b.url));
const out = new URL('./external-links.json', import.meta.url);
writeFileSync(out, JSON.stringify({ generated_at: new Date().toISOString(), links }, null, 2));
console.log(`paragraphs=${rows.length} documents=${docIds.length} unique_links=${links.length}`);
console.log(`written: ${out.pathname}`);
