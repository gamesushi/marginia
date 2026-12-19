/**
 * seed-ai-readers.mjs — populate the public library with more AI reader
 * personas and annotations so the community feels alive.
 *
 * Idempotent: re-running removes previously seeded AI readers + annotations
 * (identified by the `ai_seed_` username prefix / `ai_seed:` comment tag)
 * before inserting, so there are no duplicates.
 *
 * Usage:
 *   SUPABASE_URL=https://... SUPABASE_SERVICE_ROLE_KEY=eyJ... \
 *     node scripts/seed-ai-readers.mjs
 *
 * Readers: auth.users (email_confirm) + profiles.is_ai=true + ai_metadata.
 * Annotations: attached to REAL paragraph text of public documents.
 * Douban short reviews (book 30164963) are used as comment content, credited.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required');

const sb = createClient(URL, KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SEED_PREFIX = 'ai_seed_';
// Identity is tracked by the seeded reader user_ids (not by a visible tag in
// the comment text), so comments read naturally in the UI.
const SOURCE_NOTE = '来源：豆瓣《巴菲特致股东的信》短评';

// ---- New AI readers — deliberately varied, not template names ----------
const READERS = [
  { username: 'ai_seed_banshan', name: '半山', role: '价值投资者', emoji: '⛰️', color: '#0d9488', expertise: '拿着放大镜读年报，偏爱有护城河的生意。' },
  { username: 'ai_seed_qinghe', name: '青禾', role: '成长股研究者', emoji: '🌱', color: '#65a30d', expertise: '关注长期复利，也盯着估值是否透支了未来。' },
  { username: 'ai_seed_laozhou', name: '老周', role: '退休教师', emoji: '📚', color: '#b45309', expertise: '把投资当常识课，最爱用大白话拆解复杂概念。' },
  { username: 'ai_seed_lena', name: 'Lena', role: '财经记者', emoji: '✍️', color: '#7c3aed', expertise: '习惯追问一句：这个结论的数据从哪来？' },
  { username: 'ai_seed_azhe', name: '阿哲', role: '独立思考者', emoji: '🧭', color: '#2563eb', expertise: '逆向思维爱好者，常提醒自己别站在人多的地方。' },
  { username: 'ai_seed_muzhi', name: '牧之', role: '长期主义者', emoji: '🌾', color: '#ca8a04', expertise: '相信时间是最好的朋友，冲动是最贵的成本。' },
  { username: 'ai_seed_nanshan', name: '南山客', role: '宏观观察者', emoji: '🌊', color: '#0891b2', expertise: '把每封信放回当时的经济周期里读。' },
  { username: 'ai_seed_xiaoyu', name: '小羽', role: '财务分析员', emoji: '🔢', color: '#db2777', expertise: '专盯财报脚注，喜欢用数字验证故事。' },
];

const douban = JSON.parse(readFileSync('/tmp/douban_comments.json', 'utf8'));

// ---- helper: pick a clean highlight (whole word / phrase) from a paragraph
function pickHighlight(content) {
  const t = content.trim();
  // Prefer a Chinese phrase (2-10 chars) — cleanest visually.
  const zh = t.match(/[\u4e00-\u9fff]{2,10}/g);
  if (zh) {
    const cand = [...zh].sort((a, b) => b.length - a.length)[0];
    const idx = t.indexOf(cand);
    return { highlighted_text: cand, start_offset: idx, end_offset: idx + cand.length };
  }
  // Otherwise a whole English word (4-14 letters), never a cut fragment.
  const en = t.match(/\b[A-Za-z][A-Za-z'-]{3,13}\b/g);
  if (en) {
    const cand = en.find((w) => w.length >= 4) || en[0];
    const idx = t.indexOf(cand);
    return { highlighted_text: cand, start_offset: idx, end_offset: idx + cand.length };
  }
  const cand = t.slice(0, Math.min(8, t.length));
  return { highlighted_text: cand, start_offset: 0, end_offset: cand.length };
}

// deterministic pseudo-random so re-runs are stable
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(30164963);

async function main() {
  console.log('target:', URL);

  // 0) IDEMPOTENT CLEANUP — remove previously seeded annotations & readers.
  // Seeded readers are identified by username prefix; their annotations are
  // removed by user_id (not by a visible marker inside comment text).
  const oldProfiles = await sb.from('profiles').select('id,username,annotations_count').like('username', `${SEED_PREFIX}%`);
  const seededIds = (oldProfiles.data || []).map((p) => p.id);
  if (seededIds.length) {
    const oldAnns = await sb.from('annotations').select('id').in('user_id', seededIds);
    const annIds = (oldAnns.data || []).map((a) => a.id);
    for (let i = 0; i < annIds.length; i += 200) {
      await sb.from('annotations').delete().in('id', annIds.slice(i, i + 200));
    }
    console.log(`cleaned ${annIds.length} old seeded annotations`);
    await sb.from('profiles').delete().in('id', seededIds);
    for (const id of seededIds) {
      await sb.auth.admin.deleteUser(id).catch(() => {});
    }
    console.log(`cleaned ${seededIds.length} old seeded AI readers`);
  }

  // 1) CREATE AI READERS (auth user + profile)
  const readerIds = [];
  for (const r of READERS) {
    const email = `${r.username}@readers.margin.local`;
    const { data: created, error } = await sb.auth.admin.createUser({
      email,
      password: Math.random().toString(36).slice(2) + 'Aa1!',
      email_confirm: true,
      user_metadata: { display_name: r.name },
    });
    if (error) throw new Error(`create auth user ${r.username}: ${error.message}`);
    const id = created.user.id;
    const { error: perr } = await sb.from('profiles').upsert({
      id,
      username: r.username,
      display_name: r.name,
      avatar_url: '',
      bio: r.expertise,
      website: '',
      followers_count: 0,
      following_count: 0,
      annotations_count: 0,
      documents_count: 0,
      is_ai: true,
      ai_metadata: { role: r.role, emoji: r.emoji, color: r.color, expertise: r.expertise, display_name: r.name },
    });
    if (perr) throw new Error(`create profile ${r.username}: ${perr.message}`);
    readerIds.push({ id, ...r });
    console.log(`  + reader ${r.name} (${r.username})`);
  }

  // 2) PARAGRAPH POOL — public docs only
  const pool = JSON.parse(readFileSync('/tmp/para_pool_public.json', 'utf8'));
  if (!pool.length) throw new Error('empty paragraph pool');
  // spread across docs: shuffle then round-robin by doc so no single doc dominates
  const shuffled = [...pool].sort(() => rnd() - 0.5);
  const byDoc = new Map();
  for (const p of shuffled) {
    if (!byDoc.has(p.document_id)) byDoc.set(p.document_id, []);
    byDoc.get(p.document_id).push(p);
  }
  const docIds = [...byDoc.keys()].sort(() => rnd() - 0.5);
  const spread = [];
  let i = 0;
  while (spread.length < Math.min(pool.length, 400)) {
    let added = false;
    for (const did of docIds) {
      const arr = byDoc.get(did);
      if (arr.length) { spread.push(arr.pop()); added = true; }
      if (spread.length >= 400) break;
    }
    if (!added) break;
    i++;
  }

  // 3) BUILD ANNOTATIONS
  // 3a) Douban short reviews -> one annotation each, credited
  const annotations = [];
  for (let d = 0; d < douban.length; d++) {
    const c = douban[d];
    const para = spread[d % spread.length];
    const hl = pickHighlight(para.content);
    const reader = readerIds[d % readerIds.length];
    let content = c.content.replace(/\s+/g, ' ').trim().slice(0, 280);
    const source = `${SOURCE_NOTE} · @${c.user||'读者'}`;
    annotations.push({
      user_id: reader.id,
      document_id: para.document_id,
      paragraph_id: para.id,
      highlighted_text: hl.highlighted_text,
      start_offset: hl.start_offset,
      end_offset: hl.end_offset,
      comment: `${content}（${source}）`,
      type: 'comment',
      visibility: 'public',
      color: reader.color,
      likes_count: Math.floor(rnd() * 12),
      replies_count: 0,
    });
  }

  // 3b) Original short annotations — varied tone per AI persona, to boost volume
  const TEMPLATES = [
    (r) => `读到这段，${r.name}想补一句：真正的考验不在顺境，而在市场情绪反转时你还能不能守住判断。`,
    (r) => `${r.role}视角：这句话值得抄进笔记。复杂问题往往有简单答案，只是多数人不愿意承认它太简单。`,
    (r) => `标记一下。${r.expertise} 这条线索值得顺着往下读。`,
    (r) => `读到「${r.name}」的批注想说：好结论不需要大声，安静地把逻辑讲清楚就够了。`,
    (r) => `这段和前面的呼应起来了——长期看，决定结果的是习惯，而不是某一次的聪明。`,
    (r) => `简单记一笔：先把「不懂不做」放在前面，剩下的交给时间。`,
  ];
  const TOTAL_ORIGINAL = 120;
  for (let k = 0; k < TOTAL_ORIGINAL; k++) {
    const para = spread[(douban.length + k) % spread.length];
    const hl = pickHighlight(para.content);
    const reader = readerIds[k % readerIds.length];
    const tmpl = TEMPLATES[k % TEMPLATES.length];
    annotations.push({
      user_id: reader.id,
      document_id: para.document_id,
      paragraph_id: para.id,
      highlighted_text: hl.highlighted_text,
      start_offset: hl.start_offset,
      end_offset: hl.end_offset,
      comment: tmpl(reader),
      type: 'comment',
      visibility: 'public',
      color: reader.color,
      likes_count: Math.floor(rnd() * 8),
      replies_count: 0,
    });
  }

  console.log(`\ninserting ${annotations.length} annotations...`);
  const BATCH = 50;
  for (let i = 0; i < annotations.length; i += BATCH) {
    const slice = annotations.slice(i, i + BATCH);
    const { error } = await sb.from('annotations').insert(slice);
    if (error) throw new Error(`insert annotations batch ${i}: ${error.message}`);
  }
  console.log(`  + ${annotations.length} annotations inserted`);

  // 4) UPDATE counters
  // profiles.annotations_count
  const perReader = {};
  for (const a of annotations) perReader[a.user_id] = (perReader[a.user_id] || 0) + 1;
  for (const r of readerIds) {
    await sb.from('profiles').update({ annotations_count: perReader[r.id] || 0 }).eq('id', r.id);
  }
  // documents.annotation_count (incremental for touched docs)
  const perDoc = {};
  for (const a of annotations) perDoc[a.document_id] = (perDoc[a.document_id] || 0) + 1;
  for (const [did, n] of Object.entries(perDoc)) {
    const { data: doc } = await sb.from('documents').select('annotation_count').eq('id', did).single();
    await sb.from('documents').update({ annotation_count: (doc?.annotation_count || 0) + n }).eq('id', did);
  }
  // paragraphs.annotation_count
  const perPara = {};
  for (const a of annotations) perPara[a.paragraph_id] = (perPara[a.paragraph_id] || 0) + 1;
  for (const [pid, n] of Object.entries(perPara)) {
    const { data: p } = await sb.from('paragraphs').select('annotation_count').eq('id', pid).single();
    await sb.from('paragraphs').update({ annotation_count: (p?.annotation_count || 0) + n }).eq('id', pid);
  }

  console.log('\n=== DONE ===');
  console.log(`readers: ${readerIds.length} (${readerIds.map((r) => r.name).join('、')})`);
  console.log(`annotations: ${annotations.length} (douban ${douban.length} + original ${TOTAL_ORIGINAL})`);
  console.log(`documents touched: ${Object.keys(perDoc).length}`);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
