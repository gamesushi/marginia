/**
 * author-queue.mjs — 作者补抓队列（不写数据库）
 *
 * 读 authors.json，按「最高阅读量 + 已抓篇数」排优先级，给每位作者排下次补抓时间：
 *   best_views ≥ 1000 万 → 每 7 天；≥ 100 万 → 每 14 天；其余 → 每 30 天。
 *
 *   node scripts/x-longform/author-queue.mjs                 # 列出到期作者（默认前 20）
 *   node scripts/x-longform/author-queue.mjs --limit 50
 *   node scripts/x-longform/author-queue.mjs --js            # 输出到期作者的浏览器收集脚本
 *   node scripts/x-longform/author-queue.mjs --mark h1,h2    # 标记这些作者已补抓
 *
 * 补抓流程：--js 生成脚本 → 在已登录 x.com 的浏览器里运行，它打开每位作者的
 * https://x.com/<handle>/articles 页收集长文 id，下载 marginia-x-candidates.json →
 * 合并进 candidates.json → fetch-x-articles.mjs → --mark。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const FILE = join(HERE, 'authors.json');
const authors = JSON.parse(readFileSync(FILE, 'utf8'));
const argv = process.argv;
const LIMIT = argv.includes('--limit') ? Number(argv[argv.indexOf('--limit') + 1]) : 20;
const now = Date.now();
const DAY = 86400000;

const interval = (a) => ((a.best_views || 0) >= 1e7 ? 7 : (a.best_views || 0) >= 1e6 ? 14 : 30);
const score = (a) => Math.log10((a.best_views || 1) + 1) * 2 + (a.article_ids?.length || 0);

if (argv.includes('--mark')) {
  const hs = argv[argv.indexOf('--mark') + 1].split(',').map((h) => h.toLowerCase());
  for (const h of hs) {
    const a = authors[h];
    if (!a) continue;
    a.crawl = { status: 'done', last_crawled: new Date().toISOString(), next_crawl: new Date(now + interval(a) * DAY).toISOString() };
  }
  writeFileSync(FILE, JSON.stringify(authors, null, 1));
  console.log(`marked ${hs.length}`);
  process.exit(0);
}

const due = Object.entries(authors)
  .filter(([, a]) => !a.crawl?.next_crawl || Date.parse(a.crawl.next_crawl) <= now)
  .sort((x, y) => score(y[1]) - score(x[1]))
  .slice(0, LIMIT);

if (argv.includes('--js')) {
  const handles = JSON.stringify(due.map(([, a]) => a.handle));
  console.log(`(async()=>{const H=${handles};const out={};const sleep=t=>new Promise(r=>setTimeout(r,t));
for(const h of H){history.pushState({},'','/'+h+'/articles');dispatchEvent(new PopStateEvent('popstate'));await sleep(5000);
let last=-1,same=0;for(let i=0;i<20&&same<3;i++){for(const a of document.querySelectorAll('a[href*="/status/"]')){const m=a.getAttribute('href').match(/^\\/(\\w+)\\/status\\/(\\d+)$/);if(m&&m[1].toLowerCase()===h.toLowerCase())out[m[2]]={id:m[2],handle:m[1],source:'author:'+h};}
window.scrollBy(0,2500);await sleep(1500);const n=Object.keys(out).length;same=n===last?same+1:0;last=n;}window.__xstate=h+' '+Object.keys(out).length;}
const b=new Blob([JSON.stringify(Object.values(out))],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='marginia-x-candidates.json';document.body.appendChild(a);a.click();window.__xstate='done '+Object.keys(out).length;})()`);
} else {
  console.log(`due ${due.length} / ${Object.keys(authors).length} authors`);
  for (const [, a] of due) console.log(`${String(a.best_views).padStart(10)}  @${a.handle.padEnd(18)} ${String(a.article_ids.length).padStart(2)} 篇  ${a.followers ?? ''} 粉  每 ${interval(a)} 天`);
}
