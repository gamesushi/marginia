// Import Huang Zheng's (黄峥) 10 public essays into the `documents` table, then
// generate substantive "洞察" annotations (authored by the owner account) anchored
// to real paragraphs in those documents.
//
//   - Insight docs: author = '黄峥', folder = '黄峥', tags = ['insight','黄峥'],
//     visibility = 'public', is_parsed = true, one "正文" chapter.
//   - Annotations: user_id = OWNER (hebeihang), visibility = 'public', type = 'comment',
//     highlighted_text = a real sentence from the best-matching paragraph,
//     comment = a one/two-sentence insight synthesised from the essay.
//
// Re-runnable:
//   node scripts/import-huangzheng.mjs            # import docs only (idempotent)
//   node scripts/import-huangzheng.mjs --annotate # also generate insights
//   node scripts/import-huangzheng.mjs --reset    # delete prior insights first
//
// Needs scripts/.env.local with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SOURCE = '/Users/hebeihang/Documents/huangzheng-master';
// Both the essay documents and their insight annotations are owned by the
// hebeihang account, so they live in his library and surface on /active.
const OWNER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const AUTHOR = '黄峥';

const raw = readFileSync(new URL('./.env.local', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

// --- wall splitter: break an over-long paragraph into readable chunks at
// Chinese sentence boundaries (never mid-sentence). Concatenation is lossless. ---
function splitWall(text, { threshold = 300, target = 200, max = 320 } = {}) {
  const chars = [...text];
  if (chars.length <= threshold) return [text];
  // 1. split into sentences, keeping trailing closers with the sentence
  const sents = [];
  let cur = '';
  for (let i = 0; i < chars.length; i++) {
    cur += chars[i];
    if (/[。！？!?…]/.test(chars[i])) {
      while (i + 1 < chars.length && /[”』」）)】\s]/.test(chars[i + 1])) { cur += chars[i + 1]; i++; }
      sents.push(cur); cur = '';
    }
  }
  if (cur) sents.push(cur);
  // 2. greedily group sentences to ~target, flushing before exceeding max
  const chunks = [];
  let buf = '';
  for (const s of sents) {
    if (buf && [...buf].length + [...s].length > max) { chunks.push(buf); buf = s; }
    else { buf += s; if ([...buf].length >= target) { chunks.push(buf); buf = ''; } }
  }
  if (buf) chunks.push(buf);
  return chunks.length ? chunks : [text];
}

// --- markdown splitter (mirrors import-bookhub4.mjs) ---
function splitMarkdown(text) {
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
  const blocks = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const paras = [];
  for (const b of blocks) {
    // keep headings/short blocks intact; split only long walls
    if (b.startsWith('#')) { paras.push(b); continue; }
    for (const chunk of splitWall(b)) paras.push(chunk);
  }
  const out = paras.map((c, idx) => ({ content: c, order_index: idx }));
  if (out.length === 0) out.push({ content: ' ', order_index: 0 });
  return [{ title: '正文', order_index: 0, paragraphs: out }];
}

// ----- curated insights -----
// Each entry: docTitle (must match a file's H1), kw = anchor keywords,
// comment = the insight. Anchored to the paragraph with the most kw hits; the
// highlighted text is the sentence within that paragraph containing the kws.
const INSIGHTS = [
  // 1. 把资本主义倒过来
  { doc: '把资本主义倒过来', kw: ['保险', '资本主义', '穷人', '富人', '转移'], comment: '黄峥洞察：保险把“有钱=更安全”变现，进一步放大资本力量，让财富从没钱人向有钱人转移——这是资本主义的极致。' },
  { doc: '把资本主义倒过来', kw: ['巴菲特', '捐', '比尔盖茨', '税收', '再分配'], comment: '巴菲特让人敬佩之处，是清楚钱不是目的：把绝大多数钱捐给盖茨做再分配，并倡议提高富人税，完成资本循环的“后半段”。' },
  { doc: '把资本主义倒过来', kw: ['反向', '穷人', '富人', '回流', '信用'], comment: '“反向保险”让普通人也能把信用与意愿卖给富人，使钱从富人流向穷人——与借贷、保险的方向逆转，是质的不同。' },
  { doc: '把资本主义倒过来', kw: ['确定性', '区块链', '产品化', '去中心化'], comment: '把每个人对自己意愿的确定性产品化、标准化、去中心化流通，或许正是区块链的用武之地。' },

  // 2. 为什么要再次创业
  { doc: '为什么要再次创业', kw: ['快乐', '幸福', '创业'], comment: '黄峥把“自身幸福”放在创业动机的第一位，而非单纯逐利——能更快乐，才值得再次创业。' },
  { doc: '为什么要再次创业', kw: ['三聚氰氨', '劣币', '良币', '自然熟', '高价'], comment: '做自然熟、少用药的水果反而能卖高价，是用商业手段让良币胜出，而非被消费者倒逼的劣币驱逐良币。' },
  { doc: '为什么要再次创业', kw: ['农民工', '团队', '过程', '老人'], comment: '团队像农民工进上海打工，从搬砖到开饭店一步步串起来——过程本身就是积累，新人老人本是一体。' },
  { doc: '为什么要再次创业', kw: ['平常心', '靠谱', '踏实'], comment: '不空谈宏大的梦想，以平常心踏踏实实做好当下，努力成为同代人里最靠谱的那一个。' },

  // 3. 劣币驱逐良币，电影院现象及其他
  { doc: '劣币驱逐良币，电影院现象及其他', kw: ['中性', '格雷欣', '人性', '自保'], comment: '劣币、良币本是中性概念；格雷欣现象符合人性，是个体自保行为，未必是大家真想阻止的。' },
  { doc: '劣币驱逐良币，电影院现象及其他', kw: ['电影院', '站起来', '自我伤害', '集体'], comment: '电影院现象是无人获益的集体自我伤害：前排一站后排全站，比劣币驱逐良币更值得警惕。' },
  { doc: '劣币驱逐良币，电影院现象及其他', kw: ['百分之一', '百分之五', '临界点', '净化', '质变'], comment: '坏比例的质变常在 1%–5% 之间发生，而非 50%：看主流时要警惕那一点点比例的临界。' },
  { doc: '劣币驱逐良币，电影院现象及其他', kw: ['渠道', '贵', '好卖', '利润', '格力'], comment: '东西贵了反而好卖，渠道利润是维护公共秩序的明面代价，有时比一味打到最低价更良性。' },

  // 4. 如创业的投资和如投资的创业
  { doc: '如创业的投资和如投资的创业', kw: ['part of', '长期持有', '合伙人', '生意'], comment: '买股票就是买 part of the company：像创业一样选好生意模式与好合伙人，长期持有。' },
  { doc: '如创业的投资和如投资的创业', kw: ['合理', '价钱', '烟蒂', '芒格', '质量'], comment: '芒格让巴菲特从“捡烟蒂”进化到为质量付合理溢价——好公司值得花力气解决正确而难的问题。' },
  { doc: '如创业的投资和如投资的创业', kw: ['选择', '方向', '复利', '20年', '慢'], comment: '创业如投资，选择比努力重要：在正确方向上哪怕慢一点，也远胜在不正确的方向上狂奔。' },
  { doc: '如创业的投资和如投资的创业', kw: ['资产', '费用', '护城河', 'ROI'], comment: '用投资框架分辨：时间和钱换来的、能加深护城河的是资产，越久越不利的则是费用。' },

  // 5. 市场多一点还是计划多一点
  { doc: '市场多一点还是计划多一点，关于供给侧改革的一点想法', kw: ['需求侧', '牛鼻子', '供给侧', '变革'], comment: '供给侧改革要从需求侧抓起——需求侧才是拉动变革的牛鼻子。' },
  { doc: '市场多一点还是计划多一点，关于供给侧改革的一点想法', kw: ['信息', '归集', '全链路', '半计划', '半市场'], comment: '用需求流通侧的“半计划”推动供给侧的“半市场”，化解产销错配，是第三类变革的大有可为处。' },
  { doc: '市场多一点还是计划多一点，关于供给侧改革的一点想法', kw: ['沃尔玛', '拆', '批量', '柔性', '定制'], comment: '把大沃尔玛订单拆成 50 个小批量订单，归集个性化需求成有计划性的需求，让工厂柔性定制、摆脱大商超依赖。' },
  { doc: '市场多一点还是计划多一点，关于供给侧改革的一点想法', kw: ['时间', '空间', '效率', '统一'], comment: '用时间（消费者的耐心）换空间（生产的柔性），拿时空统一换取整体效率更高、成本更低。' },

  // 6. 我的中学和大学
  { doc: '我的中学和大学', kw: ['山沟', '凤凰', '富二代', '官二代', '概率'], comment: '出身与资源往往决定起点：山沟飞凤凰是小概率，多数官富二代其实非常优秀——平凡人需自造局部优势。' },
  { doc: '我的中学和大学', kw: ['田忌赛马', '局部', '优势', '平凡', '非凡'], comment: '田忌赛马：在整体资源劣势下创造局部优势，平凡人也能成就非凡。' },
  { doc: '我的中学和大学', kw: ['钱是工具', '目的', '工具'], comment: '钱是工具，不是目的——这是黄峥很早就建立的金钱观。' },
  { doc: '我的中学和大学', kw: ['60分', '哲学', '目标', '青春', '享受'], comment: '“60分万岁是个好哲学”，是多年后才悟到的：不必目标导向过强，留白与享受过程也是智慧。' },

  // 7. 我的公众号的第一篇
  { doc: '我的公众号的第一篇', kw: ['巴菲特', '股东的信', '日久弥新', '记录'], comment: '写公众号的初心，是做经得起时间检验的真实公开日记，盼望有些能像巴菲特致股东的信一样日久弥新。' },
  { doc: '我的公众号的第一篇', kw: ['marketing', '真实', '开心', '日记'], comment: '拒绝从 marketing 角度写个人号：内容先让自己开心，才有持续写下去的动力。' },

  // 8. 我的第一份工作
  { doc: '我的第一份工作', kw: ['十年', '一遇', '概率', '机会', '难得'], comment: '识势比努力重要：能在那样的时间点进那样一家公司，至少也是十年二十年一遇的幸运。' },
  { doc: '我的第一份工作', kw: ['暴富', '副作用', '动力', '福报', '时光'], comment: '一夜暴富若无足够福报匹配，反而可能中断人最该发力的一段时光——意外之财未必是好事。' },
  { doc: '我的第一份工作', kw: ['Do No Evil', '不作恶', '利润', '价值观', 'mission'], comment: '利润是做正确事的副产品；“不作恶”是对自身作恶能力的警醒，越深入越意识到这种能力之强。' },
  { doc: '我的第一份工作', kw: ['收购', '团队', '文化', '大树', '对手'], comment: '好的收购是收人、收文化，让小团队融入后长成大树，而非为消灭对手而并购。' },

  // 9. 测不准的爱情，佛，量子力学，逻辑和AI
  { doc: '测不准的爱情，佛，量子力学，逻辑和AI', kw: ['测不准', '位置', '速度', '测量', '扰动'], comment: '测不准原理的隐喻：任何测量都扰动被测量，你越想握住它，它就越不是原来的它。' },
  { doc: '测不准的爱情，佛，量子力学，逻辑和AI', kw: ['哥德尔', '不完备', '公理', '不可判定', '徒劳'], comment: '哥德尔不完备定理：用有限条规则描述世界是徒劳的，总存在系统不可判定之事。' },
  { doc: '测不准的爱情，佛，量子力学，逻辑和AI', kw: ['局部', '整体', '波', '特性'], comment: '局部也许就描述了整体：你身处的那一段波，已携带整体的全部特性。' },
  { doc: '测不准的爱情，佛，量子力学，逻辑和AI', kw: ['信任', '爱情', '测不准', '笃信', '幸福'], comment: '如同信任与爱情，它测不准，测多了也就不在了——只有笃信与接受不确定，它才在，你才幸福。' },

  // 10. 读罗素：幸福与对自由的贪婪
  { doc: '读罗素，幸福与对自由的贪婪', kw: ['常识', '理性', '勇气', '判断', '偏见'], comment: '罗素幸福观核心：要有勇气面对常识、用常识做理性判断；常识显而易见，偏见却让我们视而不见。' },
  { doc: '读罗素，幸福与对自由的贪婪', kw: ['外部', '客观', '兴趣', '转移', '自我'], comment: '幸福来自把对“完美自己”的兴趣，转移到对外部客观事物的兴趣。' },
  { doc: '读罗素，幸福与对自由的贪婪', kw: ['嫉妒', '最遗憾', '快乐', '公平', '动力'], comment: '嫉妒是最遗憾的人性：它削减幸运者的快乐而非增加不幸者，是最糟的公平动力。' },
  { doc: '读罗素，幸福与对自由的贪婪', kw: ['自由', '贪婪', '中庸', '放弃', '追求'], comment: '对知识、对自由的不可遏止的追求，也需中庸与放弃，方能真正幸福。' },
];

function kwCount(text, kws) {
  let s = 0;
  for (const k of kws) if (text.includes(k)) s++;
  return s;
}

// Normalise a title for matching: keep only CJK + alphanumerics, drop every
// punctuation mark / quote / space — so "把“资本主义”倒过来" lines up with the
// curated insight key "把资本主义倒过来", and "为什么要再次创业?" with
// "为什么要再次创业".
function normTitle(t) {
  return t.replace(/[^一-龥a-zA-Z0-9]/g, '');
}

// pick the sentence inside `content` with the most keyword hits
function bestSentence(content, kws) {
  const parts = content.split(/(?<=[。！？!?\n])/).map((p) => p.trim()).filter((p) => p.length >= 8);
  if (parts.length === 0) return content.slice(0, Math.min(120, content.length));
  const scored = parts
    .map((p) => ({ p, s: kwCount(p, kws) }))
    .sort((a, b) => b.s - a.s);
  return scored[0].s > 0 ? scored[0].p : parts[0];
}

// ---------- import documents ----------
async function importDocs() {
  console.log('\n=== IMPORT 黄峥 DOCS ===');
  let ok = 0, skip = 0, fail = 0;
  for (const file of readdirSync(SOURCE)) {
    if (!file.toLowerCase().endsWith('.md') || file === 'README.md') continue;
    const text = readFileSync(join(SOURCE, file), 'utf8');
    const title = text.match(/^#\s*(.+)$/m)?.[1]?.trim() || basename(file, '.md');
    const fileUrl = `huangzheng://${file}`;

    const { data: ex } = await sb.from('documents').select('id').eq('file_url', fileUrl).limit(1);
    if (ex?.[0]) { skip++; continue; }

    const { data: docRow, error } = await sb
      .from('documents')
      .insert({
        user_id: OWNER_ID,
        title,
        description: '',
        author: AUTHOR,
        format: 'markdown',
        visibility: 'public',
        folder: '黄峥',
        tags: ['insight', '黄峥'],
        file_url: fileUrl,
        file_size: statSync(join(SOURCE, file)).size,
        language: 'zh',
        is_parsed: true,
        chapter_count: 1,
      })
      .select('id')
      .single();
    if (error) { console.error(`DOC FAIL ${title}: ${error.message}`); fail++; continue; }

    for (const ch of splitMarkdown(text)) {
      const { data: chRow, error: chErr } = await sb
        .from('chapters')
        .insert({ document_id: docRow.id, order_index: ch.order_index, title: ch.title, paragraph_count: ch.paragraphs.length })
        .select('id')
        .single();
      if (chErr) continue;
      const paraRows = ch.paragraphs.map((p) => ({
        chapter_id: chRow.id,
        document_id: docRow.id,
        order_index: p.order_index,
        content: p.content,
        content_hash: sha256(p.content),
        word_count: p.content.length,
      }));
      await sb.from('paragraphs').insert(paraRows);
    }
    ok++;
    console.log(`  + ${title}`);
  }
  console.log(`DOCS ok=${ok} skip=${skip} fail=${fail}`);
}

// ---------- generate insights ----------
async function generateAnnotations() {
  console.log('\n=== GENERATE 黄峥 洞察 ===');

  if (process.argv.includes('--reset')) {
    const { data: before } = await sb.from('annotations').select('id', { count: 'exact', head: true }).eq('user_id', OWNER_ID);
    const { error: delErr } = await sb.from('annotations').delete().eq('user_id', OWNER_ID).eq('visibility', 'public');
    if (delErr) console.error('RESET FAIL', delErr.message);
    else console.log(`  reset: removed prior OWNER annotations (was ${before?.count ?? '?'})`);
  }

  // map title -> paragraphs
  const { data: docs } = await sb.from('documents').select('id,title,file_url').eq('author', AUTHOR).eq('visibility', 'public');
  const titleToDoc = Object.fromEntries((docs || []).map((d) => [normTitle(d.title), d]));

  // sanity: show any insight whose doc key can't be matched
  const unmatched = INSIGHTS.filter((i) => !titleToDoc[normTitle(i.doc)]).map((i) => i.doc);
  if (unmatched.length) console.log('  UNMATCHED doc keys:', [...new Set(unmatched)]);

  let ok = 0, fail = 0, noAnchor = 0;
  for (const ins of INSIGHTS) {
    const doc = titleToDoc[normTitle(ins.doc)];
    if (!doc) { console.error(`NO DOC for insight: ${ins.doc}`); fail++; continue; }

    const { data: paras } = await sb.from('paragraphs').select('id,document_id,content').eq('document_id', doc.id);
    const usable = (paras || []).filter((p) => p.content.trim().length >= 8);
    const ranked = usable.map((p) => ({ p, s: kwCount(p.content, ins.kw) })).sort((a, b) => b.s - a.s);
    const pick = ranked.find((x) => x.s > 0) || ranked[0];
    if (!pick || pick.s === 0) { noAnchor++; console.warn(`  no anchor: ${ins.doc} / ${ins.comment.slice(0, 20)}`); }

    const p = pick?.p;
    const hl = p ? bestSentence(p.content, ins.kw) : '';
    const start = p ? p.content.indexOf(hl) : -1;
    const end = p ? start + hl.length : -1;

    const { data: ann, error } = await sb.from('annotations').insert({
      user_id: OWNER_ID,
      document_id: doc.id,
      paragraph_id: p ? p.id : null,
      start_offset: start,
      end_offset: end,
      highlighted_text: hl,
      comment: ins.comment,
      type: 'comment',
      visibility: 'public',
      color: '#FBBF24',
      locator_type: 'text_offset',
    }).select('id').single();
    if (error) { console.error(`ANN FAIL ${ins.doc}: ${error.message}`); fail++; continue; }
    // companion activity feed so the insight also shows in 动态
    await sb.from('activity_feeds').insert({
      user_id: OWNER_ID,
      type: 'create_annotation',
      data: { annotation_id: ann.id, document_id: doc.id, highlighted_text: hl.slice(0, 100) },
    });
    ok++;
  }
  console.log(`INSIGHTS ok=${ok} fail=${fail} noAnchor=${noAnchor}`);
}

async function main() {
  await importDocs();
  if (process.argv.includes('--annotate') || process.argv.includes('--reset')) {
    await generateAnnotations();
  }
  console.log('\nDONE');
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
