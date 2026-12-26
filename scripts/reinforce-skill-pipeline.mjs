/**
 * reinforce-skill-pipeline.mjs — 新资料增量强化与基线快照
 *
 * 解决「导入新资料后如何安全强化已有 Skill」：
 *   --check      只读对比生产库当前语料与 manifest.json 基线，列出新增/移除文档与原则变化
 *   --snapshot   把当前语料与蒸馏状态写入 manifest.json（作为下次对比基线）
 *   --reinforce  语料有变化时：备份旧 insights → 重蒸 Skill → 重生成候选草稿 →
 *                校验已发布精撰批注仍逐字有效 → 输出新资料候选 new-<slug>.json → 更新基线
 *
 * 用法：
 *   node scripts/reinforce-skill-pipeline.mjs --check
 *   node scripts/reinforce-skill-pipeline.mjs --snapshot
 *   node scripts/reinforce-skill-pipeline.mjs --reinforce
 *   node scripts/reinforce-skill-pipeline.mjs --reinforce --only duan-yongping
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ROSTER = JSON.parse(readFileSync(join(HERE, 'skill-pipeline', 'roster.json'), 'utf8'));
const MANIFEST = join(HERE, 'skill-pipeline', 'manifest.json');
const DISTILLED = join(ROOT, 'skills', 'distilled');
const DRAFTS = join(HERE, 'skill-pipeline', 'drafts');
const PUBLISHED = join(HERE, 'skill-annotations');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const DO_CHECK = process.argv.includes('--check');
const DO_SNAPSHOT = process.argv.includes('--snapshot');
const DO_REINFORCE = process.argv.includes('--reinforce');
const FORCE = process.argv.includes('--force');

function loadEnv(file) {
  const raw = readFileSync(file, 'utf8');
  const out = {};
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const env = loadEnv(join(HERE, '.env.production'));
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
  global: { fetch: (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(30000) }) },
});

function sha(str) { return createHash('sha256').update(str).digest('hex').slice(0, 16); }
function readJson(p, fallback = null) { return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fallback; }
function run(script, args = []) {
  console.log(`\n$ node scripts/${script} ${args.join(' ')}`.trimEnd());
  execFileSync(process.execPath, [join(HERE, script), ...args], { stdio: 'inherit', cwd: ROOT });
}

/** 与 distill-person-skills.mjs 完全一致的语料过滤条件 */
async function corpusOf(person) {
  const { data, error } = await sb.from('documents')
    .select('id,title,author,file_url')
    .eq('visibility', 'public').eq('status', 'published')
    .in('author', person.author_keys)
    .not('title', 'like', '资料页%')
    .not('title', 'ilike', '%index%');
  if (error) throw new Error(`documents (${person.slug}): ${error.message}`);
  const docs = data || [];
  const index = {};
  for (const d of docs) index[d.id] = d.title;
  const ids = Object.keys(index).sort();
  return {
    display_name: person.display_name,
    author_keys: person.author_keys,
    documents: docs.length,
    corpus_fingerprint: sha(ids.join('\n')),
    doc_index: index,
  };
}

function currentStateOf(person, corpus) {
  const insights = readJson(join(DISTILLED, person.slug, 'insights.json'));
  return {
    ...corpus,
    paragraphs: insights?.corpus?.paragraphs ?? 0,
    clean_paragraphs: insights?.corpus?.clean_paragraphs ?? 0,
    principles: insights?.principles?.length ?? 0,
    principle_titles: (insights?.principles || []).map((p) => p.title),
    distilled_at: insights?.distilled_at || null,
  };
}

async function collect() {
  const persons = ROSTER.persons.filter((p) => !ONLY || p.slug === ONLY);
  if (!persons.length) throw new Error(`no persons match ${ONLY}`);
  const state = {};
  for (const p of persons) state[p.slug] = currentStateOf(p, await corpusOf(p));
  return state;
}

function diffAgainstBaseline(current, baseline) {
  const rows = [];
  for (const [slug, cur] of Object.entries(current)) {
    const base = baseline?.persons?.[slug];
    const baseIds = new Set(Object.keys(base?.doc_index || {}));
    const curIds = new Set(Object.keys(cur.doc_index));
    const added = Object.entries(cur.doc_index).filter(([id]) => !baseIds.has(id)).map(([id, title]) => ({ id, title }));
    const removed = Object.entries(base?.doc_index || {}).filter(([id]) => !curIds.has(id)).map(([id, title]) => ({ id, title }));
    rows.push({
      slug,
      display_name: cur.display_name,
      docs: cur.documents,
      docs_delta: base ? cur.documents - base.documents : cur.documents,
      principles: cur.principles,
      principles_delta: base ? cur.principles - (base.principles || 0) : cur.principles,
      corpus_changed: !base || cur.corpus_fingerprint !== base.corpus_fingerprint,
      added,
      removed,
      base_distilled_at: base?.distilled_at || null,
      cur_distilled_at: cur.distilled_at,
    });
  }
  return rows;
}

function printReport(rows, baseline) {
  if (!baseline) console.log('[基线不存在] 当前状态即为初始基线，运行 --snapshot 建立基线。');
  console.log('\n| 人物 | 语料文档 | 增量 | 原则 | 需重蒸 | 新增文档 |');
  console.log('|---|---:|---:|---:|---|---|');
  for (const r of rows) {
    const need = r.corpus_changed || (r.base_distilled_at && r.cur_distilled_at && r.cur_distilled_at > r.base_distilled_at);
    const added = r.added.length
      ? r.added.slice(0, 2).map((d) => `《${d.title.slice(0, 22)}》`).join('、') + (r.added.length > 2 ? ` 等 ${r.added.length} 篇` : '')
      : '—';
    console.log(`| ${r.display_name} | ${r.docs} | ${r.docs_delta >= 0 ? '+' : ''}${r.docs_delta} | ${r.principles} | ${need ? 'YES' : 'no'} | ${added} |`);
  }
  const totalNew = rows.reduce((s, r) => s + r.added.length, 0);
  console.log(`\n新增文档合计：${totalNew} 篇；语料变化人数：${rows.filter((r) => r.corpus_changed).length}/${rows.length}`);
}

/** 从已发布规格中抽取已用高亮，用于筛出「新资料候选」 */
function publishedHighlights() {
  const set = new Set();
  if (!existsSync(PUBLISHED)) return set;
  for (const f of readdirSync(PUBLISHED)) {
    if (!f.endsWith('.json')) continue;
    for (const a of JSON.parse(readFileSync(join(PUBLISHED, f), 'utf8'))) set.add(a.highlight);
  }
  return set;
}

function writeManifest(current, baseline) {
  const manifest = {
    version: 1,
    pipeline_version: ROSTER.pipeline_version,
    updated_at: new Date().toISOString(),
    note: '基线快照：由 reinforce-skill-pipeline.mjs 维护；--check 据此检测新资料带来的语料变化。',
    persons: { ...(baseline?.persons || {}), ...current },
  };
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`\n[snapshot] → ${MANIFEST}`);
}

async function main() {
  const current = await collect();
  const baseline = readJson(MANIFEST);
  const rows = diffAgainstBaseline(current, baseline);

  if (DO_CHECK || (!DO_SNAPSHOT && !DO_REINFORCE)) {
    printReport(rows, baseline);
    const changed = rows.filter((r) => r.corpus_changed).map((r) => r.slug);
    console.log(changed.length ? `\n建议：node scripts/reinforce-skill-pipeline.mjs --reinforce --only <${changed.join('|')}>` : '\n语料无变化，无需重蒸。');
    return;
  }

  if (DO_SNAPSHOT && !DO_REINFORCE) {
    printReport(rows, baseline);
    writeManifest(current, baseline);
    return;
  }

  if (DO_REINFORCE) {
    const changed = FORCE ? rows.map((r) => r.slug) : rows.filter((r) => r.corpus_changed).map((r) => r.slug);
    if (!changed.length) { console.log('语料无变化，跳过重蒸（如需强制重蒸加 --force）。'); return; }
    const backupDir = join(HERE, 'skill-pipeline', 'backups');
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    for (const slug of changed) {
      const insPath = join(DISTILLED, slug, 'insights.json');
      if (existsSync(insPath)) {
        writeFileSync(join(backupDir, `${slug}.insights.before-${stamp}.json`), readFileSync(insPath));
      }
    }
    console.log(`\n[reinforce] 语料变化：${changed.join(', ')}`);
    run('distill-person-skills.mjs', ONLY ? ['--only', ONLY] : []);
    const changedNonCurated = changed.filter((s) => !ROSTER.persons.find((p) => p.slug === s)?.curated_annotations);
    if (changedNonCurated.length) {
      for (const slug of changedNonCurated) run('generate-skill-annotations.mjs', ['--only', slug]);
    } else {
      console.log('\n[reinforce] 变化人物均使用手工精撰内容，跳过规则草稿生成。');
    }

    // 校验已发布精撰批注在重蒸后仍逐字有效
    run('build-curated-annotations.mjs', ['--dry-run']);

    // 输出新资料候选（新增文档对应的候选，或尚未发布的候选）
    const published = publishedHighlights();
    mkdirSync(DRAFTS, { recursive: true });
    const changedSet = new Set(changed);
    for (const r of rows.filter((x) => changedSet.has(x.slug) && !ROSTER.persons.find((p) => p.slug === x.slug)?.curated_annotations)) {
      const draft = readJson(join(DRAFTS, `generated-${r.slug}.json`), []);
      const fresh = draft.filter((c) => !published.has(c.highlight));
      const out = join(DRAFTS, `new-${r.slug}.json`);
      writeFileSync(out, JSON.stringify(fresh, null, 2) + '\n');
      console.log(`[new candidates] ${r.slug}: ${fresh.length} 条未发布候选（新增文档 ${r.added.length} 篇，已发布高亮 ${published.size} 条）→ ${out}`);
    }
    writeManifest(await collect(), baseline);
    console.log('\n=== REINFORCE DONE === 下一步：从 new-<slug>.json 挑新洞察追加到 curated-comments.json，再跑 build + annotate。');
  }
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
