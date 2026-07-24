// Cleanup: delete the wrongly-imported insight docs so we can re-import them
// with the correct tags/author/file_url structure.
//
// Bulk delete server-side (no local row fetching) to avoid OOM in the sandbox.
// Targets documents whose folder is one of the buggy bookhub-4 persons or
// the legacy 'insights' folder.
//
// chapters/paragraphs cascade-delete via FK ON DELETE CASCADE.
//
// RUN LOCALLY. Requires scripts/.env.local (SUPABASE_URL + SERVICE_ROLE_KEY).

import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const raw = readFileSync(new URL('./.env.local', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// buggy imports set folder = person; legacy BestBlogs insights set folder='insights'
const TARGET_FOLDERS = ['Warren_Buffett', 'Charles_Munger', 'Duan_Yongping', 'insights'];

for (const folder of TARGET_FOLDERS) {
  const { count, error } = await sb
    .from('documents')
    .delete({ count: 'exact' })
    .eq('folder', folder);
  if (error) {
    console.error(`  delete error (folder=${folder}):`, error.message);
  } else {
    console.log(`  folder=${folder}: deleted ${count ?? '?'} docs`);
  }
}

console.log('\nDONE. (orphaned storage objects in bucket are harmless; re-import does not use storage)');
