// Fix language blocks that were severed by the X-media restore script.
//
// Root cause: restore-x-media.mjs inserted `:::lang common` media blocks INSIDE
// an open `:::lang eng` block. When the common block closed, the remainder of
// the English block was left with no language wrapper, so the renderer showed
// it unconditionally (Chinese mode leaked English).
//
// Fix: walk the paragraph list; when a `:::lang common` block interrupts an
// open language block, remember that language. After the common block closes,
// if the next substantive paragraph is "naked" (no lang context), re-open the
// remembered language block before it.
//
// Usage: node scripts/fix-lang-blocks.mjs [--dry]
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';

const DRY = process.argv.includes('--dry');
const INSIGHTS = '/Users/hebeihang/Documents/bookhub-4/content/insights';
const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

const ARTICLES = [
  { key: 'Benjamin', doc: 'c0f7abd5-ae2e-4aa0-87be-a3ef15678e27', rel: 'Benjamin_Chan/KOL合集/How_to_grow_a_personal_brand_from_zero_in_2027.md' },
  { key: 'Deniz', doc: 'fc4515a6-2abe-4599-bfe8-f4b77b6e9455', rel: 'Deniz_Sancar/KOL合集/How_to_go_viral_on_social_media_with_Claude.md' },
  { key: 'Noah', doc: '23b3f5c3-add9-448b-a97f-a5831b156a4f', rel: 'Noah_Anti_Bear_Thesis/KOL合集/How_to_escape_the_rat_race.md' },
];

const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const OPEN_RE = /^:::lang\s+([^\s]+)\s*$/;
const splitParas = (text) => text.trim().split(/\n{2,}/).map(p => p.trim()).filter(Boolean);

function repair(paras) {
  const out = [];
  let lang = null;        // current language block
  let interrupted = null; // language severed by a common block, awaiting re-open
  let reopened = 0;
  let nakedBefore = 0;

  for (const para of paras) {
    const t = para.trim();
    const m = OPEN_RE.exec(t);
    if (m) {
      if (m[1] === 'common') {
        if (lang && lang !== 'common') interrupted = lang;
        lang = 'common';
      } else {
        lang = m[1];
        interrupted = null; // a fresh language block supersedes any pending restore
      }
      out.push(para);
      continue;
    }
    if (t === ':::') {
      lang = null;
      out.push(para);
      continue;
    }
    // substantive paragraph (empty lines were already dropped by splitParas)
    if (lang === null && interrupted !== null) {
      // This content was orphaned by a common block — re-open the language.
      out.push(`:::lang ${interrupted}`);
      lang = interrupted;
      interrupted = null;
      reopened++;
    }
    if (lang === null) nakedBefore++;
    out.push(para);
  }
  return { out, reopened, nakedBefore };
}

console.log(DRY ? '=== DRY RUN ===\n' : '=== APPLY ===\n');

for (const art of ARTICLES) {
  const filePath = `${INSIGHTS}/${art.rel}`;
  const text = readFileSync(filePath, 'utf8');
  const fm = text.match(/^---\n[\s\S]*?\n---\n?/);
  const head = fm ? fm[0] : '';
  const body = fm ? text.slice(fm[0].length) : text;
  const paras = splitParas(body);
  const { out, reopened, nakedBefore } = repair(paras);
  const newBody = out.join('\n\n');
  const newText = head + '\n' + newBody + '\n';

  console.log(`${art.key}: paras ${paras.length} -> ${out.length}, re-opened blocks=${reopened}, naked-left=${nakedBefore}`);

  if (DRY) continue;

  writeFileSync(filePath, newText, 'utf8');
  console.log(`  WROTE ${art.rel}`);

  // Rebuild production paragraphs (annotations were verified = 0).
  const newParas = splitParas(newBody);
  const { data: chs } = await sb.from('chapters').select('id').eq('document_id', art.doc).order('order_index');
  if (!chs?.length) { console.log(`  NO CHAPTERS for ${art.key}`); continue; }
  const chapterId = chs[0].id;
  const { error: delErr } = await sb.from('paragraphs').delete().eq('chapter_id', chapterId);
  if (delErr) { console.error(`  delete fail ${art.key}: ${delErr.message}`); process.exit(1); }
  const rows = newParas.map((c, i) => ({
    chapter_id: chapterId,
    document_id: art.doc,
    order_index: i,
    content: c,
    content_hash: sha256(c),
    word_count: c.length,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from('paragraphs').insert(rows.slice(i, i + 500));
    if (error) { console.error(`  insert fail ${art.key} [${i}]: ${error.message}`); process.exit(1); }
  }
  await sb.from('chapters').update({ paragraph_count: newParas.length }).eq('id', chapterId);
  console.log(`  OK ${art.key}: ${newParas.length} paragraphs in DB`);
}

console.log('\nDONE');
