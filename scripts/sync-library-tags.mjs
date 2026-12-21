/**
 * Derive taxonomy tags from the hardcoded library folder hierarchy and write
 * them into documents.tags (union, idempotent). Mirrors the board/person
 * grouping in src/app/(main)/library/page.tsx so the tag board and the old
 * tree stay in agreement.
 *
 * Tag model (per user request): a doc inherits a tag for every folder level
 * it sits under, e.g. "Wesco Shareholder Letters" (Munger, 财经) gets:
 *   洞察 / 财经 / 查理·芒格
 *
 * Usage:
 *   node scripts/sync-library-tags.mjs --dry     # preview only, no writes
 *   node scripts/sync-library-tags.mjs           # backup + write
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const DRY = process.argv.includes('--dry');

const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// --- Board / person mapping (keep in sync with library/page.tsx) ---
const FINANCE = ['查理·芒格', '段永平', '沃伦·巴菲特'];
const BUSINESS = ['Dan Koe', '张一鸣', '黄峥', '埃隆·马斯克'];
const COMMS = ['Max | The Chart Guy', 'Deniz Sancar', 'Benjamin Chan'];
const GROWTH = ['Noah | Anti Bear Thesis'];
const PERSON_BOARD = new Map();
for (const p of FINANCE) PERSON_BOARD.set(p, '财经');
for (const p of BUSINESS) PERSON_BOARD.set(p, '商业');
for (const p of COMMS) PERSON_BOARD.set(p, '传播');
for (const p of GROWTH) PERSON_BOARD.set(p, '成长');

const BOARD_ICON = ['洞察', '财经', '商业', '传播', '成长'];

/** Derive the folder-path tags for a document. */
function tagsFor(doc) {
  const tags = Array.isArray(doc.tags) ? doc.tags : [];
  const isInsight = tags.includes('insight');
  const author = doc.author || '';
  const board = PERSON_BOARD.get(author);
  const person = author || null;

  // Known person → 洞察 / board / person
  if (board) {
    // Dan Koe is business but not insight-tagged; still belongs to 洞察 board.
    return { tags: ['洞察', board, person].filter(Boolean), board, person, matched: 'person' };
  }
  // Unknown author: keep whatever tags they have; if insight-tagged, at least 洞察.
  const base = [...tags];
  if (isInsight && !base.includes('洞察')) base.push('洞察');
  return { tags: base, board: null, person: null, matched: 'other', isInsight };
}

const all = [];
const PAGE = 500;
let from = 0;
while (true) {
  const { data, error } = await sb.from('documents')
    .select('id,title,author,tags,folder,category,file_url,visibility,status')
    .order('id')
    .range(from, from + PAGE - 1);
  if (error) { console.error('fetch error:', error.message); process.exit(1); }
  all.push(...(data || []));
  if (!data || data.length < PAGE) break;
  from += PAGE;
}
console.log(`total documents: ${all.length}`);

const plan = [];
const boardCount = {};
const matchedCount = {};
for (const d of all) {
  const derived = tagsFor(d);
  const old = Array.isArray(d.tags) ? d.tags : [];
  const merged = Array.from(new Set([...old, ...derived.tags]));
  const changed = merged.length !== old.length || merged.some((t, i) => t !== old[i]);
  if (changed) plan.push({ id: d.id, title: d.title, author: d.author, old, merged, derived });
  matchedCount[derived.matched] = (matchedCount[derived.matched] || 0) + 1;
  if (derived.board) boardCount[derived.board] = (boardCount[derived.board] || 0) + 1;
}

console.log('match breakdown:', JSON.stringify(matchedCount));
console.log('board breakdown:', JSON.stringify(boardCount));
console.log(`docs needing tag update: ${plan.length}`);
console.log('\n--- sample derived tags ---');
for (const p of plan.slice(0, 25)) {
  console.log(`  [${p.derived.board || p.derived.matched}] ${p.title} (${p.author})`);
  console.log(`      ${JSON.stringify(p.old)}  ->  ${JSON.stringify(p.merged)}`);
}

if (DRY) { console.log('\nDRY RUN — no writes.'); process.exit(0); }

// Backup old tags (full snapshot) before any write.
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupPath = new URL(`./tag-backups/documents-tags-${stamp}.json`, import.meta.url);
writeFileSync(backupPath, JSON.stringify(all.map(d => ({ id: d.id, title: d.title, tags: d.tags })), null, 2));
console.log(`\nbackup written: ${fileURLToPath(backupPath)}`);

let done = 0;
const BATCH = 20;
for (let i = 0; i < plan.length; i += BATCH) {
  const slice = plan.slice(i, i + BATCH);
  await Promise.all(slice.map(async (p) => {
    const { error } = await sb.from('documents').update({ tags: p.merged }).eq('id', p.id);
    if (error) console.error(`  update failed ${p.id}:`, error.message);
    else done++;
  }));
}
console.log(`\nupdated ${done}/${plan.length} documents.`);
