// Fetch Chinese translations of Elon Musk quotes from the Elon Musk Archive
// agent API and cache them for import-musk-bilingual.mjs.
//
// Politically or religiously sensitive topics are intentionally excluded.
// Usage: node scripts/fetch-musk-quotes.mjs
import { writeFileSync } from 'node:fs';

const EXCLUDED = new Set([
  'god', 'religion', 'jesus', 'abortion',
  'immigration', 'free-speech', 'war', 'drugs',
]);

(async () => {
  const meta = await (await fetch('https://elonmuskarchive.org/agents/quotes?limit=1')).json();
  const topics = meta.topics.filter(t => !EXCLUDED.has(t.key)).map(t => t.key);
  const url = 'https://elonmuskarchive.org/agents/quotes?topic=' +
    encodeURIComponent(topics.join(',')) + '&lang=zh&limit=500';
  const data = await (await fetch(url)).json();
  const quotes = (data.quotes || []).filter(q => !EXCLUDED.has(q.topic));
  if (!quotes.length) throw new Error('No quotes returned');
  const missing = quotes.filter(q => !q.translation || !q.quote || !q.sourceUrl);
  if (missing.length) throw new Error(`${missing.length} quotes missing translation/source`);
  writeFileSync(new URL('./musk-quotes-zh.json', import.meta.url), JSON.stringify({
    fetchedAt: new Date().toISOString(),
    source: 'https://elonmuskarchive.org/agents/quotes',
    topics,
    quotes,
  }, null, 2));
  console.log(`cached ${quotes.length} quotes across ${topics.length} topics`);
})();
