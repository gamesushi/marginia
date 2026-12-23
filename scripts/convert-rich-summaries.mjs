/**
 * Convert line-delimited summaries in /tmp/rich-summaries-NNN.txt into
 * document-id keyed JSON for the corresponding rich-summary-inputs batch.
 * Usage: node scripts/convert-rich-summaries.mjs 7
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const n = Number(process.argv[2]);
if (!Number.isInteger(n) || n < 1) throw new Error('usage: node scripts/convert-rich-summaries.mjs <batch-number>');
const tag = String(n).padStart(3, '0');
const input = JSON.parse(readFileSync(new URL(`./rich-summary-inputs/batch-${tag}.json`, import.meta.url), 'utf8'));
const lines = readFileSync(`/tmp/rich-summaries-${tag}.txt`, 'utf8')
  .split('\n')
  .map((s) => s.trim())
  .filter(Boolean);

if (lines.length !== input.length) {
  throw new Error(`batch ${tag}: expected ${input.length} summaries, got ${lines.length}`);
}
const out = {};
for (let i = 0; i < input.length; i++) {
  const s = lines[i];
  if (s.length < 90 || s.length > 380) {
    throw new Error(`batch ${tag} index ${i} (${input[i].title}): length ${s.length} out of range`);
  }
  if (/:::lang|https?:\/\/|原文信息|本站为非官方/.test(s)) {
    throw new Error(`batch ${tag} index ${i}: noise in summary`);
  }
  out[input[i].id] = s;
}
mkdirSync(new URL('./rich-summary-outputs/', import.meta.url), { recursive: true });
writeFileSync(new URL(`./rich-summary-outputs/batch-${tag}.json`, import.meta.url), JSON.stringify(out, null, 2));
console.log(`batch ${tag}: ${Object.keys(out).length} summaries, avg ${Math.round(lines.reduce((a, b) => a + b.length, 0) / lines.length)} chars`);
