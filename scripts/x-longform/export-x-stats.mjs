#!/usr/bin/env node
// Export the original X post stats (views / likes / retweets / bookmarks) of every
// imported X longform article to public/x-stats.json, keyed by document id.
// The library card and the reader toolbar read this file. Re-run after each import
// or after refreshing stats (see refresh-x-stats.mjs).
// Usage: NO_PROXY='*' node scripts/x-longform/export-x-stats.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const here = (p) => new URL(p, import.meta.url);
const raw = readFileSync(here('../.env.production'), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const reg = JSON.parse(readFileSync(here('./import-registry.json'), 'utf8'));
const articles = JSON.parse(readFileSync(here('./articles.json'), 'utf8'));

// file_url -> tweet id
const byUrl = new Map();
for (const [id, r] of Object.entries(reg)) byUrl.set(`bookhub://bookhub/insights/${r.dir}/KOL合集/${r.slug}.md`, id);

const docs = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await sb
    .from('documents')
    .select('id,file_url')
    .like('file_url', 'bookhub://bookhub/insights/X_Longform/%')
    .order('id')
    .range(from, from + 999);
  if (error) throw error;
  docs.push(...data);
  if (data.length < 1000) break;
}

const items = {};
let missing = 0;
for (const d of docs) {
  const tid = byUrl.get(d.file_url);
  const a = tid && articles[tid];
  if (!a) { missing++; continue; }
  // [views, likes, retweets, bookmarks, handle, tweetId, recordedDate]
  items[d.id] = [a.views || 0, a.likes || 0, a.retweets || 0, a.bookmarks || 0, reg[tid].handle, tid, (a.fetched_at || '').slice(0, 10)];
}
const out = { updated: new Date().toISOString().slice(0, 10), items };
writeFileSync(here('../../public/x-stats.json'), JSON.stringify(out));
console.log(`docs ${docs.length} · with stats ${Object.keys(items).length} · no stats ${missing}`);
