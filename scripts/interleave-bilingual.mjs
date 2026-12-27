/**
 * interleave-bilingual.mjs — 把「整篇中文块 + 整篇英文块」的双语文档改成「一段中文、一段英文」交替
 *
 * 只调整段落顺序（order_index）并补插 `:::lang xx` / `:::` 标记段落；
 * 正文段落的 id 与内容都不改，所以已有批注（按 paragraph_id + 偏移定位）不受影响。
 * 只处理中英正文段数相等、能一一配对的章节；对不齐的章节跳过并列出。
 *
 * 输入：scripts/skill-pipeline/bulk/lang-separated.json（由 scripts/check-bilingual-layout.mjs 生成）
 * 备份：scripts/backups/interleave-<ts>.json（原顺序 + 新插入的标记段落 id，可用 --undo <file> 还原）
 *
 * 用法：node scripts/interleave-bilingual.mjs [--dry] [--only <docId>] | --undo <backup.json>
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const argv = process.argv;
const DRY = argv.includes('--dry');
const ONLY = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
const SKIP_DONE = new Set(argv.includes('--skip-done') ? JSON.parse(readFileSync(argv[argv.indexOf('--skip-done') + 1], 'utf8')).chapters.map((c) => c.document_id) : []);
const UNDO = argv.includes('--undo') ? argv[argv.indexOf('--undo') + 1] : null;
const env = Object.fromEntries(readFileSync(new URL('./.env.production', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

async function api(path, init = {}) {
  for (let a = 0; ; a++) {
    try {
      const r = await fetch(`${U}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`${path.slice(0, 60)} ${r.status} ${await r.text()}`);
      const t = await r.text();
      return t ? JSON.parse(t) : null;
    } catch (e) { if (a >= 2) throw e; await new Promise((x) => setTimeout(x, 2000)); }
  }
}

const OPEN = /^:::lang\s+(\S+)\s*$/;
const CLOSE = /^:::\s*$/;
const isZh = (l) => ['chs', 'zh', 'cn', 'ch', 'zho', 'chi', 'chinese', '中文'].includes(l.toLowerCase());
const isEn = (l) => ['eng', 'en', 'english'].includes(l.toLowerCase());

/** 把一章段落切成 { pre, zh:[段], en:[段], markers:[段], post } ；不符合「先后两大块」结构时返回 null */
function split(paras) {
  const units = []; let cur = null; const loose = [];
  for (const p of paras) {
    const t = (p.content || '').trim();
    const o = t.match(OPEN);
    if (o) { cur = { lang: o[1], open: p, body: [], close: null }; units.push(cur); continue; }  // 上一个块没闭合就视为隐式闭合
    if (CLOSE.test(t) && cur) { cur.close = p; cur = null; continue; }
    if (cur) cur.body.push(p); else loose.push({ p, after: units.length });
  }
  const zh = units.filter((u) => isZh(u.lang)), en = units.filter((u) => isEn(u.lang));
  if (!zh.length || !en.length) return null;
  // 共享块（:::lang common，如图片/视频）整块跟在它前面那一侧语言的最后一段后面
  const zhBody = [], enBody = []; let side = null;
  for (const u of units) {
    if (isZh(u.lang)) { zhBody.push(...u.body); side = zhBody; }
    else if (isEn(u.lang)) { enBody.push(...u.body); side = enBody; }
    else if (side && side.length) { const last = side[side.length - 1]; (last._shared ||= []).push(u.open, ...u.body, ...(u.close ? [u.close] : [])); }
    else return null;
  }
  return {
    zhBody, enBody,
    markers: units.filter((u) => isZh(u.lang) || isEn(u.lang)).flatMap((u) => [u.open, u.close]).filter(Boolean),
    pre: loose.filter((l) => l.after === 0).map((l) => l.p),
    mid: loose.filter((l) => l.after > 0 && l.after < units.length).map((l) => l.p),
    post: loose.filter((l) => l.after === units.length).map((l) => l.p),
    zhLang: zh[0].lang, enLang: en[0].lang,
  };
}



const ALIGN = process.argv.includes('--align');
// 段落「形状」：标题级别、分隔线、引用、列表、加粗开头、普通正文
const shape = (p) => { const t = (p.content || '').trim(); const m = t.match(/^(#{1,6})\s/); if (m) return 'h' + m[1].length; if (/^(-{3,}|\*{3,})$/.test(t)) return 'hr'; if (t.startsWith('>')) return 'q'; if (/^([-*]|\d+\.)\s/.test(t)) return 'li'; if (t.startsWith('**')) return 'b'; return 'p'; };
/** 按形状做最长公共子序列对齐；没对上的段落并到上一对里 */
function align(zh, en) {
  const a = zh.map(shape), b = en.map(shape), n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0; const pz = [], pe = [];
  const flush = () => { if (pz.length || pe.length) { if (out.length && (!pz.length || !pe.length)) { out[out.length - 1][0].push(...pz); out[out.length - 1][1].push(...pe); } else out.push([[...pz], [...pe]]); pz.length = 0; pe.length = 0; } };
  while (i < n && j < m) {
    if (a[i] === b[j]) { flush(); out.push([[zh[i]], [en[j]]]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) pz.push(zh[i++]); else pe.push(en[j++]);
  }
  while (i < n) pz.push(zh[i++]); while (j < m) pe.push(en[j++]); flush();
  return out.length >= 2 ? out : null;
}

const isSep = (p) => /^(-{3,}|\*{3,})$/.test((p.content || '').trim());
function sections(body) {
  const out = [[]];
  for (const p of body) { if (isSep(p)) { out.push([p]); } else out[out.length - 1].push(p); }
  return out.filter((x) => x.length);
}
/** 返回 [[中文段们],[英文段们]] 的配对列表；配不上返回 null */
function pairUp(zh, en) {
  if (zh.length === en.length) return zh.map((z, i) => [[z], [en[i]]]);
  const zs = sections(zh), es = sections(en);
  if (zs.length !== es.length || zs.length < 2) return ALIGN ? align(zh, en) : null;
  const out = [];
  for (let i = 0; i < zs.length; i++) {
    if (zs[i].length === es[i].length) zs[i].forEach((z, j) => out.push([[z], [es[i][j]]]));
    else out.push([zs[i], es[i]]);
  }
  return out;
}

if (UNDO) {
  const b = JSON.parse(readFileSync(UNDO, 'utf8'));
  for (const ch of b.chapters) {
    if (ch.inserted.length) await api(`paragraphs?id=in.(${ch.inserted.join(',')})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    for (const [id, oi] of ch.before) await api(`paragraphs?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ order_index: oi + 1000000 }) });
    for (const [id, oi] of ch.before) await api(`paragraphs?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ order_index: oi }) });
    await api(`chapters?id=eq.${ch.chapter_id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ paragraph_count: ch.before.length }) });
  }
  console.log('undone', b.chapters.length, 'chapters');
  process.exit(0);
}

let targets = JSON.parse(readFileSync(new URL('./skill-pipeline/bulk/lang-separated.json', import.meta.url), 'utf8')).filter((d) => !ONLY || d.id === ONLY).filter((d) => !SKIP_DONE.has(d.id));
if (ONLY && !targets.length) targets.push({ id: ONLY, title: ONLY });
const backup = { at: new Date().toISOString(), chapters: [] };
let fixed = 0; const skipped = [];
for (const d of targets) {
  const paras = await api(`paragraphs?select=id,chapter_id,document_id,order_index,content,content_hash,word_count&document_id=eq.${d.id}&order=chapter_id,order_index`);
  const byCh = new Map();
  for (const p of paras) { if (!byCh.has(p.chapter_id)) byCh.set(p.chapter_id, []); byCh.get(p.chapter_id).push(p); }
  let docChanged = false;
  for (const [chId, list] of byCh) {
    list.sort((a, b) => a.order_index - b.order_index);
    const s = split(list);
    if (!s) continue;
    // 配对：段数相等就逐段配；不等时按 `---` 分节，节数相等则节内能配就逐段配、配不上就整节中文接整节英文
    const pairs = pairUp(s.zhBody, s.enBody);
    if (!pairs) { skipped.push(`${d.title} | 中 ${s.zhBody.length} 段 / 英 ${s.enBody.length} 段`); continue; }
    if (pairs.length < 2) continue;
    // 新顺序：pre，然后每对 [open zh, 中文段, close, open en, 英文段, close]，然后 mid + post
    const pool = [...s.markers];
    const fresh = [];
    const take = (content) => {
      const i = pool.findIndex((m) => (m.content || '').trim() === content);
      if (i >= 0) return pool.splice(i, 1)[0];
      const n = { _new: true, content }; fresh.push(n); return n;
    };
    const order = [...s.pre];
    for (const [zs, es] of pairs) {
      const shared = [...zs, ...es].flatMap((p) => p._shared || []);
      order.push(take(`:::lang ${s.zhLang}`), ...zs, take(':::'), take(`:::lang ${s.enLang}`), ...es, take(':::'), ...shared);
    }
    order.push(...s.mid, ...s.post);
    const leftover = pool; // 多余的旧标记段落（理论上没有）
    if (DRY) { console.log(`DRY ${d.title.slice(0, 30)} · ${pairs.length} 对 · 新标记 ${fresh.length} · 余 ${leftover.length}`); docChanged = true; continue; }
    // 1) 新标记段落先插到末尾之后（临时序号）
    const rows = fresh.map((n, i) => ({ chapter_id: chId, document_id: d.id, order_index: 2000000 + i, content: n.content, content_hash: sha(n.content), word_count: n.content.length }));
    const inserted = rows.length ? await api('paragraphs?select=id', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(rows) }) : [];
    inserted.forEach((r, i) => { fresh[i].id = r.id; });
    backup.chapters.push({ chapter_id: chId, document_id: d.id, before: list.map((p) => [p.id, p.order_index]), inserted: inserted.map((r) => r.id) });
    writeFileSync(new URL('./backups/interleave-latest.json', import.meta.url), JSON.stringify(backup));
    // 2) 两步改序号，避免唯一约束冲突
    // 批量 upsert（按 id 合并）：先整体挪到临时序号，再写最终序号
    const full = new Map([...list, ...fresh.map((n) => ({ id: n.id, chapter_id: chId, document_id: d.id, content: n.content, content_hash: sha(n.content), word_count: n.content.length }))].map((p) => [p.id, p]));
    const row = (p, oi) => ({ id: p.id, chapter_id: p.chapter_id, document_id: p.document_id, content: p.content, content_hash: p.content_hash, word_count: p.word_count, order_index: oi });
    const upsert = (rows) => api('paragraphs?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
    await upsert(list.map((p) => row(p, p.order_index + 1000000)));
    // 用不上的旧标记段落直接删掉（只是 :::lang / ::: 标记，没有正文），内容记进备份
    if (leftover.length) {
      backup.chapters[backup.chapters.length - 1].deleted = leftover.map((p) => ({ ...p }));
      await api(`paragraphs?id=in.(${leftover.map((p) => p.id).join(',')})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    }
    const final = order.map((p, i) => row(full.get(p.id), i));
    for (let i = 0; i < final.length; i += 500) await upsert(final.slice(i, i + 500));
    await api(`chapters?id=eq.${chId}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ paragraph_count: order.length }) });
    docChanged = true;
  }
  if (docChanged) { fixed++; if (!DRY) console.log(`✓ ${d.title.slice(0, 40)}`); }
}
if (!DRY) {
  mkdirSync(new URL('./backups/', import.meta.url), { recursive: true });
  writeFileSync(new URL(`./backups/interleave-${Date.now()}.json`, import.meta.url), JSON.stringify(backup, null, 1));
}
console.log(`\n${DRY ? 'would fix' : 'fixed'} ${fixed} / ${targets.length} docs; skipped (中英段数不等) ${skipped.length}`);
skipped.slice(0, 30).forEach((s) => console.log('  ', s));
