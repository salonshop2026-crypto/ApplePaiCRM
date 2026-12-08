import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const schemaSource = await fs.readFile(new URL('../../supabase/migrations/20261122_step3_parallel_salon_v2_schema.sql', import.meta.url), 'utf8');
const seedSql = await fs.readFile(new URL('../../supabase/migrations/20261123_step3_gspirit_data_seed.sql', import.meta.url), 'utf8');
const report = JSON.parse(await fs.readFile(new URL('../../step3_safety_backups/2026-11-05T09-13-44-652Z/data_migration_report.json', import.meta.url), 'utf8'));
const authUsers = JSON.parse(await fs.readFile(new URL('../../step3_safety_backups/2026-11-05T09-13-44-652Z/supabase/auth_users.json', import.meta.url), 'utf8'));

const schemaSql = schemaSource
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
for (const user of authUsers) {
  await db.query('insert into auth.users (id) values ($1) on conflict do nothing', [user.id]);
}

await db.exec(schemaSql);
await db.exec(seedSql);

for (const [tableName, expectedCount] of Object.entries(report.target_rows_planned)) {
  const result = await db.query(`select count(*)::int as count from salon_v2.${tableName}`);
  assert.equal(result.rows[0].count, expectedCount, `${tableName} row count mismatch`);
}

const legacyPublicTables = await db.query(`
  select count(*)::int as count
  from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
`);
assert.equal(legacyPublicTables.rows[0].count, 0, 'seed must not create or update public business tables');

const unresolvedAudit = await db.query(`
  select count(*)::int as count
  from salon_v2.audit_logs
  where action_code = 'migration_row_skipped'
`);
assert.equal(unresolvedAudit.rows[0].count, report.skipped_source_rows.length, 'skipped rows must remain represented in audit logs');

const adjustedAudit = await db.query(`
  select count(*)::int as count
  from salon_v2.audit_logs
  where action_code = 'migration_assignment_adjusted'
`);
assert.equal(adjustedAudit.rows[0].count, report.adjusted_source_rows.length, 'adjusted assignments must remain represented in audit logs');

await db.close();
console.log(`Step 3 data migration checks passed: ${report.total_target_rows_planned} target rows, ${report.skipped_source_rows.length} skipped and ${report.adjusted_source_rows.length} adjusted legacy exceptions audited.`);
