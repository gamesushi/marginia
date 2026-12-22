// Fetch all Elon Musk interviews (198) with English + Chinese full transcripts
// from the Elon Musk Archive agent API, and cache them under scripts/musk-interviews/.
//
// The archive provides `textByLang.zh` (a full Chinese translation) for every
// entry, so no local translation is required. We cache en + zh per entry.
//
// Usage: node scripts/fetch-musk-interviews.mjs
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, 'musk-interviews');
const INDEX = join(HERE, 'musk-interviews-index.json');
const BASE = 'https://elonmuskarchive.org';

mkdirSync(CACHE, { recursive: true });

const index = JSON.parse(readFileSync(INDEX, 'utf8'));
const entries = index.entries;
console.log(`index: ${entries.length} interviews`);

async function fetchJSON(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i === tries - 1) throw e;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
}

let ok = 0, cached = 0, failed = 0;
const CONCURRENCY = 6;
let cursor = 0;

async function worker() {
  for (;;) {
    const i = cursor++;
    if (i >= entries.length) return;
    const e = entries[i];
    const out = join(CACHE, `${e.id}.json`);
    if (existsSync(out)) {
      cached++;
      continue;
    }
    try {
      const j = await fetchJSON(`${BASE}/agents/transcript/${encodeURIComponent(e.id)}`);
      const en = j.textByLang?.en || j.text || '';
      const zh = j.textByLang?.zh || '';
      if (!en) throw new Error('missing en');
      // Some entries have no zh translation on the archive; cache en only and
      // mark for local translation (done in a separate step).
      writeFileSync(out, JSON.stringify({
        id: e.id,
        type: e.type,
        date: e.date,
        title: e.title,
        url: e.url,
        pageUrl: j.pageUrl || e.url,
        source: e.source || j.url || null,
        sourceLabel: e.sourceLabel || j.sourceLabel || null,
        durationSec: e.durationSec || null,
        summary: j.summary || '',
        en,
        zh,
        needsTranslate: !zh,
      }));
      ok++;
      if (!zh) console.log(`  NO-ZH ${e.id} (en ${en.length} chars) — will translate locally`);
      if (ok % 20 === 0) console.log(`  fetched ${ok} (${i + 1}/${entries.length})`);
    } catch (err) {
      failed++;
      console.error(`  FAIL ${e.id}: ${err.message}`);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
console.log(`\nDone: fetched=${ok} cached=${cached} failed=${failed} total=${entries.length}`);
