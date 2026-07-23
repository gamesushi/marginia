// Import local books (content/book) + insights (BestBlogs/posts/source_insights)
// into the Supabase cloud project. RUN LOCALLY — never on Vercel.
//
// Usage:
//   1. Create a seed owner account in Supabase (Auth → Users → "Add user").
//      Copy its UUID — put it in SEED_USER_ID below.
//   2. Put your service_role key + URL in a local file `scripts/.env.local`
//      (this file is git-ignored; never commit the service_role key):
//        SUPABASE_URL=https://xxxx.supabase.co
//        SUPABASE_SERVICE_ROLE_KEY=eyJ...
//   3. node scripts/import-local-data.mjs
//
// What it does:
//   - Uploads every file under content/book to the `documents` Storage bucket
//     at path `<SEED_USER_ID>/<safe-name>`, then inserts a `documents` row
//     (visibility=public, folder='天涯神贴').
//   - Uploads each .md under BestBlogs/posts/source_insights to Storage and
//     inserts a `documents` row (format=markdown, folder='insights').
//   - Files >45MB are skipped with a warning (Storage anon/role hard cap).

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { createClient } from '@supabase/supabase-js';

// ---- Config (edit these) ----
const SEED_USER_ID = process.env.SEED_USER_ID || '676cda6d-6bc1-4870-bbff-93821875c6f9';
const BOOKS_DIR = join(process.cwd(), 'content/book');
const INSIGHTS_DIR = join(process.cwd(), 'BestBlogs/posts/source_insights');
const BUCKET = 'documents';
const MAX_BYTES = 45 * 1024 * 1024; // 45MB safety cap
// ---- /Config ----

function loadEnv() {
  const p = join(process.cwd(), 'scripts/.env.local');
  try {
    const raw = readFileSync(p, 'utf8');
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {
    console.error('Missing scripts/.env.local — see header comment.');
    process.exit(1);
  }
}
loadEnv();

const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) {
  console.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set in scripts/.env.local');
  process.exit(1);
}
if (SEED_USER_ID.startsWith('PASTE_')) {
  console.error('Set SEED_USER_ID at the top of this script to your seed user UUID.');
  process.exit(1);
}

const supabase = createClient(URL, KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const EXT_FORMAT = {
  '.epub': 'epub',
  '.txt': 'txt',
  '.md': 'markdown',
  '.markdown': 'markdown',
  '.pdf': 'pdf',
};

function safeName(name) {
  // Storage keys choke on spaces/CJK in some configs; keep a CJK-friendly but
  // safe slug. We keep the original basename (CJK is fine in Storage paths).
  return name;
}

async function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...(await walk(full)));
    else out.push(full);
  }
  return out;
}

let ok = 0;
let skipped = 0;

async function importFile(filePath, folder) {
  const ext = extname(filePath).toLowerCase();
  const format = EXT_FORMAT[ext];
  if (!format) return; // unsupported type, skip silently

  const size = statSync(filePath).size;
  if (size > MAX_BYTES) {
    console.warn(`SKIP (>${MAX_BYTES / 1024 / 1024}MB): ${filePath}`);
    skipped++;
    return;
  }

  const title = basename(filePath, ext);
  const storagePath = `${SEED_USER_ID}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;
  const contentTypes = {
    epub: 'application/epub+zip',
    pdf: 'application/pdf',
    md: 'text/markdown',
    markdown: 'text/markdown',
    txt: 'text/plain',
  };

  const fileBody = readFileSync(filePath);
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, fileBody, {
      contentType: contentTypes[format] || 'application/octet-stream',
      upsert: false,
    });
  if (upErr) {
    console.error(`UPLOAD FAIL ${filePath}: ${upErr.message}`);
    skipped++;
    return;
  }

  const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);

  const { error: dbErr } = await supabase.from('documents').insert({
    user_id: SEED_USER_ID,
    title,
    description: '',
    format,
    visibility: 'public',
    folder,
    file_url: urlData.publicUrl,
    file_size: size,
    language: 'zh',
    ...(format === 'pdf' ? { is_parsed: true } : {}),
  });
  if (dbErr) {
    console.error(`DB FAIL ${title}: ${dbErr.message}`);
    skipped++;
    return;
  }
  ok++;
  if (ok % 25 === 0) console.log(`  ...imported ${ok}`);
}

async function main() {
  console.log('Importing books from', BOOKS_DIR);
  const books = await walk(BOOKS_DIR);
  for (const f of books) await importFile(f, '天涯神贴');
  console.log(`Books done: ${ok} imported, ${skipped} skipped`);

  console.log('Importing insights from', INSIGHTS_DIR);
  let insOk = 0;
  for (const f of readdirSync(INSIGHTS_DIR)) {
    if (!f.toLowerCase().endsWith('.md')) continue;
    const before = ok;
    await importFile(join(INSIGHTS_DIR, f), 'insights');
    if (ok > before) insOk++;
  }
  console.log(`Insights done: ${insOk} imported`);

  console.log(`\nTOTAL: ${ok} documents imported, ${skipped} skipped.`);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
