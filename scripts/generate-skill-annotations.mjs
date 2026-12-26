/**
 * generate-skill-annotations.mjs (v2) — 用蒸馏人物 Skill 生成高信号自评/互评批注
 *
 * 质量优先：只选「完整判断句 + 真实概念锚点 + 本人原句出处」，拒绝列表/引文块/泛泛而谈。
 * 每条批注 = 直接判断 + 本人蒸馏原则原句（《真实文档》）+ 落到目标判断的可检验约束。
 * 输出 scripts/skill-pipeline/drafts/generated-<slug>.json（候选证据，不直接入库；
 * 需经 curated-comments.json + build-curated-annotations.mjs 精撰校验后发布）。
 *
 * 用法：
 *   node scripts/generate-skill-annotations.mjs
 *   node scripts/generate-skill-annotations.mjs --only duan-yongping
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DISTILLED = join(ROOT, 'skills', 'distilled');
const OUT_DIR = join(HERE, 'skill-pipeline', 'drafts');
const ROSTER = JSON.parse(readFileSync(join(HERE, 'skill-pipeline', 'roster.json'), 'utf8'));
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const SELF_QUOTA = 5;
const PEER_QUOTA = 5;
const MAX_PER_DOC = 2;

const CONCEPT_LEXICON = [
  '能力圈','安全边际','护城河','企业文化','生意模式','本分','平常心','长期主义','复利','延迟满足',
  '第一性原理','注意力','现金流','定价权','差异化','内在价值','沉没成本','机会成本','市场先生',
  '所有者收益','激励机制','逆向思考','多元思维模型','误判心理','资本配置','管理层','估值','回购',
  '长期持有','价值投资','概率','赔率','分散','集中','耐心','克制','理性','常识','诚实','义务',
  '组织','信息流','效率','创新','迭代','风险','不确定性','认知','觉知','身份','自我提升','自律',
  '内心','自由','目标','意义','动机','习惯','环境','反馈','行动','创造','杠杆','规模','网络效应',
  '专注','深度工作','创作者','受众','营销','销售','技能','经验','产品','服务','幸福','中庸',
  'incentive','compound','moat','margin of safety','circle of competence','first principles',
  'long-term','attention','identity','discipline','cash flow','opportunity cost','intrinsic value',
  'risk','feedback','leverage','iterate','capital allocation','owner earnings','culture','differentiation',
];
const CONCEPT_ALIASES = {
  '护城河': ['护城河', 'moat'], '企业文化': ['企业文化', 'culture', 'corporate culture'],
  '生意模式': ['生意模式', 'business model'], '差异化': ['差异化', 'differentiation'],
  '复利': ['复利', 'compound', 'compounding'], '现金流': ['现金流', 'cash flow', 'net cash'],
  '安全边际': ['安全边际', 'margin of safety'], '价值投资': ['价值投资', 'value investing'],
  '能力圈': ['能力圈', 'circle of competence'], '长期持有': ['长期持有', 'long-term holding', 'holding'],
  '估值': ['估值', 'valuation'], '杠杆': ['杠杆', 'leverage'],
  '毛估估': ['毛估估', 'rough estimation', 'estimation'], '组织': ['组织', 'organization', 'team'],
  '注意力': ['注意力', 'attention'], '身份': ['身份', 'identity'],
  '行动': ['行动', 'action'], '习惯': ['习惯', 'habit'],
  '心智': ['心智', 'mind', 'mindset'], '身体': ['身体', 'body'],
  '意义': ['意义', 'meaning'], '环境': ['环境', 'environment'],
  '学习': ['学习', 'learning'], '创造力': ['创造力', 'creativity'],
  '自由': ['自由', 'freedom'], '目标': ['目标', 'goal'],
  '创作者': ['创作者', 'creator'], '受众': ['受众', 'audience'],
  '营销': ['营销', 'marketing'], '销售': ['销售', 'sales'],
  '技能': ['技能', 'skill'], '经验': ['经验', 'experience'],
  '产品': ['产品', 'product'], '服务': ['服务', 'service'],
  '幸福': ['幸福', 'happiness'], '中庸': ['中庸', 'moderation'],
  '延迟满足': ['延迟满足', 'delayed gratification'], '专注': ['专注', 'focus'],
  '风险': ['风险', 'risk'], '反馈': ['反馈', 'feedback'],
  '效率': ['效率', 'efficiency'], '迭代': ['迭代', 'iterate', 'iteration'],
  '本分': ['本分', 'duty', 'integrity'], '平常心': ['平常心', 'equanimity'],
  '创新': ['创新', 'innovation'], '第一性原理': ['第一性原理', 'first principles'],
  '迭代速度': ['迭代', 'iterate'], '人工智能': ['AI', '人工智能', 'agent'],
};
function conceptGroup(term) {
  const t = term.toLowerCase();
  for (const [canon, aliases] of Object.entries(CONCEPT_ALIASES)) {
    if (aliases.some((a) => t.includes(a.toLowerCase()) || a.toLowerCase().includes(t)) && t.length >= 2) return { canon, aliases };
  }
  for (const c of CONCEPT_LEXICON) {
    if (c.length >= 2 && (t.includes(c.toLowerCase()) || c.toLowerCase().includes(t))) {
      return { canon: c, aliases: CONCEPT_ALIASES[c] || [c] };
    }
  }
  return { canon: term, aliases: [term] };
}
const JUNK_ZH = new Set('同时 等等 比方说 一方面 另一方面 其实 还有 这些 那些 不是 因为 所以 如果 但是 然后 之后 之前 一个 一些 很多 非常 可能 应该 已经 正在 通过 关于 以及 甚至 只是 不过 然而 因此 从而 于是 并且 或者 虽然 即使 除非 无论 不管 当然 显然 确实 完全 基本 大概 据说 所谓 比如 例如 自己 什么 怎么 这样 那样 这里 那里 我们 他们 你们 它们 这个 那个 时候 地方 事情 东西 问题 答案 部分 内容 方面 数据 文章 书中 书里 时间 现在 过去 未来 今天 一年 几年 很多 比较 更加 最能 一定 绝对 主要 直接 简单 具体 正常 一般 特殊 关键 核心 道理 逻辑 概念 定义 标准 方法 方式 结果 原因 过程 影响 作用 价值 意义 关系 情况 状态 水平 能力 条件 前提 基础 原则 结论 观点 看法 说法 想法 做法 例子 故事 案例'.split(/\s+/));
const ZH_BOUNDARY = new Set('的 了 是 在 和 与 或 但 而 把 被 给 让 从 到 对 为 之 其 这 那 我 你 他 她 它 们 就 都 也 还 又 很 太 更 最 什 么 怎 该 会 要 可 应 如 果 因 所 以 虽 然 着 过 起 来 出 去 再 只 已 经 这 个 那 个 一 个 这 样 那 样 因 此 然 后 而 且 并 且 不 过 只 是 一 直 往 往 常 常 总 是 非 常 可 能'.split(/\s+/));
const EN_STOP = new Set('the a an and or but if then than that this these those of to in on at for with as by from is are was were be been being it its into about over under after before between through during not no nor so such what which who whom whose how when where why all any both each few more most other some only own same very just can will would should could may might must have has had do does did i you he she we they me him her us them my your his its our their also because while even still much many one two three first second dont doesnt isnt wasnt cant wont duan yongping buffett munger huang zheng zhang yiming musk elad gil source chapter logic investment company companies business answer question note notes example says said according'.split(/\s+/));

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
  global: { fetch: (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(25000) }) },
});
async function retry(fn, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { if (i === tries - 1) throw e; }
  }
}

function isZhText(c) { return ((c.match(/[\u4e00-\u9fff]/g) || []).length >= c.length * 0.25); }
function termsOf(text, isZh) {
  const out = [];
  if (isZh) {
    const segs = text.match(/[\u4e00-\u9fff]+/g) || [];
    const grams = [];
    for (const seg of segs) {
      for (let n = 2; n <= 6; n++) {
        for (let i = 0; i + n <= seg.length; i++) {
          const g = seg.slice(i, i + n);
          if (!JUNK_ZH.has(g) && !ZH_BOUNDARY.has(g[0]) && !ZH_BOUNDARY.has(g[g.length - 1])) grams.push(g);
        }
      }
    }
    const byLen = [6, 5, 4, 3, 2].map((n) => grams.filter((g) => g.length === n));
    const kept = [];
    for (const bucket of byLen) for (const g of bucket) if (!kept.some((l) => l.includes(g))) kept.push(g);
    out.push(...kept);
  } else {
    for (const w of (text.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [])) if (!EN_STOP.has(w) && !/n't$/.test(w)) out.push(w);
  }
  return out;
}
function conceptHits(text, isZh) {
  const low = isZh ? text : text.toLowerCase();
  return [...new Set(CONCEPT_LEXICON.filter((c) => {
    const aliases = CONCEPT_ALIASES[c] || [c];
    return aliases.some((a) => low.includes(a.toLowerCase()));
  }))];
}
function cleanProse(c) {
  return (c || '').replace(/:::lang\s+\w+|:{3}/g, ' ').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/（(?:来源[:：][^）]*|\d{4}-\d{2}-\d{2}[^）]*)）/g, '')
    .replace(/\*\*|`|^\s*>\s*|^\s*[-*•]\s+/g, '').replace(/\s+/g, ' ').trim();
}
// strict: a real standalone judgment sentence, not markdown/list/quote/transcript
function qualityTarget(raw, author) {
  let c = (raw || '').trim();
  c = c.replace(/^:::lang\s+\w+\s*/i, '').replace(/\s*:::\s*$/, '').trim();
  const rule = ROSTER.persons.find((p) => p.author_keys.includes(author))?.speaker_filter;
  if (rule) {
    const allow = new Set((rule.allow || []).map((s) => s.toLowerCase().replace(/\s+/g, ' ')));
    const lead = c.match(/^([A-Za-z\u4e00-\u9fff·\-\s().]{1,45}?)[:：]\s/);
    if (!lead) {
      if (rule.drop_leading_unattributed) return null;
    } else if (!allow.has(lead[1].toLowerCase().replace(/\s+/g, ' '))) return null;
    else c = c.slice(lead[0].length).trim();
    if (c.includes('>>')) c = c.slice(0, c.indexOf('>>')).trim();
  }
  if (!c || /[\n\r]/.test(c)) return null;
  if (/^(>|\||#|[-*•]\s|\d+[.)、]\s|Q[:：]|A[:：]|问[:：]|答[:：]|:::|【|\[)/.test(c)) return null;
  if (/https?:\/\/|\[\[|\]\]|资料页|查看原文|抓取时间|原文信息|相关概念|Related Concepts|❌|✅|&gt;|——\s*$/.test(c)) return null;
  if ((c.match(/[|{}\[\]<>`*]/g) || []).length > 2) return null;
  const clean = cleanProse(c);
  const isZh = isZhText(clean);
  if (clean.length < (isZh ? 48 : 85) || clean.length > (isZh ? 360 : 580)) return null;
  if (clean.length > 120 && !/[。！？.!?]$/.test(clean)) return null;
  const concepts = conceptHits(clean, isZh);
  const judgment = isZh
    ? /我|认为|觉得|应该|不该|不是.{1,30}而是|关键|核心|本质|原则|宁可|不要|永远|真正|最重要/.test(clean)
    : /\bI\b|\bmy\b|never|always|key|important|instead of|rather than|should|must|means/.test(clean);
  if (!judgment || (!concepts.length && termsOf(clean, isZh).length < 6)) return null;
  return { clean, isZh, concepts, ts: new Set(termsOf(clean, isZh)) };
}

function cleanQuote(q, isZh) {
  let s = cleanProse(q).replace(/^[「"']|[」"']$/g, '').trim();
  const max = isZh ? 92 : 250;
  if (s.length <= max) return s;
  const cuts = isZh ? ['。', '！', '？', '；', '，'] : ['. ', '! ', '? ', ', '];
  for (const sep of cuts) {
    const i = s.indexOf(sep, Math.floor(max * 0.35));
    if (i > 0 && i + sep.length <= max) return s.slice(0, i + sep.length).trim();
  }
  return s.slice(0, max).trim();
}
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h >>> 0);
}

function compose({ mode, principle, target, highlight, targetAuthor, isZh }) {
  const pConcepts = (principle.groups || []).map((g) => g.canon)
    .filter((t) => target.clean.toLowerCase().includes(t.toLowerCase()) || (CONCEPT_ALIASES[t] || []).some((a) => target.clean.toLowerCase().includes(a.toLowerCase())));
  const concept = pConcepts[0] || (principle.groups || []).map((g) => g.canon)[0] || principle.terms[0] || '这条判断';
  const secondary = target.concepts.find((c) => c !== concept) || target.concepts[0] || (isZh ? '结论' : 'the conclusion');
  const doc = principle.evidence.document_title;
  const pq = cleanQuote(principle.quote, isZh);
  const tq = cleanQuote(highlight, isZh);
  const h = hash(mode + principle.id + highlight.slice(0, 48));

  if (isZh) {
    const open = mode === 'self' ? [
      `回看「${tq.slice(0, 42)}」这句，我把「${concept}」说得太顺了。`,
      `这句我认，但要补上当年漏掉的前提：`,
      `今天再读自己这段，我会先把它往后退半步：`,
      `写这句时我盯着「${secondary}」，反而把「${concept}」放轻了。`,
    ] : [
      `这个判断我大体同意，但会把「${concept}」放在更前面。`,
      `${targetAuthor}这句我读了两遍，方向对，落点还能再硬一点：`,
      `这里我得先拦一句：「${concept}」经得起检验吗？`,
      `顺序上我有不同意见：先谈「${concept}」，再谈「${secondary}」，因果才不会讲反。`,
    ];
    const cite = mode === 'self'
      ? `我在《${doc}》里写过：「${pq}」`
      : `我在《${doc}》里写过：「${pq}」拿它对照「${tq.slice(0, 42)}」，`;
    const land = mode === 'self'
      ? `按这条，「${secondary}」得先过「${concept}」这一关；说不清这一点，后面的判断都只是猜测。`
      : `分歧不在结论，而在「${concept}」有没有被当成硬约束；按我的思路，前者不成立时后者不该轻易落笔。`;
    const close = mode === 'self'
      ? (h % 2 ? `先把「${concept}」验证清楚，再谈别的。` : `这不是改口，是把当年没写透的前提补上。`)
      : `能让我改判的，是「${concept}」上可核查的反例，不是再多一层解释。`;
    return `${open[h % open.length]}${cite}${land}${close}`;
  }
  const open = mode === 'self' ? [
    `Reading "${tq.slice(0, 70)}" again, I stated the "${concept}" part too smoothly.`,
    `I still agree with this, but I would add the premise I left out at the time:`,
  ] : [
    `I broadly agree with ${targetAuthor} here, but I would put "${concept}" first.`,
    `Before accepting "${tq.slice(0, 70)}", I would check one premise:`,
  ];
  const cite = `I wrote in "${doc}": "${pq}"`;
  const land = mode === 'self'
    ? `By that rule, "${secondary}" has to clear "${concept}" before anything else; without it the rest is guesswork.`
    : `Set against "${tq.slice(0, 70)}", the difference is whether "${concept}" is treated as a hard constraint.`;
  const close = mode === 'self'
    ? `That is not a reversal, just the missing premise made explicit.`
    : `What would change my mind is a checkable counter-example on "${concept}", not another argument.`;
  return `${open[h % open.length]} ${cite} ${land} ${close}`;
}

async function fetchDocParagraphs(docIds) {
  const out = [];
  for (let i = 0; i < docIds.length; i += 5) {
    for (let off = 0; off < 100000; off += 1000) {
      const { data, error } = await retry(async () => sb.from('paragraphs')
        .select('id,document_id,order_index,content')
        .in('document_id', docIds.slice(i, i + 5)).order('id', { ascending: true }).range(off, off + 999));
      if (error) throw new Error(`paragraphs: ${error.message}`);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
  }
  return out;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const persons = ROSTER.persons.filter((p) => !ONLY || p.slug === ONLY)
    .filter((p) => !p.curated_annotations);
  const allAuthors = [...new Set(persons.flatMap((p) => [p.author_keys[0], ...(p.peers || []).map((s) => ROSTER.persons.find((x) => x.slug === s)?.author_keys[0]).filter(Boolean)]))];
  const { data: allDocs, error: dErr } = await sb.from('documents')
    .select('id,title,author,file_url')
    .eq('visibility', 'public').eq('status', 'published')
    .in('author', allAuthors)
    .not('title', 'like', '资料页%').not('title', 'ilike', '%index%');
  if (dErr) throw new Error(`documents: ${dErr.message}`);
  const docs = [];
  for (const a of allAuthors) {
    const list = (allDocs || []).filter((d) => d.author === a).sort((x, y) => x.title.localeCompare(y.title));
    const stride = Math.max(1, Math.floor(list.length / 40));
    for (let i = 0; i < list.length && docs.filter((d) => d.author === a).length < 40; i += stride) docs.push(list[i]);
  }
  const paras = await fetchDocParagraphs(docs.map((d) => d.id));
  const parasByDoc = new Map();
  for (const p of paras) {
    if (!parasByDoc.has(p.document_id)) parasByDoc.set(p.document_id, []);
    parasByDoc.get(p.document_id).push(p);
  }
  const byAuthor = new Map();
  for (const d of docs) {
    if (!byAuthor.has(d.author)) byAuthor.set(d.author, []);
    byAuthor.get(d.author).push(d);
  }
  console.log(`loaded ${docs.length} docs, ${paras.length} paragraphs`);

  for (const person of persons) {
    const insPath = join(DISTILLED, person.slug, 'insights.json');
    if (!existsSync(insPath)) continue;
    const insight = JSON.parse(readFileSync(insPath, 'utf8'));
    const principles = insight.principles.map((pr) => ({
      ...pr,
      groups: pr.terms.map(conceptGroup).filter((g) => g.canon.length >= 2),
    })).filter((pr) => pr.groups.length);
    const ownDocs = byAuthor.get(person.author_keys[0]) || [];
    const peerDocs = (person.peers || [])
      .flatMap((s) => { const r = ROSTER.persons.find((x) => x.slug === s); return r ? (byAuthor.get(r.author_keys[0]) || []) : []; });
    if (!principles.length || !ownDocs.length || !peerDocs.length) { console.log(`skip ${person.slug}`); continue; }

    const out = [];
    const usedParas = new Set(), usedHL = new Set(), perDoc = new Map(), prUse = new Map();
    for (const [mode, pool, quota] of [['self', ownDocs, SELF_QUOTA], ['peer', peerDocs, PEER_QUOTA]]) {
      const candidates = [];
      for (const doc of pool) {
        for (const para of parasByDoc.get(doc.id) || []) {
          const t = qualityTarget(para.content, doc.author);
          if (!t) continue;
          candidates.push({ doc, para, target: t });
        }
      }
      let added = 0;
      for (let round = 0; round < 5 && added < quota; round++) {
        for (let pi = 0; pi < principles.length && added < quota; pi++) {
          const pr = principles[(pi + round * 2) % principles.length];
          let best = null;
          for (const c of candidates) {
            if (usedParas.has(c.para.id) || (perDoc.get(c.doc.id) || 0) >= MAX_PER_DOC) continue;
            if (mode === 'self' && c.para.id === pr.evidence.paragraph_id) continue;
            const low = c.target.clean.toLowerCase();
            const sharedConcepts = pr.groups.filter((g) => g.aliases.some((a) => low.includes(a.toLowerCase())));
            if (!sharedConcepts.length) continue;
            const overlap = pr.terms.filter((t) => c.target.ts.has(t) || sharedConcepts.some((g) => g.aliases.includes(t))).length;
            if (!sharedConcepts.length) continue;
            const score = sharedConcepts.length * 3 + overlap - (prUse.get(pr.id) || 0) * 0.8 + ((hash(c.para.id + pr.id) % 100) / 1000);
            if (!best || score > best.score) best = { ...c, score };
          }
          if (!best) continue;
          // highlight = exact full sentence (trim long ones to clause boundary)
          let hl = best.target.clean;
          const max = best.target.isZh ? 96 : 230;
          if (hl.length > max) {
            const cuts = best.target.isZh ? ['，', '；', '。'] : [', ', '; ', '. '];
            let cut = -1;
            for (const s of cuts) { const i = hl.indexOf(s, Math.floor(max * 0.5)); if (i > 0 && i <= max) { cut = i + s.length; break; } }
            hl = (cut > 0 ? hl.slice(0, cut) : hl.slice(0, max)).trim();
          }
          const raw = best.para.content;
          const start = raw.indexOf(hl);
          if (start < 0 || raw.slice(start, start + hl.length) !== hl) continue;
          if (usedHL.has(hl.slice(0, 24))) continue;
          const comment = compose({
            mode, principle: pr, target: best.target, highlight: hl,
            targetAuthor: best.doc.author, isZh: best.target.isZh,
          });
          out.push({
            persona: person.slug, mode,
            document: best.doc.file_url,
            paragraph_hint: raw.replace(/\s+/g, ' ').slice(0, 22),
            highlight: hl, comment,
            _principle: pr.id, _target_doc: best.doc.title,
          });
          usedParas.add(best.para.id);
          usedHL.add(hl.slice(0, 24));
          perDoc.set(best.doc.id, (perDoc.get(best.doc.id) || 0) + 1);
          prUse.set(pr.id, (prUse.get(pr.id) || 0) + 1);
          added++;
        }
      }
      console.log(`  ${person.slug}/${mode}: ${added} (quality pool=${candidates.length})`);
    }
    writeFileSync(join(OUT_DIR, `generated-${person.slug}.json`), JSON.stringify(out, null, 2));
  }
  console.log('\n=== GENERATION DONE ===');
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
