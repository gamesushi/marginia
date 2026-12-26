/**
 * distill-person-skills.mjs — 从站内人物原创语料蒸馏「人物 Skill」
 *
 * 流程：
 *   1. 读取 scripts/skill-pipeline/roster.json
 *   2. 按作者抓取公开已发布文档的原创段落，清洗双语标记/资料页/导航噪音
 *      （访谈语料可按 roster.json 的 speaker_filter 过滤到本人发言）
 *   3. 以「第一人称判断 + 原则/取舍信号 + 跨作者区分度」筛出洞察候选
 *   4. 用签名词共现做聚类，得到 8–12 条带原文出处的原则/思维模型
 *   5. 产出 skills/distilled/<slug>/{SKILL.md, insights.json, persona.json}
 *
 * 纯本地确定性执行，不依赖外部 LLM；每条原则都锚定真实段落，可逐条核查。
 *
 * 用法：
 *   node scripts/distill-person-skills.mjs                 # 蒸馏 roster 全部人物
 *   node scripts/distill-person-skills.mjs --only duan-yongping
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ROSTER = JSON.parse(readFileSync(join(HERE, 'skill-pipeline', 'roster.json'), 'utf8'));
const OUT_ROOT = join(ROOT, 'skills', 'distilled');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const MAX_PARAS = 8000;
const MAX_CLUSTERS = 10;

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
});

// ---- text normalization ------------------------------------------------
const ZH_STOP = new Set('的 了 是 在 我 你 他 她 它 们 这 那 个 一 些 就 也 都 还 又 和 与 或 但 而 因 为 所 以 如 果 虽 然 可 以 应 该 会 要 能 有 没 不 别 很 太 更 最 什 么 怎 么 为 什 么 自 己 我 们 他 们 你 们 这 个 那 个 时 候 之 后 之 前 里 上 下 中 对 从 把 被 给 让 跟 向 到 于 着 过 起 来 出 去 回 再 只 已 经 还 是 其 实 就 是 不 是 一 个 这 样 那 样 因 此 然 后 而 且 并 且 不 过 只 是 一 直 往 往 常 常 总 是 很 多 非 常 可 能 觉 得 认 为 知 道 说 看 做 想 需 要 应 当 一 定 绝 对 其 中 之 一 这 些 那 些 段永平 巴菲特 查理 芒格 黄峥 张一鸣 马斯克 来源 逻辑篇 商业逻辑篇 投资逻辑篇 问答录 正解 推荐 投资 公司 时间 问题 答案 内容 部分 事情 东西 方面 地方 意思 例子 数据 文章 书里 书中 大家 别人 我们 一个 两个 三个 第一 第二 第三 其实 根本 完全 一直 从来 现在 以后 当时 今天 明天 去年 今年'.split(/\s+/));
const EN_STOP = new Set('the a an and or but if then than that this these those of to in on at for with as by from is are was were be been being it its into about over under after before between through during not no nor so such what which who whom whose how when where why all any both each few more most other some only own same very just can will would should could may might must have has had do does did i you he she we they me him her us them my your his its our their about also because while even still much many one two three first second dont doesnt isnt wasnt cant wont didnt duan yongping buffett munger huang zheng zhang yiming musk elad gil source chapter logic investment company companies business answer question note notes example related concepts people topics companies downstream upstream quote collection um uh umn uhh yeah yep gonna wanna kinda sorta cuz cos going gonna it\'s you\'re we\'re we\'ll that\'s i\'m there\'s what\'s dont can\'t won\'t know like'.split(/\s+/));
const ZH_BOUNDARY = new Set('的 了 是 在 和 与 或 但 而 把 被 给 让 从 到 对 为 之 其 这 那 我 你 他 她 它 们 就 都 也 还 又 很 太 更 最 什 么 怎 该 会 要 可 应 如 果 因 所 以 虽 然 着 过 起 来 出 去 再 只 已 经 这 个 那 个 一 个 这 样 那 样 因 此 然 后 而 且 并 且 不 过 只 是 一 直 往 往 常 常 总 是 非 常 可 能'.split(/\s+/));
// 版式/元数据噪音，不参与概念统计
const BOILERPLATE = /段永平|沃伦·巴菲特|查理·芒格|埃隆·马斯克|张一鸣|黄峥|Dan Koe|Elad Gil|Duan Yongping|Warren Buffett|Charlie Munger|Elon Musk|来源[:：]|投资问答录|商业逻辑篇|投资逻辑篇|人生与投资哲学篇|逻辑篇|斯坦福49问|chapter|source|正解|❌|✅|原文信息|查看档案页面|本站站内镜像|相关概念|相关人物|相关公司|相关主题|上游概念|下游概念|Related Concepts|Related People|Related Companies|Related Topics|Upstream Concepts|Downstream Concepts|Quote Collection/gi;
// 跨人物通用概念词表：命中则提升签名词权重，避免标题落到碎片 n-gram
const CONCEPT_LEXICON = [
  '能力圈','安全边际','护城河','企业文化','生意模式','本分','平常心','长期主义','复利','延迟满足',
  '第一性原理','注意力','现金流','定价权','差异化','内在价值','沉没成本','机会成本','市场先生',
  '所有者收益','激励机制','逆向思考','多元思维模型','误判心理','资本配置','管理层','估值','回购',
  '长期持有','价值投资','概率','赔率','分散','集中','耐心','克制','理性','常识','诚实','义务',
  '组织','信息流','效率','创新','迭代','风险','不确定性','认知','觉知','身份','自我提升','自律',
  '内心','自由','目标','意义','动机','习惯','环境','反馈','行动','创造','杠杆','规模','网络效应',
  'incentive','compound','moat','margin of safety','circle of competence','first principles',
  'long-term','attention','identity','discipline','cash flow','opportunity cost','intrinsic value',
  'risk','feedback','leverage','iterate','capital allocation','owner earnings','culture',
];

// ---- interview speaker attribution -------------------------------------
// 访谈转录常见格式：:::lang eng Elon Musk: ... ::: / :::lang chs EM: ... :::
// 同一段还可能混入采访者发言（CA: / Joe Rogan: / >>），必须按说话人切分后才可蒸馏。
const SPEAKER_LEAD = /^([A-Za-z\u4e00-\u9fff·\-\s().]{1,45}?)[:：]\s/;
const INLINE_SPEAKER = /(?:^|[\s.!?])([A-Z][A-Za-z.'\- ]{1,30}|[A-Z]{2,6}|[\u4e00-\u9fff·]{2,12})[:：]\s/g;
const STAGE_MARK = /\[(?:laughter|applause|music|laughs|cheering)\]/gi;
const FILLER_WORDS = /\b(?:um+|uh+|er+|ah+|you know|i mean|kind of|sort of|, like,)\b/gi;

function stripSpokenFillers(text) {
  return text
    .replace(/\(\d{1,2}:\d{2}(?::\d{2})?\)/g, ' ')
    .replace(STAGE_MARK, ' ')
    .replace(FILLER_WORDS, ' ')
    .replace(/\b(\w+)(\s+\1){1,}\b/gi, '$1')
    .replace(/\s+/g, ' ').trim();
}

function extractOwnSpeech(body, rule) {
  if (!rule) return body;
  const allow = new Set((rule.allow || []).map((s) => s.toLowerCase().replace(/\s+/g, ' ')));
  const lead = body.match(SPEAKER_LEAD);
  if (!lead) return rule.drop_leading_unattributed ? null : body;
  if (!allow.has(lead[1].toLowerCase().replace(/\s+/g, ' '))) return null;
  let own = body.slice(lead[0].length).trim();
  // 采访者插话标记（>>）之后的内容一律不计入本人观点
  if (own.includes('>>')) own = own.slice(0, own.indexOf('>>')).trim();
  // 段内若切换到其他说话人，只保留切换点之前的本人发言
  const switches = [...own.matchAll(INLINE_SPEAKER)]
    .filter((m) => !allow.has(m[1].toLowerCase().replace(/\s+/g, ' ')))
    .sort((a, b) => a.index - b.index);
  if (switches.length) own = own.slice(0, switches[0].index).trim();
  return own || null;
}

function normalize(raw, person) {
  const rule = person?.speaker_filter;
  let c = (raw || '').trim();
  if (!c) return null;
  // strip :::lang ... ::: wrappers, keep content
  c = c.replace(/^:::lang\s+\w+\s*/i, '').replace(/\s*:::\s*$/, '');
  c = c.replace(/^:::.*$/, '').trim();
  if (!c) return null;
  // 仅采用经说话人白名单确认的本人发言
  c = extractOwnSpeech(c, rule);
  if (!c) return null;
  // drop structural / non-prose lines
  if (/^(#{1,6}\s|[-*]{3,}|---|\||!\[|>?\s*\[\[|原文信息|资料页|查看原文|来源站点|抓取时间|相关概念|相关人物|相关公司|相关主题|上游概念|下游概念|Related\s+\w+|Downstream|Upstream|Quote Collection|\d{4}-\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2})/.test(c)) return null;
  if (/相关概念\s|Related Concepts\s|下游概念（|上游概念（|Quote Collection/.test(c)) return null;
  if (/https?:\/\/|\[查看原文\]|@\w+\s*\)|^\s*[-*]\s+\d/.test(c)) return null;
  if (c.includes('资料页') || c.includes(':::') || c.includes('[[[')) return null;
  // interview transcript: drop interviewer lines unless a speaker whitelist is configured
  if (!rule && /^(?!Elon Musk[:：])/.test(c) && /[:：]\s/.test(c.slice(0, 60))) return null;
  if (/^(Q|A|问|记者|主持人|Interviewer|Ben|本·吉尔伯特|David|Liel Leibovitz)[:：]/.test(c)) return null;
  // clean markdown emphasis / leading quote markers / list bullets
  c = c.replace(/^\s*>\s*/, '').replace(/^\s*[-*•]\s+/, '').replace(/\*\*/g, '').replace(/`/g, '').trim();
  c = c.replace(/^(A|Q|答|问|Duan Yongping|Elon Musk)[:：]\s*/i, '');
  c = c.replace(/\[\[([^\]]+)\]\]/g, '$1');            // wikilink → concept text
  c = c.replace(/（(?:来源[:：][^）]*|\d{4}-\d{2}-\d{2}[^）]*)）/g, '');
  c = c.replace(/\((?:Source:|source:)[^)]*\)/g, '');
  c = c.replace(/\s+/g, ' ').trim();
  if (/^(相关概念|相关人物|相关公司|相关主题|上游概念|下游概念|Related\s|Downstream|Upstream|Quote Collection|\d{4}-\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2})/.test(c)) return null;
  if (/相关概念\s|Related Concepts\s|下游概念（|上游概念（|Quote Collection/.test(c)) return null;
  const zhLen = (c.match(/[\u4e00-\u9fff]/g) || []).length;
  const isZh = zhLen >= c.length * 0.25;
  const min = isZh ? 40 : 70;
  const max = isZh ? 420 : 700;
  if (c.length < min || c.length > max) return null;
  // skip code-ish / table-ish / pure enumeration
  if ((c.match(/[|{}\[\]<>]/g) || []).length > 4) return null;
  if (c.split(/[，,]/).length > 12) return null;
  return {
    content: c,
    analysis: (rule?.strip_filler ? stripSpokenFillers(c) : c).replace(BOILERPLATE, ' '),
    isZh,
  };
}

const PERSON_BY_SLUG = new Map(ROSTER.persons.map((p) => [p.slug, p]));
function personStop(slug) {
  const p = PERSON_BY_SLUG.get(slug);
  if (!p) return new Set();
  return new Set([...(p.extra_stop_en || []), ...(p.extra_stop_zh || [])]);
}
function personLex(slug) {
  const p = PERSON_BY_SLUG.get(slug);
  return new Set([...CONCEPT_LEXICON, ...(p?.concept_lexicon || [])]
    .flatMap((t) => t.includes(' ') ? [t, ...t.split(' ')] : [t]));
}

function termsOf(text, isZh, extraStop) {
  const out = [];
  if (isZh) {
    const segs = text.match(/[\u4e00-\u9fff]+/g) || [];
    const grams = [];
    for (const seg of segs) {
      for (let n = 2; n <= 8; n++) {
        for (let i = 0; i + n <= seg.length; i++) {
          const g = seg.slice(i, i + n);
          if (!ZH_STOP.has(g) && !ZH_BOUNDARY.has(g[0]) && !ZH_BOUNDARY.has(g[g.length - 1]) && !extraStop?.has(g)) grams.push(g);
        }
      }
    }
    // maximal n-gram: drop shorter n-grams contained in a longer one from same text
    const byLen = [8, 7, 6, 5, 4, 3, 2].map((n) => grams.filter((g) => g.length === n));
    const kept = [];
    for (const bucket of byLen) {
      for (const g of bucket) {
        if (!kept.some((l) => l.includes(g))) kept.push(g);
      }
    }
    out.push(...kept);
  } else {
    for (const w of (text.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [])) {
      if (!EN_STOP.has(w) && !extraStop?.has(w) && !/n't$/.test(w)) out.push(w);
    }
  }
  return out;
}

const ZH_SIGNALS = [
  /我认为|我相信|我觉得|我从来|我从不|我一直|我始终|我宁愿|我更愿意|我试着|我习惯|我自己/,
  /不要|别去|永远不|绝对不|从来不|最忌讳|最重要的是|核心是|关键在于|本质是|原则是|教训是|第一原则/,
  /不是.{1,24}而是|与其.{1,24}不如|宁可.{1,24}也不|只要.{1,24}就|只有.{1,24}才/,
  /能力圈|安全边际|护城河|本分|平常心|长期主义|复利|延迟满足|第一性原理|注意力|现金流|企业文化|生意模式|定价权|差异化|理性|克制|耐心|反脆弱|身份|自我提升/,
];
const EN_SIGNALS = [
  /\bI (believe|think|never|always|try|want|would|don't|do not|mean)\b/i,
  /\b(never|always|the most important|the key|my rule|instead of|rather than|don't|do not)\b/i,
  /\b(compound|margin of safety|circle of competence|moat|incentive|first principles|attention|identity|leverage|long-term|discipline)\b/i,
];

function insightScore(c, isZh, sigWeight, rule, extraStop, lex) {
  let s = 0;
  const signals = isZh ? ZH_SIGNALS : EN_SIGNALS;
  const text = rule?.strip_filler ? stripSpokenFillers(c.content) : c.content;
  for (const re of signals) if (re.test(text)) s += 1.1;
  // first-person conviction
  if (isZh ? /我|咱们/.test(text) : /\bI\b|\bmy\b/i.test(text)) s += 2.2;
  // judgment polarity (principle, not narration)
  if (isZh ? /[。！？]$/.test(text) : /[.!?]$/.test(text)) s += 0.4;
  // signature distinctiveness: average log-IDF of top terms
  const ts = [...new Set(termsOf(c.analysis, isZh, extraStop))];
  const scored = ts.map((t) => sigWeight.get(t) || 0).sort((a, b) => b - a);
  const top = scored.slice(0, 8);
  const distinct = top.length ? top.reduce((a, b) => a + b, 0) / Math.sqrt(top.length) : 0;
  // conceptual substance: prefer domain principles over conversational fillers
  const low = isZh ? text : text.toLowerCase();
  const phraseHits = [...lex].filter((t) => t.includes(' ') && low.includes(t)).length;
  const wordHits = [...new Set(termsOf(text, isZh, extraStop))].filter((t) => lex.has(t)).length;
  s += Math.min(phraseHits * 1.2 + wordHits * 0.4, 3);
  // penalize interviews / quotes / date-heavy chronology
  if (/他说|我问|记者|采访者|引用|据报道|>>/.test(text)) s -= 1.2;
  if ((text.match(/\d{4}年|\b19\d\d\b|\b20\d\d\b/g) || []).length >= 3) s -= 0.6;
  // penalize conversational filler density and interviewer-style questions
  if (rule?.strip_filler) {
    const words = (text.match(/[a-z]+/gi) || []).length;
    const fillers = (text.match(FILLER_WORDS) || []).length + (text.match(/\b(?:yeah|well|okay|right)\b/gi) || []).length;
    if (words && fillers / words > 0.04) s -= 1.8;
    if (/[?？]/.test(text)) s -= 1.2;
  }
  return s * 0.55 + distinct * 1.6;
}

function trimToSentence(text, isZh, maxLen = 200) {
  if (text.length <= maxLen) return text;
  const cuts = isZh ? ['。', '！', '？', '；'] : ['. ', '! ', '? '];
  let best = -1;
  for (let i = maxLen; i >= Math.floor(maxLen * 0.45); i--) {
    if (cuts.some((ch) => text.slice(i - ch.length, i) === ch)) { best = i; break; }
  }
  return best > 0 ? text.slice(0, best).trim() : text.slice(0, maxLen).trim() + '…';
}

// ---- fetch corpus -------------------------------------------------------
async function fetchAllDocs(authors) {
  const { data, error } = await sb.from('documents')
    .select('id,title,author,file_url')
    .eq('visibility', 'public').eq('status', 'published')
    .in('author', authors)
    .not('title', 'like', '资料页%')
    .not('title', 'ilike', '%index%');
  if (error) throw new Error(`documents: ${error.message}`);
  return data || [];
}

async function fetchParagraphs(docIds, maxParas) {
  const out = [];
  for (let i = 0; i < docIds.length && out.length < maxParas; i += 20) {
    const chunk = docIds.slice(i, i + 20);
    for (let off = 0; off < 100000 && out.length < maxParas; off += 1000) {
      const { data, error } = await sb.from('paragraphs')
        .select('id,document_id,order_index,content')
        .in('document_id', chunk)
        .order('id', { ascending: true })
        .range(off, off + 999);
      if (error) throw new Error(`paragraphs: ${error.message}`);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
  }
  return out;
}

async function main() {
  mkdirSync(OUT_ROOT, { recursive: true });
  const persons = ROSTER.persons.filter((p) => !ONLY || p.slug === ONLY);
  if (!persons.length) throw new Error(`no persons match ${ONLY}`);

  // Pass 1: collect normalized candidates for all persons (needed for global IDF)
  const corpora = {};
  for (const p of persons) {
    const docs = await fetchAllDocs(p.author_keys);
    const docById = new Map(docs.map((d) => [d.id, d]));
    const paras = await fetchParagraphs(docs.map((d) => d.id), MAX_PARAS);
    const seen = new Set();
    const candidates = [];
    let zhCount = 0, firstPerson = 0, questions = 0, totalClean = 0, totalLen = 0;
    for (const para of paras) {
      const norm = normalize(para.content, p);
      if (!norm) continue;
      const key = norm.content.slice(0, 80);
      if (seen.has(key)) continue;
      seen.add(key);
      totalClean++; totalLen += norm.content.length;
      if (norm.isZh) zhCount++;
      if (norm.isZh ? /我|咱们/.test(norm.content) : /\bI\b|\bmy\b/i.test(norm.content)) firstPerson++;
      if (/[？?]/.test(norm.content)) questions++;
      candidates.push({ ...norm, para, doc: docById.get(para.document_id) });
    }
    corpora[p.slug] = {
      person: p, docs, parasTotal: paras.length, candidates,
      dna: {
        clean_paragraphs: totalClean,
        zh_ratio: totalClean ? +(zhCount / totalClean).toFixed(2) : 0,
        first_person_ratio: totalClean ? +(firstPerson / totalClean).toFixed(2) : 0,
        question_ratio: totalClean ? +(questions / totalClean).toFixed(2) : 0,
        avg_length: totalClean ? Math.round(totalLen / totalClean) : 0,
      },
    };
    console.log(`${p.slug}: docs=${docs.length} paras=${paras.length} clean=${totalClean} zh=${corpora[p.slug].dna.zh_ratio} 1st=${corpora[p.slug].dna.first_person_ratio}`);
  }

  // Global author-level document frequency for signature weighting
  const df = new Map();
  const termSets = {};
  for (const [slug, c] of Object.entries(corpora)) {
    const s = new Set();
    for (const cand of c.candidates) for (const t of termsOf(cand.analysis, cand.isZh, personStop(slug))) s.add(t);
    termSets[slug] = s;
    for (const t of s) df.set(t, (df.get(t) || 0) + 1);
  }
  const N = Object.keys(corpora).length;
  const sigWeights = {};
  for (const [slug, c] of Object.entries(corpora)) {
    const tf = new Map();
    const extraStop = personStop(slug);
    for (const cand of c.candidates) {
      for (const t of [...new Set(termsOf(cand.analysis, cand.isZh, extraStop))]) tf.set(t, (tf.get(t) || 0) + 1);
    }
    const w = new Map();
    const lex = personLex(slug);
    for (const [t, n] of tf) {
      if (n < 3) continue;
      const idf = Math.log((N + 1) / ((df.get(t) || 1) + 0.5));
      if (idf <= 0.05) continue;
      const boost = lex.has(t) ? 2.2 : 1;
      w.set(t, Math.log1p(n) * idf * boost);
    }
    // drop fragment terms subsumed by a longer, stronger signature term
    const keys = [...w.keys()].sort((a, b) => b.length - a.length);
    for (const t of keys) {
      if (w.has(t) && keys.some((u) => u !== t && u.length > t.length && u.includes(t) && (w.get(u) || 0) > (w.get(t) || 0) * 0.45)) {
        w.delete(t);
      }
    }
    sigWeights[slug] = w;
  }

  // Pass 2: rank candidates and cluster into principles
  for (const [slug, c] of Object.entries(corpora)) {
    const w = sigWeights[slug];
    const extraStop = personStop(slug);
    const lex = personLex(slug);
    const ranked = c.candidates
      .map((cand) => ({ cand, score: insightScore(cand, cand.isZh, w, c.person.speaker_filter, extraStop, lex) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 220);
    const topTerms = [...w.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([t]) => t);

    const itemTerms = ranked.map(({ cand }) => {
      const ts = [...new Set(termsOf(cand.analysis, cand.isZh, extraStop))];
      return ts.filter((t) => w.has(t)).sort((a, b) => w.get(b) - w.get(a)).slice(0, 14);
    });
    const used = new Set();
    const clusters = [];
    for (let i = 0; i < ranked.length && clusters.length < MAX_CLUSTERS; i++) {
      if (used.has(i)) continue;
      const seedTerms = new Set(itemTerms[i]);
      const members = [i];
      used.add(i);
      for (let j = i + 1; j < ranked.length; j++) {
        if (used.has(j)) continue;
        const overlap = itemTerms[j].filter((t) => seedTerms.has(t)).length;
        if (overlap >= 2 || (overlap >= 1 && Math.min(itemTerms[i].length, itemTerms[j].length) <= 3)) {
          members.push(j); used.add(j);
          if (members.length >= 14) break;
        }
      }
      const freq = new Map();
      for (const m of members) for (const t of itemTerms[m]) freq.set(t, (freq.get(t) || 0) + 1);
      const rankedTerms = [...freq.entries()]
        .sort((a, b) => (lex.has(b[0]) ? 1 : 0) - (lex.has(a[0]) ? 1 : 0)
          || b[1] - a[1] || (w.get(b[0]) || 0) - (w.get(a[0]) || 0));
      const conceptTerms = rankedTerms.filter(([t]) => lex.has(t)).slice(0, 3).map(([t]) => t);
      // 访谈语料：跳过没有概念锚点的聚类，避免产出「now × china × exactly」类噪音标题
      if (c.person.speaker_filter && !conceptTerms.length) continue;
      const keyTerms = c.person.speaker_filter ? conceptTerms : rankedTerms.slice(0, 3).map(([t]) => t);
      if (!keyTerms.length) {
        const seedCand = ranked[i].cand;
        const fallback = [...new Set(termsOf(seedCand.analysis, seedCand.isZh, extraStop))]
          .filter((t) => w.has(t)).sort((a, b) => w.get(b) - w.get(a)).slice(0, 3);
        keyTerms.push(...fallback);
      }
      if (!keyTerms.length || keyTerms[0] === '原则' || keyTerms[0] === 'principle') continue;
      clusters.push({ members, keyTerms, seed: ranked[i] });
    }

    const principles = clusters.map((cl, idx) => {
      const lead = cl.seed.cand;
      const quote = trimToSentence(lead.content, lead.isZh, lead.isZh ? 180 : 300);
      const supp = cl.members.slice(1, 3).map((m) => {
        const cand = ranked[m].cand;
        return {
          quote: trimToSentence(cand.content, cand.isZh, cand.isZh ? 130 : 220),
          document_title: cand.doc.title,
          paragraph_id: cand.para.id,
          order_index: cand.para.order_index,
        };
      });
      const neg = lead.content.match(/不是(.{2,30}?)[，,。；]而是|不要(.{2,30}?)[，,。；]|never (.{3,60}?)[.,;]/i);
      return {
        id: `p${idx + 1}`,
        title: cl.keyTerms.slice(0, 3).join(' × '),
        terms: cl.keyTerms,
        quote,
        evidence: {
          document_id: lead.doc.id,
          document_title: lead.doc.title,
          paragraph_id: lead.para.id,
          order_index: lead.para.order_index,
          file_url: lead.doc.file_url,
        },
        corroborations: supp,
        rejects: neg ? (neg[1] || neg[2] || neg[3] || '').trim() : '',
        weight: +cl.seed.score.toFixed(2),
        cluster_size: cl.members.length,
      };
    });

    const p = c.person;
    const dir = join(OUT_ROOT, slug);
    mkdirSync(dir, { recursive: true });
    const insights = {
      slug, display_name: p.display_name, domain: p.domain,
      distilled_at: new Date().toISOString(),
      corpus: { documents: c.docs.length, paragraphs: c.parasTotal, clean_paragraphs: c.candidates.length, ranked: ranked.length },
      speaker_filter: p.speaker_filter || null,
      dna: c.dna,
      signature_terms: topTerms.slice(0, 25),
      principles,
    };
    writeFileSync(join(dir, 'insights.json'), JSON.stringify(insights, null, 2));

    const persona = {
      username: p.username, display_name: p.display_name,
      color: p.color, emoji: p.emoji, role: p.role,
      expertise: `基于站内 ${c.docs.length} 篇本人公开文本蒸馏的「${p.display_name}」视角，提炼 ${principles.length} 条可核查原则（${ROSTER.domains[p.domain]}）。`,
      bio: `Skill 模拟批注 · 由本人 ${c.docs.length} 篇公开文本蒸馏生成，非本人发言。`,
      skill: p.skill, skill_source: p.skill_source,
      time_boundary: p.time_boundary,
      peers: p.peers, domain: p.domain,
      is_simulated_persona: true,
      disclaimer: ROSTER.disclaimer,
    };
    writeFileSync(join(dir, 'persona.json'), JSON.stringify(persona, null, 2));

    const md = [
      '---',
      `name: ${p.display_name}`,
      `slug: ${slug}`,
      `domain: ${ROSTER.domains[p.domain]}`,
      `source: distilled:marginia-corpus`,
      `principles: ${principles.length}`,
      '---',
      '',
      `# ${p.display_name} · 蒸馏 Skill`,
      '',
      `> ${p.role}。由站内 ${c.docs.length} 篇公开文本、${c.candidates.length} 段可核查原创段落蒸馏；非本人授权发言。`,
      '',
      '## 身份与证据边界',
      '',
      `- 时间边界：${p.time_boundary}`,
      ...(p.speaker_filter ? [`- 语料归属：仅采用说话人白名单（${p.speaker_filter.allow.join(' / ')}）内的本人发言；采访者提问、多说话人粘连与无归属转录已剔除。`] : []),
      '- 所有原则均为**本人语料原句摘录 + 出处锚定**，不编造数字、事件或引语。',
      `- 表达 DNA：中文占比 ${c.dna.zh_ratio}，第一人称占比 ${c.dna.first_person_ratio}，平均段长 ${c.dna.avg_length} 字。`,
      `- 签名概念：${insights.signature_terms.slice(0, 16).join(' / ')}`,
      '',
      '## 蒸馏出的原则（按区分度排序）',
      '',
      ...principles.flatMap((pr) => [
        `### ${pr.id}. ${pr.title}（权重 ${pr.weight} · 命中 ${pr.cluster_size} 段）`,
        '',
        `> 「${pr.quote}」`,
        `> —— 《${pr.evidence.document_title}》第 ${pr.evidence.order_index} 段`,
        '',
        ...(pr.corroborations.length ? [
          '交叉印证：',
          ...pr.corroborations.map((s) => `- 「${s.quote}」——《${s.document_title}》第 ${s.order_index} 段`),
          '',
        ] : []),
      ]),
      '## 批注使用规则',
      '',
      '- `self`：用本人另一条原则回看自己过去的判断，允许认错与修正，不把后来的认知穿越回当年。',
      '- `peer`：用本人原则评同领域他人文本，先给判断，再给出可核查的自身出处，写明同意/反对与改判条件。',
      `- 统一追加免责后缀：${ROSTER.disclaimer}`,
      '',
    ].join('\n');
    writeFileSync(join(dir, 'SKILL.md'), md);
    console.log(`  → ${slug}: ${principles.length} principles, ${topTerms.slice(0, 8).join('/')}`);
  }

  // index — always reflect ALL distilled skills, even when --only is used
  const allSlugs = [...new Set([
    ...ROSTER.persons.map((p) => p.slug),
    ...readdirSync(OUT_ROOT, { withFileTypes: true })
      .filter((e) => e.isDirectory() && existsSync(join(OUT_ROOT, e.name, 'insights.json')))
      .map((e) => e.name),
  ])].filter((slug) => existsSync(join(OUT_ROOT, slug, 'insights.json')));
  const index = [
    '# 蒸馏人物 Skill 索引',
    '',
    '由 `scripts/distill-person-skills.mjs` 从站内作者原创语料自动生成；每条原则附原文出处。',
    '',
    '| 人物 | 领域 | 文档数 | 原则数 | 签名概念 |',
    '|---|---|---:|---:|---|',
    ...allSlugs.map((slug) => {
      const ins = JSON.parse(readFileSync(join(OUT_ROOT, slug, 'insights.json'), 'utf8'));
      return `| ${ins.display_name} | ${ROSTER.domains[ins.domain] || ins.domain} | ${ins.corpus.documents} | ${ins.principles.length} | ${ins.signature_terms.slice(0, 5).join(' / ')} |`;
    }),
    '',
  ].join('\n');
  writeFileSync(join(OUT_ROOT, 'INDEX.md'), index);
  console.log('\n=== DISTILL DONE ===');
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
