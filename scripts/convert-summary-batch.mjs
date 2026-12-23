import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const batchNo = process.argv[2];
if (!batchNo) throw new Error('Usage: node scripts/convert-summary-batch.mjs <batchNo>');
const tag = String(batchNo).padStart(3, '0');
const input = JSON.parse(readFileSync(`scripts/summary-inputs/batch-${tag}.json`, 'utf8'));
const lines = readFileSync(`/tmp/summaries-${tag}.txt`, 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter(Boolean);

const out = {};
for (const line of lines) {
  const idx = line.indexOf('|');
  if (idx < 0) throw new Error(`Bad line: ${line}`);
  const i = Number(line.slice(0, idx));
  const summary = line.slice(idx + 1).trim();
  if (!Number.isInteger(i) || i < 0 || i >= input.length) throw new Error(`Bad index: ${i}`);
  if (!summary || summary.length < 20) throw new Error(`Too short summary at ${i}: ${summary}`);
  if (summary.includes(':::lang')) throw new Error(`Lang fence in summary at ${i}`);
  out[input[i].id] = summary;
}

const missing = input.filter((d) => !out[d.id]).map((d) => d.id);
if (missing.length) throw new Error(`Missing ${missing.length}: ${missing.join(', ')}`);
if (Object.keys(out).length !== input.length) throw new Error('Count mismatch');

mkdirSync('scripts/summary-outputs', { recursive: true });
writeFileSync(`scripts/summary-outputs/batch-${tag}.json`, JSON.stringify(out, null, 2), 'utf8');
console.log(`batch-${tag}: ${Object.keys(out).length}/${input.length} OK`);
