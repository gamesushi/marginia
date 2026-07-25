// Clone margin DB: local Docker (127.0.0.1:54322) -> cloud Supabase.
// Modes: backup | clone | verify
// Usage: node scripts/clone-local-to-cloud.mjs <mode>
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import pg from 'pg';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const LOCAL = { host: '127.0.0.1', port: 54322, user: 'postgres', password: 'postgres', database: 'postgres' };
// Cloud direct host is IPv6-only in some regions; route through the Supabase
// session-mode pooler (IPv4, port 5432) which is reachable from anywhere.
const CLOUD = {
  host: 'aws-0-ap-southeast-1.pooler.supabase.com', port: 5432,
  user: 'postgres.qnupcuvfdqiyfdclhown',
  password: process.env.CLOUD_PW || 'bcAr2tiOjvkrM4Qk', database: 'postgres',
  ssl: { rejectUnauthorized: false },
};
const BACKUP_DIR = '/tmp/cloud_backup';

// FK-safe ordering. DELETE children first; INSERT parents first.
const TABLES = [
  'auth.users', 'auth.identities',
  'storage.buckets', 'storage.objects',
  'public.profiles', 'public.documents', 'public.chapters', 'public.paragraphs',
  'public.annotations', 'public.annotation_replies',
  'public.wiki_spaces', 'public.wiki_revisions', 'public.wiki_pages',
  'public.collections', 'public.collection_items',
  'public.follows', 'public.likes', 'public.activity_feeds',
  'public.notifications', 'public.reading_progress',
];
const DELETE_ORDER = [
  'auth.identities', 'public.annotation_replies', 'public.annotations',
  'public.reading_progress', 'public.collection_items', 'public.collections',
  'public.follows', 'public.likes', 'public.activity_feeds', 'public.notifications',
  'public.paragraphs', 'public.chapters', 'public.wiki_revisions',
  'public.wiki_pages', 'public.wiki_spaces', 'public.documents',
  'public.profiles', 'storage.objects', 'storage.buckets', 'auth.users',
];
const INSERT_ORDER = [...TABLES]; // parents first already

async function cols(client, schema, table) {
  const r = await client.query(
    `select column_name, data_type, udt_name, is_generated from information_schema.columns
     where table_schema=$1 and table_name=$2 order by ordinal_position`,
    [schema, table]
  );
  return r.rows.filter(c => (c.is_generated || 'NEVER') === 'NEVER'); // skip generated columns (e.g. auth.users.confirmed_at)
}

function castFor(udt) {
  if (udt === 'json' || udt === 'jsonb') return '::jsonb';
  if (udt.startsWith('_')) return `::${udt.slice(1)}[]`;
  return '';
}
function serialize(val, udt) {
  if (val === null || val === undefined) return null;
  if (udt === 'json' || udt === 'jsonb') return JSON.stringify(val);
  return val;
}

async function backup(client) {
  mkdirSync(BACKUP_DIR, { recursive: true });
  for (const t of TABLES) {
    const [schema, table] = t.split('.');
    const cs = await cols(client, schema, table);
    const r = await client.query(`select * from ${t}`);
    const file = join(BACKUP_DIR, `${t.replace('.', '_')}.json`);
    writeFileSync(file, JSON.stringify({ columns: cs.map(c => ({ name: c.column_name, udt: c.udt_name })), rows: r.rows }));
    console.log(`BACKUP ${t}: ${r.rows.length} rows -> ${file}`);
  }
}

async function copyTable(local, cloud, t) {
  const [schema, table] = t.split('.');
  const cs = await cols(local, schema, table);
  const r = await local.query(`select * from ${t}`);
  const rows = r.rows;
  if (rows.length === 0) { console.log(`COPY ${t}: 0 rows (skip)`); return; }
  const colNames = cs.map(c => c.column_name);
  const colList = colNames.map(c => `"${c}"`).join(',');
  const onConflict = (t === 'public.profiles' || t === 'storage.buckets' || t === 'storage.objects') ? ' on conflict ("id") do nothing' : '';
  const nCols = colNames.length;
  // Multi-row VALUES batches; stay well below the 65535-parameter limit.
  const BATCH = Math.max(1, Math.min(500, Math.floor(30000 / nCols)));
  let done = 0;
  const t0 = Date.now();
  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH);
    const params = [];
    const tuples = slice.map((row, ri) => {
      const parts = colNames.map((cn, ci) => {
        params.push(serialize(row[cn], cs[ci].udt_name));
        return `$${ri * nCols + ci + 1}${castFor(cs[ci].udt_name)}`;
      });
      return `(${parts.join(',')})`;
    });
    const sql = `insert into ${t} (${colList}) values ${tuples.join(',')}${onConflict}`;
    await cloud.query(sql, params);
    done += slice.length;
    if (done % 10000 < BATCH || done === rows.length) {
      const secs = ((Date.now() - t0) / 1000).toFixed(0);
      console.log(`  ${t}: ${done}/${rows.length} (${secs}s)`);
    }
  }
  console.log(`COPY ${t}: ${done} rows OK`);
}

async function clone(local, cloud, { resume = false } = {}) {
  if (!resume) {
    for (const t of DELETE_ORDER) {
      try { const r = await cloud.query(`delete from ${t}`); console.log(`CLEAR ${t}: ${r.rowCount}`); }
      catch (e) { console.log(`CLEAR ${t} ERR: ${e.message}`); }
    }
  }
  for (const t of INSERT_ORDER) {
    if (resume) {
      const [a, b] = await Promise.all([
        local.query(`select count(*)::int as n from ${t}`),
        cloud.query(`select count(*)::int as n from ${t}`),
      ]);
      const ln = a.rows[0].n, cn = b.rows[0].n;
      if (ln === cn) { console.log(`SKIP ${t}: already ${cn}`); continue; }
      if (cn > 0) {
        // Disable FK triggers for the truncate to avoid circular-dependency errors
        // between wiki_pages <-> wiki_revisions.
        await cloud.query("set session_replication_role = 'replica'");
        await cloud.query(`delete from ${t}`);
        await cloud.query("set session_replication_role = 'origin'");
        console.log(`RESET ${t}: cleared partial ${cn}`);
      }
    }
    // auth.users INSERT fires Supabase's handle_new_user trigger which auto-creates
    // empty public.profiles rows. Clear those shells before copying the real profiles,
    // otherwise the profiles COPY hits a primary-key conflict.
    if (t === 'public.profiles') {
      await cloud.query('delete from public.profiles');
      console.log('CLEARED auto-created profiles shells');
    }
    // wiki_pages <-> wiki_revisions form a circular FK; defer FK checks for the whole copy.
    await cloud.query("set session_replication_role = 'replica'");
    try {
      await copyTable(local, cloud, t);
    } finally {
      await cloud.query("set session_replication_role = 'origin'");
    }
  }
}

async function verify(local, cloud) {
  for (const t of TABLES) {
    const a = await local.query(`select count(*)::int as n from ${t}`);
    const b = await cloud.query(`select count(*)::int as n from ${t}`);
    const ok = a.rows[0].n === b.rows[0].n;
    console.log(`${ok ? 'OK ' : 'DIFF'} ${t}: local=${a.rows[0].n} cloud=${b.rows[0].n}`);
  }
}

const mode = process.argv[2] || 'clone';
const local = new pg.Client(LOCAL);
const cloud = new pg.Client(CLOUD);
await local.connect();
await cloud.connect();
console.log(`=== MODE: ${mode} ===`);
if (mode === 'backup') await backup(cloud);
else if (mode === 'clone') await clone(local, cloud);
else if (mode === 'resume') await clone(local, cloud, { resume: true });
else if (mode === 'verify') await verify(local, cloud);
await local.end();
await cloud.end();
console.log('=== DONE ===');
