/**
 * retag-boards.mjs — 新增「Skill」「提示词」「教程」板块并重新打标签
 *   - 资料页（外站镜像）原来挂「提示词（prompt）」，改挂「资料页」（来源维度），把「提示词」板块留给真正的提示词文章
 *   - 非资料页文章按标题/简介关键词加「Skill」「提示词（prompt）」「教程」
 * 用法：node scripts/retag-boards.mjs [--dry]   备份写到 scripts/backups/tags-<ts>.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const DRY = process.argv.includes('--dry');
const env = Object.fromEntries(readFileSync(new URL('./.env.production', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const PROMPT = '提示词（prompt）';
const RULES = [
  ['Skill', /\bskills?\b(?! map)|SKILL\.md|技能包|Agent Skill/i],  // 指 AI 智能体的 Skill，不是泛指「技能」
  [PROMPT, /提示词|prompt|指令模板/i],
  ['教程', /(?<!投资者分步)指南|完整教程|(?<!新手)教程|入门|从零|保姆级|全流程|手把手|实战指南|上手|\bguide\b|tutorial|roadmap|how i use/i],
];
const docs = [];
for (let from = 0; ; from += 1000) {
  const r = await fetch(`${U}/rest/v1/documents?select=id,title,description,tags,file_url&order=id`, { headers: { ...H, Range: `${from}-${from + 999}`, 'Range-Unit': 'items' } });
  const j = await r.json(); docs.push(...j); if (j.length < 1000) break;
}
const changes = [];
for (const d of docs) {
  const tags = d.tags || [];
  let next = [...tags];
  const mirror = /^资料页/.test(d.title || '');
  if (mirror) next = next.map((t) => (t === PROMPT ? '资料页' : t));
  else {
    // 只看标题（X 长文再加上 file_url 里的英文原标题），简介里顺带提到的不算
    const slug = /X_Longform|KOL合集/.test(d.file_url || '') ? (d.file_url.split('/').pop() || '').replace(/\.md$/, '').replace(/_/g, ' ') : '';
    const text = `${d.title || ''} ${slug}`;
    for (const [tag, re] of RULES) {
      if (tag === '教程' && /投资者|investor/i.test(text)) continue;  // 投资分析不是教程
      if (re.test(text) && !next.includes(tag)) next.push(tag);
    }
  }
  next = [...new Set(next)];
  if (JSON.stringify(next) !== JSON.stringify(tags)) changes.push({ id: d.id, title: d.title, before: tags, after: next });
}
const count = (t) => changes.filter((c) => c.after.includes(t) && !c.before.includes(t)).length;
console.log(`docs ${docs.length} · changed ${changes.length} · +资料页 ${count('资料页')} · +Skill ${count('Skill')} · +提示词 ${count(PROMPT)} · +教程 ${count('教程')}`);
for (const c of changes.filter((c) => !/^资料页/.test(c.title)).slice(0, 40)) console.log(' ', c.after.filter((t) => !c.before.includes(t)).join('+'), '|', c.title.slice(0, 60));
if (DRY) process.exit(0);
mkdirSync(new URL('./backups/', import.meta.url), { recursive: true });
writeFileSync(new URL(`./backups/tags-${Date.now()}.json`, import.meta.url), JSON.stringify(changes.map(({ id, before }) => ({ id, before })), null, 1));
for (const c of changes) {
  const r = await fetch(`${U}/rest/v1/documents?id=eq.${c.id}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ tags: c.after }) });
  if (!r.ok) throw new Error(`${c.id} ${r.status} ${await r.text()}`);
}
console.log('updated', changes.length);
