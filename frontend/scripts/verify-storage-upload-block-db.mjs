import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema storage;
    create table storage.objects (id integer primary key, bucket_id text not null);
    insert into storage.objects values (1, 'styles-showcase'), (2, 'private_documents');
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
    create policy existing_client_access on storage.objects
      for all to anon, authenticated using (true) with check (true);
  `);
  await db.exec(fs.readFileSync(new URL('../../supabase/migrations/20261129_block_client_storage_uploads.sql', import.meta.url), 'utf8'));
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    assert.equal((await db.query('select count(*)::int as n from storage.objects')).rows[0].n >= 1, true);
    await assert.rejects(() => db.exec("insert into storage.objects values (3, 'styles-showcase')"), /row-level security/i);
    assert.equal((await db.query("update storage.objects set bucket_id='services' where id=2 returning id")).rows.length, 0);
    assert.equal((await db.query('select bucket_id from storage.objects where id=2')).rows[0].bucket_id, 'private_documents');
    await db.exec('reset role');
  }
  await db.exec('set role authenticated; delete from storage.objects where id=1; reset role;');
  assert.equal((await db.query('select count(*)::int as n from storage.objects')).rows[0].n, 1);
  console.log('Supabase Storage browser-upload policy checks passed: reads and cleanup remain possible; inserts and overwrites are blocked.');
} finally {
  await db.close();
}
