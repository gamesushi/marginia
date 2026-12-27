/**
 * bilingual-layout.mjs — 双语排版规则（所有抓取、翻译、导入脚本共用）
 *
 * 规则：中英双语正文必须「一段中文、一段英文」交替：
 *   :::lang chs / 中文段 / :::  →  :::lang eng / 对应英文段 / :::  → 下一对 …
 * 不允许「整篇中文块 + 整篇英文块」分开排。图片、视频、代码等共享内容用 :::lang common，跟在所属段落后面。
 *
 * interleaveMarkdown(md)：把分开排的 markdown 改成交替排；已经交替或不是双语的原样返回。
 * 配对顺序：段数相等逐段配 → 按 `---` 分节、节数相等时节内配 → 按段落形状（标题/列表/引用…）最长公共子序列对齐。
 */

const ZH = new Set(['chs', 'zh', 'cn', 'ch', 'zho', 'chi', 'chinese', '中文']);
const EN = new Set(['eng', 'en', 'english']);
const OPEN = /^:::lang\s+(\S+)\s*$/;
const CLOSE = /^:::\s*$/;

/** 按空行切段，代码块整体算一段 */
function chunks(text) {
  const out = []; let buf = []; let fence = null;
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) { buf.push(line); if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null; continue; }
    if (m) { fence = m[1]; buf.push(line); continue; }
    if (!line.trim()) { if (buf.length) out.push(buf.join('\n')); buf = []; continue; }
    buf.push(line);
  }
  if (buf.length) out.push(buf.join('\n'));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** 把正文拆成语言块；块外内容保留为 loose */
function parseBlocks(body) {
  const lines = body.split('\n');
  const units = []; let cur = null; let loose = [];
  const pushLoose = () => { const t = loose.join('\n').trim(); if (t) units.push({ lang: null, text: t }); loose = []; };
  for (const line of lines) {
    const o = line.trim().match(OPEN);
    if (o) { if (cur) units.push(cur); else pushLoose(); cur = { lang: o[1], lines: [] }; continue; }
    if (CLOSE.test(line.trim()) && cur) { units.push(cur); cur = null; continue; }
    if (cur) cur.lines.push(line); else loose.push(line);
  }
  if (cur) units.push(cur);
  pushLoose();
  return units.map((u) => (u.lang ? { lang: u.lang, text: u.lines.join('\n').trim() } : u));
}

const shape = (t) => { const m = t.match(/^(#{1,6})\s/); if (m) return 'h' + m[1].length; if (/^(-{3,}|\*{3,})$/.test(t)) return 'hr'; if (t.startsWith('>')) return 'q'; if (/^([-*]|\d+\.)\s/.test(t)) return 'li'; if (t.startsWith('**')) return 'b'; if (t.startsWith('```')) return 'code'; return 'p'; };
const isSep = (t) => /^(-{3,}|\*{3,})$/.test(t);

function sections(list) { const out = [[]]; for (const t of list) { if (isSep(t)) out.push([t]); else out[out.length - 1].push(t); } return out.filter((x) => x.length); }

function align(zh, en) {
  const a = zh.map(shape), b = en.map(shape), n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0; const pz = [], pe = [];
  const flush = () => { if (!pz.length && !pe.length) return; if (out.length && (!pz.length || !pe.length)) { out[out.length - 1][0].push(...pz); out[out.length - 1][1].push(...pe); } else out.push([[...pz], [...pe]]); pz.length = 0; pe.length = 0; };
  while (i < n && j < m) { if (a[i] === b[j]) { flush(); out.push([[zh[i]], [en[j]]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) pz.push(zh[i++]); else pe.push(en[j++]); }
  while (i < n) pz.push(zh[i++]); while (j < m) pe.push(en[j++]); flush();
  return out;
}

/** 中英段落列表 → [[中文段们],[英文段们]] 配对 */
export function pairParagraphs(zh, en) {
  if (zh.length === en.length) return zh.map((z, i) => [[z], [en[i]]]);
  const zs = sections(zh), es = sections(en);
  if (zs.length === es.length && zs.length >= 2) {
    const out = [];
    zs.forEach((z, i) => { if (z.length === es[i].length) z.forEach((p, j) => out.push([[p], [es[i][j]]])); else out.push(...align(z, es[i])); });
    return out;
  }
  return align(zh, en);
}

/** 双语块是否交替：语言切换次数 ≥ 较少一方块数 */
export function isInterleaved(units) {
  const langs = units.filter((u) => u.lang && (ZH.has(u.lang.toLowerCase()) || EN.has(u.lang.toLowerCase()))).map((u) => (ZH.has(u.lang.toLowerCase()) ? 'z' : 'e'));
  const z = langs.filter((l) => l === 'z').length, e = langs.length - z;
  if (!z || !e) return true;
  let sw = 0; for (let i = 1; i < langs.length; i++) if (langs[i] !== langs[i - 1]) sw++;
  // 每块里平均不止一段、且切换很少 → 分开排
  const zhParas = units.filter((u) => u.lang && ZH.has(u.lang.toLowerCase())).reduce((a, u) => a + chunks(u.text).length, 0);
  return !(sw <= 6 && zhParas / z > 2);
}

/** 把分开排的 markdown 正文改成一段中文一段英文；frontmatter 原样保留 */
export function interleaveMarkdown(md) {
  const fm = md.match(/^---\n[\s\S]*?\n---\n/);
  const head = fm ? fm[0] : '';
  const body = fm ? md.slice(head.length) : md;
  const units = parseBlocks(body);
  if (isInterleaved(units)) return md;
  const zhUnit = units.find((u) => u.lang && ZH.has(u.lang.toLowerCase()));
  const enUnit = units.find((u) => u.lang && EN.has(u.lang.toLowerCase()));
  const zh = [], en = []; const pre = [], post = []; let seenLang = false; let side = null;
  for (const u of units) {
    if (!u.lang) { (seenLang ? post : pre).push(u.text); continue; }
    seenLang = true;
    const l = u.lang.toLowerCase();
    if (ZH.has(l)) { zh.push(...chunks(u.text)); side = zh; }
    else if (EN.has(l)) { en.push(...chunks(u.text)); side = en; }
    else if (side && side.length) side[side.length - 1] += `\n\n:::lang ${u.lang}\n${u.text}\n:::`; // 共享块跟在前一段后
    else pre.push(`:::lang ${u.lang}\n${u.text}\n:::`);
  }
  // 一侧明显没写完（如「English translation pending」）时不硬配，原样返回
  if (Math.min(zh.length, en.length) / Math.max(zh.length, en.length) < 0.6) return md;
  const out = [...pre];
  for (const [zs, es] of pairParagraphs(zh, en)) {
    const split = (list) => { const main = [], shared = []; for (const t of list) { const k = t.indexOf('\n\n:::lang '); if (k >= 0) { main.push(t.slice(0, k)); shared.push(t.slice(k + 2)); } else main.push(t); } return [main, shared]; };
    const [zm, zsd] = split(zs), [em, esd] = split(es);
    out.push(`:::lang ${zhUnit.lang}\n${zm.join('\n\n')}\n:::`, `:::lang ${enUnit.lang}\n${em.join('\n\n')}\n:::`, ...zsd, ...esd);
  }
  out.push(...post);
  return head + out.join('\n\n') + '\n';
}
