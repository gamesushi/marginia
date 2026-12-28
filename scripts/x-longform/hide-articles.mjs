#!/usr/bin/env node
// Hide imported X longform articles (visibility -> private). Reversible with --undo.
// Usage: node scripts/x-longform/hide-articles.mjs <tweetId>... [--list file.json] [--undo] [--dry]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const undo = args.includes('--undo');
const li = args.indexOf('--list');
const listFile = li >= 0 ? args[li + 1] : null;
const ids = args.filter((a, i) => !a.startsWith('--') && (li < 0 || i !== li + 1));

const raw = readFileSync(new URL('../.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const reg = JSON.parse(readFileSync(new URL('./import-registry.json', import.meta.url), 'utf8'));

let done = [];
for (const id of ids) {
  const r = reg[id];
  if (!r) { console.log('no registry:', id); continue; }
  const fileUrl = `bookhub://bookhub/insights/${r.dir}/KOL合集/${r.slug}.md`;
  const { data, error } = await sb.from('documents').select('id,title,visibility').eq('file_url', fileUrl);
  if (error || !data?.length) { console.log('not found:', id, error?.message || ''); continue; }
  for (const d of data) {
    const to = undo ? 'public' : 'private';
    console.log(`${dry ? '[dry] ' : ''}${d.visibility} -> ${to} | ${id} | ${d.title}`);
    if (!dry) {
      const { error: e } = await sb.from('documents').update({ visibility: to }).eq('id', d.id);
      if (e) { console.log('  update failed:', e.message); continue; }
    }
    done.push(id);
  }
}
if (listFile && !dry) {
  const cur = existsSync(listFile) ? JSON.parse(readFileSync(listFile, 'utf8')) : [];
  const next = undo ? cur.filter((x) => !done.includes(x)) : [...new Set([...cur, ...done])];
  writeFileSync(listFile, JSON.stringify(next, null, 1));
  console.log('list', listFile, next.length);
}
