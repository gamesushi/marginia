// Restore images/videos that were dropped when X Articles were imported.
//
// The X Article importer kept only MARKDOWN/LINK entities and dropped MEDIA
// entities. The media (pbs.twimg.com images / video.twimg.com mp4) is still in
// the raw fxtwitter payload under article.media_entities + content.entityMap.
// Source markdown reserved placeholder paragraphs ([视频 N] / > [图片]) but
// never filled them; some media were not even given a placeholder.
//
// This script:
//   1. parses media (ordered by block) from cached fxtwitter payloads
//   2. matches each placeholder to media by anchor sentence (dedup per lang)
//   3. inserts media that had no placeholder at the anchor paragraph
//   4. writes a media markdown `![](url)` / `<video ...></video>` block that
//      is wrapped in `:::lang common` so it shows in BOTH chs and eng modes
//   5. rebuilds the production DB paragraphs for each document
//
// Usage: node scripts/restore-x-media.mjs [--dry]
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const DRY = process.argv.includes('--dry');
const INSIGHTS = '/Users/hebeihang/Documents/bookhub-4/content/insights';

const ARTICLES = [
  { key: 'Benjamin', id: '2133178904970183038', doc: 'c0f7abd5-ae2e-4aa0-87be-a3ef15678e27', rel: 'Benjamin_Chan/KOL合集/How_to_grow_a_personal_brand_from_zero_in_2027.md' },
  { key: 'Deniz', id: '2131144556624384330', doc: 'fc4515a6-2abe-4599-bfe8-f4b77b6e9455', rel: 'Deniz_Sancar/KOL合集/How_to_go_viral_on_social_media_with_Claude.md' },
  { key: 'Noah', id: '2133609998731067408', doc: '23b3f5c3-add9-448b-a97f-a5831b156a4f', rel: 'Noah_Anti_Bear_Thesis/KOL合集/How_to_escape_the_rat_race.md' },
  { key: 'Max', id: '2134111191274328459', doc: 'edd2e501-9693-4fb7-a148-30da4ba20f18', rel: 'Max_The_Chart_Guy/KOL合集/How_to_grow_on_X_from_zero.md' },
];

const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

function norm(s) {
  return String(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
function tokens(s) {
  return new Set(norm(s).split(' ').filter(w => w.length > 2));
}
function jaccard(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

function parseMedia(fx) {
  const a = fx.tweet.article;
  const c = a.content || {};
  const em = c.entityMap || [];
  const blocks = c.blocks || [];
  const idUrl = new Map();
  for (const m of (a.media_entities || [])) {
    const mi = m.media_info || {};
    let url, poster;
    if (mi.__typename === 'ApiVideo') {
      const v = (mi.variants || []).find(x => x.content_type === 'video/mp4');
      url = v?.url;
      poster = mi.preview_image?.original_img_url;
    } else {
      url = mi.original_img_url;
    }
    if (url) idUrl.set(String(m.media_id), { url, poster, type: mi.__typename });
  }
  const entMedia = new Map();
  for (const e of em) {
    if (e.value?.type === 'MEDIA') {
      const first = (e.value.data?.mediaItems || [])[0];
      if (first) entMedia.set(String(e.key), idUrl.get(String(first.mediaId)));
    }
  }
  const media = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    for (const r of (b.entityRanges || [])) {
      const info = entMedia.get(String(r.key));
      if (!info) continue;
      let anchor = '';
      for (let j = i - 1; j >= 0 && !anchor; j--) {
        const t = (blocks[j].text || '').trim();
        if (blocks[j].type !== 'atomic' && t.length > 15) anchor = t;
      }
      media.push({ ...info, anchor, block: i });
    }
  }
  return media;
}

function mediaBlock(m) {
  // Wrap in a `common` language block so the figure shows in chs + eng modes.
  if (m.type === 'ApiVideo') {
    const poster = m.poster ? ` poster="${m.poster}"` : '';
    return `:::lang common\n\n<video controls preload="metadata"${poster} src="${m.url}"></video>\n\n:::`;
  }
  return `:::lang common\n\n![](${m.url})\n\n:::`;
}

function splitParas(text) {
  return text.trim().split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
}

import { createHash } from 'node:crypto';
function sha256(s) { return createHash('sha256').update(s, 'utf8').digest('hex'); }

const report = [];

for (const art of ARTICLES) {
  const fx = JSON.parse(readFileSync(new URL(`./x-articles/fx_${art.id}.json`, import.meta.url), 'utf8'));
  const media = parseMedia(fx);
  const filePath = `${INSIGHTS}/${art.rel}`;
  const text = readFileSync(filePath, 'utf8');
  const fm = text.match(/^---\n[\s\S]*?\n---\n?/);
  const head = fm ? fm[0] : '';
  const body = fm ? text.slice(fm[0].length) : text;
  const paras = splitParas(body);

  // Track lang context + placeholder kind per paragraph.
  let lang = null;
  const info = paras.map((p) => {
    const t = p.trim();
    const lm = /^:::lang\s+([^\s]+)\s*$/.exec(t);
    if (lm) { lang = lm[1]; return { text: p, origText: p, lang: null, ph: null, anchor: '' }; }
    if (t === ':::') { lang = null; return { text: p, origText: p, lang: null, ph: null, anchor: '' }; }
    const phNum = /^\[视频\s*(\d+)\]$/.exec(t);
    const phImg = /^>?\s*\[图片\]$/.test(t);
    return { text: p, origText: p, lang, ph: phNum ? `v${phNum[1]}` : (phImg ? 'img' : null), anchor: '' };
  });
  // Anchors are computed from the ORIGINAL text snapshot so insertions during
  // the insert phase can't pollute later matches.
  let last = '';
  for (const it of info) {
    it.anchor = last;
    // Only substantive paragraphs (enough word tokens) become anchors. Short
    // quote/equation lines like "> 6 = 3 + 3" carry no matching signal.
    if (it.origText.trim() && !it.ph && !/^:::lang/.test(it.origText.trim()) &&
        it.origText.trim() !== ':::' && tokens(it.origText).size >= 4) {
      last = it.origText;
    }
  }

  const phItems = info.filter(it => it.ph !== null);
  report.push(`\n========== ${art.key}: media=${media.length} placeholders=${phItems.length} sourceParas=${paras.length} ==========`);

  // Match English placeholders to media in document order (monotonic cursor),
  // which is exact when placeholders are 1:1 with media (Noah). When media
  // outnumber placeholders (some were not transcribed), the cursor can run
  // ahead; we then look back over ALL unused media for the best anchor match so
  // trailing placeholders like [视频 8] still get assigned.
  const assign = new Map(); // info index -> media index
  const claimed = new Set();
  const engPh = info.map((it, k) => ({ it, k })).filter(({ it }) => it.ph && it.lang === 'eng');
  let cursor = 0;
  for (const { it, k } of engPh) {
    let best = -1, bestScore = 0;
    // forward search from cursor
    for (let j = cursor; j < media.length; j++) {
      if (claimed.has(j)) continue;
      const s = jaccard(it.anchor, media[j].anchor);
      if (s > bestScore) { bestScore = s; best = j; }
    }
    // if no confident forward match, search all unused media (backfill)
    if (bestScore < 0.08) {
      for (let j = 0; j < media.length; j++) {
        if (claimed.has(j)) continue;
        const s = jaccard(it.anchor, media[j].anchor);
        if (s > bestScore) { bestScore = s; best = j; }
      }
    }
    if (best < 0) {
      // last resort: first unused media in order
      for (let j = 0; j < media.length; j++) if (!claimed.has(j)) { best = j; break; }
    }
    if (best >= 0) {
      assign.set(k, best); claimed.add(best);
      cursor = best + 1;
    }
  }
  // Numeric placeholders: chinese reuses english mapping by number.
  const numMap = new Map();
  for (const [k, mi] of assign) {
    const it = info[k];
    if (it.ph.startsWith('v')) numMap.set(it.ph, mi);
  }
  const engImgIdx = [...assign.entries()].filter(([k]) => info[k].ph === 'img').map(([,mi]) => mi);
  let imgSeq = 0;
  for (let k = 0; k < info.length; k++) {
    const it = info[k];
    if (!it.ph || it.lang === 'eng') continue;
    if (it.ph.startsWith('v')) {
      if (numMap.has(it.ph)) assign.set(k, numMap.get(it.ph));
    } else {
      assign.set(k, engImgIdx[imgSeq] ?? imgSeq); imgSeq++;
    }
  }

  // Replace placeholder paragraphs. For numeric placeholders we keep the
  // language-specific paragraph but swap content to a common media block.
  // To avoid duplicate figures in chs+eng, only replace the FIRST language
  // occurrence per media with a common block and DROP the other occurrence.
  const usedMedia = new Set();
  const drop = new Set();
  for (const [k, mi] of assign) {
    if (mi == null || !media[mi]) continue;
    const it = info[k];
    if (usedMedia.has(mi)) {
      drop.add(k); // duplicate language occurrence -> remove
    } else {
      it.text = mediaBlock(media[mi]);
      usedMedia.add(mi);
    }
    report.push(`  ${it.ph} [${it.lang}] <- m${mi + 1} (${media[mi].type})${drop.has(k) ? ' [DROPPED dup]' : ''}`);
  }

  // Insert media that had no placeholder, at the best matching anchor paragraph.
  const remaining = media.map((_, i) => i).filter(i => !usedMedia.has(i));
  for (const mi of remaining) {
    const m = media[mi];
    let bestK = -1, bestScore = 0;
    for (let k = 0; k < info.length; k++) {
      const it = info[k];
      if (it.ph || !it.origText.trim() || /^:::lang/.test(it.origText.trim()) || it.origText.trim() === ':::') continue;
      const s = jaccard(m.anchor, it.origText);
      if (s > bestScore) { bestScore = s; bestK = k; }
    }
    if (bestK >= 0) {
      info[bestK].text = info[bestK].text + '\n\n' + mediaBlock(m);
      report.push(`  INSERT m${mi + 1} (${m.type}) score=${bestScore.toFixed(2)} anchor="${m.anchor.slice(0, 45)}" => target="${info[bestK].origText.slice(0, 70).replace(/\n/g, ' ')}"`);
    } else {
      report.push(`  !! NO ANCHOR for m${mi + 1}: ${m.anchor.slice(0, 60)}`);
    }
  }

  const newBody = info.map((it, k) => drop.has(k) ? null : it.text).filter(t => t !== undefined && t !== null).join('\n\n');
  art._newText = head + '\n' + newBody + '\n';
  art._paras = splitParas(newBody);
  report.push(`  final sourceParas=${art._paras.length}`);
}

console.log(report.join('\n'));

if (DRY) { console.log('\nDRY RUN — nothing written.'); process.exit(0); }

// Write source md files
for (const art of ARTICLES) {
  writeFileSync(`${INSIGHTS}/${art.rel}`, art._newText, 'utf8');
  console.log(`WROTE ${art.rel}`);
}

// Rebuild production paragraphs for each doc (annotations are all 0).
for (const art of ARTICLES) {
  const paras = art._paras;
  const { data: chs } = await sb.from('chapters').select('id').eq('document_id', art.doc).order('order_index');
  if (!chs?.length) { console.log(`NO CHAPTERS for ${art.key}`); continue; }
  const chapterId = chs[0].id;
  // delete old paragraphs for this chapter, then insert new in batches
  const { error: delErr } = await sb.from('paragraphs').delete().eq('chapter_id', chapterId);
  if (delErr) { console.error(`  delete fail ${art.key}: ${delErr.message}`); process.exit(1); }
  const rows = paras.map((c, i) => ({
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
  await sb.from('chapters').update({ paragraph_count: paras.length }).eq('id', chapterId);
  await sb.from('documents').update({ is_parsed: true }).eq('id', art.doc);
  console.log(`OK ${art.key}: ${paras.length} paragraphs`);
}
console.log('\nDONE');
