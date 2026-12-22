// Import a curated Elon Musk bilingual (Chinese/English) quote collection into
// PRODUCTION Supabase, with one chapter per topic and `:::lang` blocks so the
// reader's language switch works exactly like the other bilingual articles.
//
// Source: Elon Musk Archive agent API (https://elonmuskarchive.org/agents/quotes)
// — English quotes are verbatim; Chinese translations and source links come
// from the same archive. Each quote keeps a clickable source attribution.
//
// The quote cache is generated from the archive for all 33 topics.
// Use `node scripts/fetch-musk-quotes.mjs` to refresh it.
//
// Usage:
//   node scripts/import-musk-bilingual.mjs --dry
//   node scripts/import-musk-bilingual.mjs --refresh
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const DRY = process.argv.includes('--dry');
const REFRESH = process.argv.includes('--refresh');
const SEED_USER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const FILE_URL = 'bookhub://bookhub/insights/Elon_Musk/观点合集/Elon_Musk_Views_Bilingual.md';
const MD_PATH = new URL('./musk-views-bilingual.md', import.meta.url);
const QUOTES_PATH = new URL('./musk-quotes-zh.json', import.meta.url);
const TITLE = '埃隆·马斯克观点中英文对照（完整版）';
const DESCRIPTION = '450 条逐字核对的马斯克原话与中文译文，按 33 个主题分章，每条附原始出处链接。';

const TOPIC_TITLES = {
  'first-principles': '第一性原理',
  work: '工作',
  failure: '失败',
  ai: '人工智能',
  mars: '火星',
  'the-meaning-of-life': '生命的意义',
  money: '金钱',
  happiness: '幸福',
  fear: '恐惧',
  death: '死亡',
  love: '爱',
  marriage: '婚姻',
  kids: '孩子',
  family: '家庭',
  'his-childhood': '他的童年',
  sleep: '睡眠',
  loneliness: '孤独',
  'the-brain': '大脑',
  consciousness: '意识',
  'the-simulation': '模拟',
  aliens: '外星人',
  books: '书籍',
  education: '教育',
  'video-games': '电子游戏',
  'the-birth-rate': '出生率',
  god: '上帝',
  religion: '宗教',
  jesus: '耶稣',
  drugs: '毒品',
  abortion: '堕胎',
  immigration: '移民',
  'free-speech': '言论自由',
  war: '战争',
};
// Existing topics first so returning readers see familiar chapters early;
// newly added topics follow at the end.
const TOPIC_ORDER = [
  'first-principles', 'work', 'failure', 'ai', 'mars', 'the-meaning-of-life',
  'money', 'happiness', 'fear', 'death', 'love', 'marriage', 'kids', 'family',
  'his-childhood', 'sleep', 'loneliness', 'the-brain', 'consciousness',
  'the-simulation', 'aliens', 'books', 'education', 'video-games', 'the-birth-rate',
  'god', 'religion', 'jesus', 'drugs', 'abortion', 'immigration', 'free-speech', 'war',
];

const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Missing production credentials in scripts/.env.production');

function sha256(s) { return createHash('sha256').update(s, 'utf8').digest('hex'); }

function parseFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const km = line.match(/^([a-zA-Z_]+):\s*(.*)$/);
    if (km) meta[km[1]] = km[2].trim().replace(/^['"]|['"]$/g, '');
  }
  return { meta, body: text.slice(m[0].length) };
}

/** Split `## 章名` sections into chapters, then blank-line-separated paragraphs. */
function splitMarkdown(text) {
  const { body } = parseFrontmatter(text);
  const sections = body.split(/^##\s+/m).map(s => s.trim()).filter(Boolean);
  return sections.map((section, idx) => {
    const nl = section.indexOf('\n');
    const title = (nl < 0 ? section : section.slice(0, nl)).trim();
    const rest = (nl < 0 ? '' : section.slice(nl + 1)).trim();
    const paragraphs = rest
      ? rest.split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
          .map((content, order_index) => ({ content, order_index }))
      : [{ content: ' ', order_index: 0 }];
    return { title, order_index: idx, paragraphs };
  });
}

function quoteBlock(q) {
  // Keep the citation language-neutral: source titles are often English event
  // names, which would look like an English leak in Chinese reading mode.
  // The link itself carries the full source context.
  const bits = [q.date, q.time].filter(Boolean);
  const source = bits.join('，');
  const href = q.sourceUrl || q.url;
  return [
    ':::lang chs',
    q.translation,
    ':::',
    '',
    ':::lang eng',
    q.quote,
    ':::',
    '',
    ':::lang common',
    `来源：Elon Musk，${source} · [查看原始出处](${href})`,
    ':::',
  ].join('\n');
}

function buildMarkdown(quotes) {
  const byTopic = new Map(TOPIC_ORDER.map(t => [t, []]));
  for (const q of quotes) {
    if (byTopic.has(q.topic)) byTopic.get(q.topic).push(q);
  }

  const out = [
    '---',
    `title_chs: ${TITLE}`,
    'title: Elon Musk Views — Chinese / English Bilingual',
    'type: article',
    'author: 埃隆·马斯克',
    'date: 2026-12-22',
    'publish: true',
    'last_checked: 2026-12-22',
    'related: []',
    '---',
    '',
    '## 说明',
    '',
    ':::lang common',
    `资料来源：Elon Musk Archive（https://elonmuskarchive.org）。本合集覆盖 ${TOPIC_ORDER.length} 个主题、${quotes.length} 条语录，英文原话逐字核对，中文译文与出处链接来自该档案；每条语录都保留可点击的原始出处。本站仅作个人阅读与学习用途，版权归原作者及来源方所有。`,
    ':::',
    '',
  ];

  for (const topic of TOPIC_ORDER) {
    const list = byTopic.get(topic);
    if (!list || list.length === 0) continue;
    out.push(`## ${TOPIC_TITLES[topic]}`, '');
    for (const q of list) {
      out.push(quoteBlock(q), '');
    }
  }
  return out.join('\n').trim() + '\n';
}

async function main() {
  console.log(`=== IMPORT MUSK BILINGUAL dry=${DRY} refresh=${REFRESH} ===`);
  const cache = JSON.parse(readFileSync(QUOTES_PATH, 'utf8'));
  const quotes = cache.quotes || [];
  if (quotes.length === 0) throw new Error('No quotes in cache');
  const missing = quotes.filter(q => !q.translation || !q.quote || !q.sourceUrl);
  if (missing.length) throw new Error(`${missing.length} quotes missing translation/source`);
  const unknown = [...new Set(quotes.map(q => q.topic))].filter(t => !TOPIC_TITLES[t]);
  if (unknown.length) throw new Error(`Unmapped topics: ${unknown.join(',')}`);

  const md = buildMarkdown(quotes);
  writeFileSync(MD_PATH, md, 'utf8');
  const chapters = splitMarkdown(md);
  const paraTotal = chapters.reduce((a, c) => a + c.paragraphs.length, 0);
  console.log(`quotes: ${quotes.length}, chapters: ${chapters.length}, paragraphs: ${paraTotal}, markdown: ${statSync(MD_PATH).size} bytes`);
  console.log(`file_url: ${FILE_URL}`);
  if (DRY) { console.log('\nDRY RUN — markdown written, nothing imported.'); return; }

  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: ex } = await sb.from('documents').select('id').eq('file_url', FILE_URL).limit(1);
  let docId;
  if (ex?.[0]) {
    docId = ex[0].id;
    if (!REFRESH) { console.log(`\nSKIP (exists): id=${docId} (use --refresh to rebuild)`); return; }
    // In-place refresh preserves the public URL of the already-published doc.
    const { error: delParas } = await sb.from('paragraphs').delete().eq('document_id', docId);
    if (delParas) { console.error(`paragraph delete failed: ${delParas.message}`); process.exit(1); }
    const { error: delChapters } = await sb.from('chapters').delete().eq('document_id', docId);
    if (delChapters) { console.error(`chapter delete failed: ${delChapters.message}`); process.exit(1); }
    const { error: updErr } = await sb.from('documents').update({
      title: TITLE,
      description: DESCRIPTION,
      file_size: statSync(MD_PATH).size,
      chapter_count: chapters.length,
      is_parsed: true,
    }).eq('id', docId);
    if (updErr) { console.error(`document update failed: ${updErr.message}`); process.exit(1); }
    console.log(`REFRESH: updated existing document ${docId}`);
  } else {
    const { data: docRow, error: dbErr } = await sb.from('documents').insert({
      user_id: SEED_USER_ID,
      title: TITLE,
      description: DESCRIPTION,
      author: '埃隆·马斯克',
      format: 'markdown',
      visibility: 'public',
      folder: null,
      tags: ['洞察', '商业', '埃隆·马斯克', 'insight', 'bookhub'],
      file_url: FILE_URL,
      file_size: statSync(MD_PATH).size,
      language: 'zh',
      is_parsed: true,
      chapter_count: chapters.length,
    }).select('id').single();
    if (dbErr) { console.error(`DB FAIL: ${dbErr.message}`); process.exit(1); }
    docId = docRow.id;
  }

  let total = 0;
  for (const ch of chapters) {
    const { data: chRow, error: chErr } = await sb.from('chapters').insert({
      document_id: docId, order_index: ch.order_index, title: ch.title,
      paragraph_count: ch.paragraphs.length,
    }).select('id').single();
    if (chErr) { console.error(`chapter fail: ${chErr.message}`); continue; }
    const rows = ch.paragraphs.map(p => ({
      chapter_id: chRow.id, document_id: docId, order_index: p.order_index,
      content: p.content, content_hash: sha256(p.content), word_count: p.content.length,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error: pErr } = await sb.from('paragraphs').insert(rows.slice(i, i + 500));
      if (pErr) { console.error(`paragraphs fail [${i}]: ${pErr.message}`); process.exit(1); }
    }
    total += rows.length;
  }
  console.log(`\nOK: ${TITLE} — ${total} paragraphs (id=${docId})`);
}
main().catch(e => { console.error('FATAL', e); process.exit(1); });
