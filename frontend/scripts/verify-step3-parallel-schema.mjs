import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const sourceSql = await fs.readFile(new URL('../../supabase/migrations/20261122_step3_parallel_salon_v2_schema.sql', import.meta.url), 'utf8');
// PGlite does not bundle Supabase's pgcrypto/btree_gist extensions. The live
// migration retains them; the local structural test omits only extension setup
// and the single GiST exclusion constraint that depends on btree_gist.
const sql = sourceSql
  .replace(/^create extension if not exists (pgcrypto|btree_gist);\s*$/gm, '')
  .replace(/alter table salon_v2\.appointments\s+add constraint appointments_staff_time_no_overlap[\s\S]*?where \(primary_staff_member_id is not null and status_code not in \('cancelled','no_show'\)\);/m, '');
const db = new PGlite();

await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`);

await db.exec(sql);

const tables = await db.query(`
  select table_name
  from information_schema.tables
  where table_schema = 'salon_v2' and table_type = 'BASE TABLE'
  order by table_name
`);
assert.equal(tables.rows.length, 49, 'parallel schema must create all 49 target tables');

const publicTables = await db.query(`
  select count(*)::int as count
  from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
`);
assert.equal(publicTables.rows[0].count, 0, 'parallel migration must not create or replace public business tables');

for (const required of ['business_profile', 'branches', 'appointments', 'inventory_items', 'store_products', 'hero_banners']) {
  assert.ok(tables.rows.some((row) => row.table_name === required), `missing target table: ${required}`);
}

await db.close();
console.log('Step 3 parallel salon_v2 schema checks passed: 49 isolated tables, zero public business tables.');
