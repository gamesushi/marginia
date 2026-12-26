/**
 * cleanup-generic-ai-readers.mjs — 清理泛化 AI 读者号（为人物 Skill 批注让路）
 *
 * 清理对象（默认全部）：
 *   - ai_seed_* : 40 个泛化人设号，批注来自豆瓣短评与 40 条模板句（1662 条）
 *   - ai_value / ai_macro / ai_accounting / ai_behavior : 4 个泛化角色号（1016 条）
 * 保留：真人用户、ai_skill_* 人物 Skill 账号。
 *
 * 安全机制：
 *   1. 删除前把全部待删批注导出为 scripts/backups/generic-ai-annotations-<ts>.jsonl，可回滚
 *   2. documents/paragraphs.annotation_count 由数据库触发器 update_annotation_counts 自动维护
 *   3. 分批删除 annotations / profiles / auth.users
 *   4. --dry-run 只统计并输出预览，不写库
 *
 * 用法：
 *   node scripts/cleanup-generic-ai-readers.mjs --dry-run
 *   node scripts/cleanup-generic-ai-readers.mjs
 *   node scripts/cleanup-generic-ai-readers.mjs --keep-roles   # 只清 ai_seed_*
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const DRY_RUN = process.argv.includes('--dry-run');
const KEEP_ROLES = process.argv.includes('--keep-roles');
const ROLE_USERNAMES = ['ai_value', 'ai_macro', 'ai_accounting', 'ai_behavior'];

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
const BACKUP_ARG = process.argv.includes('--backup') ? process.argv[process.argv.indexOf('--backup') + 1] : null;
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
  global: {
    fetch: (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(15000) }),
  },
});

async function retry(fn, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { return await fn(); }
    catch (e) { if (i === tries - 1) throw e; }
  }
}
async function pool(items, limit, fn) {
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      await retry(() => fn(items[i], i));
    }
  });
  await Promise.all(workers);
}

async function fetchAll(table, select) {
  const out = [];
  for (let off = 0; off < 100000; off += 1000) {
    const { data, error } = await sb.from(table).select(select)
      .order('id', { ascending: true }).range(off, off + 999);
    if (error) throw new Error(`fetch ${table}: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function main() {
  console.log('target:', env.NEXT_PUBLIC_SUPABASE_URL, DRY_RUN ? '(DRY RUN)' : '(WRITE)');

  const profiles = await fetchAll('profiles', 'id,username,display_name,is_ai,annotations_count');
  const targets = profiles.filter((p) =>
    p.username.startsWith('ai_seed_') || (!KEEP_ROLES && ROLE_USERNAMES.includes(p.username))
  );
  if (!targets.length) {
    console.log('no generic AI profiles found — nothing to clean');
    return;
  }
  const targetIds = new Set(targets.map((p) => p.id));
  console.log(`generic AI profiles: ${targets.length} (${targets.filter(p => p.username.startsWith('ai_seed_')).length} ai_seed_*` +
    `${KEEP_ROLES ? '' : ` + ${targets.filter(p => ROLE_USERNAMES.includes(p.username)).length} role personas`})`);

  const annotations = BACKUP_ARG
    ? readFileSync(BACKUP_ARG, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    : (await fetchAll('annotations', '*')).filter((a) => targetIds.has(a.user_id));
  const docCount = {};
  for (const a of annotations) docCount[a.document_id] = (docCount[a.document_id] || 0) + 1;
  console.log(`annotations to delete: ${annotations.length} across ${Object.keys(docCount).length} documents`);
  console.log('profiles:', targets.map((p) => `${p.username}(${p.annotations_count})`).join(', '));

  if (DRY_RUN) {
    console.log('\n[DRY RUN] no changes made');
    return;
  }

  // 1) backup full rows for rollback (skip if resuming from an existing backup)
  let backupPath = BACKUP_ARG;
  if (!backupPath) {
    const backupDir = join(HERE, 'backups');
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backupPath = join(backupDir, `generic-ai-annotations-${stamp}.jsonl`);
    writeFileSync(backupPath, annotations.map((a) => JSON.stringify(a)).join('\n') + '\n');
  }
  console.log('backup:', backupPath);

  // 2) counters are maintained automatically by the DB trigger update_annotation_counts()
  console.log('counters: DB trigger handles annotation_count (no manual adjustment)');

  // 3) delete annotations per user (avoids giant IN + statement timeout)
  await pool(targets, 3, async (p) => {
    const { error } = await sb.from('annotations').delete().eq('user_id', p.id);
    if (error) throw new Error(`delete annotations for ${p.username}: ${error.message}`);
  });
  console.log(`deleted ~${annotations.length} annotations`);

  // 4) delete profiles + auth users
  await pool(targets, 4, async (p) => {
    const { error } = await sb.from('profiles').delete().eq('id', p.id);
    if (error) throw new Error(`delete profile ${p.username}: ${error.message}`);
    await sb.auth.admin.deleteUser(p.id).catch(() => {});
  });
  console.log(`deleted ${targets.length} profiles + auth users`);

  const { count: leftAnns } = await sb.from('annotations').select('id', { count: 'exact', head: true });
  const { data: aiLeft } = await sb.from('profiles').select('username').eq('is_ai', true);
  console.log('\n=== DONE ===');
  console.log('remaining annotations:', leftAnns);
  console.log('remaining AI profiles:', (aiLeft || []).map((p) => p.username).join(', '));
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
