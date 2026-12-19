/**
 * refresh-community.mjs — ONE-COMMAND community refresh (self-contained).
 *
 * Pipeline:
 *   1) Read production credentials from scripts/.env.production (gitignored)
 *   2) Scrape Douban short reviews from the value-investing book list
 *      (graceful degradation: 403 / network errors are tolerated)
 *   3) Incrementally merge new reviews into douban-comments.json (dedup)
 *   4) Run seed-ai-readers.mjs — rebuilds AI readers + annotations,
 *      concentrating annotations on the genuinely hottest documents
 *   5) Print a summary (counts, book breakdown) for the automation log
 *
 * Usage:
 *   node scripts/refresh-community.mjs
 *
 * Safe to run repeatedly: comment pool is deduped, seeding is idempotent
 * (counters are rolled back before rebuild). No arguments required.
 */
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const POOL_FILE = join(HERE, 'douban-comments.json');

// ---- 1) credentials (self-contained, never printed) ---------------------
function loadEnv(file) {
  const env = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const i = s.indexOf('=');
    if (i > 0) env[s.slice(0, i).trim()] = s.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return env;
}
const ENV = loadEnv(join(HERE, '.env.production'));
if (!ENV.NEXT_PUBLIC_SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('.env.production missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
}
process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.NEXT_PUBLIC_SUPABASE_URL;
process.env.SUPABASE_SERVICE_ROLE_KEY = ENV.SUPABASE_SERVICE_ROLE_KEY;
process.env.SUPABASE_URL = ENV.NEXT_PUBLIC_SUPABASE_URL;

const sb = createClient(ENV.NEXT_PUBLIC_SUPABASE_URL, ENV.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ---- book list: value-investing classics -------------------------------
const BOOKS = [
  { id: '30164963', name: '巴菲特致股东的信' },
  { id: '5243775', name: '聪明的投资者' },
  { id: '37003888', name: '穷查理宝典' },
  { id: '3605924', name: '滚雪球' },
  { id: '10799082', name: '投资最重要的事' },
  { id: '4827219', name: '彼得林奇的成功投资' },
  { id: '1013378', name: '证券分析' },
];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 2) scrape Douban short reviews (resilient) -------------------------
async function scrapeBook(page, book) {
  const found = [];
  // Two sort modes + a few pages each; different sorts surface different
  // reviews, so the pool grows a little on each daily run.
  const plans = [
    { sort: 'new_score', starts: [0, 20, 40] },
    { sort: 'time', starts: [0, 20] },
  ];
  for (const plan of plans) {
    for (const start of plan.starts) {
      const url = `https://book.douban.com/subject/${book.id}/comments/?sort=${plan.sort}&status=P&start=${start}`;
      try {
        const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await sleep(1200);
        if (res.status() !== 200) {
          console.warn(`  [warn] ${book.name} ${plan.sort} start=${start}: HTTP ${res.status()}`);
          if (res.status() === 403) return found; // rate-limited: stop this book
          continue;
        }
        const items = await page.evaluate(() => {
          const out = [];
          document.querySelectorAll('.comment-item').forEach((el) => {
            const votes = el.querySelector('.vote-count')?.textContent?.trim() || '0';
            const user = el.querySelector('.comment-info a')?.textContent?.trim() || '';
            const content = el.querySelector('.comment-short')?.textContent?.trim()
              || el.querySelector('.short')?.textContent?.trim() || '';
            if (content) out.push({ votes, user, content });
          });
          return out;
        });
        if (!items.length) break;
        items.forEach((it) => found.push({ ...it, book: book.name }));
      } catch (e) {
        console.warn(`  [warn] ${book.name} ${plan.sort} start=${start}: ${e.message.slice(0, 60)}`);
      }
      await sleep(700);
    }
  }
  return found;
}

async function scrapeAll() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ userAgent: UA });
  const page = await ctx.newPage();
  const all = [];
  for (const book of BOOKS) {
    const items = await scrapeBook(page, book);
    console.log(`  ${book.name}: ${items.length} reviews`);
    all.push(...items);
    await sleep(1000);
  }
  await browser.close();
  return all;
}

// ---- 3) incremental merge (dedup) --------------------------------------
function dedupKey(c) {
  return `${c.user || ''}|${(c.content || '').slice(0, 30)}`;
}
function mergePool(existing, scraped) {
  const seen = new Set(existing.map(dedupKey));
  const added = [];
  for (const c of scraped) {
    const k = dedupKey(c);
    if (seen.has(k)) continue;
    seen.add(k);
    added.push({ votes: String(c.votes || '0'), user: c.user || '', content: c.content, book: c.book || '' });
  }
  return { pool: existing.concat(added), added };
}

async function main() {
  const started = new Date().toISOString();
  console.log(`=== community refresh ${started} ===`);

  const existing = JSON.parse(readFileSync(POOL_FILE, 'utf8'));
  console.log(`pool before: ${existing.length} reviews`);

  let scraped = [];
  try {
    scraped = await scrapeAll();
  } catch (e) {
    console.warn(`scrape failed entirely, using existing pool: ${e.message}`);
  }
  console.log(`scraped this run: ${scraped.length} reviews`);

  const { pool, added } = mergePool(existing, scraped);
  const force = process.argv.includes('--force');
  if (added.length) {
    writeFileSync(POOL_FILE, JSON.stringify(pool, null, 2));
  }
  console.log(`pool after: ${pool.length} reviews (+${added.length} new)`);

  // ---- 4) reseed annotations, concentrated on hot docs ------------------
  // Full reseed is heavy (~8 min) and rotates every annotation id, which can
  // orphan real users' likes/replies. Only reseed when the pool actually grew
  // (or when --force is passed). Daily runs with no new reviews are a no-op.
  let reseeded = false;
  if (added.length || force) {
    console.log('reseeding annotations (concentrated on hot documents)...');
    const { spawnSync } = await import('node:child_process');
    const res = spawnSync(process.execPath, [join(HERE, 'seed-ai-readers.mjs')], {
      cwd: HERE,
      env: { ...process.env },
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    });
    process.stdout.write(res.stdout || '');
    if (res.stderr) process.stderr.write(res.stderr || '');
    if (res.status !== 0) throw new Error(`seed-ai-readers.mjs exited ${res.status}`);
    reseeded = true;
  } else {
    console.log('no new reviews — skipping reseed (annotations already concentrated). Use --force to rebuild.');
  }

  // ---- 5) summary -------------------------------------------------------
  const { data: ai } = await sb.from('profiles').select('id,username').eq('is_ai', true);
  let total = 0;
  for (let off = 0; off < 8000; off += 1000) {
    const { data } = await sb.from('annotations').select('id').range(off, off + 999);
    total += data?.length || 0;
    if (!data || data.length < 1000) break;
  }
  console.log('\n=== SUMMARY ===');
  console.log(`AI readers: ${ai?.length ?? '?'}`);
  console.log(`total annotations: ${total}`);
  console.log(`douban pool: ${pool.length} reviews across ${BOOKS.length} books`);
  console.log(`new reviews added this run: ${added.length}`);
  console.log(`annotations reseeded: ${reseeded ? 'yes' : 'no (no new reviews)'}`);
  console.log(`finished: ${new Date().toISOString()}`);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
