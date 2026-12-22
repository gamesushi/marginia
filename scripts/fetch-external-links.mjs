// Fetch each external link found by collect-external-links.mjs and cache the
// readable text locally. Uses r.jina.ai as a generic reader (handles HTML and
// PDFs), with a direct Eden API path for full prompt notes.
//
// Usage:
//   node scripts/fetch-external-links.mjs
//   node scripts/fetch-external-links.mjs --limit 10
//   node scripts/fetch-external-links.mjs --only <id> --refresh
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const LINKS_PATH = new URL('./external-links.json', import.meta.url);
const OUT_DIR = new URL('./external-pages/', import.meta.url);
if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });

const REFRESH = process.argv.includes('--refresh');
const LIMIT_ARG = process.argv.indexOf('--limit');
const LIMIT = LIMIT_ARG >= 0 ? Number(process.argv[LIMIT_ARG + 1]) || 0 : 0;
const ONLY_ARG = process.argv.indexOf('--only');
const ONLY = ONLY_ARG >= 0 ? process.argv[ONLY_ARG + 1] : null;

const CONCURRENCY = 2;
const TIMEOUT_MS = 60000;
const RETRIES = 3;
const NO_RETRY = /403|422|challenged|blocked by network security|Access Denied/i;
const MAX_CHARS = 240000;

const { links } = JSON.parse(readFileSync(LINKS_PATH, 'utf8'));
let list = links;
if (ONLY) list = list.filter((l) => l.id === ONLY);
if (LIMIT) list = list.slice(0, LIMIT);

function parseJina(text) {
  const title = (text.match(/^Title:\s*(.*)$/m) || [])[1] || '';
  const bodyIndex = text.indexOf('Markdown Content:');
  let body = bodyIndex >= 0
    ? text.slice(bodyIndex + 'Markdown Content:'.length).trim()
    : text.replace(/^(Title|URL Source|Final URL|Published Time|Number of Pages|Warning):.*$/gm, '').trim();
  if (/Just a moment|enable JavaScript and cookies|Access Denied|blocked by network security/i.test(title + ' ' + body.slice(0, 500))) {
    throw new Error('reader challenged by target site');
  }
  return { title: title.trim(), text: body };
}

function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();
}

async function fetchWithTimeout(url, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function edenMarkdown(url) {
  const m = url.match(/app\.eden\.so\/w\/([^/]+)\/notes\/([0-9a-f-]+)/i);
  if (!m) return null;
  const api = `https://api.eden.so/items/${m[2]}/public-note?workspaceSlug=${encodeURIComponent(m[1])}`;
  const j = JSON.parse(await fetchWithTimeout(api, TIMEOUT_MS));
  if (!j.ok || !j.markdown) throw new Error(j.error || 'Eden note unavailable');
  return {
    title: String(j.title || '').replace(/\*/g, '').trim(),
    text: j.markdown.replace(/\\=/g, '=').replace(/\\\[/g, '[').replace(/\\\]/g, ']'),
  };
}

async function fetchOne(link) {
  const outPath = new URL(`${link.id}.json`, OUT_DIR);
  if (existsSync(outPath) && !REFRESH) {
    const cached = JSON.parse(readFileSync(outPath, 'utf8'));
    if (cached.status === 'ok') return { ...cached, cached: true };
  }
  let result;
  try {
    let eden = null;
    try { eden = await edenMarkdown(link.url); } catch { /* fall back to reader */ }
    let lastErr;
    for (let attempt = 0; attempt < RETRIES; attempt++) {
      try {
        result = eden || parseJina(await fetchWithTimeout(`https://r.jina.ai/${link.url}`, TIMEOUT_MS));
        if (!result.text || result.text.length < 120) throw new Error('empty or too short content');
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (NO_RETRY.test(String(err.message || err))) break;
        if (attempt < RETRIES - 1) await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    if (lastErr) {
      // Last resort: fetch the page directly and strip HTML. This recovers
      // pages the reader proxy refuses or returns too little for.
      try {
        const html = await fetchWithTimeout(link.url, 30000);
        const text = htmlToText(html);
        if (text.length >= 120) result = { title: '', text };
        else throw lastErr;
      } catch {
        throw lastErr;
      }
    }
    result.text = result.text.slice(0, MAX_CHARS);
    result.status = 'ok';
  } catch (err) {
    result = { title: '', text: '', status: 'error', error: String(err.message || err) };
  }
  const payload = {
    id: link.id,
    url: link.url,
    host: link.host,
    fetched_at: new Date().toISOString(),
    ...result,
  };
  writeFileSync(outPath, JSON.stringify(payload, null, 2));
  return payload;
}

async function main() {
  console.log(`=== FETCH EXTERNAL LINKS total=${list.length} refresh=${REFRESH} ===`);
  let done = 0, ok = 0, failed = 0;
  const queue = [...list];
  async function worker() {
    while (queue.length) {
      const link = queue.shift();
      if (!link) return;
      const r = await fetchOne(link);
      if (r.cached) { done++; continue; }
      if (r.status === 'ok') ok++; else failed++;
      done++;
      if (done % 10 === 0 || done === list.length) {
        console.log(`[${done}/${list.length}] ok=${ok} failed=${failed} last=${link.host} ${r.status}`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`\nDONE ok=${ok} failed=${failed} cached=${done - ok - failed}`);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
