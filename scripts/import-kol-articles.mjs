// Generic importer for newly discovered KOL X Articles.
//
// For each article id:
//   - reads the cached fxtwitter payload  scripts/x-articles/fx_<id>.json
//   - reads the Chinese translation      scripts/kol-translations/<id>.json
//       { title_chs, translations: { "<blockIndex>": "<中文>" }, mediaCaptions?: {...} }
//   - builds bilingual markdown (:::lang chs / eng / common) with links + media
//     preserved verbatim from the source, writes it into bookhub-4/insights
//   - imports into PRODUCTION Supabase (idempotent by file_url)
//
// Usage:
//   node scripts/import-kol-articles.mjs <id> [--dry] [--refresh]
//   node scripts/import-kol-articles.mjs --all [--dry]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { interleaveMarkdown } from './lib/bilingual-layout.mjs';

const INSIGHTS_DIR = '/Users/hebeihang/Documents/bookhub-4/content/insights';
const SEED_USER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const DRY = process.argv.includes('--dry');
const REFRESH = process.argv.includes('--refresh');

// Registry of the new articles.
const REGISTRY = {
  '2018650603367620737': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'How_to_fix_your_personal_brand_in_1_day', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2134244664454865141': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'How_to_blow_up_a_personal_brand_with_Grok_Bot', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2130252621344612421': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'Why_do_mediocre_people_have_more_followers', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2107773301624021094': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'Virality_is_overrated_niche_virality', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2135043503075835908': { handle: 'densancar', author: 'Deniz Sancar', dir: 'Deniz_Sancar', slug: 'How_to_make_FU_money_with_Claude_2027', tags: ['洞察', 'KOL 合集', '传播', 'Deniz Sancar', 'insight'] },
  '2133600992264380648': { handle: 'densancar', author: 'Deniz Sancar', dir: 'Deniz_Sancar', slug: 'How_to_turn_Claude_into_your_viral_content_team', tags: ['洞察', 'KOL 合集', '传播', 'Deniz Sancar', 'insight'] },
  '2130369758831034744': { handle: 'antibearthesis', author: 'Noah | Anti Bear Thesis', dir: 'Noah_Anti_Bear_Thesis', slug: 'How_to_master_the_game_of_money', tags: ['洞察', 'KOL 合集', '成长', 'Noah | Anti Bear Thesis', 'insight'] },
  '2132549562464149718': { handle: 'eladgil', author: 'Elad Gil', dir: 'Elad_Gil', slug: 'The_bitter_lesson_of_trace_storage', tags: ['洞察', 'KOL 合集', 'AI', 'Elad Gil', 'insight'] },
  '2128457620738720028': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: '1000_days_of_twitter_growth_advice_in_7_minutes', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2114653397571825937': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'How_to_revive_dead_accounts_with_twitter_articles', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2127363707655348356': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'How_to_get_attention_the_lost_trust_era', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2100920752858161614': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'How_to_post_content_that_gets_people_to_pay_you', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2121527434873061815': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'Ten_days_to_sell_a_5000_offer_on_twitter', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2119725149717225779': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'Posting_online_is_the_highest_roi_decision', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2118321313853108695': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'How_we_use_lead_magnets_to_book_20_to_30_calls', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2117191350223548499': { handle: 'ItsMeBenChan', author: 'Benjamin Chan', dir: 'Benjamin_Chan', slug: 'We_got_2_8m_impressions_and_25_to_35_calls', tags: ['洞察', 'KOL 合集', '传播', 'Benjamin Chan', 'insight'] },
  '2128565588054200571': { handle: 'antibearthesis', author: 'Noah | Anti Bear Thesis', dir: 'Noah_Anti_Bear_Thesis', slug: 'Servicenows_hidden_50_billion_business', tags: ['洞察', 'KOL 合集', '成长', 'Noah | Anti Bear Thesis', 'insight'] },
  '2132526307539820870': { handle: 'densancar', author: 'Deniz Sancar', dir: 'Deniz_Sancar', slug: 'How_to_build_and_market_an_app_to_no_1_on_the_app_store_with_claude', tags: ['洞察', 'KOL 合集', '传播', 'Deniz Sancar', 'insight'] },
  '2128939075524821248': { handle: 'eladgil', author: 'Elad Gil', dir: 'Elad_Gil', slug: 'AI_is_making_capital_and_labor_the_same_thing', tags: ['洞察', 'KOL 合集', 'AI', 'Elad Gil', 'insight'] },
  // dravenip (@dravenip) — AI tools, building & making money with AI
  '2134307388383453326': { handle: 'dravenip', author: 'draven', dir: 'draven', slug: 'How_people_will_make_money_with_AI_in_2027', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2130075025050857979': { handle: 'dravenip', author: 'draven', dir: 'draven', slug: '45_seconds_of_AI_video_with_zero_images_happywan', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2122344176197009885': { handle: 'jakecastilloooo', author: 'Jake Castillo', dir: 'draven', slug: 'How_to_run_paid_ads_for_your_app_with_an_AI_employee', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2119743461364502591': { handle: 'UlisesDavid__', author: 'Ulises', dir: 'draven', slug: 'Top_10_funciones_de_Claude_Code', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2114335960053821538': { handle: 'n0tisma', author: 'isma.', dir: 'draven', slug: 'Claude_Code_de_0_a_experto', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2107873317369581751': { handle: 'jakecastilloooo', author: 'Jake Castillo', dir: 'draven', slug: 'How_to_scale_your_app_with_an_AI_UGC_Army', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2067697544826609886': { handle: 'soniacuts', author: 'SONIA', dir: 'draven', slug: 'Como_generar_dinero_en_YouTube_sin_mostrar_la_cara', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2104940738182037651': { handle: 'dravenip', author: 'draven', dir: 'draven', slug: 'Nobody_is_googling_your_brand_anymore', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2104402058963026288': { handle: 'dravenip', author: 'draven', dir: 'draven', slug: 'The_complete_Claude_Code_guide', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2096673944548065591': { handle: 'soniacuts', author: 'SONIA', dir: 'draven', slug: 'GPT6_Astra_manual_codex_agentes_costos', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2103137617306906865': { handle: 'PerezHatesAI', author: 'Pedro Pérez', dir: 'draven', slug: 'I_built_an_AI_marketing_team_with_Grok_47', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2091688351942508876': { handle: 'dravenip', author: 'draven', dir: 'draven', slug: 'Grok_bot_god_mode_from_0_to_expert', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2098453395002798353': { handle: 'acohen', author: 'Adrian Cohen', dir: 'draven', slug: 'How_to_get_users_when_agents_are_eating_the_world', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2098064168058241089': { handle: 'PerezHatesAI', author: 'Pedro Pérez', dir: 'draven', slug: 'How_I_create_AI_UGC_slideshows_264M_views', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2097756196883054871': { handle: 'tellenne_', author: 'Vincent', dir: 'draven', slug: 'AGD_will_change_your_business', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2094749079209230594': { handle: 'AleiahLock', author: 'Aleiah', dir: 'draven', slug: '10_ways_to_actually_make_money_with_Grok_bot', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2076530642142089501': { handle: 'robrtcode', author: 'robert.', dir: 'draven', slug: 'Analice_100_bots_de_Polymarket', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2091885314813874344': { handle: 'maarcoofdezz', author: 'Marco', dir: 'draven', slug: 'Graph_engineering_with_Kimi', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2089177379843211316': { handle: 'dravenip', author: 'draven', dir: 'draven', slug: 'All_the_free_AI_resources_in_2026', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  '2081831093674573877': { handle: 'arceyul', author: 'arc.', dir: 'draven', slug: 'Claude_para_dummies', tags: ['洞察', 'KOL 合集', 'AI', 'draven', 'insight'] },
  // Kirill Oreshkin (@KirillOresxma1) — indie game publishing on Steam
  '2135688289533210785': { handle: 'KirillOresxma1', author: 'Kirill Oreshkin', dir: 'Kirill_Oreshkin', slug: 'How_to_market_your_indie_game_on_Steam', tags: ['洞察', 'KOL 合集', '游戏开发', '独立游戏', 'Kirill Oreshkin', 'insight'] },
};

// X 高阅读长文（scripts/x-longform/import-registry.json）并入同一注册表
const EXTRA_REG = new URL('./x-longform/import-registry.json', import.meta.url);
if (existsSync(EXTRA_REG)) Object.assign(REGISTRY, JSON.parse(readFileSync(EXTRA_REG, 'utf8')));

// --items <id> [out.json]：导出待翻译的块（i / kind / text），不连数据库
if (process.argv.includes('--items')) {
  const id = process.argv[process.argv.indexOf('--items') + 1];
  const fxItems = JSON.parse(readFileSync(new URL(`./x-articles/fx_${id}.json`, import.meta.url), 'utf8'));
  const parsed = parseArticle(fxItems);
  const out = { id, title: parsed.title, items: parsed.items.filter((x) => x.kind !== 'media').map(({ i, kind, text }) => ({ i, kind, text })) };
  const dest = process.argv[process.argv.indexOf('--items') + 2];
  if (dest && !dest.startsWith('--')) writeFileSync(dest, JSON.stringify(out, null, 1)); else console.log(JSON.stringify(out));
  process.exit(0);
}

const raw = readFileSync(new URL('./.env.production', import.meta.url), 'utf8');
const env = {};
for (const line of raw.split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Missing production credentials');
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

function sha256(s) { return createHash('sha256').update(s, 'utf8').digest('hex'); }

function parseArticle(fx) {
  const a = fx.tweet.article;
  const c = a.content || {};
  const blocks = c.blocks || [];
  const ent = {};
  for (const e of (c.entityMap || [])) ent[String(e.key)] = e.value || {};
  const idUrl = new Map();
  for (const m of (a.media_entities || [])) {
    const mi = m.media_info || {};
    let info;
    if (mi.__typename === 'ApiVideo') {
      const v = (mi.variants || []).find(x => x.content_type === 'video/mp4');
      info = { url: v?.url, poster: mi.preview_image?.original_img_url, type: 'ApiVideo' };
    } else info = { url: mi.original_img_url, type: 'ApiImage' };
    if (info.url) idUrl.set(String(m.media_id), info);
  }
  const markdownBlocks = [];
  function resolve(b, blockIndex) {
    const txt = b.text || '';
    const ranges = (b.entityRanges || []).slice().sort((x, y) => x.offset - y.offset);
    const out = []; let last = 0;
    for (const r of ranges) {
      const v = ent[String(r.key)] || {};
      out.push(txt.slice(last, r.offset));
      const seg = txt.slice(r.offset, r.offset + r.length);
      if (v.type === 'LINK') out.push(`[${seg}](${v.data?.url || ''})`);
      else if (v.type === 'MEDIA') { /* handled in buildMarkdown via media entities */ }
      else if (v.type === 'MARKDOWN') {
        markdownBlocks.push({ i: blockIndex, markdown: v.data?.markdown || '' });
      } else out.push(seg);
      last = r.offset + r.length;
    }
    out.push(txt.slice(last));
    return out.join('');
  }
  const items = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'atomic') {
      for (const r of (b.entityRanges || [])) {
        const v = ent[String(r.key)] || {};
        if (v.type === 'MARKDOWN') {
          markdownBlocks.push({ i, markdown: v.data?.markdown || '' });
          continue;
        }
        if (v.type === 'MEDIA') {
          const item = (v.data?.mediaItems || [])[0];
          const info = item ? idUrl.get(String(item.mediaId)) : null;
          if (info) items.push({ i, kind: 'media', ...info });
        }
      }
      continue;
    }
    const text = resolve(b, i).trim();
    if (text) {
      const prefix = { 'header-one': '# ', 'header-two': '## ', 'unordered-list-item': '- ', 'ordered-list-item': '1. ', blockquote: '> ' }[b.type] || '';
      items.push({ i, kind: 'text', text: prefix + text });
    }
  }
  // Markdown (prompt) code blocks become their own items so they can be translated.
  for (const mb of markdownBlocks) {
    items.push({ i: mb.i, kind: 'markdown', text: mb.markdown });
  }
  items.sort((a, b) => a.i - b.i);
  return { title: (a.title || '').trim(), created: a.created_at, items };
}

function buildMarkdown(reg, fx, tr) {
  const { title, created, items } = parseArticle(fx);
  const date = (created || '').slice(0, 10);
  if (tr.same_lang) return buildSameLangMarkdown(reg, fx, tr, title, date, items);
  const out = [
    '---',
    `title_chs: ${tr.title_chs}`,
    `title: ${title}`,
    'type: article',
    `author: ${reg.author}`,
    `date: '${date}'`,
    'publish: true',
    `last_checked: '${new Date().toISOString().slice(0, 10)}'`,
    'related: []',
    '---',
    '',
    ':::lang chs',
    '原文信息：',
    ':::',
    '',
    ':::lang chs',
    `- 标题：${tr.title_chs}`,
    `- 作者：${reg.author}（@${reg.handle}）`,
    `- 发表日期：${date}`,
    '- 主题：KOL 长文 · 中英双语对照',
    `- 原文链接：[X 推文](https://x.com/${reg.handle}/status/${Object.keys(REGISTRY).find(k => REGISTRY[k] === reg)})`,
    ':::',
    '',
    ':::lang eng',
    `# ${title}`,
    ':::',
    '',
    ':::lang eng',
    `${reg.author} · ${date}`,
    ':::',
    '',
  ];
  for (const it of items) {
    if (it.kind === 'media') {
      if (it.type === 'ApiVideo') {
        const poster = it.poster ? ` poster="${it.poster}"` : '';
        out.push(':::lang common', '', `<video controls preload="metadata"${poster} src="${it.url}"></video>`, '', ':::', '');
      } else {
        out.push(':::lang common', '', `![](${it.url})`, '', ':::', '');
      }
      continue;
    }
    const zh = tr.translations[String(it.i)];
    if (!zh) { console.error(`  MISSING translation for block ${it.i}: ${it.text.slice(0, 80)}`); }
    if (it.kind === 'markdown' && /^\s*\|.*\|\s*$/m.test(it.text) && /^\s*\|?[\s:|-]+\|?\s*$/m.test(it.text)) {
      // X Articles sometimes put Markdown tables in MARKDOWN entities. Render
      // them as real tables in both languages instead of code blocks.
      out.push(':::lang chs', zh || '', ':::', '');
      out.push(':::lang eng', it.text, ':::', '');
    } else if (it.kind === 'markdown') {
      // Code/prompt block: keep the English prompt verbatim, show Chinese intro.
      // Use a fence longer than any backtick run inside the prompt so nested
      // ``` examples stay inside the code block instead of splitting it.
      const maxRun = Math.max(0, ...Array.from(it.text.matchAll(/`+/g), (m) => m[0].length));
      const fence = '`'.repeat(Math.max(4, maxRun + 1));
      out.push(':::lang chs', zh || '', ':::', '');
      out.push(':::lang common', '', `${fence}plaintext`, it.text, fence, '', ':::', '');
    } else {
      out.push(':::lang chs', zh || `[未翻译] ${it.text}`, ':::', '');
      out.push(':::lang eng', it.text, ':::', '');
    }
  }
  return out.join('\n').trim() + '\n';
}


// 原文已是中文：不做对照，正文原样放出（不套语言块，所有语言模式都可见）
function buildSameLangMarkdown(reg, fx, tr, title, date, items) {
  const id = Object.keys(REGISTRY).find((k) => REGISTRY[k] === reg);
  const out = [
    '---', `title_chs: ${tr.title_chs}`, `title: ${title}`, 'type: article', `author: ${reg.author}`, `date: '${date}'`, 'publish: true', 'related: []', '---', '',
    '原文信息：', '',
    [`- 标题：${title}`, `- 作者：${reg.author}（@${reg.handle}）`, `- 发表日期：${date}`, '- 主题：X 中文长文 · 原文收录', `- 原文链接：[X 推文](https://x.com/${reg.handle}/status/${id})`].join('\n'), '',
  ];
  for (const it of items) {
    if (it.kind === 'media') {
      out.push(it.type === 'ApiVideo' ? `<video controls preload="metadata"${it.poster ? ` poster="${it.poster}"` : ''} src="${it.url}"></video>` : `![](${it.url})`, '');
    } else if (it.kind === 'markdown' && !(/^\s*\|.*\|\s*$/m.test(it.text))) {
      const maxRun = Math.max(0, ...Array.from(it.text.matchAll(/`+/g), (m) => m[0].length));
      const fence = '`'.repeat(Math.max(4, maxRun + 1));
      out.push(`${fence}plaintext`, it.text, fence, '');
    } else out.push(it.text, '');
  }
  return out.join('\n').trim() + '\n';
}

function splitMarkdown(text) {
  // Frontmatter is document metadata, not reader-visible content.
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '');
  const lines = body.trim().split('\n');
  const chunks = [];
  let buf = [];
  let fence = null;
  for (const line of lines) {
    const m = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      buf.push(line);
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length) {
        fence = null;
        chunks.push(buf.join('\n').trim());
        buf = [];
      }
      continue;
    }
    if (m) {
      if (buf.length) { chunks.push(buf.join('\n').trim()); buf = []; }
      fence = m[1];
      buf.push(line);
      continue;
    }
    if (!line.trim()) {
      if (buf.length) { chunks.push(buf.join('\n').trim()); buf = []; }
      continue;
    }
    buf.push(line);
  }
  if (buf.length) chunks.push(buf.join('\n').trim());
  // 去掉控制字符与孤立代理项，否则 PostgREST 报 invalid input syntax for type json
  const clean = (t) => t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
  const paras = chunks.map(clean).filter(Boolean).map((content, order_index) => ({ content, order_index }));
  return [{ title: '', order_index: 0, paragraphs: paras }];
}

async function importOne(id) {
  const reg = REGISTRY[id];
  if (!reg) throw new Error(`unknown id ${id}`);
  const fxPath = new URL(`./x-articles/fx_${id}.json`, import.meta.url);
  const trPath = new URL(`./kol-translations/${id}.json`, import.meta.url);
  if (!existsSync(fxPath) || !existsSync(trPath)) throw new Error(`missing fx or translation for ${id}`);
  const fx = JSON.parse(readFileSync(fxPath, 'utf8'));
  const tr = JSON.parse(readFileSync(trPath, 'utf8'));
  const md = buildMarkdown(reg, fx, tr);
  const rel = `${reg.dir}/KOL合集/${reg.slug}.md`;
  const filePath = `${INSIGHTS_DIR}/${rel}`;
  const fileUrl = `bookhub://bookhub/insights/${rel}`;
  // 双语排版规则：一段中文一段英文（buildMarkdown 已按块交替，这里再兜底一次）
  const chapters = splitMarkdown(interleaveMarkdown(md));
  const paraTotal = chapters.reduce((a, c) => a + c.paragraphs.length, 0);
  console.log(`\n=== ${id} ${reg.author} ===`);
  console.log(`title: ${tr.title_chs}`);
  console.log(`paragraphs: ${paraTotal}, markdown: ${Buffer.byteLength(md)} bytes`);
  if (DRY) { console.log('DRY RUN'); return; }

  const dir = filePath.slice(0, filePath.lastIndexOf('/'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(filePath, md, 'utf8');

  const { data: ex } = await sb.from('documents').select('id').eq('file_url', fileUrl).limit(1);
  if (ex?.[0]) {
    if (!REFRESH) { console.log(`SKIP (exists): ${ex[0].id}`); return; }
    await sb.from('documents').delete().eq('id', ex[0].id);
  }
  const { data: doc, error: e1 } = await sb.from('documents').insert({
    user_id: SEED_USER_ID, title: tr.title_chs, description: tr.description || `原文：${parseArticle(fx).title}（${reg.author}）`,
    author: reg.author, format: 'markdown', visibility: 'public', folder: null, tags: reg.tags,
    file_url: fileUrl, file_size: Buffer.byteLength(md), language: 'zh', is_parsed: true,
    chapter_count: chapters.length,
  }).select('id').single();
  if (e1) { console.error('DB FAIL', e1.message); process.exit(1); }
  for (const ch of chapters) {
    const { data: chRow, error: e2 } = await sb.from('chapters').insert({ document_id: doc.id, order_index: ch.order_index, title: ch.title, paragraph_count: ch.paragraphs.length }).select('id').single();
    if (e2) { console.error('chapter fail', e2.message); continue; }
    const rows = ch.paragraphs.map(p => ({ chapter_id: chRow.id, document_id: doc.id, order_index: p.order_index, content: p.content, content_hash: sha256(p.content), word_count: p.content.length }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error: e3 } = await sb.from('paragraphs').insert(rows.slice(i, i + 500));
      if (e3) { console.error('paragraph fail', e3.message); process.exit(1); }
    }
  }
  console.log(`OK: id=${doc.id} (${paraTotal} paragraphs)`);
}

const allFlag = process.argv.includes('--all');
if (allFlag) {
  for (const id of Object.keys(REGISTRY)) await importOne(id);
} else {
  const ids = process.argv.slice(2).filter((a) => /^\d{15,}$/.test(a));
  if (!ids.length) { console.error('usage: import-kol-articles.mjs <id> [<id> ...]|--all [--dry] [--refresh]'); process.exit(1); }
  for (const id of ids) await importOne(id);
}
