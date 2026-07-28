import { createRequire } from 'node:module';
const require = createRequire('/Users/hebeihang/.workbuddy/binaries/node/workspace/node_modules/');
const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' });

try {
  // Find the auto-named FK constraint from documents.reviewed_by -> profiles.
  const { rows } = await pool.query(`
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.documents'::regclass
      AND confrelid = 'public.profiles'::regclass
      AND conname LIKE '%reviewed_by%';
  `);
  console.log('found constraints:', JSON.stringify(rows));
  for (const r of rows) {
    await pool.query(`ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS "${r.conname}"`);
    console.log('dropped', r.conname);
  }
  // Verify: how many documents->profiles FKs remain?
  const { rows: rem } = await pool.query(`
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.documents'::regclass
      AND confrelid = 'public.profiles'::regclass;
  `);
  console.log('remaining documents->profiles FKs:', JSON.stringify(rem));
} catch (e) {
  console.error('FAILED', e.message);
  process.exit(1);
} finally {
  await pool.end();
}
