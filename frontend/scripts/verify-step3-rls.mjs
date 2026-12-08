import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const schemaSql = await fs.readFile(new URL('../../supabase/migrations/20261122_step3_parallel_salon_v2_schema.sql', import.meta.url), 'utf8');
const rlsSql = await fs.readFile(new URL('../../supabase/migrations/20261124_step3_salon_v2_rls.sql', import.meta.url), 'utf8');

const tables = [...schemaSql.matchAll(/^create table salon_v2\.(\w+)/gm)].map(match => match[1]);
assert.equal(tables.length, 49, 'Expected all 49 salon_v2 tables in the base schema');

assert.match(rlsSql, /alter table salon_v2\.%I enable row level security/i);
assert.match(rlsSql, /alter table salon_v2\.%I force row level security/i);
assert.match(rlsSql, /create policy owner_admin_all/i);
assert.match(rlsSql, /grant usage on schema salon_v2 to anon, authenticated/i);
assert.doesNotMatch(rlsSql, /grant\s+(?:all|insert|update|delete)[^;]*\s+to\s+anon/i, 'Anonymous users must remain read-only');
assert.doesNotMatch(rlsSql, /alter\s+table\s+public\./i, 'The RLS phase must not alter legacy public tables');
assert.doesNotMatch(rlsSql, /(?:delete|truncate|drop\s+table)\s+(?:from\s+)?salon_v2\./i, 'The RLS phase must not delete migrated data');

for (const helper of [
  'current_staff_member_id',
  'current_customer_id',
  'can_manage_branch',
  'can_work_in_branch',
  'can_manage_appointment',
  'can_read_appointment',
]) {
  assert.match(rlsSql, new RegExp(`create or replace function salon_v2\\.${helper}\\(`, 'i'));
  assert.match(rlsSql, new RegExp(`revoke all on function salon_v2\\.${helper}\\(`, 'i'));
}

assert.doesNotMatch(
  rlsSql,
  /create policy staff_appointment_read[\s\S]*?exists\s*\(\s*select 1 from salon_v2\.appointment_services/i,
  'Appointment policies must use security-definer helpers instead of recursive cross-table RLS checks',
);

for (const highRiskTable of [
  'user_profiles',
  'customers',
  'private_documents',
  'appointments',
  'appointment_payments',
  'store_orders',
  'store_order_payments',
  'audit_logs',
]) {
  assert.ok(rlsSql.includes(`salon_v2.${highRiskTable}`), `Missing explicit policy coverage for ${highRiskTable}`);
}

for (const unsafeSelfWrite of [
  /user_profile_self_(?:manage|write)/i,
  /customer_self_(?:manage|write)/i,
  /staff_attendance_self_(?:manage|write)/i,
]) {
  assert.doesNotMatch(rlsSql, unsafeSelfWrite, 'Sensitive self-service writes must wait for restricted RPCs');
}

console.log(`Step 3 RLS static checks passed: ${tables.length} tables forced behind RLS; anonymous access is read-only.`);
