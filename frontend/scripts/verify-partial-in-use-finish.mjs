import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const actor = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const item = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const record = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select '${actor}'::uuid $$;
    create function public.is_admin() returns boolean language sql as $$ select false $$;
    create function public.get_auth_user_role() returns text language sql as $$ select 'STAFF'::text $$;
    create function public.current_authorized_shop_id() returns bigint language sql as $$ select 2::bigint $$;
    create function public.lock_inventory_branches(bigint[]) returns void language sql as $$ select $$;
    create function public.inventory_quantity(numeric) returns numeric language plpgsql as $$
    begin if $1 is null or $1 <= 0 then raise exception 'Invalid quantity'; end if; return $1; end $$;
    create table public.inventory_items (
      id uuid primary key, shop_id bigint not null, name text not null,
      stock numeric not null, in_use_stock numeric not null,
      is_archived boolean not null default false, stock_review_required boolean not null default false,
      updated_at timestamptz
    );
    create table public.inventory_in_use (
      id uuid primary key, item_id uuid not null, shop_id bigint not null,
      quantity numeric not null, closed_at timestamptz
    );
    create table public.inventory_operation_requests (
      id uuid primary key, shop_id bigint not null, action text not null,
      payload jsonb not null, result jsonb not null, actor uuid not null
    );
    insert into public.inventory_items(id,shop_id,name,stock,in_use_stock)
      values ('${item}',2,'Hair serum',7,5);
    insert into public.inventory_in_use(id,item_id,shop_id,quantity)
      values ('${record}','${item}',2,5);
  `);
  const migration = readFileSync(new URL('../../supabase/migrations/20261220_partial_in_use_finish.sql', import.meta.url), 'utf8');
  await db.exec(migration);

  const call = (requestId, shopId, quantity, expected) => db.query(
    'select public.finish_inventory_in_use_units($1::uuid,$2::bigint,$3::uuid,$4::numeric,$5::numeric) as result',
    [requestId, shopId, record, quantity, expected],
  );
  const firstId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const first = await call(firstId, 2, 2, 5);
  assert.equal(Number(first.rows[0].result.remainingQuantity), 3);
  assert.equal(Number(first.rows[0].result.item.in_use_stock), 3);
  await call(firstId, 2, 2, 5); // retry must not consume twice
  let state = await db.query(`select i.stock, i.in_use_stock, u.quantity, u.closed_at
    from public.inventory_items i join public.inventory_in_use u on u.item_id=i.id where i.id='${item}'`);
  assert.equal(Number(state.rows[0].stock), 7);
  assert.equal(Number(state.rows[0].in_use_stock), 3);
  assert.equal(Number(state.rows[0].quantity), 3);
  assert.equal(state.rows[0].closed_at, null);

  await assert.rejects(call('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 2, 1, 5), /Opened batch changed/);
  await assert.rejects(call('ffffffff-ffff-4fff-8fff-ffffffffffff', 2, 4, 3), /Opened quantity is insufficient/);
  await assert.rejects(call('11111111-1111-4111-8111-111111111111', 3, 1, 3), /Not authorized for this branch/);
  await assert.rejects(call('22222222-2222-4222-8222-222222222222', 2, 1.5, 3), /whole number/);

  const last = await call('33333333-3333-4333-8333-333333333333', 2, 3, 3);
  assert.equal(Number(last.rows[0].result.remainingQuantity), 0);
  state = await db.query(`select i.stock, i.in_use_stock, u.quantity, u.closed_at
    from public.inventory_items i join public.inventory_in_use u on u.item_id=i.id where i.id='${item}'`);
  assert.equal(Number(state.rows[0].stock), 7);
  assert.equal(Number(state.rows[0].in_use_stock), 0);
  assert.notEqual(state.rows[0].closed_at, null);
  console.log('Partial in-use finish checks passed.');
} finally {
  await db.close();
}
