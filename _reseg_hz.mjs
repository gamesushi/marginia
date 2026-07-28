// Re-segment 黄峥 wall paragraphs in place, preserving annotation anchors.
// Usage:
//   node _reseg_hz.mjs local            # dry-run against local
//   node _reseg_hz.mjs local --apply    # apply to local
//   node _reseg_hz.mjs cloud --apply    # apply to cloud
import pg from 'pg';
import crypto from 'crypto';

const TARGET = process.argv[2] || 'local';
const APPLY = process.argv.includes('--apply');
const THRESHOLD = 300, TGT = 200, MAX = 320;

const CONN = TARGET === 'cloud'
  ? { host: 'aws-0-ap-southeast-1.pooler.supabase.com', port: 5432, user: 'postgres.qnupcuvfdqiyfdclhown', password: process.env.CLOUD_PW || 'bcAr2tiOjvkrM4Qk', database: 'postgres', ssl: { rejectUnauthorized: false } }
  : { host: '127.0.0.1', port: 54322, user: 'postgres', password: 'postgres', database: 'postgres' };

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const clen = (s) => [...s].length;

// Split a wall into chunks at sentence boundaries. Returns array of cut offsets
// (char indices where each chunk STARTS), guaranteeing losslessness. Cuts that
// would fall inside a protected [s,e) annotation range are removed (merged).
function computeCuts(text, protectedRanges) {
  const chars = [...text];
  if (chars.length <= THRESHOLD) return [0];
  // sentence end positions (char index just AFTER the sentence, incl. closers)
  const ends = [];
  for (let i = 0; i < chars.length; i++) {
    if (/[。！？!?…]/.test(chars[i])) {
      let j = i;
      while (j + 1 < chars.length && /[”』」）)】\s]/.test(chars[j + 1])) j++;
      ends.push(j + 1);
      i = j;
    }
  }
  if (ends[ends.length - 1] !== chars.length) ends.push(chars.length);
  // greedily choose cuts near TGT / before MAX
  const cuts = [0];
  let last = 0;
  for (let k = 0; k < ends.length; k++) {
    const e = ends[k];
    const nextEnd = ends[k + 1];
    const segLen = e - last;
    // flush at this sentence end if adding the next sentence would exceed MAX,
    // or we've already passed TGT
    const nextLen = nextEnd ? nextEnd - last : Infinity;
    if (segLen >= TGT || (nextEnd && nextLen > MAX)) {
      if (e < chars.length) { cuts.push(e); last = e; }
    }
  }
  // remove cuts that split a protected annotation range
  const filtered = cuts.filter((b) => b === 0 || !protectedRanges.some((r) => b > r.s && b < r.e));
  return filtered;
}

function sliceByCuts(chars, cuts) {
  const parts = [];
  for (let i = 0; i < cuts.length; i++) {
    const a = cuts[i], b = i + 1 < cuts.length ? cuts[i + 1] : chars.length;
    parts.push(chars.slice(a, b).join(''));
  }
  return parts;
}

const c = new pg.Client(CONN);
await c.connect();
console.log(`[${TARGET}] connected. mode=${APPLY ? 'APPLY' : 'DRY-RUN'}\n`);

const docs = (await c.query("SELECT id,title FROM documents WHERE author=$1 ORDER BY title", ['黄峥'])).rows;
let totalNew = 0, totalWalls = 0, totalReanchor = 0, verifyFail = 0;

for (const d of docs) {
  const paras = (await c.query(
    'SELECT id,chapter_id,order_index,content FROM paragraphs WHERE document_id=$1 ORDER BY order_index', [d.id])).rows;
  const anns = (await c.query(
    'SELECT id,paragraph_id,start_offset,end_offset,highlighted_text FROM annotations WHERE document_id=$1', [d.id])).rows;

  // plan
  const annByPara = {};
  for (const a of anns) (annByPara[a.paragraph_id] ||= []).push(a);

  const newOrder = [];        // { id?, content, isNew, chapter_id }
  const reanchor = [];        // { annId, newParaRef, start, end }  (newParaRef: index into newOrder)
  let walls = 0, added = 0;

  for (const p of paras) {
    const chars = [...p.content];
    const prot = (annByPara[p.id] || [])
      .filter((a) => a.start_offset != null && a.end_offset != null)
      .map((a) => ({ s: a.start_offset, e: a.end_offset }));
    if (chars.length <= THRESHOLD || p.content.startsWith('#')) {
      newOrder.push({ id: p.id, content: p.content, isNew: false, chapter_id: p.chapter_id });
      continue;
    }
    walls++;
    const cuts = computeCuts(p.content, prot);
    const parts = sliceByCuts(chars, cuts);
    // chunk 0 reuses original paragraph id; rest are new
    const baseIndex = newOrder.length;
    parts.forEach((content, ci) => {
      newOrder.push({ id: ci === 0 ? p.id : null, content, isNew: ci !== 0, chapter_id: p.chapter_id });
      if (ci !== 0) added++;
    });
    // re-anchor annotations on this paragraph
    for (const a of (annByPara[p.id] || [])) {
      if (a.start_offset == null) continue;
      // find chunk containing [s,e)
      let k = 0;
      for (let i = 0; i < cuts.length; i++) {
        const a0 = cuts[i], b0 = i + 1 < cuts.length ? cuts[i + 1] : chars.length;
        if (a.start_offset >= a0 && a.end_offset <= b0) { k = i; break; }
      }
      const newStart = a.start_offset - cuts[k];
      const newEnd = a.end_offset - cuts[k];
      reanchor.push({ annId: a.id, refIndex: baseIndex + k, start: newStart, end: newEnd,
                      hl: a.highlighted_text });
    }
  }

  if (walls === 0) { console.log(`《${d.title.slice(0,18)}》 no walls, skip`); continue; }
  totalWalls += walls; totalNew += added; totalReanchor += reanchor.length;
  console.log(`《${d.title.slice(0,18)}》 walls=${walls} +${added} paras (${paras.length}→${newOrder.length}) reanchor=${reanchor.length}`);
  newOrder.forEach((n, i) => { if (n.isNew || walls) {} });

  if (!APPLY) {
    // verify re-anchor correctness against planned content
    for (const r of reanchor) {
      const target = newOrder[r.refIndex].content;
      const got = [...target].slice(r.start, r.end).join('');
      const ok = got === r.hl;
      if (!ok) verifyFail++;
      console.log(`   reanchor ann=${r.annId.slice(0,8)} -> para#${r.refIndex} off=[${r.start},${r.end}] ok=${ok}` +
                  (ok ? '' : `\n     want="${r.hl}"\n     got ="${got}"`));
    }
    // show resulting chunk lengths for walls
    console.log('   new para lens:', newOrder.map(n => clen(n.content)).join(','));
    continue;
  }

  // ---- APPLY in a transaction ----
  await c.query('BEGIN');
  try {
    // 1. park existing paragraphs at high order_index to free the unique (chapter_id,order_index)
    await c.query('UPDATE paragraphs SET order_index = order_index + 100000 WHERE document_id=$1', [d.id]);
    // 2. write newOrder sequentially
    const idAtIndex = [];
    for (let i = 0; i < newOrder.length; i++) {
      const n = newOrder[i];
      if (!n.isNew) {
        await c.query('UPDATE paragraphs SET content=$1, content_hash=$2, word_count=$3, order_index=$4 WHERE id=$5',
          [n.content, sha256(n.content), clen(n.content), i, n.id]);
        idAtIndex[i] = n.id;
      } else {
        const ins = await c.query(
          'INSERT INTO paragraphs (chapter_id, document_id, order_index, content, content_hash, word_count, annotation_count) VALUES ($1,$2,$3,$4,$5,$6,0) RETURNING id',
          [n.chapter_id, d.id, i, n.content, sha256(n.content), clen(n.content)]);
        idAtIndex[i] = ins.rows[0].id;
      }
    }
    // 3. re-anchor annotations
    for (const r of reanchor) {
      const newParaId = idAtIndex[r.refIndex];
      await c.query('UPDATE annotations SET paragraph_id=$1, start_offset=$2, end_offset=$3 WHERE id=$4',
        [newParaId, r.start, r.end, r.annId]);
    }
    // 4. recompute paragraph.annotation_count for this doc
    await c.query(`UPDATE paragraphs p SET annotation_count = COALESCE(sub.c,0)
      FROM (SELECT paragraph_id, count(*)::int c FROM annotations WHERE document_id=$1 GROUP BY paragraph_id) sub
      WHERE p.id = sub.paragraph_id AND p.document_id=$1`, [d.id]);
    await c.query('UPDATE paragraphs SET annotation_count=0 WHERE document_id=$1 AND id NOT IN (SELECT paragraph_id FROM annotations WHERE document_id=$1 AND paragraph_id IS NOT NULL)', [d.id]);
    // 5. update chapter.paragraph_count
    await c.query(`UPDATE chapters ch SET paragraph_count = (SELECT count(*) FROM paragraphs WHERE chapter_id=ch.id) WHERE ch.document_id=$1`, [d.id]);
    await c.query('COMMIT');

    // 6. verify every annotation hl still matches its paragraph slice
    const va = (await c.query(
      'SELECT a.id,a.start_offset s,a.end_offset e,a.highlighted_text hl,p.content pc FROM annotations a JOIN paragraphs p ON p.id=a.paragraph_id WHERE a.document_id=$1 AND a.start_offset IS NOT NULL', [d.id])).rows;
    for (const v of va) {
      const got = [...v.pc].slice(v.s, v.e).join('');
      if (got !== v.hl) { verifyFail++; console.log(`   !! VERIFY FAIL ann=${v.id.slice(0,8)} want="${v.hl}" got="${got}"`); }
    }
    console.log(`   applied ✓ (verified ${va.length} annotations)`);
  } catch (e) {
    await c.query('ROLLBACK');
    console.error(`   ROLLBACK ${d.title}:`, e.message);
    verifyFail++;
  }
}

console.log(`\n=== totals: walls=${totalWalls} newParas=${totalNew} reanchored=${totalReanchor} verifyFail=${verifyFail} ===`);
await c.end();
