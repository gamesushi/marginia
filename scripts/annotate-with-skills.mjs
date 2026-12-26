/**
 * annotate-with-skills.mjs — 同领域名人 Skill 批注入库
 *
 * 读取 scripts/skill-annotations/*.json，按真实段落偏移将「巴菲特 Skill / 芒格 Skill」
 * 的自注与互注写入 Supabase。幂等：只清理本脚本拥有的两个账号的旧批注并回滚计数，
 * 不触碰真人用户与既有 AI 读者。
 *
 * 用法：
 *   node scripts/annotate-with-skills.mjs --dry-run     # 只校验定位，不写库
 *   node scripts/annotate-with-skills.mjs               # 写入 scripts/.env.production
 *   node scripts/annotate-with-skills.mjs --local       # 写入 .env.local
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DATA_DIR = join(HERE, 'skill-annotations');
const DRY_RUN = process.argv.includes('--dry-run');
const USE_LOCAL = process.argv.includes('--local');
const DISCLAIMER = '（AI 依据公开资料与 Skill 模拟，非本人原话）';
const DISCLAIMER_EN = '(AI simulation based on public materials and Skill, not the person\'s actual words)';

// ---- credentials --------------------------------------------------------
function loadEnv(file) {
  const raw = readFileSync(file, 'utf8');
  const out = {};
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const envFile = USE_LOCAL ? join(ROOT, '.env.local') : join(HERE, '.env.production');
const env = loadEnv(envFile);
const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE = env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !SERVICE_ROLE) throw new Error(`Missing credentials in ${envFile}`);

const sb = createClient(URL, SERVICE_ROLE, {
  auth: { autoRefreshToken: false, persistSession: false },
  global: { fetch: (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(45000) }) },
});

// ---- personas (built-in + distilled from skills/distilled/*/persona.json) ---
const PERSONAS = {
  buffett: {
    username: 'ai_skill_buffett',
    display_name: '沃伦·巴菲特',
    color: '#FBBF24',
    emoji: '🎩',
    role: '伯克希尔·哈撒韦董事会主席 · 价值投资',
    expertise: '基于公开股东信、年会问答与伯克希尔档案提炼的巴菲特视角，专注能力圈、护城河、所有者收益与资本配置。',
    skill: 'warren-buffett + buffett-framework',
    skill_source: 'https://github.com/wuwangzhang1216/warren-buffett-skill',
    bio: 'Skill 模拟批注 · 基于公开股东信与年会记录提炼的巴菲特视角，非本人发言。',
  },
  munger: {
    username: 'ai_skill_munger',
    display_name: '查理·芒格',
    color: '#A78BFA',
    emoji: '🧠',
    role: '伯克希尔副董事长 · 多元思维模型',
    expertise: '基于《穷查理宝典》、股东会与访谈提炼的芒格视角，专注逆向思考、激励机制与人类误判心理。',
    skill: 'charlie-munger',
    skill_source: 'https://github.com/alchaincyf/munger-skill',
    bio: 'Skill 模拟批注 · 基于公开著作与访谈提炼的芒格视角，非本人发言（2023-11 后不作表态）。',
  },
};
// distilled = personas distilled from site corpus; upstream-personas = upstream open-source skills (peer-only)
for (const dir of ['distilled', 'upstream-personas']) {
  const PERSONA_DIR = join(ROOT, 'skills', dir);
  if (!existsSync(PERSONA_DIR)) continue;
  for (const slug of readdirSync(PERSONA_DIR)) {
    const pFile = join(PERSONA_DIR, slug, 'persona.json');
    if (!existsSync(pFile)) continue;
    const p = JSON.parse(readFileSync(pFile, 'utf8'));
    PERSONAS[slug] = { ...p, disclaimer: DISCLAIMER };
  }
}

async function fetchAll(table, select, filters = []) {
  const out = [];
  for (let off = 0; off < 100000; off += 1000) {
    let data, error;
    for (let attempt = 0; attempt < 3; attempt++) {
      let q = sb.from(table).select(select).order('id', { ascending: true }).range(off, off + 999);
      for (const f of filters) q = q[f.op](f.col, f.val);
      ({ data, error } = await q);
      if (!error) break;
    }
    if (error) throw new Error(`fetch ${table}: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function ensurePersona(p) {
  const { data: existing } = await sb.from('profiles').select('id').eq('username', p.username).limit(1);
  let id = existing?.[0]?.id;
  if (!id) {
    const { data: created, error } = await sb.auth.admin.createUser({
      email: `${p.username}@skills.margin.local`,
      password: Math.random().toString(36).slice(2) + 'Aa1!',
      email_confirm: true,
      user_metadata: { display_name: p.display_name },
    });
    if (error) throw new Error(`create user ${p.username}: ${error.message}`);
    id = created.user.id;
  }
  const { error: perr } = await sb.from('profiles').upsert({
    id,
    username: p.username,
    display_name: p.display_name,
    avatar_url: '',
    bio: p.bio,
    website: (p.skill_source || '').startsWith('http') ? p.skill_source : '',
    followers_count: 0,
    following_count: 0,
    is_ai: true,
    ai_metadata: {
      role: p.role,
      emoji: p.emoji,
      color: p.color,
      expertise: p.expertise,
      display_name: p.display_name,
      skill: p.skill,
      skill_source: p.skill_source,
      ...(p.time_boundary ? { time_boundary: p.time_boundary } : {}),
      ...(p.domain ? { domain: p.domain } : {}),
      is_simulated_persona: true,
      disclaimer: DISCLAIMER,
    },
  });
  if (perr) throw new Error(`upsert profile ${p.username}: ${perr.message}`);
  return id;
}

async function main() {
  console.log('target:', URL, DRY_RUN ? '(DRY RUN)' : '(WRITE)');
  const files = readdirSync(DATA_DIR).filter((f) => f.endsWith('.json')).sort();
  if (!files.length) throw new Error(`no annotation files in ${DATA_DIR}`);
  const items = [];
  for (const f of files) {
    const parsed = JSON.parse(readFileSync(join(DATA_DIR, f), 'utf8'));
    if (!Array.isArray(parsed)) throw new Error(`${f}: expected array`);
    parsed.forEach((it, i) => items.push({ ...it, _file: f, _idx: i }));
  }
  console.log(`loaded ${items.length} annotation specs from ${files.length} files`);

  // Validate persona/mode
  for (const it of items) {
    if (!PERSONAS[it.persona]) throw new Error(`unknown persona: ${it.persona}`);
    if (!['self', 'peer'].includes(it.mode)) throw new Error(`unknown mode: ${it.mode}`);
  }

  // Resolve referenced documents
  const docKeys = [...new Set(items.map((it) => it.document))];
  const allDocs = [];
  for (let i = 0; i < docKeys.length; i += 40) {
    const { data, error: dErr } = await sb.from('documents')
      .select('id,title,author,file_url,annotation_count,visibility,status')
      .in('file_url', docKeys.slice(i, i + 40));
    if (dErr) throw new Error(`documents: ${dErr.message}`);
    allDocs.push(...(data || []));
  }
  const docById = new Map((allDocs || []).map((d) => [d.id, d]));
  const docByUrl = new Map((allDocs || []).map((d) => [d.file_url, d]));
  // also resolve raw UUID doc keys
  const uuidKeys = docKeys.filter((k) => /^[0-9a-f-]{36}$/i.test(k));
  if (uuidKeys.length) {
    const { data: extra } = await sb.from('documents')
      .select('id,title,author,file_url,annotation_count,visibility,status')
      .in('id', uuidKeys);
    (extra || []).forEach((d) => docById.set(d.id, d));
  }
  const resolveDoc = (k) => docByUrl.get(k) || docById.get(k);
  const missingDocs = docKeys.filter((k) => !resolveDoc(k));
  if (missingDocs.length) throw new Error(`documents not found: ${missingDocs.join(', ')}`);

  const docIds = [...new Set(items.map((it) => resolveDoc(it.document).id))];
  const paras = [];
  for (let i = 0; i < docIds.length; i += 10) {
    paras.push(...await fetchAll('paragraphs', 'id,document_id,order_index,content,annotation_count', [
      { op: 'in', col: 'document_id', val: docIds.slice(i, i + 10) },
    ]));
  }
  const parasByDoc = new Map();
  for (const p of paras) {
    if (!parasByDoc.has(p.document_id)) parasByDoc.set(p.document_id, []);
    parasByDoc.get(p.document_id).push(p);
  }

  // Locate exact paragraph + highlight offsets
  const rows = [];
  for (const it of items) {
    const doc = resolveDoc(it.document);
    const candidates = (parasByDoc.get(doc.id) || []).filter((p) =>
      it.paragraph_hint ? (p.content || '').includes(it.paragraph_hint) : true
    );
    if (candidates.length !== 1) {
      throw new Error(`${it._file}#${it._idx}: paragraph_hint matched ${candidates.length} paragraphs in ${doc.title}`);
    }
    const para = candidates[0];
    const start = para.content.indexOf(it.highlight);
    if (start < 0) throw new Error(`${it._file}#${it._idx}: highlight not found in paragraph of ${doc.title}\n  hint: ${it.paragraph_hint}\n  para: ${para.content.slice(0, 220)}`);
    const end = start + it.highlight.length;
    if (para.content.slice(start, end) !== it.highlight) throw new Error('offset mismatch');
    const persona = PERSONAS[it.persona];
    const comment = `${it.comment.trim()}${DISCLAIMER}`;
    const comment_en = it.comment_en ? `${it.comment_en.trim()} ${DISCLAIMER_EN}` : null;
    rows.push({
      _meta: it,
      _doc: doc,
      user_username: persona.username,
      document_id: doc.id,
      paragraph_id: para.id,
      highlighted_text: it.highlight,
      start_offset: start,
      end_offset: end,
      comment,
      comment_en,
      type: 'comment',
      visibility: 'public',
      color: it.color || persona.color,
      likes_count: it.likes_count ?? 0,
      replies_count: 0,
    });
  }
  console.log(`located ${rows.length} highlights across ${docIds.length} documents`);
  console.log(`with English version: ${rows.filter((r) => r.comment_en).length}/${rows.length}`);
  const byMode = {};
  for (const r of rows) byMode[r._meta.mode] = (byMode[r._meta.mode] || 0) + 1;
  console.log('modes:', byMode);
  const byPersona = {};
  for (const r of rows) byPersona[r._meta.persona] = (byPersona[r._meta.persona] || 0) + 1;
  console.log('personas:', byPersona);

  if (DRY_RUN) {
    console.log('\n--- dry-run preview (first 5) ---');
    for (const r of rows.slice(0, 5)) {
      console.log(`[${r._meta.persona}/${r._meta.mode}] ${r._doc.title}\n  HL: ${r.highlighted_text}\n  → ${r.comment.slice(0, 120)}...`);
    }
    return;
  }

  // 1) ensure personas
  const personaIds = {};
  for (const [key, p] of Object.entries(PERSONAS)) personaIds[key] = await ensurePersona(p);
  const ownedIds = Object.values(personaIds);
  console.log('personas:', Object.entries(personaIds).map(([k, v]) => `${k}=${v.slice(0, 8)}`).join(' '));

  // 2) snapshot old rows (deleted only AFTER the new ones are in, so a failure never leaves a gap)
  const oldAnns = await fetchAll('annotations', 'id,user_id,document_id,paragraph_id', [
    { op: 'in', col: 'user_id', val: ownedIds },
  ]);

  // 3) insert new rows first; on any error roll back only the rows inserted in this run
  const toInsert = rows.map((r) => ({
    user_id: personaIds[r._meta.persona],
    document_id: r.document_id,
    paragraph_id: r.paragraph_id,
    highlighted_text: r.highlighted_text,
    start_offset: r.start_offset,
    end_offset: r.end_offset,
    comment: r.comment,
    ...(r.comment_en ? { comment_en: r.comment_en } : {}),
    type: r.type,
    visibility: r.visibility,
    color: r.color,
    likes_count: r.likes_count,
    replies_count: 0,
  }));
  const newIds = [];
  try {
    for (let i = 0; i < toInsert.length; i += 50) {
      const { data, error } = await sb.from('annotations').insert(toInsert.slice(i, i + 50)).select('id');
      if (error) throw new Error(`insert batch ${i}: ${error.message}`);
      newIds.push(...data.map((d) => d.id));
    }
  } catch (e) {
    for (let i = 0; i < newIds.length; i += 200) {
      await sb.from('annotations').delete().in('id', newIds.slice(i, i + 200));
    }
    console.error(`insert failed; rolled back ${newIds.length} new rows, old rows untouched`);
    throw e;
  }
  console.log(`inserted ${toInsert.length} skill annotations`);

  // 3b) now remove the previous generation (DB trigger update_annotation_counts maintains counters)
  if (oldAnns.length) {
    for (let i = 0; i < oldAnns.length; i += 200) {
      const { error } = await sb.from('annotations').delete().in('id', oldAnns.slice(i, i + 200).map((a) => a.id));
      if (error) throw new Error(`delete old annotations (new rows are already live; rerun to clean): ${error.message}`);
    }
    console.log(`cleaned ${oldAnns.length} previous skill annotations (counters maintained by DB trigger)`);
  }

  // 4) profile counters (doc/paragraph counters are maintained by DB trigger)
  const perReader = {};
  for (const r of toInsert) perReader[r.user_id] = (perReader[r.user_id] || 0) + 1;
  for (const [uid, n] of Object.entries(perReader)) {
    await sb.from('profiles').update({ annotations_count: n }).eq('id', uid);
  }
  console.log('\n=== DONE ===');
  console.log(`personas: ${Object.keys(PERSONAS).length}, annotations: ${toInsert.length}, documents: ${new Set(toInsert.map((r) => r.document_id)).size}`);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
