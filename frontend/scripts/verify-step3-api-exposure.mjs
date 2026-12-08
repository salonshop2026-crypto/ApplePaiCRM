import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const sql = await fs.readFile(new URL('../../supabase/migrations/20261127_step3_expose_salon_v2_api.sql', import.meta.url), 'utf8');
assert.match(sql, /alter role authenticator set pgrst\.db_schemas = 'public, graphql_public, salon_v2'/i);
assert.match(sql, /notify pgrst, 'reload config'/i);
assert.match(sql, /notify pgrst, 'reload schema'/i);
assert.match(sql, /alter role authenticator reset pgrst\.db_schemas/i);
assert.doesNotMatch(sql, /drop\s+(?:schema|table)/i);
assert.doesNotMatch(sql, /(?:delete|update|truncate)\s+/i);
console.log('Step 3 API exposure checks passed: existing schemas preserved, salon_v2 appended, rollback documented.');
