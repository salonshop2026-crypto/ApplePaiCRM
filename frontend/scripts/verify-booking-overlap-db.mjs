process.on('uncaughtException',error=>{console.error(error.message, error.where||'',error.position||'');process.exit(1);});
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
    service_names text[], appointment_date date default current_date, appointment_time time default localtime,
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

await db.exec(`alter table public.shops add column is_available boolean default true;
create table public.inventory_items(id uuid primary key default gen_random_uuid(),shop_id bigint references shops(id),name text not null,category text,brand text,sku text,unit text default 'pcs',stock integer default 0,in_use_stock integer default 0,min_threshold integer default 0,price numeric(12,2) default 0,cost numeric(12,2) default 0,image text,description text,supplier text,created_at timestamptz default now(),updated_at timestamptz default now());
create table public.inventory_in_use(id uuid primary key default gen_random_uuid(),item_id uuid references inventory_items(id),quantity integer,assigned_station text,opened_date date,notes text);
create table public.purchases(id uuid primary key default gen_random_uuid(),shop_id bigint references shops(id),invoice_number text,supplier_name text,supplier_phone text,supplier_email text,supplier_address text,purchase_date date,items jsonb,total_amount numeric(12,2),paid_amount numeric(12,2),balance_amount numeric(12,2),payment_status text,payment_mode text,payment_history jsonb,notes text,created_at timestamptz default now(),updated_at timestamptz default now());
create table public.store_products(id uuid primary key default gen_random_uuid(),shop_id bigint references shops(id),inventory_item_id uuid references inventory_items(id),name text,category text,brand text,price numeric,stock integer,status text default 'active',image text,description text,updated_at timestamptz default now());
create table public.store_orders(id uuid primary key default gen_random_uuid(),shop_id bigint,order_status text default 'pending',payment_status text default 'pending',created_at timestamptz default now(),updated_at timestamptz default now());
create table public.store_order_items(id uuid primary key default gen_random_uuid(),order_id uuid references store_orders(id),product_id uuid references store_products(id),product_name text,quantity integer);
`);
const migration=name=>fs.readFileSync(new URL('../../supabase/migrations/'+name,import.meta.url),'utf8');
await db.exec(migration('20261107_atomic_appointment_payments.sql'));
await db.exec(migration('20261101_inventory_store_product_link.sql'));
await db.exec(migration('20261105_live_store_completion_schema_repair.sql'));
const oldItem=randomUUID(),oldPurchase=randomUUID();
await db.query("insert into inventory_items(id,shop_id,name,unit,stock,in_use_stock)values($1,1,'Historical shampoo','ml',10,2)",[oldItem]);
await db.query("insert into purchases(id,shop_id,invoice_number,supplier_name,items,total_amount,paid_amount,balance_amount)values($1,1,'OLD','Supplier',$2,20,20,0)",[oldPurchase,JSON.stringify([{productName:'Historical shampoo',quantity:2,rate:10}])]);
const sql=migration('20261108_transactional_inventory.sql');await db.exec(sql);await db.exec(sql);
await db.exec('grant select,insert,update,delete on all tables in schema public to authenticated');
// Restore private grants after granting fixture business tables.
await db.exec('revoke all on inventory_operation_requests,appointment_material_entries from authenticated;revoke insert,update,delete on inventory_stock_ledger from authenticated');
async function asUser(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');}
async function op(action,payload,branch=1,request=randomUUID()){return (await db.query('select public.inventory_operation($1::uuid,$2::bigint,$3::text,$4::jsonb) result',[request,branch,action,JSON.stringify(payload)])).rows[0].result;}
let checks=0;
function check(value){assert.ok(value,`Inventory check ${checks+1} failed`);checks++;}
async function reject(fn,pattern){await assert.rejects(fn,pattern);checks++;}
async function row(table,id){return (await db.query('select * from '+table+' where id=$1',[id])).rows[0];}
async function create(name='Shampoo',stock=10,branch=1){return (await op('create_item',{name,stock,unit:'ml',cost:2,price:5,minThreshold:1},branch)).item;}

try {
await db.exec('reset role');await db.exec('create table services(id bigint primary key,shop_id bigint,duration_minutes integer);alter table appointments add column service_ids bigint[];');
await db.exec('insert into services values(1,1,60),(2,1,30),(3,2,60)');const secondStaff=randomUUID(),foreignStaff=randomUUID();
await db.query('insert into staff_members(id,shop_id)values($1,1),($2,2)',[secondStaff,foreignStaff]);
const sql=migration('20261110_assigned_booking_overlap_guard.sql');await db.exec(sql);await db.exec(sql);
async function book(time,stylist=staff,day='2026-12-01',ids=[1],branch=1){return (await db.query("insert into appointments(shop_id,staff_member_id,appointment_date,appointment_time,total,service_ids)values($1,$2,$3,$4,100,$5) returning *",[branch,stylist,day,time,ids])).rows[0];}
await asUser(manager);const first=await book('10:00');check(first.booked_duration_minutes===60);
await reject(()=>book('10:30'),/overlapping/);await reject(()=>book('09:30'),/overlapping/);await reject(()=>book('10:00'),/overlapping/);
check(!!(await book('11:00')).id);check(!!(await book('10:00',secondStaff)).id);
await reject(()=>book('10:00',foreignStaff),/belong to this branch/);
const unassigned=await book('10:00',null);check(unassigned.staff_member_id===null);
await reject(()=>db.query('update appointments set staff_member_id=$1 where id=$2',[staff,unassigned.id]),/overlapping/);
await db.query("update appointments set status='cancelled' where id=$1",[first.id]);check(!!(await book('10:00')).id);
await reject(()=>db.query("update appointments set status='scheduled' where id=$1",[first.id]),/overlapping/);
const overnight=await book('23:30',staff,'2026-12-02');await reject(()=>book('00:00',staff,'2026-12-03'),/overlapping/);
await db.exec('reset role');await db.exec('update services set duration_minutes=15 where id=1');await asUser(manager);
check((await row('appointments',overnight.id)).booked_duration_minutes===60);
await reject(()=>book('00:00',staff,'2026-12-03'),/overlapping/);
const race=await Promise.allSettled([book('14:00',staff,'2026-12-04'),book('14:00',staff,'2026-12-04')]);check(race.filter(r=>r.status==='fulfilled').length===1&&race.filter(r=>r.status==='rejected').length===1);
await db.query('update appointments set booked_duration_minutes=1 where id=$1',[overnight.id]);check((await row('appointments',overnight.id)).booked_duration_minutes===60);
console.log('Assigned booking overlap SQL checks passed:',checks);
}finally{await db.close();}
