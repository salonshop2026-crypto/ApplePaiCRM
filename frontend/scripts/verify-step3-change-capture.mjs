import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const sql = await fs.readFile(new URL('../../supabase/migrations/20261125_step3_legacy_change_capture.sql', import.meta.url), 'utf8');

assert.match(sql, /create table if not exists salon_v2\.legacy_change_queue/i);
assert.match(sql, /source_operation_code text not null check \(source_operation_code in \('INSERT','UPDATE','DELETE'\)\)/i);
assert.match(sql, /alter table salon_v2\.legacy_change_queue enable row level security/i);
assert.match(sql, /alter table salon_v2\.legacy_change_queue force row level security/i);
assert.match(sql, /revoke all on salon_v2\.legacy_change_queue from anon, authenticated/i);
assert.match(sql, /after insert or update or delete on public\.%I/i);
assert.match(sql, /exception when others then[\s\S]*raise warning/i);
assert.match(sql, /if tg_op = 'DELETE' then[\s\S]*return old/i);
assert.match(sql, /return new/i);
assert.doesNotMatch(sql, /(?:delete|update|truncate)\s+(?:from\s+)?public\./i, 'Capture migration must not mutate legacy rows');
assert.doesNotMatch(sql, /insert into salon_v2\.(?!legacy_change_queue)/i, 'Capture migration must not dual-write before replay is verified');

console.log('Step 3 change-capture checks passed: append-only queue, all public tables, non-blocking trigger failures.');
