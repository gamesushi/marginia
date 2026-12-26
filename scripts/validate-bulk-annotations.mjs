/**
 * validate-bulk-annotations.mjs — 全站批注工作流 · 阶段 C（离线校验 + 合并）
 *
 * 校验 scripts/skill-pipeline/bulk/out/out-NNN.json（子智能体产出）是否满足证据底线，
 * 全部通过的批次才会被合并为 scripts/skill-annotations/bulk-NNN.json（发布规格）。
 * 只读本地文件，不连数据库。
 *
 * 用法：
 *   node scripts/validate-bulk-annotations.mjs            # 只校验并报告
 *   node scripts/validate-bulk-annotations.mjs --merge    # 校验通过的批次写入发布规格
 *   node scripts/validate-bulk-annotations.mjs --batch 007
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const BULK = join(HERE, 'skill-pipeline', 'bulk');
const MERGE = process.argv.includes('--merge');
const ONE = process.argv.includes('--batch') ? process.argv[process.argv.indexOf('--batch') + 1] : null;
const PREFIX = process.argv.includes('--prefix') ? process.argv[process.argv.indexOf('--prefix') + 1] : 'bulk';
const DISCLAIMER_MARK = /非本人原话|not the person'?s actual words/i;

const idByUrl = new Map();
function fullOf(docEntry, batch) {
  const id = docEntry.__id;
  return JSON.parse(readFileSync(join(BULK, 'full', `${id}.json`), 'utf8'));
}

const cjk = (s) => (s.match(/[\u4e00-\u9fff]/g) || []).length;
const wordsEn = (s) => (s.trim().match(/\S+/g) || []).length;

function validateBatch(id) {
  const batch = JSON.parse(readFileSync(join(BULK, 'batches', `batch-${id}.json`), 'utf8'));
  const outFile = join(BULK, 'out', `out-${id}.json`);
  if (!existsSync(outFile)) return { id, status: 'missing', errors: [], rows: [] };
  let rows;
  try { rows = JSON.parse(readFileSync(outFile, 'utf8')); } catch (e) { return { id, status: 'bad-json', errors: [e.message], rows: [] }; }
  if (!Array.isArray(rows)) return { id, status: 'bad-json', errors: ['not an array'], rows: [] };

  const errors = [];
  const docs = new Map(batch.docs.map((d) => [d.document, d]));
  const sidecarId = new Map(); // document url -> id (sidecar names are doc ids; map via batch order file)
  const idMap = JSON.parse(readFileSync(join(BULK, 'doc-ids.json'), 'utf8'));
  const seenPair = new Set();
  const perDoc = new Map();

  rows.forEach((r, n) => {
    const tag = `#${n} ${r.persona}@${(r.document || '').slice(-40)}`;
    const err = (m) => errors.push(`${tag}: ${m}`);
    for (const k of ['persona', 'mode', 'document', 'paragraph_hint', 'highlight', 'comment', 'comment_en']) {
      if (!r[k] || typeof r[k] !== 'string') { err(`missing ${k}`); return; }
    }
    const doc = docs.get(r.document);
    if (!doc) { err('document not in batch'); return; }
    const want = doc.want.find((w) => w.persona === r.persona);
    if (!want) { err('persona not assigned to this doc'); return; }
    if (want.mode !== r.mode) err(`mode should be ${want.mode}`);
    if (r.persona === 'munger' && /20(2[4-9]|3\d)/.test(`${doc.title}`)) err('munger must not annotate post-2023-11 events');
    const key = `${r.document}|${r.persona}`;
    if (seenPair.has(key)) err('duplicate persona on the same doc');
    seenPair.add(key);
    perDoc.set(r.document, (perDoc.get(r.document) || 0) + 1);

    const docId = idMap[r.document];
    if (!docId || !existsSync(join(BULK, 'full', `${docId}.json`))) { err('no sidecar for document'); return; }
    const paras = JSON.parse(readFileSync(join(BULK, 'full', `${docId}.json`), 'utf8'));
    const hits = paras.filter((p) => (p.t || '').includes(r.paragraph_hint));
    if (hits.length !== 1) { err(`paragraph_hint matched ${hits.length} paragraphs`); return; }
    const para = hits[0].t;
    if (!para.includes(r.highlight)) err('highlight not verbatim in the hinted paragraph');
    const hlLen = r.highlight.length;
    if (hlLen < 6 || hlLen > 260) err(`highlight length ${hlLen} out of 6–260`);
    if (r.paragraph_hint.length < 8) err('paragraph_hint too short');

    const zh = cjk(r.comment);
    if (zh < 40 || r.comment.length > 360) err(`comment length off (cjk=${zh}, len=${r.comment.length}); want ~60–220 汉字`);
    if (cjk(r.comment_en) > 3) err('comment_en contains Chinese');
    if (wordsEn(r.comment_en) < 25 || wordsEn(r.comment_en) > 190) err(`comment_en words ${wordsEn(r.comment_en)} out of 25–190`);
    if (DISCLAIMER_MARK.test(r.comment) || DISCLAIMER_MARK.test(r.comment_en)) err('disclaimer must not be written by hand');
    if (/赋能|底层逻辑|抓手|闭环/.test(r.comment)) err('consulting jargon');
    // 引号内 ≥12 字的原话必须出现在原文里，防止伪造引语
    const docText = paras.map((p) => p.t).join('\n');
    for (const m of r.comment.matchAll(/[「“"]([^」”"]{12,})[」”"]/g)) {
      if (!docText.includes(m[1])) err(`quoted text not found in article: 「${m[1].slice(0, 24)}…」`);
    }
    for (const m of r.comment_en.matchAll(/[“"]([^”"]{40,})[”"]/g)) {
      if (!docText.includes(m[1])) err(`quoted English text not found in article: "${m[1].slice(0, 30)}…"`);
    }
  });

  for (const d of batch.docs) {
    const n = perDoc.get(d.document) || 0;
    if (n < d.want.length) errors.push(`doc ${d.title.slice(0, 30)}: got ${n}, want ${d.want.length}`);
  }
  return { id, status: errors.length ? 'invalid' : 'ok', errors, rows };
}

const ids = readdirSync(join(BULK, 'batches')).map((f) => f.match(/batch-(\d+)/)[1]).filter((i) => !ONE || i === ONE);
const tally = { ok: 0, invalid: 0, missing: 0, 'bad-json': 0 };
let merged = 0;
for (const id of ids) {
  const r = validateBatch(id);
  tally[r.status]++;
  if (r.status === 'invalid' || r.status === 'bad-json') {
    console.log(`✗ batch-${id} (${r.errors.length} issues)`);
    r.errors.slice(0, 12).forEach((e) => console.log('   ', e));
  }
  if (r.status === 'ok' && MERGE) {
    const out = r.rows.map(({ persona, mode, document, paragraph_hint, highlight, comment, comment_en }) => ({ persona, mode, document, paragraph_hint, highlight, comment, comment_en }));
    writeFileSync(join(HERE, 'skill-annotations', `${PREFIX}-${id}.json`), JSON.stringify(out, null, 1));
    merged += out.length;
  }
}
console.log('\nbatches:', tally, MERGE ? `· merged ${merged} annotations` : '');
