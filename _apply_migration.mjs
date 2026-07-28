import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/Users/hebeihang/.workbuddy/binaries/node/workspace/node_modules/');
const { Pool } = require('pg');

const sql = readFileSync(
  new URL('./supabase/migrations/20260725000000_public_review.sql', import.meta.url),
  'utf8'
);

const pool = new Pool({
  connectionString: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
});

try {
  await pool.query(sql);
  // Verify
  const r = await pool.query(
    `SELECT
       (SELECT count(*) FROM information_schema.columns WHERE table_name='documents' AND column_name='status') AS has_status,
       (SELECT count(*) FROM information_schema.columns WHERE table_name='documents' AND column_name='category') AS has_category,
       (SELECT count(*) FROM pg_type WHERE typname='document_status') AS has_enum,
       (SELECT count(*) FROM profiles WHERE is_moderator) AS moderators,
       (SELECT count(*) FROM documents WHERE status='published') AS published_docs;`
  );
  console.log('APPLY OK:', JSON.stringify(r.rows[0], null, 2));
} catch (e) {
  console.error('APPLY FAILED:', e.message);
  process.exit(1);
} finally {
  await pool.end();
}
