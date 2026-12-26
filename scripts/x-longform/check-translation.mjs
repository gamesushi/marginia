/**
 * check-translation.mjs — 校验 X 长文中文译稿（scripts/kol-translations/<id>.json）
 *   node scripts/x-longform/check-translation.mjs <id> [<id> ...]
 *   node scripts/x-longform/check-translation.mjs --all     # top30.json 全部
 * 规则：每个待译块都要有译文；译文必须含中文；链接 URL 原样保留；标题与简介非空。
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
let ids = process.argv.slice(2).filter((a) => /^\d{15,}$/.test(a));
if (process.argv.includes('--all')) ids = JSON.parse(readFileSync(join(HERE, process.argv.includes('--batch') ? process.argv[process.argv.indexOf('--batch') + 1] : 'top30.json'), 'utf8')).map((x) => x.id);

let bad = 0;
for (const id of ids) {
  const errs = [];
  const items = JSON.parse(readFileSync(join(HERE, 'items', `${id}.json`), 'utf8')).items;
  const trFile = join(HERE, '..', 'kol-translations', `${id}.json`);
  if (!existsSync(trFile)) { console.log(`✗ ${id}: missing translation file`); bad++; continue; }
  let tr;
  try { tr = JSON.parse(readFileSync(trFile, 'utf8')); } catch (e) { console.log(`✗ ${id}: bad JSON ${e.message}`); bad++; continue; }
  if (!tr.title_chs || !/[\u4e00-\u9fff]/.test(tr.title_chs)) errs.push('title_chs missing/not Chinese');
  if (!tr.description || tr.description.length < 20) errs.push('description missing/too short');
  const t = tr.translations || {};
  for (const it of items) {
    const zh = t[String(it.i)];
    if (!zh) { errs.push(`block ${it.i} untranslated`); continue; }
    const letters = it.text.replace(/\]\([^)]*\)|https?:\/\/\S+|`[^`]*`/g, '');
    if (/[A-Za-z\u3040-\u30ff]{3,}/.test(letters) && !/[\u4e00-\u9fff]/.test(zh) && it.kind !== 'markdown') errs.push(`block ${it.i} has no Chinese`);
    for (const m of it.text.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) if (!zh.includes(m[1])) errs.push(`block ${it.i} lost link ${m[1].slice(0, 50)}`);
  }
  if (errs.length) { bad++; console.log(`✗ ${id} (${errs.length})`); errs.slice(0, 10).forEach((e) => console.log('   ', e)); }
  else console.log(`✓ ${id} ${items.length} blocks`);
}
process.exit(bad ? 1 : 0);
