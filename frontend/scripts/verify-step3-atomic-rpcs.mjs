import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const sql = await fs.readFile(new URL('../../supabase/migrations/20261126_step3_atomic_write_rpcs.sql', import.meta.url), 'utf8');

for (const name of [
  'create_public_appointment',
  'create_public_store_order',
  'apply_inventory_adjustment',
  'record_staff_punch',
]) {
  assert.match(sql, new RegExp(`create or replace function salon_v2\\.${name}\\(`, 'i'));
  assert.match(sql, new RegExp(`revoke all on function salon_v2\\.${name}\\(`, 'i'));
}

assert.match(sql, /booking_request_key uuid unique/i);
assert.match(sql, /order_request_key uuid unique/i);
assert.match(sql, /where appointment\.booking_request_key = p_request_key/i);
assert.match(sql, /where store_order\.order_request_key = p_request_key/i);
assert.match(sql, /select appointment_record\.id, variant\.service_id, variant\.id/i);
assert.match(sql, /valid_item_count <> requested_item_count/i);
assert.match(sql, /for update/i);
assert.match(sql, /balance\.available_quantity \+ p_quantity_delta < 0/i);
assert.match(sql, /balance\.version_number <> p_expected_version/i);
assert.match(sql, /if auth\.uid\(\) is null or staff_id is null/i);
assert.doesNotMatch(sql, /alter table public\./i);
assert.doesNotMatch(sql, /(?:delete|truncate)\s+(?:from\s+)?salon_v2\./i);

console.log('Step 3 atomic RPC checks passed: idempotent booking/order, locked inventory and authenticated attendance.');
