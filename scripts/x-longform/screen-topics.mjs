/**
 * screen-topics.mjs — 选文前的主题筛查（只读本地缓存，不连数据库）
 *
 * 站点规则：长文不能涉政。政治、选举、政党、领导人、战争与地缘冲突、国际关系、
 * 贸易战与关税政策、移民与族群议题、政治评论一律不收。另外不收色情、八卦、翻墙/VPN、
 * 绕过平台规则、币圈喊单。
 *
 * 用法：
 *   node scripts/x-longform/screen-topics.mjs <id> [<id> ...]   # 逐篇给出 ok / 拒绝原因
 *   node scripts/x-longform/screen-topics.mjs --file ids.json    # ids.json 是 id 数组或 {id} 对象数组
 * 命中关键词只是「疑似」，最终仍要人工看标题和开头确认；拿不准就不收。
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const RULES = [
  ['涉政', /\b(trump|biden|harris|obama|putin|xi jinping|netanyahu|zelensky|maduro|lula|bolsonaro|carney|election|midterm|ballot|congress|senate|parliament|democrats?|republicans?|gop|maga|left[- ]wing|right[- ]wing|liberals?|conservatives?|leftists?|white house|impeach|geopolitic|world order|tariffs?|sanctions?|trade war|cold war|world war|civil war|military|army|missile|invasion|nato|immigra|grooming gang|propaganda|regime|dictator|communis|socialis|fascis|government shutdown|state department|cia|pentagon|department of war)\b/i],
  ['涉政', /(习近平|特朗普|拜登|普京|选举|大选|总统|政府|政党|共产党|民主党|共和党|左派|右派|国会|议会|战争|军事|导弹|地缘|关税|贸易战|制裁|外交|移民|政权|独裁|宪法|台海|台湾问题|香港问题|新疆|西藏|朝贡体系|世界秩序|翻墙|VPN|机场节点|中央经济工作会议|中央|党中央|书记|陈吉宁)/],
  ['涉政', /\b(us-china|china|chinese|venezuela|russia|ukraine|iran|israel|gaza|taiwan|america turns|international war|civility)\b/i],
  ['色情', /\b(sex|orgasm|nsfw|porn|onlyfans|nipple|pussy)\b|(色情|做爱|私房写真|成人|约炮|鸡巴|牛子|前列腺高潮|雌犬)/i],
  ['八卦', /(女友|男友|绯闻|出轨|明星八卦)/],
  ['绕规则', /(防封号|绕过|破解|免费住宅 ?IP|家宽|手机号|eSIM|保号|KYC|代充|尼区|土区|低价区|撸.{0,6}账号|shadowrocket|小火箭|翻墙|梯子|机场|卡bin|虚拟卡|代激活|API中转|Token进口)/i],
  ['他人译稿', /(中文翻译|【译】|\[译\]|（译）|\(译\)|「译」)/],
  ['纠纷', /(被盗|维权|骗局曝光)/],
  ['喊单', /(\$[A-Z]{2,6}\b|\bmemecoin\b|to the moon|next \$?doge|free mint|喊到|翻倍股)/i],
];

function textOf(id) {
  const p = join(HERE, '..', 'x-articles', `fx_${id}.json`);
  if (!existsSync(p)) return null;
  const a = JSON.parse(readFileSync(p, 'utf8')).tweet?.article;
  if (!a) return null;
  return { title: a.title || '', head: (a.content?.blocks || []).map((b) => b.text || '').join('\n').slice(0, 3000) };
}

export function screen(id) {
  const t = textOf(id);
  if (!t) return { id, ok: false, why: ['没有缓存全文'] };
  const why = [];
  for (const [label, re] of RULES) {
    if (re.test(t.title)) why.push(`${label}（标题）`);
    else {
      const hits = (t.head.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')) || []).length;
      if (hits >= 3) why.push(`${label}（正文 ${hits} 处）`);
    }
  }
  return { id, title: t.title, ok: !why.length, why: [...new Set(why)] };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let ids = process.argv.slice(2).filter((a) => /^\d{15,}$/.test(a));
  if (process.argv.includes('--file')) ids = JSON.parse(readFileSync(process.argv[process.argv.indexOf('--file') + 1], 'utf8')).map((x) => (typeof x === 'string' ? x : x.id));
  let bad = 0;
  for (const id of ids) { const r = screen(id); if (!r.ok) bad++; console.log(r.ok ? '✓' : '✗', id, (r.title || '').slice(0, 60), r.ok ? '' : '← ' + r.why.join('、')); }
  console.log(`\n${ids.length - bad} ok · ${bad} 拒绝`);
}
