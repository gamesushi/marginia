/**
 * refetch-mirror-pages.mjs — 重新抓取「没有可批注正文」的外站镜像页
 *
 * 输入：scripts/skill-pipeline/bulk/unannotated-mirrors.json（由 _list-unannotated.mjs 生成）
 * 每篇依次尝试：① r.jina.ai 阅读器 ② 直接抓 HTML（取 article/main）③ Wayback 快照（id_ 原始页）
 * 只有「有足够干净正文」的结果才会写回缓存 scripts/external-pages/<id>.json（旧缓存先备份到 _prev/）。
 * 不写数据库；入库用 import-external-links.mjs --only <ids> --refresh。
 *
 * 用法：node scripts/refetch-mirror-pages.mjs [--limit N] [--only id1,id2] [--dry]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const LIST = join(HERE, 'skill-pipeline', 'bulk', 'unannotated-mirrors.json');
const PAGES = join(HERE, 'external-pages');
const PREV = join(PAGES, '_prev');
const argv = process.argv;
const LIMIT = argv.includes('--limit') ? Number(argv[argv.indexOf('--limit') + 1]) : 0;
const ONLY = argv.includes('--only') ? new Set(argv[argv.indexOf('--only') + 1].split(',')) : null;
const DRY = argv.includes('--dry');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/** 干净正文段落：够长、像句子、链接占比低、没有乱码 */
export function proseParas(text) {
  return String(text || '')
    .split(/\n\s*\n|\n/)
    .map((l) => l.trim())
    .filter((t) => {
      if (t.length < 60) return false;
      if (/[\uFFFD\u0000-\u0008]/.test(t)) return false;
      if (/^(#|\||!\[|\*\s+\[|- \[|\[)/.test(t)) return false;
      const links = (t.match(/https?:\/\//g) || []).length;
      if (links >= 2) return false;
      const letters = (t.match(/[\p{L}\p{N}]/gu) || []).length;
      if (letters / t.length < 0.6) return false;
      return /[.!?。！？:;，,]/.test(t);
    });
}
const good = (text) => proseParas(text).length >= 3 && String(text).length >= 600;

async function ft(url, ms = 40000, init = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { redirect: 'follow', signal: ctl.signal, headers: { 'User-Agent': UA, 'Accept-Language': 'en,zh;q=0.8' }, ...init });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally { clearTimeout(t); }
}

function htmlToText(html) {
  let h = html;
  const m = h.match(/<article[\s\S]*?<\/article>/i) || h.match(/<main[\s\S]*?<\/main>/i);
  if (m && m[0].length > 800) h = m[0];
  h = h.replace(/<(script|style|noscript|nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ');
  return h
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function viaJina(url) {
  const raw = await (await ft(`https://r.jina.ai/${url}`, 60000)).text();
  const title = (raw.match(/^Title:\s*(.*)$/m) || [])[1] || '';
  const i = raw.indexOf('Markdown Content:');
  const body = i >= 0 ? raw.slice(i + 17).trim() : raw;
  if (/Just a moment|enable JavaScript and cookies|Access Denied|blocked by network security/i.test(title + body.slice(0, 400))) throw new Error('challenged');
  return { title: title.trim(), text: body };
}
async function viaDirect(url) {
  const res = await ft(url, 40000);
  const ct = res.headers.get('content-type') || '';
  if (/pdf|octet/i.test(ct)) throw new Error('binary');
  const html = await res.text();
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  return { title: title.replace(/\s+/g, ' ').trim(), text: htmlToText(html) };
}
async function viaWayback(url) {
  let snap = null;
  const m = url.match(/^https?:\/\/web\.archive\.org\/web\/(\d+)(?:[a-z_]*)?\/(.+)$/i);
  if (m) snap = `https://web.archive.org/web/${m[1]}id_/${m[2]}`;
  else {
    const j = await (await ft(`https://archive.org/wayback/available?url=${encodeURIComponent(url)}`, 30000)).json();
    const u = j?.archived_snapshots?.closest?.url;
    if (!u) throw new Error('no snapshot');
    snap = u.replace(/\/web\/(\d+)\//, '/web/$1id_/');
  }
  const html = await (await ft(snap, 60000)).text();
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  return { title: title.replace(/\s+/g, ' ').trim(), text: htmlToText(html) };
}

function decode(h) {
  return h.replace(/<\/p>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<li>/gi, '- ').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
}
/** Reddit：old.reddit.com 的静态页含完整评论树，逐条取「作者 + 正文」 */
async function viaReddit(url) {
  const u = url.replace('://www.reddit.com', '://old.reddit.com');
  const html = await (await ft(u, 40000)).text();
  const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const parts = html.split(/<div class=" thing /).slice(1);
  const out = [];
  for (const part of parts) {
    const a = (part.match(/data-author="([^"]+)"/) || [])[1];
    const md = (part.match(/<div class="md">([\s\S]*?)<\/div>\s*<\/div>/) || part.match(/<div class="md">([\s\S]*?)<\/div>/) || [])[1];
    if (!a || !md) continue;
    const body = decode(md);
    if (body.length < 20) continue;
    out.push(`**${a}**：${body}`);
  }
  return { title: decode(title), text: out.join('\n\n') };
}

let lastWayback = 0;
async function waybackGate() {
  const wait = lastWayback + 3000 - Date.now();
  lastWayback = Math.max(Date.now(), lastWayback) + (wait > 0 ? 3000 : 0);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

async function tryAll(url) {
  const errs = [];
  const ladder = /reddit\.com/.test(url) ? [['reddit', viaReddit], ['wayback', viaWayback]] : [['jina', viaJina], ['direct', viaDirect], ['wayback', viaWayback]];
  for (const [name, fn] of ladder) {
    try {
      let r;
      for (let a = 0; a < 3; a++) {
        if (name === 'wayback') await waybackGate();
        try { r = await fn(url); break; } catch (e) { if (!/429/.test(String(e.message)) || a === 2) throw e; await new Promise((x) => setTimeout(x, 8000 * (a + 1))); }
      }
      if (good(r.text)) return { ...r, via: name };
      errs.push(`${name}:thin(${proseParas(r.text).length})`);
    } catch (e) { errs.push(`${name}:${String(e.message).slice(0, 30)}`); }
  }
  return { error: errs.join(' ') };
}

const list = JSON.parse(readFileSync(LIST, 'utf8')).filter((x) => x.url && (!ONLY || ONLY.has(x.id)));
const work = LIMIT ? list.slice(0, LIMIT) : list;
mkdirSync(PREV, { recursive: true });
const report = { fixed: [], failed: [] };
const queue = [...work];
async function worker() {
  while (queue.length) {
    const it = queue.shift();
    const r = await tryAll(it.url);
    if (r.error) { report.failed.push({ id: it.id, host: it.host, why: r.error }); console.log(`✗ ${it.id} ${it.host} ${r.error}`); continue; }
    const text = r.text.slice(0, 240000);
    console.log(`✓ ${it.id} ${it.host} via ${r.via} ${text.length} chars / ${proseParas(text).length} paras`);
    report.fixed.push({ id: it.id, host: it.host, via: r.via, chars: text.length, title: r.title });
    if (!DRY) {
      const p = join(PAGES, `${it.id}.json`);
      if (existsSync(p)) writeFileSync(join(PREV, `${it.id}.${Date.now()}.json`), readFileSync(p));
      writeFileSync(p, JSON.stringify({ id: it.id, url: it.url, host: it.host, fetched_at: new Date().toISOString(), title: r.title, text, status: 'ok', via: r.via }, null, 2));
    }
  }
}
await Promise.all([worker(), worker()]);
writeFileSync(join(HERE, 'skill-pipeline', 'bulk', 'refetch-report.json'), JSON.stringify(report, null, 1));
console.log(`\nfixed ${report.fixed.length} · failed ${report.failed.length} (of ${work.length})`);
