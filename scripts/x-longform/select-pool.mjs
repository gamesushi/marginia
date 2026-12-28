// 选文池：未入库、高阅读、够长、通过主题筛查（涉政/色情/八卦等）的长文，按阅读量排序
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { screen } from './screen-topics.mjs';
const H = new URL('.', import.meta.url).pathname;
const a = JSON.parse(readFileSync(H + 'articles.json', 'utf8'));
const reg = JSON.parse(readFileSync(H + 'import-registry.json', 'utf8'));
const old = new Set([...readFileSync(H + '../import-kol-articles.mjs', 'utf8').matchAll(/'(\d{15,})':/g)].map((m) => m[1]));
const hidden = new Set(JSON.parse(readFileSync(H + 'political-hidden.json', 'utf8')));
const skipH = new Set(['thedankoe']); // 站内已有其语料
const lang = (id) => { const t = (JSON.parse(readFileSync(H + `../x-articles/fx_${id}.json`, 'utf8')).tweet.article.content.blocks || []).map((b) => b.text || '').join(' ');
  if ((t.match(/[\u3040-\u30ff\uac00-\ud7af]/g) || []).length > 50) return 'ja'; const zh = (t.match(/[\u4e00-\u9fff]/g) || []).length, en = (t.match(/[A-Za-z]+/g) || []).length; return zh > en ? 'zh' : 'en'; };
const minViews = Number(process.argv[2] || 50000);
const out = [];
for (const x of Object.values(a)) {
  if (reg[x.id] || old.has(x.id) || hidden.has(x.id) || skipH.has((x.handle || '').toLowerCase())) continue;
  if ((x.views || 0) < minViews || x.words < 600) continue;
  if (!existsSync(H + `../x-articles/fx_${x.id}.json`)) continue;
  const s = screen(x.id); const l = lang(x.id);
  if (l === 'ja') continue;
  out.push({ ...x, lang2: l, ok: s.ok, why: s.why });
}
out.sort((p, q) => (q.views || 0) - (p.views || 0));
writeFileSync(H + '_pool.json', JSON.stringify(out, null, 1));
const ok = out.filter((x) => x.ok);
console.log(`pool ${out.length} · 通过筛查 ${ok.length} (en ${ok.filter((x) => x.lang2 === 'en').length} / zh ${ok.filter((x) => x.lang2 === 'zh').length}) · 拒绝 ${out.length - ok.length} · 总词数 ${ok.reduce((s, x) => s + x.words, 0)}`);
