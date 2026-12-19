/**
 * seed-ai-readers.mjs — populate the public library with more AI reader
 * personas and annotations so the community feels alive.
 *
 * Idempotent: re-running rolls back counters, removes previously seeded AI
 * readers + annotations (identified by the `ai_seed_` username prefix), then
 * inserts a fresh batch — so there are no duplicates and no inflated counts.
 *
 * Usage:
 *   SUPABASE_URL=https://... SUPABASE_SERVICE_ROLE_KEY=eyJ... \
 *     node scripts/seed-ai-readers.mjs
 *
 * Readers: auth.users (email_confirm) + profiles.is_ai=true + ai_metadata.
 * Annotations: attached to REAL paragraph text of public documents.
 * Douban short reviews (book 30164963) are used as comment content, credited.
 * Data files (douban-comments.json) live next to this script for reproducibility.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required');

const sb = createClient(URL, KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SEED_PREFIX = 'ai_seed_';
// Identity is tracked by the seeded reader user_ids (not by a visible tag in
// the comment text), so comments read naturally in the UI.
const sourceNote = (book) => `来源：豆瓣《${book || '巴菲特致股东的信'}》短评`;

// ---- AI readers — deliberately varied, not template names ---------------
// 20 personas: mix of Chinese/international names, sexes, ages and styles.
const READERS = [
  // --- original 8 ---
  { username: 'ai_seed_banshan', name: '半山', role: '价值投资者', emoji: '⛰️', color: '#0d9488', expertise: '拿着放大镜读年报，偏爱有护城河的生意。' },
  { username: 'ai_seed_qinghe', name: '青禾', role: '成长股研究者', emoji: '🌱', color: '#65a30d', expertise: '关注长期复利，也盯着估值是否透支了未来。' },
  { username: 'ai_seed_laozhou', name: '老周', role: '退休教师', emoji: '📚', color: '#b45309', expertise: '把投资当常识课，最爱用大白话拆解复杂概念。' },
  { username: 'ai_seed_lena', name: 'Lena', role: '财经记者', emoji: '✍️', color: '#7c3aed', expertise: '习惯追问一句：这个结论的数据从哪来？' },
  { username: 'ai_seed_azhe', name: '阿哲', role: '独立思考者', emoji: '🧭', color: '#2563eb', expertise: '逆向思维爱好者，常提醒自己别站在人多的地方。' },
  { username: 'ai_seed_muzhi', name: '牧之', role: '长期主义者', emoji: '🌾', color: '#ca8a04', expertise: '相信时间是最好的朋友，冲动是最贵的成本。' },
  { username: 'ai_seed_nanshan', name: '南山客', role: '宏观观察者', emoji: '🌊', color: '#0891b2', expertise: '把每封信放回当时的经济周期里读。' },
  { username: 'ai_seed_xiaoyu', name: '小羽', role: '财务分析员', emoji: '🔢', color: '#db2777', expertise: '专盯财报脚注，喜欢用数字验证故事。' },
  // --- new 12 ---
  { username: 'ai_seed_chenzhou', name: '沉舟', role: '逆向投资人', emoji: '🪷', color: '#475569', expertise: '别人恐慌时翻旧账，专挑被错杀的好公司。' },
  { username: 'ai_seed_laok', name: '老K', role: '程序员转价投', emoji: '💻', color: '#1d4ed8', expertise: '用工程思维看生意，信奉「可验证才有价值」。' },
  { username: 'ai_seed_linshen', name: '林深', role: '基金经理', emoji: '🦉', color: '#15803d', expertise: '管的钱多了，反而更怕犯不可原谅的错。' },
  { username: 'ai_seed_maisui', name: '麦穗', role: '价值投资者', emoji: '🌾', color: '#a16207', expertise: '深耕消费行业，相信好品牌自带定价权。' },
  { username: 'ai_seed_guanlan', name: '观澜', role: '宏观研究员', emoji: '🔭', color: '#0e7490', expertise: '先看利率和周期，再决定要不要看个股。' },
  { username: 'ai_seed_amay', name: '阿May', role: '设计师', emoji: '🎨', color: '#c026d3', expertise: '非科班出身，却最爱从商业故事里找设计灵感。' },
  { username: 'ai_seed_ziyuan', name: '子渊', role: '历史爱好者', emoji: '📜', color: '#92400e', expertise: '相信太阳底下无新事，一切都能在历史里找到回声。' },
  { username: 'ai_seed_chenpi', name: '陈皮', role: '退休医生', emoji: '🍵', color: '#b91c1c', expertise: '把风险当病看：早发现、早止损、别讳疾忌医。' },
  { username: 'ai_seed_jiangyu', name: '江屿', role: '会计师', emoji: '🧮', color: '#4338ca', expertise: '一张资产负债表能看出一家公司的性格。' },
  { username: 'ai_seed_weiming', name: '未名', role: '匿名长期读者', emoji: '🌫️', color: '#64748b', expertise: '只留言不署名，把这里当作私人读书笔记。' },
  { username: 'ai_seed_sophie', name: 'Sophie', role: '海外观察者', emoji: '🌏', color: '#0891b2', expertise: '用跨市场的眼光，对照中美两地的新鲜事。' },
  { username: 'ai_seed_mushi', name: '木石', role: '长期持有者', emoji: '🪨', color: '#3f6212', expertise: '一年只看几次账户，剩下的时间都用来读书。' },
];

const douban = JSON.parse(readFileSync(join(HERE, 'douban-comments.json'), 'utf8'));

// ---- helper: pick a clean highlight (whole word / phrase) from a paragraph
function pickHighlight(content, salt = 0) {
  // Locate the slice in the ORIGINAL content (never the trimmed copy), so
  // content[start:end] exactly equals highlighted_text even with edge whitespace.
  const zh = content.match(/[\u4e00-\u9fff]{2,10}/g);
  if (zh) {
    const pool = [...zh].sort((a, b) => b.length - a.length).slice(0, 3);
    const cand = pool[salt % pool.length];
    const idx = content.indexOf(cand);
    return { highlighted_text: cand, start_offset: idx, end_offset: idx + cand.length };
  }
  // Otherwise a whole English word (4-14 letters), never a cut fragment.
  const en = content.match(/\b[A-Za-z][A-Za-z'-]{3,13}\b/g);
  if (en) {
    const pool = en.filter((w) => w.length >= 4).slice(0, 3);
    const cand = pool[salt % pool.length] || en[0];
    const idx = content.indexOf(cand);
    return { highlighted_text: cand, start_offset: idx, end_offset: idx + cand.length };
  }
  const cand = content.slice(0, Math.min(8, content.length));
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

// ---- original short annotations — varied tone per AI persona ------------
const TEMPLATES = [
  (r) => `读到这段，${r.name}想补一句：真正的考验不在顺境，而在市场情绪反转时你还能不能守住判断。`,
  (r) => `${r.role}视角：这句话值得抄进笔记。复杂问题往往有简单答案，只是多数人不愿意承认它太简单。`,
  (r) => `标记一下。${r.expertise} 这条线索值得顺着往下读。`,
  (r) => `读到「${r.name}」的批注想说：好结论不需要大声，安静地把逻辑讲清楚就够了。`,
  (r) => `这段和前面的呼应起来了——长期看，决定结果的是习惯，而不是某一次的聪明。`,
  (r) => `简单记一笔：先把「不懂不做」放在前面，剩下的交给时间。`,
  (r) => `${r.name}划重点：能说清楚的逻辑，才算真正理解；说不清的，最好别下注。`,
  (r) => `作为${r.role}，我更在意这段话背后的假设——前提变了，结论还成立吗？`,
  (r) => `这段让我停了一下。${r.expertise} 越读越觉得，克制是一种被低估的能力。`,
  (r) => `留个记号：市场给的报价是让你利用的，不是让你跟随的。`,
  (r) => `${r.name}读完想说：耐心不是什么都没做，而是在正确的事情上持续下注。`,
  (r) => `这里的分寸感很妙——既不过度乐观，也不把谨慎误当成停滞。`,
  (r) => `${r.role}的老毛病又犯了：看到好公司就想算算它十年后还在不在。`,
  (r) => `记下来慢慢消化。${r.expertise} 一句话点醒一个道理，值了。`,
  (r) => `反复读了两遍。真正有用的道理，往往-first读平淡，再读才见锋芒。`.replace('-first', '第一'),
  (r) => `${r.name}补一个视角：数字会说话，但只说那些你愿意认真听的话。`,
  (r) => `这段和当下很应景。人人都想找捷径，可复利从来不奖励聪明，只奖励坚持。`,
  (r) => `随手记：把「这次不一样」当成风险信号，而不是机会信号。`,
  (r) => `${r.role}感悟：看懂一家公司，比预测一周的股价有用得多。`,
  (r) => `${r.name}：好生意的特征是简单，好投资者的事是守拙。`,
];

async function fetchAll(table, select, extra = '') {
  const out = [];
  for (let off = 0; off < 30000; off += 1000) {
    const { data, error } = await sb.from(table).select(select)
      .range(off, off + 999)
      .order('id', { ascending: true });
    // extra filters are applied via a separate call for simplicity
    if (error) throw new Error(`fetch ${table}: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function main() {
  console.log('target:', URL);

  // 0) IDEMPOTENT CLEANUP — roll back counters, then delete old seeded data.
  const oldProfiles = await sb.from('profiles').select('id,username').like('username', `${SEED_PREFIX}%`);
  const seededIds = (oldProfiles.data || []).map((p) => p.id);
  if (seededIds.length) {
    const allAnns = await fetchAll('annotations', 'id,user_id,document_id,paragraph_id');
    const oldAnns = allAnns.filter((a) => seededIds.includes(a.user_id));
    const annIds = oldAnns.map((a) => a.id);

    // Roll back document/paragraph counters by exactly what we added.
    const perDoc = {}, perPara = {};
    for (const a of oldAnns) {
      perDoc[a.document_id] = (perDoc[a.document_id] || 0) + 1;
      if (a.paragraph_id) perPara[a.paragraph_id] = (perPara[a.paragraph_id] || 0) + 1;
    }
    for (const [did, n] of Object.entries(perDoc)) {
      const { data: doc } = await sb.from('documents').select('annotation_count').eq('id', did).single();
      if (doc) await sb.from('documents').update({ annotation_count: Math.max(0, (doc.annotation_count || 0) - n) }).eq('id', did);
    }
    for (const [pid, n] of Object.entries(perPara)) {
      const { data: p } = await sb.from('paragraphs').select('annotation_count').eq('id', pid).single();
      if (p) await sb.from('paragraphs').update({ annotation_count: Math.max(0, (p.annotation_count || 0) - n) }).eq('id', pid);
    }

    for (let i = 0; i < annIds.length; i += 200) {
      await sb.from('annotations').delete().in('id', annIds.slice(i, i + 200));
    }
    console.log(`cleaned ${annIds.length} old seeded annotations (+ counters rolled back)`);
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
  }
  console.log(`  + ${readerIds.length} readers: ${readerIds.map((r) => r.name).join('、')}`);

  // 2) PARAGRAPH POOL + HOT-DOC RANKING
  // NOTE: cleanup above already rolled back our seeded counts, so the
  // annotation_count / reader_count read here reflect genuine popularity.
  const rawParas = await fetchAll('paragraphs', 'id,document_id,content');
  const docMeta = new Map();
  for (let off = 0; off < 30000; off += 1000) {
    const { data } = await sb.from('documents')
      .select('id,title,author,annotation_count,reader_count')
      .eq('visibility', 'public').eq('status', 'published')
      .range(off, off + 999);
    (data || []).forEach((d) => docMeta.set(d.id, d));
    if (!data || data.length < 1000) break;
  }
  const pool = rawParas
    .filter((p) => docMeta.has(p.document_id))
    .filter((p) => {
      const c = (p.content || '').trim();
      return c.length >= 15 && c.length <= 1000 && !c.startsWith(':::') && !c.startsWith('[[');
    })
    .map((p) => ({ id: p.id, document_id: p.document_id, content: p.content }));
  if (!pool.length) throw new Error('empty paragraph pool');

  const byDoc = new Map();
  for (const p of pool) {
    if (!byDoc.has(p.document_id)) byDoc.set(p.document_id, []);
    byDoc.get(p.document_id).push(p);
  }
  // Rank docs by genuine popularity: base annotations weigh 2x, readers 3x.
  const hotRank = [...docMeta.values()]
    .sort((a, b) =>
      ((b.annotation_count || 0) * 2 + (b.reader_count || 0) * 3) -
      ((a.annotation_count || 0) * 2 + (a.reader_count || 0) * 3))
    .map((d) => d.id)
    .filter((id) => byDoc.has(id));

  // 3) BUILD ANNOTATIONS — concentrated on hot documents.
  const TOTAL_DOUBAN = douban.length;              // 459 short reviews
  const TOTAL_ORIGINAL = 340;                      // original persona comments
  const TOTAL = TOTAL_DOUBAN + TOTAL_ORIGINAL;     // 799 slots
  const targetFor = (rank) => rank < 15 ? 18 : rank < 40 ? 10 : rank < 80 ? 5 : 2;

  // Allocate slots tier-by-tier: hot docs get many annotations, long tail few.
  const slots = [];
  let rank = 0;
  for (const did of hotRank) {
    const arr = byDoc.get(did);
    const target = Math.min(targetFor(rank), arr.length * 2);
    for (let j = 0; j < target && slots.length < TOTAL; j++) {
      slots.push({ document_id: did, para: arr[j % arr.length], salt: j });
    }
    rank++;
    if (slots.length >= TOTAL) break;
  }
  // If still short, cycle through hot docs again.
  while (slots.length < TOTAL && hotRank.length) {
    for (const did of hotRank) {
      const arr = byDoc.get(did);
      slots.push({ document_id: did, para: arr[slots.length % arr.length], salt: slots.length });
      if (slots.length >= TOTAL) break;
    }
  }
  const docsTouched = new Set(slots.map((s) => s.document_id)).size;
  console.log(`  + ${slots.length} slots concentrated on ${docsTouched} docs (top ${Math.min(15, hotRank.length)} get ~18 each)`);

  const annotations = [];
  // 3a) Douban short reviews -> one annotation each, credited with its book.
  for (let d = 0; d < TOTAL_DOUBAN; d++) {
    const c = douban[d];
    const slot = slots[d];
    const hl = pickHighlight(slot.para.content, d);
    const reader = readerIds[d % readerIds.length];
    const content = c.content.replace(/\s+/g, ' ').trim().slice(0, 280);
    const source = `${sourceNote(c.book)} · @${c.user || '读者'}`;
    // Douban reviews are the "quality" comments — give them higher likes so
    // they surface in the discover page's popular-annotation rail.
    annotations.push({
      user_id: reader.id,
      document_id: slot.document_id,
      paragraph_id: slot.para.id,
      highlighted_text: hl.highlighted_text,
      start_offset: hl.start_offset,
      end_offset: hl.end_offset,
      comment: `${content}（${source}）`,
      type: 'comment',
      visibility: 'public',
      color: reader.color,
      likes_count: 12 + Math.floor(rnd() * 40),
      replies_count: 0,
    });
  }

  // 3b) Original short annotations — varied tone per AI persona.
  for (let k = 0; k < TOTAL_ORIGINAL; k++) {
    const slot = slots[TOTAL_DOUBAN + k];
    const hl = pickHighlight(slot.para.content, k + 1);
    const reader = readerIds[(k * 7 + 3) % readerIds.length];
    const tmpl = TEMPLATES[k % TEMPLATES.length];
    annotations.push({
      user_id: reader.id,
      document_id: slot.document_id,
      paragraph_id: slot.para.id,
      highlighted_text: hl.highlighted_text,
      start_offset: hl.start_offset,
      end_offset: hl.end_offset,
      comment: tmpl(reader),
      type: 'comment',
      visibility: 'public',
      color: reader.color,
      likes_count: Math.floor(rnd() * 22),
      replies_count: 0,
    });
  }

  console.log(`\ninserting ${annotations.length} annotations...`);
  const BATCH = 50;
  for (let i = 0; i < annotations.length; i += BATCH) {
    const { error } = await sb.from('annotations').insert(annotations.slice(i, i + BATCH));
    if (error) throw new Error(`insert annotations batch ${i}: ${error.message}`);
  }
  console.log(`  + ${annotations.length} annotations inserted`);

  // 4) UPDATE counters
  const perReader = {};
  for (const a of annotations) perReader[a.user_id] = (perReader[a.user_id] || 0) + 1;
  for (const r of readerIds) {
    await sb.from('profiles').update({ annotations_count: perReader[r.id] || 0 }).eq('id', r.id);
  }
  const perDoc = {};
  for (const a of annotations) perDoc[a.document_id] = (perDoc[a.document_id] || 0) + 1;
  for (const [did, n] of Object.entries(perDoc)) {
    const { data: doc } = await sb.from('documents').select('annotation_count').eq('id', did).single();
    if (doc) await sb.from('documents').update({ annotation_count: (doc.annotation_count || 0) + n }).eq('id', did);
  }
  const perPara = {};
  for (const a of annotations) perPara[a.paragraph_id] = (perPara[a.paragraph_id] || 0) + 1;
  for (const [pid, n] of Object.entries(perPara)) {
    const { data: p } = await sb.from('paragraphs').select('annotation_count').eq('id', pid).single();
    if (p) await sb.from('paragraphs').update({ annotation_count: (p.annotation_count || 0) + n }).eq('id', pid);
  }

  console.log('\n=== DONE ===');
  console.log(`readers: ${readerIds.length}`);
  console.log(`annotations: ${annotations.length} (douban ${douban.length} + original ${TOTAL_ORIGINAL})`);
  console.log(`documents touched: ${Object.keys(perDoc).length}`);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
