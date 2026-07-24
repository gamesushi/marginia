// Diagnostic: inspect current insight docs in DB to plan the fix/cleanup.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const raw = readFileSync(new URL('./.env.local', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// 1. folder distribution
const { data: docs, error } = await sb
  .from('documents')
  .select('id, title, author, folder, tags, format, file_url')
  .limit(2000);
if (error) { console.error('ERR', error.message); process.exit(1); }

console.log('TOTAL documents:', docs.length);

const byFolder = {};
for (const d of docs) {
  const k = d.folder || '(null)';
  byFolder[k] = (byFolder[k] || 0) + 1;
}
console.log('\n=== by folder ===');
for (const [k, v] of Object.entries(byFolder).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${v.toString().padStart(4)}  ${k}`);
}

// tags distribution
const byTag = {};
for (const d of docs) {
  const tags = d.tags && d.tags.length ? d.tags.join(',') : '(none)';
  byTag[tags] = (byTag[tags] || 0) + 1;
}
console.log('\n=== by tags ===');
for (const [k, v] of Object.entries(byTag).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${v.toString().padStart(4)}  ${k}`);
}

// author distribution (top 15)
const byAuthor = {};
for (const d of docs) {
  const k = d.author && d.author.trim() ? d.author : '(empty)';
  byAuthor[k] = (byAuthor[k] || 0) + 1;
}
console.log('\n=== by author (top 15) ===');
for (const [k, v] of Object.entries(byAuthor).sort((a, b) => b[1] - a[1]).slice(0, 15)) {
  console.log(`  ${v.toString().padStart(4)}  ${k}`);
}

// sample insight-ish docs (folder in English person names)
const enPersons = ['Warren_Buffett', 'Charles_Munger', 'Duan_Yongping'];
const insightDocs = docs.filter((d) => enPersons.includes(d.folder));
console.log('\n=== insight docs (folder in English person names):', insightDocs.length, '===');
console.log('sample file_url:', insightDocs[0]?.file_url);
console.log('sample title:', insightDocs[0]?.title, '| author:', JSON.stringify(insightDocs[0]?.author), '| tags:', JSON.stringify(insightDocs[0]?.tags));

// check one doc's paragraphs to see if :::lang markers are mashed
if (insightDocs[0]) {
  const { data: paras } = await sb
    .from('paragraphs')
    .select('order_index, content')
    .eq('document_id', insightDocs[0].id)
    .order('order_index')
    .limit(5);
  console.log('\n=== first doc paragraph count sample (first 5) ===');
  console.log('paragraph rows returned:', paras?.length);
  for (const p of paras || []) {
    console.log(`  [${p.order_index}] len=${p.content.length}: ${p.content.slice(0, 80).replace(/\n/g, '\\n')}`);
  }
  const { count } = await sb
    .from('paragraphs')
    .select('id', { count: 'exact', head: true })
    .eq('document_id', insightDocs[0].id);
  console.log('  total paragraphs for this doc:', count);
}
