// Extract one cached fxtwitter X Article payload into a readable outline:
//   - Every non-atomic block with type + text (links resolved inline).
//   - MEDIA blocks are emitted as [IMG n](url) so the translator can anchor them.
// Usage: node scripts/extract-x-article.mjs <fx-id> [out.txt]
import { readFileSync, writeFileSync } from 'node:fs';

const id = process.argv[2];
if (!id) { console.error('usage: extract-x-article.mjs <fx-id> [out.txt]'); process.exit(1); }
const fx = JSON.parse(readFileSync(new URL(`./x-articles/fx_${id}.json`, import.meta.url), 'utf8'));
const a = fx.tweet.article;
if (!a) { console.error('no article in payload'); process.exit(1); }
const c = a.content || {};
const blocks = c.blocks || [];
const em = c.entityMap || [];
const ent = {};
for (const e of em) ent[String(e.key)] = e.value || {};
const idUrl = new Map();
for (const m of (a.media_entities || [])) {
  const mi = m.media_info || {};
  let url, poster;
  if (mi.__typename === 'ApiVideo') {
    const v = (mi.variants || []).find(x => x.content_type === 'video/mp4');
    url = v?.url; poster = mi.preview_image?.original_img_url;
  } else url = mi.original_img_url;
  if (url) idUrl.set(String(m.media_id), { url, poster, type: mi.__typename });
}

const lines = [];
lines.push(`TITLE: ${a.title}`);
lines.push(`AUTHOR: @${fx.tweet.author?.screen_name}`);
lines.push(`DATE: ${a.created_at}`);
lines.push(`BLOCKS: ${blocks.length}`);
lines.push('');

function resolve(block) {
  const txt = block.text || '';
  const ranges = (block.entityRanges || []).slice().sort((x, y) => x.offset - y.offset);
  const out = [];
  let last = 0;
  for (const r of ranges) {
    const v = ent[String(r.key)] || {};
    out.push(txt.slice(last, r.offset));
    const seg = txt.slice(r.offset, r.offset + r.length);
    if (v.type === 'LINK') {
      const href = v.data?.url || '';
      out.push(`[${seg}](${href})`);
    } else if (v.type === 'MEDIA') {
      const item = (v.data?.mediaItems || [])[0];
      const info = item ? idUrl.get(String(item.mediaId)) : null;
      if (info) out.push(`[IMG ${info.type === 'ApiVideo' ? 'VIDEO' : 'IMAGE'}](${info.url})`);
      else out.push(seg);
    } else if (v.type === 'MARKDOWN') {
      out.push(`\n\n[MARKDOWN]\n${v.data?.markdown || ''}\n[/MARKDOWN]\n\n`);
    } else out.push(seg);
    last = r.offset + r.length;
  }
  out.push(txt.slice(last));
  return out.join('');
}

const prefix = { 'header-one': '# ', 'header-two': '## ', 'unordered-list-item': '- ', 'ordered-list-item': '1. ', blockquote: '> ' };
for (let i = 0; i < blocks.length; i++) {
  const b = blocks[i];
  if (b.type === 'atomic') {
    for (const r of (b.entityRanges || [])) {
      const v = ent[String(r.key)] || {};
      if (v.type === 'MARKDOWN') {
        lines.push(`[BLOCK ${i}] [MARKDOWN]\n${v.data?.markdown || ''}\n[/MARKDOWN]`);
        continue;
      }
      const item = (v.data?.mediaItems || [])[0];
      const info = item ? idUrl.get(String(item.mediaId)) : null;
      if (info) lines.push(`[BLOCK ${i}] [IMG ${info.type === 'ApiVideo' ? 'VIDEO' : 'IMAGE'}](${info.url})`);
    }
    continue;
  }
  const text = resolve(b).trim();
  if (!text) continue;
  lines.push(`[BLOCK ${i}] ${prefix[b.type] || ''}${text}`);
}
const content = lines.join('\n') + '\n';
const out = process.argv[3] || `/tmp/kol-fetch/outline-${id}.txt`;
writeFileSync(out, content, 'utf8');
console.log(`wrote ${out} (${lines.length} lines)`);
