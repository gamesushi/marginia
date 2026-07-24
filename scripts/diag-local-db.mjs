import { createClient } from '@supabase/supabase-js';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SVC = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const sb = createClient(LOCAL_URL, LOCAL_SVC, { auth: { persistSession: false } });

async function count(table, filter) {
  let q = sb.from(table).select('*', { count: 'exact', head: true });
  if (filter) q = filter(q);
  const { count, error } = await q;
  if (error) return `ERR ${error.message}`;
  return count;
}

console.log('=== LOCAL Docker margin DB (127.0.0.1:54322) ===\n');

const totalDocs = await count('documents');
console.log('documents total:', totalDocs);

// by author
const { data: byAuthor } = await sb.from('documents').select('author').neq('author', null);
const ac = {};
for (const d of byAuthor || []) ac[d.author] = (ac[d.author] || 0) + 1;
console.log('docs by author (top 20):', JSON.stringify(ac, null, 0).slice(0, 600));

// Zhang Yiming specifically
const zy = await count('documents', (q) => q.ilike('author', '%张一鸣%').or('title.ilike.%张一鸣%,author.ilike.%Yiming%,author.ilike.%Zhang%'));
console.log('张一鸣 (author/title match):', zy);

// 笑傲股市
const xiao = await count('documents', (q) => q.ilike('title', '%笑傲股市%'));
console.log('笑傲股市 (title match):', xiao);
const { data: xiaoDocs } = await sb.from('documents').select('id,title,author,folder,format,visibility').ilike('title', '%笑傲股市%').limit(5);
console.log('  样例:', JSON.stringify(xiaoDocs, null, 0).slice(0, 400));

// folder breakdown
const { data: byFolder } = await sb.from('documents').select('folder');
const fc = {};
for (const d of byFolder || []) { const f = d.folder || '(null)'; fc[f] = (fc[f] || 0) + 1; }
console.log('docs by folder:', JSON.stringify(fc, null, 0).slice(0, 600));

// insights tag
const insightCount = await count('documents', (q) => q.contains('tags', ['insight']));
console.log('docs with insight tag:', insightCount);

// wiki
const wikiCount = await count('wiki_pages');
console.log('wiki_pages:', wikiCount);

// annotations
const annCount = await count('annotations');
console.log('annotations:', annCount);
const { data: annSample } = await sb.from('annotations').select('id,user_id,document_id,content,created_at').limit(3);
console.log('  annotation 样例:', JSON.stringify(annSample, null, 0).slice(0, 400));

// chapters / paragraphs
console.log('chapters:', await count('chapters'));
console.log('paragraphs:', await count('paragraphs'));

// users
console.log('auth users (profiles):', await count('profiles'));
const { data: profiles } = await sb.from('profiles').select('id,username,display_name').limit(10);
console.log('  profiles:', JSON.stringify(profiles, null, 0).slice(0, 500));
