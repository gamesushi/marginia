/**
 * Back up all production document descriptions, then write the generated
 * Chinese summaries into documents.description. Re-runnable: backup is only
 * written once (unless --force-backup), updates are idempotent.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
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

const BACKUP_DIR = new URL('./summary-backups/', import.meta.url);
mkdirSync(BACKUP_DIR, { recursive: true });
const backupPath = new URL('./descriptions-v1-low-info.json', BACKUP_DIR);
const forceBackup = process.argv.includes('--force-backup');

async function fetchAllDocuments() {
  const rows = [];
  let lastId = '';
  for (;;) {
    let q = sb.from('documents').select('id,description').order('id').limit(1000);
    if (lastId) q = q.gt('id', lastId);
    const { data, error } = await q;
    if (error) throw new Error(`documents: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) break;
    lastId = data[data.length - 1].id;
  }
  return rows;
}

const summaries = {};
for (let i = 1; i <= 30; i++) {
  const tag = String(i).padStart(3, '0');
  const batch = JSON.parse(readFileSync(new URL(`./rich-summary-outputs/batch-${tag}.json`, import.meta.url), 'utf8'));
  Object.assign(summaries, batch);
}
console.log('summaries loaded:', Object.keys(summaries).length);

console.log('loading production documents...');
const docs = await fetchAllDocuments();
console.log('documents:', docs.length);

if (!existsSync(backupPath) || forceBackup) {
  const original = Object.fromEntries(docs.map((d) => [d.id, d.description ?? '']));
  writeFileSync(backupPath, JSON.stringify(original, null, 2), 'utf8');
  console.log('backup written:', backupPath.pathname);
} else {
  console.log('backup already exists, keeping it:', backupPath.pathname);
}

const missing = docs.filter((d) => !summaries[d.id]);
if (missing.length) throw new Error(`No summary for ${missing.length} documents: ${missing.slice(0, 5).map((d) => d.id).join(', ')}`);

const changed = docs.filter((d) => (d.description ?? '') !== summaries[d.id]);
console.log('to update:', changed.length, 'unchanged:', docs.length - changed.length);

const CONCURRENCY = 20;
let done = 0;
for (let i = 0; i < changed.length; i += CONCURRENCY) {
  const slice = changed.slice(i, i + CONCURRENCY);
  const results = await Promise.all(
    slice.map((d) =>
      sb.from('documents').update({ description: summaries[d.id] }).eq('id', d.id)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(`update failed at ${i}: ${failed.error.message}`);
  done += slice.length;
  if (done % 200 === 0 || done === changed.length) console.log(`updated ${done}/${changed.length}`);
}

const verify = await fetchAllDocuments();
const wrong = verify.filter((d) => (d.description ?? '') !== summaries[d.id]);
console.log('verification:', wrong.length === 0 ? 'ALL OK' : `${wrong.length} mismatches`);
if (wrong.length) process.exitCode = 1;
