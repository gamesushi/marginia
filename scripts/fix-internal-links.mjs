// Restore source paragraphs from the link-rewrite backup and re-apply the
// rewrite as clickable Markdown links ([text](/document/id)) instead of bare
// relative paths.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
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
function sha256(s) { return createHash('sha256').update(s, 'utf8').digest('hex'); }
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

const backupDir = new URL('./link-backups/', import.meta.url);
const files = readdirSync(backupDir).filter((f) => f.startsWith('paragraph-links-')).sort();
if (!files.length) throw new Error('no backup found');
const backup = JSON.parse(readFileSync(new URL(files[files.length - 1], backupDir), 'utf8'));

const { links } = JSON.parse(readFileSync(new URL('./external-links.json', import.meta.url), 'utf8'));
const urlToDoc = new Map();
for (const link of links) {
  const fileUrl = `bookhub://bookhub/insights/External_Links/${link.id}.md`;
  const { data } = await sb.from('documents').select('id').eq('file_url', fileUrl).limit(1);
  if (data?.[0]) urlToDoc.set(link.url, data[0].id);
}

const updates = [];
for (const item of backup) {
  let content = item.before;
  for (const [url, docId] of urlToDoc) {
    const internal = `/document/${docId}`;
    const bare = new RegExp(esc(url) + '\\*?', 'g');
    // Markdown link: keep the original link text, swap the target.
    const md = new RegExp('\\]\\(' + esc(url) + '\\*?\\)', 'g');
    content = content.replace(md, `](${internal})`);
    content = content.replace(bare, `[站内资料](${internal})`);
  }
  if (content !== item.before) {
    updates.push({ id: item.id, content, content_hash: sha256(content), word_count: content.length });
  }
}

const out = new URL(`./paragraph-links-clickable-${Date.now()}.json`, backupDir);
writeFileSync(out, JSON.stringify(updates.map((u) => ({ id: u.id, content: u.content })), null, 2));
console.log(`restored_and_relinked=${updates.length} of ${backup.length}`);
for (let i = 0; i < updates.length; i += 100) {
  for (const u of updates.slice(i, i + 100)) {
    const { error } = await sb.from('paragraphs').update({
      content: u.content, content_hash: u.content_hash, word_count: u.word_count,
    }).eq('id', u.id);
    if (error) throw new Error(error.message);
  }
}
console.log('DONE');
