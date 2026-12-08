// Runs real PostgreSQL/PLpgSQL in an isolated in-memory PGlite instance.
// Install @electric-sql/pglite in a temporary directory; set PAYMENT_TEST_ENGINE
// to its dist/index.js if it is not installed in the standard temporary location.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
const engine = process.env.PAYMENT_TEST_ENGINE || path.resolve(import.meta.dirname,'../node_modules/@electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(engine).href);
const db = new PGlite();
const admin = randomUUID(), manager = randomUUID(), staff = randomUUID(), other = randomUUID();
const legacy = randomUUID(), historicalReceipt = randomUUID();
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
  grant usage on schema auth to authenticated, anon;
  create table public.shops(id bigint primary key);
  create table public.profiles(id uuid primary key, role text, shop_id bigint, is_active boolean default true);
  create table public.staff_members(id uuid primary key, profile_user_id uuid, shop_id bigint, name text default 'Stylist');
  create table public.customers(id uuid primary key, shop_id bigint, pending_amount numeric(12,2));
  create function public.get_auth_user_role() returns text language sql stable security definer as $$select role from public.profiles where id=auth.uid() and is_active$$;
  create function public.is_admin() returns boolean language sql stable security definer as $$select coalesce(public.get_auth_user_role()='ADMIN',false)$$;
  create function public.current_authorized_shop_id() returns bigint language sql stable security definer as $$select shop_id from public.profiles where id=auth.uid() and is_active$$;
  create function public.current_staff_member_id() returns uuid language sql stable security definer as $$select id from public.staff_members where profile_user_id=auth.uid()$$;
  create table public.appointments(id uuid primary key default gen_random_uuid(), shop_id bigint not null, customer_id uuid,
    customer_name text, customer_phone text, employee_name text, staff_member_id uuid,
    service_names text[], service_ids integer[], appointment_date date default current_date, appointment_time time default localtime,
    status text default 'scheduled', total numeric(12,2) not null, updated_at timestamptz default now());
  create table public.tally_items(id uuid primary key default gen_random_uuid(), shop_id bigint not null,
    entry_date date default current_date, entry_time time default localtime, customer_name text, customer_phone text,
    staff_name text, services jsonb, total_cost numeric(12,2), payment_method text, payment_status text,
    payment_date date, upi_transaction_id text);
  insert into public.shops values(1),(2);
  insert into auth.users values('${admin}'),('${manager}'),('${staff}'),('${other}');
  insert into public.profiles values('${admin}','ADMIN',1,true),('${manager}','MANAGER',1,true),
    ('${staff}','STAFF',1,true),('${other}','MANAGER',2,true);
  insert into public.staff_members(id,profile_user_id,shop_id) values('${staff}','${staff}',1);
  insert into public.appointments(id,shop_id,total,status,customer_name) values('${legacy}',1,500,'completed','Legacy');
  insert into public.tally_items(id,shop_id,total_cost,payment_method,payment_status)
    values('${historicalReceipt}',1,200,'cash','completed');
  alter table public.appointments add column paid_amount numeric(12,2), add column payment_status text;
`);
const sql = fs.readFileSync(new URL('../../supabase/migrations/20261107_atomic_appointment_payments.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // Migration must be safe to rerun without resetting review flags.
const priceSql = fs.readFileSync(new URL('../../supabase/migrations/20261224_appointment_final_price.sql', import.meta.url), 'utf8');
await db.exec(priceSql);
await db.exec(priceSql);
await db.exec(`grant select,insert,update,delete on public.appointments, public.tally_items to authenticated;`);
async function asUser(id) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec('set role authenticated');
}
async function appointment(total = 500, branch = 1, staffId = staff) {
  await db.exec('reset role');
  const id = randomUUID();
  await db.query("insert into public.appointments(id,shop_id,total,customer_name,service_names,staff_member_id) values($1,$2,$3,'Customer',array['Haircut'],$4)", [id, branch, total, staffId]);
  return id;
}
async function pay(id, amount, expected, method = 'cash', request = randomUUID()) {
  const { rows } = await db.query('select public.record_appointment_payment($1::uuid,$2::numeric,$3::text,$4::uuid,$5::numeric,null::text) as result', [id, amount, method, request, expected]);
  return rows[0].result;
}
async function adjustPrice(id, shop, expected, final, reason = 'Walk-in discount') {
  const { rows } = await db.query('select public.adjust_appointment_final_price($1::uuid,$2::integer,$3::numeric,$4::numeric,$5::text) as result', [id, shop, expected, final, reason]);
  return rows[0].result;
}
let checks = 0;
const check = condition => { assert.ok(condition); checks++; };
const reject = async (fn, pattern) => { await assert.rejects(fn, pattern); checks++; };
try {
  const hardened = (await db.query('select paid_amount,payment_status,payment_reconciliation_required from public.appointments where id=$1', [legacy])).rows[0];
  check(Number(hardened.paid_amount) === 0 && hardened.payment_status === 'pending' && hardened.payment_reconciliation_required === true);
  const id = await appointment(); await asUser(manager);
  const request = randomUUID();
  const first = await pay(id, 200, 0, 'cash', request);
  check(Number(first.paid_amount) === 200 && first.payment_status === 'partial');
  const repeated = await pay(id, 200, 200, 'cash', request);
  check(Number(repeated.paid_amount) === 200);
  await reject(() => pay(id, 201, 200, 'cash', request), /different payment/);
  await reject(() => pay(id, 50, 0), /balance changed/);
  await reject(() => pay(id, 301, 200), /exceeds/);
  check(Number((await pay(id, 0, 200, 'pending')).paid_amount) === 200);
  const final = await pay(id, 300, 200, 'card');
  check(Number(final.paid_amount) === 500 && final.payment_status === 'completed');
  await reject(() => pay(id, 1, 500), /exceeds/);
  await db.exec('reset role');
  const ledger = (await db.query('select sum(total_cost) as amount,count(*) as receipts from public.tally_items where appointment_id=$1 and payment_status=\'completed\'', [id])).rows[0];
  check(Number(ledger.amount) === 500 && Number(ledger.receipts) === 2);
  check(Number((await db.query("select count(*) as n from public.tally_items where appointment_id=$1 and payment_status='pending'", [id])).rows[0].n) === 0);
  const crossBranch = await appointment(100, 2); await asUser(manager);
  await reject(() => pay(crossBranch, 100, 0), /Not authorized/);
  await asUser(randomUUID());
  await reject(() => pay(id, 1, 500), /Not authorized/);
  await db.exec('reset role');
  await db.query('update public.profiles set is_active=false where id=$1', [manager]);
  await asUser(manager);
  await reject(() => pay(id, 1, 500), /Not authorized/);
  await db.exec('reset role');
  await db.query('update public.profiles set is_active=true where id=$1', [manager]);
  const own = await appointment(100); await asUser(staff);
  check(Number((await pay(own, 20, 0)).paid_amount) === 20);
  const another = await appointment(100, 1, randomUUID()); await asUser(staff);
  await reject(() => pay(another, 10, 0), /Not authorized/);
  await asUser(manager);
  await reject(() => db.query('update public.appointments set paid_amount=1 where id=$1', [id]), /payment operation/);
  await reject(() => db.query("update public.tally_items set total_cost=1 where appointment_id=$1", [id]), /immutable|payment operation/);
  await reject(() => db.query("insert into public.tally_items(shop_id,total_cost,payment_status,payment_method) values(1,10,'completed','cash')"), /payment operation/);
  await reject(() => db.query('update public.appointments set total=100 where id=$1', [id]), /reconcile any refund/);
  await reject(() => db.query("update public.appointments set status='cancelled' where id=$1", [id]), /refund/);
  await reject(() => db.query('update public.appointments set shop_id=2 where id=$1', [id]), /another branch/);
  const contested = await appointment(100); await asUser(admin);
  const race = await Promise.allSettled([pay(contested, 40, 0), pay(contested, 40, 0)]);
  check(race.filter(result => result.status === 'fulfilled').length === 1);
  check(race.filter(result => result.status === 'rejected').length === 1);
  await reject(() => pay(contested, -1, 40), /Invalid/);
  await reject(() => pay(contested, 0, 40), /Invalid/);
  await reject(() => pay(contested, 1.234, 40), /Invalid/);
  await db.query('update public.appointments set total=120 where id=$1', [contested]);
  await db.exec('reset role');
  check(Number((await db.query("select total_cost from public.tally_items where appointment_id=$1 and payment_status='pending'", [contested])).rows[0].total_cost) === 80);
  const customerId = randomUUID(), customerAppointment = await appointment(100);
  await db.query('insert into public.customers(id,shop_id,pending_amount) values($1,1,100)', [customerId]);
  await db.query('update public.appointments set customer_id=$1 where id=$2', [customerId, customerAppointment]);
  await asUser(admin);
  await pay(customerAppointment, 40, 0);
  await db.exec('reset role');
  check(Number((await db.query('select pending_amount from public.customers where id=$1', [customerId])).rows[0].pending_amount) === 60);
  await asUser(admin); await pay(customerAppointment, 60, 40); await db.exec('reset role');
  check(Number((await db.query('select pending_amount from public.customers where id=$1', [customerId])).rows[0].pending_amount) === 0);
  await asUser(manager);
  await reject(() => pay(legacy, 10, 0), /reconciliation/);
  await asUser(admin);
  const reviewId = randomUUID();
  const review = async () => (await db.query("select public.reconcile_appointment_payment($1::uuid,$2::uuid[],'Verified original receipt', $3::uuid) as result", [legacy, [historicalReceipt], reviewId])).rows[0].result;
  check(Number((await review()).paid_amount) === 200);
  check(Number((await review()).paid_amount) === 200);
  check(Number((await pay(legacy, 300, 200)).paid_amount) === 500);
  const oldUnpaid = await appointment(100); await db.exec('reset role');
  await db.query('update public.appointments set payment_reconciliation_required=true where id=$1', [oldUnpaid]);
  await asUser(manager);
  await reject(() => db.query("select public.reconcile_appointment_payment($1::uuid,'{}'::uuid[],'Confirmed unpaid invoice',$2::uuid)", [oldUnpaid, randomUUID()]), /Only administrators/);
  await asUser(admin);
  check(Number((await db.query("select public.reconcile_appointment_payment($1::uuid,'{}'::uuid[],'Confirmed unpaid invoice',$2::uuid) as result", [oldUnpaid, randomUUID()])).rows[0].result.paid_amount) === 0);
  // A database exception after a receipt insert must roll back the whole operation.
  const failure = await appointment(100); await db.exec('reset role');
  await db.exec(`create function fail_test_receipt() returns trigger language plpgsql as $$begin if new.total_cost=13.37 then raise exception 'Injected receipt failure'; end if; return new; end$$;
    create trigger fail_test_receipt after insert on public.tally_items for each row execute function fail_test_receipt();`);
  await asUser(admin);
  await reject(() => pay(failure, 13.37, 0), /Injected receipt failure/);
  await db.exec('reset role');
  check(Number((await db.query('select paid_amount from public.appointments where id=$1', [failure])).rows[0].paid_amount) === 0);
  check(Number((await db.query('select count(*) as n from public.tally_items where appointment_id=$1', [failure])).rows[0].n) === 0);
  await db.exec(`create function fail_test_balance() returns trigger language plpgsql as $$begin if new.paid_amount=23.45 then raise exception 'Injected balance failure'; end if; return new; end$$;
    create trigger fail_test_balance after update on public.appointments for each row execute function fail_test_balance();`);
  await asUser(admin);
  await reject(() => pay(failure, 23.45, 0), /Injected balance failure/);
  await db.exec('reset role');
  check(Number((await db.query('select count(*) as n from public.tally_items where appointment_id=$1', [failure])).rows[0].n) === 0);
  const discounted = await appointment(600); await asUser(staff);
  check(Number((await adjustPrice(discounted, 1, 600, 500)).total) === 500);
  check(Number((await pay(discounted, 500, 0)).paid_amount) === 500);
  await db.exec('reset role');
  const discountedRow = (await db.query('select total,original_total,paid_amount,payment_status from public.appointments where id=$1', [discounted])).rows[0];
  check(Number(discountedRow.original_total) === 600 && Number(discountedRow.total) === 500
    && Number(discountedRow.paid_amount) === 500 && discountedRow.payment_status === 'completed');
  check(Number((await db.query("select count(*) as n from public.tally_items where appointment_id=$1 and payment_status='pending'", [discounted])).rows[0].n) === 0);
  check(Number((await db.query('select count(*) as n from public.appointment_price_adjustments where appointment_id=$1 and original_total=600 and final_total=500', [discounted])).rows[0].n) === 1);
  const paidBeforeDiscount = await appointment(600); await asUser(manager);
  await pay(paidBeforeDiscount, 200, 0);
  check((await adjustPrice(paidBeforeDiscount, 1, 600, 200)).payment_status === 'completed');
  await db.exec('reset role');
  check(Number((await db.query("select count(*) as n from public.tally_items where appointment_id=$1 and payment_status='pending'", [paidBeforeDiscount])).rows[0].n) === 0);
  const changedServices = await appointment(600); await asUser(manager);
  await adjustPrice(changedServices, 1, 600, 500);
  await db.query('update public.appointments set service_ids=array[1,2], total=700 where id=$1', [changedServices]);
  await db.exec('reset role');
  check((await db.query('select original_total from public.appointments where id=$1', [changedServices])).rows[0].original_total === null);
  const notAssigned = await appointment(300, 1, randomUUID()); await asUser(staff);
  await reject(() => adjustPrice(notAssigned, 1, 300, 250), /Not authorized/);
  const otherBranchPrice = await appointment(300, 2); await asUser(manager);
  await reject(() => adjustPrice(otherBranchPrice, 2, 300, 250), /Not authorized/);
  await reject(() => adjustPrice(discounted, 1, 600, 400), /price changed/);
  await reject(() => adjustPrice(discounted, 1, 500, 400), /lower than money already received/);
  await db.exec("select set_config('request.jwt.claim.sub','',false); set role anon;");
  await reject(() => pay(id, 1, 0), /permission denied/);
  await reject(() => adjustPrice(discounted, 1, 500, 450), /permission denied/);
  console.log(`Isolated PostgreSQL payment checks passed: ${checks}/${checks}. No live database accessed.`);
} finally { await db.close(); }
