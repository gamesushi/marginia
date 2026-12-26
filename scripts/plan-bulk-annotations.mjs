/**
 * plan-bulk-annotations.mjs — 全站批注工作流 · 阶段 A（规划，只读）
 *
 * 读取生产库文档与段落，按 tag-routing.json 把每篇文章路由到同领域人物 Skill
 * （财经文章 → 财经人物，成长文章 → 成长人物，科技/AI → 科技人物），
 * 并切成小批次写入 scripts/skill-pipeline/bulk/batches/batch-NNN.json，供子智能体精撰。
 * 已有批注规格（scripts/skill-annotations/*.json）覆盖的文章自动跳过。
 *
 * 用法：
 *   node scripts/plan-bulk-annotations.mjs --stats      # 只看统计，不写文件
 *   node scripts/plan-bulk-annotations.mjs              # 生成批次
 *   node scripts/plan-bulk-annotations.mjs --only-done  # 列出尚未产出结果的批次
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const BULK = join(HERE, 'skill-pipeline', 'bulk');
const BATCH_DIR = join(BULK, 'batches');
const OUT_DIR = join(BULK, 'out');
const FULL_DIR = join(BULK, 'full'); // 完整段落侧车文件（校验用，不入库）
const STATS = process.argv.includes('--stats');
const ONLY_PENDING = process.argv.includes('--only-pending');

const routing = JSON.parse(readFileSync(join(HERE, 'skill-pipeline', 'tag-routing.json'), 'utf8'));
const roster = JSON.parse(readFileSync(join(HERE, 'skill-pipeline', 'roster.json'), 'utf8'));

function loadEnv(file) {
  const out = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const env = loadEnv(join(HERE, '.env.production'));
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;

async function get(path) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let j;
    for (let a = 0; a < 3; a++) {
      try {
        const r = await fetch(`${URL_}/rest/v1/${path}`, {
          headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${from}-${from + 999}`, 'Range-Unit': 'items' },
          signal: AbortSignal.timeout(60000),
        });
        j = await r.json();
        if (Array.isArray(j)) break;
      } catch { /* retry */ }
    }
    if (!Array.isArray(j)) throw new Error(`fetch failed: ${path}`);
    out.push(...j);
    if (j.length < 1000) break;
  }
  return out;
}

// ---- author → self persona (from roster) ----
const authorToPersona = new Map();
const personaPeers = new Map();
for (const p of roster.persons) {
  for (const a of p.author_keys || []) authorToPersona.set(a, p.slug);
  personaPeers.set(p.slug, p.peers || []);
}
const domainOfPersona = new Map(roster.persons.map((p) => [p.slug, p.domain]));

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function docYear(d) {
  // X Articles 2024 年才上线；KOL 合集与 Skill 页都是近两年内容，芒格不能替他表态
  if (/X_Longform|KOL合集|^marginia:\/\/skills/.test(d.file_url || '')) return 2026;
  const m = (d.title || '').match(/(20\d\d)/) || (d.file_url || '').match(/(20\d\d)/);
  return m ? Number(m[1]) : null;
}

const isMirror = (d) => /资料页/.test(d.title || '');

function route(d) {
  const tags = d.tags || [];
  let domain = routing.author_domain_override[d.author];
  // 外站镜像页的 author 只是人物标签，不是本人写的：不算自注
  const selfPersona = isMirror(d) ? null : authorToPersona.get(d.author);
  const taggedPerson = authorToPersona.get(d.author);
  if (!domain && taggedPerson) domain = domainOfPersona.get(taggedPerson);
  if (!domain) {
    for (const [k, v] of Object.entries(routing.domains)) if (v.tags.some((t) => tags.includes(t))) { domain = k; break; }
  }
  domain = domain || routing.default_domain;
  // 芒格 2023-11-28 去世：只批注年份可确认 ≤2023 的文章，或伯克希尔 / 芒格自己的档案
  const y = docYear(d);
  const mungerOk = (y && y <= 2023) || /Charles_Munger|Warren_Buffett|Buffett/i.test(d.file_url || '');
  const pool = routing.domains[domain].pool.filter((s) => s !== 'munger' || mungerOk);
  const h = hash(d.id);
  const primaryPool = isMirror(d) ? pool.filter((s) => s !== taggedPerson) : pool;
  let primary = selfPersona && pool.includes(selfPersona) ? selfPersona : primaryPool[h % primaryPool.length];
  const peerCandidates = pool.filter((s) => s !== primary && s !== taggedPerson);
  const peer = peerCandidates[(h >> 3) % peerCandidates.length];
  const assignments = [{ persona: primary, mode: selfPersona === primary ? 'self' : 'peer' }];
  if (peer) assignments.push({ persona: peer, mode: 'peer' });
  return { domain, assignments };
}

const SKIP = routing.skip.title_patterns.map((p) => new RegExp(p, 'i'));
function skipDoc(d) { return SKIP.some((re) => re.test(d.title || '')); }

// 正文里的 ":::lang xx" 围栏行只是语言块标记，不是文字
const clean = (c) => (c || '').split('\n').filter((l) => !/^:::/.test(l.trim())).join('\n').trim();

function candidateParagraphs(paras) {
  const ok = paras.filter((p) => {
    const t = clean(p.content);
    if (t.length < 30) return false;
    if (/^(#|\||!\[|\[|- \[|\*\s+\[|---|```|<|:::)/.test(t)) return false;
    if (/[\uFFFD\u0000-\u0008]/.test(t)) return false;
    const words = (t.match(/[\p{L}\p{N}]/gu) || []).length;
    if (words / t.length < 0.6) return false;
    if (/^本站站内镜像|^原文抓取失败/.test(t)) return false;
    if ((t.match(/https?:\/\//g) || []).length >= 2) return false;
    return true;
  });
  const N = 10;
  if (ok.length <= N) return ok;
  const picked = [];
  for (let i = 0; i < N; i++) picked.push(ok[Math.floor((i * (ok.length - 1)) / (N - 1))]);
  return [...new Set(picked)];
}

async function main() {
  const covered = new Set();
  const specDir = join(HERE, 'skill-annotations');
  for (const f of readdirSync(specDir).filter((x) => x.endsWith('.json'))) {
    for (const r of JSON.parse(readFileSync(join(specDir, f), 'utf8'))) covered.add(r.document);
  }
  const docs = await get('documents?select=id,title,author,tags,file_url&status=eq.published&visibility=eq.public&order=id');
  const todo = docs.filter((d) => !covered.has(d.file_url) && !covered.has(d.id) && !skipDoc(d));
  const skipped = docs.filter((d) => skipDoc(d)).length;
  console.log(`documents ${docs.length} · already covered ${docs.filter((d) => covered.has(d.file_url) || covered.has(d.id)).length} · skipped(资料页等) ${skipped} · to annotate ${todo.length}`);

  const routed = todo.map((d) => ({ d, ...route(d) }));
  const byDomain = {}, byPersona = {};
  for (const r of routed) {
    byDomain[r.domain] = (byDomain[r.domain] || 0) + 1;
    for (const a of r.assignments) byPersona[`${a.persona}/${a.mode}`] = (byPersona[`${a.persona}/${a.mode}`] || 0) + 1;
  }
  console.log('by domain', byDomain);
  console.log('by persona', byPersona);
  if (process.argv.includes('--who')) { const w = process.argv[process.argv.indexOf('--who') + 1]; for (const r of routed) if (r.assignments.some((a) => a.persona === w)) console.log('  ', r.d.author, '|', (r.d.file_url || '').slice(0, 60), '|', r.d.title.slice(0, 40)); }
  if (STATS) return;

  mkdirSync(BATCH_DIR, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(FULL_DIR, { recursive: true });

  routed.sort((a, b) =>
    a.domain.localeCompare(b.domain) ||
    a.assignments[0].persona.localeCompare(b.assignments[0].persona) ||
    (a.assignments[1]?.persona || '').localeCompare(b.assignments[1]?.persona || '') ||
    a.d.id.localeCompare(b.d.id));

  // paragraphs for all todo docs
  const parasByDoc = new Map();
  for (let i = 0; i < routed.length; i += 8) {
    const ids = routed.slice(i, i + 8).map((r) => r.d.id);
    const rows = await get(`paragraphs?select=id,document_id,order_index,content&document_id=in.(${ids.join(',')})&order=document_id,order_index`);
    for (const p of rows) {
      if (!parasByDoc.has(p.document_id)) parasByDoc.set(p.document_id, []);
      parasByDoc.get(p.document_id).push(p);
    }
    process.stdout.write(`\rparagraphs ${Math.min(i + 8, routed.length)}/${routed.length}`);
  }
  console.log();

  const batches = [];
  let cur = { docs: [], chars: 0 };
  const flush = () => { if (cur.docs.length) batches.push(cur); cur = { docs: [], chars: 0 }; };
  let skippedNoPara = 0;
  const docIds = {};
  for (const r of routed) {
    const paras = parasByDoc.get(r.d.id) || [];
    const cands = candidateParagraphs(paras);
    if (!cands.length || (isMirror(r.d) && cands.length < 3)) { skippedNoPara++; continue; }
    writeFileSync(join(FULL_DIR, `${r.d.id}.json`), JSON.stringify(paras.map((p) => ({ i: p.order_index, t: p.content }))));
    const digest = cands.map((p) => ({ i: p.order_index, text: clean(p.content).slice(0, 900) }));
    docIds[r.d.file_url] = r.d.id;
    const chars = digest.reduce((a, p) => a + p.text.length, 0);
    const entry = {
      document: r.d.file_url,
      title: r.d.title,
      author: r.d.author,
      tags: r.d.tags,
      domain: r.domain,
      want: r.assignments.length >= 2 && cands.length >= 2 ? r.assignments : r.assignments.slice(0, 1),
      paragraphs: digest,
    };
    const samePersonas = cur.docs.length && cur.docs[0].want[0].persona === entry.want[0].persona;
    if (cur.docs.length >= 6 || cur.chars + chars > 36000 || (cur.docs.length && !samePersonas && cur.docs.length >= 3)) flush();
    cur.docs.push(entry);
    cur.chars += chars;
  }
  flush();

  batches.forEach((b, n) => {
    const id = String(n + 1).padStart(3, '0');
    const personas = [...new Set(b.docs.flatMap((d) => d.want.map((w) => w.persona)))];
    writeFileSync(join(BATCH_DIR, `batch-${id}.json`), JSON.stringify({
      batch: id,
      personas: personas.map((s) => ({ slug: s, name: routing.persona_display[s], skill_files: routing.persona_skill_paths[s] })),
      docs: b.docs,
    }, null, 1));
  });
  writeFileSync(join(BULK, 'doc-ids.json'), JSON.stringify(docIds));
  console.log(`wrote ${batches.length} batches (${routed.length - skippedNoPara} docs; ${skippedNoPara} docs had no usable paragraph)`);
}

if (ONLY_PENDING) {
  const done = new Set(existsSync(OUT_DIR) ? readdirSync(OUT_DIR).map((f) => f.replace('.json', '')) : []);
  const all = existsSync(BATCH_DIR) ? readdirSync(BATCH_DIR).map((f) => f.replace('.json', '').replace('batch-', '')) : [];
  console.log(all.filter((b) => !done.has(`out-${b}`)).join(' '));
} else {
  main().catch((e) => { console.error(e); process.exit(1); });
}
