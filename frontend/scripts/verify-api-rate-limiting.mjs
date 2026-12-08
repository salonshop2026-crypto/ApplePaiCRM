import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const handler=fs.readFileSync(new URL('../server-api/handler.ts',import.meta.url),'utf8');
const migration=fs.readFileSync(new URL('../../supabase/migrations/20261130_shared_api_rate_limits.sql',import.meta.url),'utf8');

assert.match(handler,/consume_api_rate_limit/);
assert.match(handler,/API_RATE_LIMITING_ENABLED/);
assert.match(handler,/createHash\('sha256'\)/);
assert.match(handler,/new ApiError\(429/);
assert.match(handler,/'Retry-After'/);
assert.match(migration,/on conflict \(rate_limit_key\) do update/i);
assert.match(migration,/security definer/i);
assert.match(migration,/enable row level security/i);
assert.match(migration,/revoke all on table public\.api_rate_limits from public, anon, authenticated/i);
assert.match(migration,/grant execute on function public\.consume_api_rate_limit\(text, integer, integer\) to service_role/i);

const db=new PGlite();
await db.exec('create role anon; create role authenticated; create role service_role;');
await db.exec(migration);
await db.exec('set role service_role;');
const key='a'.repeat(64);
const consume=async()=>{
  const {rows}=await db.query('select * from public.consume_api_rate_limit($1,$2,$3)',[key,2,60]);
  return rows[0];
};
assert.equal((await consume()).allowed,true);
assert.equal((await consume()).allowed,true);
const rejected=await consume();
assert.equal(rejected.allowed,false);
assert.ok(rejected.retry_after_seconds>=1&&rejected.retry_after_seconds<=60);
await assert.rejects(()=>db.query('select * from public.consume_api_rate_limit($1,$2,$3)',['plaintext-user-id',2,60]),/Invalid rate-limit parameters/);
await db.close();

console.log('Shared API rate-limit migration and server enforcement checks passed (isolated PostgreSQL execution).');
