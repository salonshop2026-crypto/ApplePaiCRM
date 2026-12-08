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
create table public.inventory_in_use(id uuid primary key default gen_random_uuid(),item_id uuid references inventory_items(id),shop_id bigint references shops(id),quantity integer,assigned_station text,opened_date date,notes text);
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
try{
await asUser(admin);
check((await row('inventory_items',oldItem)).stock_review_required===true);
await reject(()=>op('open',{itemId:oldItem,quantity:1,expectedVersion:0}),/physical-count/);
await op('review_item',{itemId:oldItem,stock:10,inUseStock:2,note:'Verified physical count',expectedVersion:0});
check((await row('inventory_items',oldItem)).stock_review_required===false);
await op('review_purchase',{purchaseId:oldPurchase,alreadyReceived:true,note:'Verified receipt already counted',expectedVersion:0});
check(Number((await row('inventory_items',oldItem)).stock)===10);
let product=await create(); const id=product.id;
check(Number(product.stock)===10);
const opening=randomUUID(),openPayload={itemId:id,quantity:3,expectedVersion:0};
await op('open',openPayload,1,opening);await op('open',openPayload,1,opening);
product=await row('inventory_items',id);check(Number(product.stock)===7&&Number(product.in_use_stock)===3);
await reject(()=>op('open',{...openPayload,quantity:4},1,opening),/Request ID/);
await reject(()=>op('open',openPayload),/Stock changed/);
await op('return',{recordId:opening,quantity:1,expectedQuantity:3});
check(Number((await row('inventory_items',id)).stock)===8);
await reject(()=>op('return',{recordId:opening,quantity:3,expectedQuantity:3}),/batch changed/);
await op('finish',{recordId:opening,quantity:2,expectedQuantity:2});
product=await row('inventory_items',id);check(Number(product.stock)===8&&Number(product.in_use_stock)===0);
await reject(()=>op('finish',{recordId:opening,quantity:2,expectedQuantity:2}),/batch changed/);

await reject(()=>op('create_item',{name:'Invalid',stock:-1}),/valid quantity/);
await reject(()=>op('create_item',{name:'Invalid',stock:1.0001}),/valid quantity/);
await reject(()=>op('create_item',{name:'Invalid',stock:1,price:1.001}),/two decimal/);
await reject(()=>op('create_item',{name:'Invalid',stock:1,minThreshold:-1}),/valid quantity/);
await reject(()=>op('edit_item',{itemId:id,stock:2,expectedVersion:product.stock_version}),/Explain/);
await asUser(manager);
await reject(()=>op('open',{itemId:id,quantity:99,expectedVersion:product.stock_version}),/Insufficient/);
await reject(()=>op('create_item',{name:'Forbidden',stock:2},2),/Not authorized/);
await reject(()=>db.query('update inventory_items set stock=99 where id=$1',[id]),/inventory operation/);
await reject(()=>db.query('delete from inventory_in_use where id=$1',[opening]),/inventory operation/);
await reject(()=>db.query('update purchases set paid_amount=0 where id=$1',[oldPurchase]),/inventory operation/);
await reject(()=>op('review_item',{itemId:id,stock:1,inUseStock:0,note:'Verified count',expectedVersion:product.stock_version}),/Administrator/);
await asUser(staff);await reject(()=>create(),/Staff cannot/);
await reject(()=>op('purchase_create',{}),/Staff cannot/);
await asUser(other);await reject(()=>op('open',{itemId:id,quantity:1,expectedVersion:product.stock_version}),/Not authorized/);
await asUser(admin);
// New appointments start with authoritative empty usage; historical rows need a baseline.
await db.exec('reset role');const appointment=randomUUID();
await db.query("insert into appointments(id,shop_id,total,staff_member_id)values($1,1,100,$2)",[appointment,staff]);
await asUser(staff);
const usageRequest=randomUUID(),usagePayload={appointmentId:appointment,expectedVersion:0,items:[{materialId:id,quantity:0.5,source:'available'}]};
await op('usage',usagePayload,1,usageRequest);await op('usage',usagePayload,1,usageRequest);
check(Number((await row('inventory_items',id)).stock)===7.5);
check((await row('appointments',appointment)).materials_used[0].quantity===0.5);
await reject(()=>op('usage',usagePayload),/usage changed/);
const clearRequest=randomUUID(),clearPayload={appointmentId:appointment,expectedVersion:1,items:[]};
await op('usage',clearPayload,1,clearRequest);await op('usage',clearPayload,1,clearRequest);
check(Number((await row('inventory_items',id)).stock)===8);
product=await row('inventory_items',id);const opened=randomUUID();
await op('open',{itemId:id,quantity:2,expectedVersion:product.stock_version},1,opened);
await op('usage',{appointmentId:appointment,expectedVersion:2,items:[{materialId:id,quantity:0.75,source:'in_use'}]});
check(Number((await row('inventory_items',id)).in_use_stock)===1.25);
check(Number((await row('inventory_in_use',opened)).quantity)===1.25);
await reject(()=>op('usage',{appointmentId:appointment,expectedVersion:3,items:[{materialId:id,quantity:1,source:'available'}]}),/Clear existing/);
await op('usage',{appointmentId:appointment,expectedVersion:3,items:[]});
check(Number((await row('inventory_items',id)).in_use_stock)===2);
await reject(()=>op('usage',{appointmentId:legacy,expectedVersion:0,items:[]}),/not assigned/);
await asUser(admin);
await reject(()=>op('usage',{appointmentId:legacy,expectedVersion:0,items:[]}),/Historical material/);
const beforeReview=Number((await row('inventory_items',id)).stock);
await op('review_usage',{appointmentId:legacy,expectedVersion:0,items:[{materialId:id,quantity:1,source:'available'}],note:'Verified historical usage baseline'});
check(Number((await row('inventory_items',id)).stock)===beforeReview);
await asUser(manager);
const line={productName:'Shampoo',inventoryItemId:id,quantity:4,rate:10,unit:'ml'};
const invoicePayload={invoiceNumber:'INV-1',supplierName:'Supplier',purchaseDate:'2026-10-29',items:[line],paidAmount:10,paymentMode:'Cash'};
const purchaseRequest=randomUUID();const created=await op('purchase_create',invoicePayload,1,purchaseRequest);await op('purchase_create',invoicePayload,1,purchaseRequest);
check(Number((await row('inventory_items',id)).stock)===beforeReview);
const inv=created.purchase;check(Number(inv.balance_amount)===30&&inv.inventory_received_at===null);
await reject(()=>op('purchase_create',invoicePayload),/already recorded/);
const payRequest=randomUUID(),payPayload={purchaseId:inv.id,amount:30,method:'UPI',expectedVersion:0};
await op('purchase_pay',payPayload,1,payRequest);await op('purchase_pay',payPayload,1,payRequest);
check(Number((await row('inventory_items',id)).stock)===beforeReview+4);
check((await row('purchases',inv.id)).inventory_received_at!==null);
await reject(()=>op('purchase_pay',{...payPayload,amount:1}),/Invoice changed/);
await reject(()=>op('purchase_edit',{purchaseId:inv.id,expectedVersion:1,items:[{...line,quantity:5}]}),/immutable/);
await reject(()=>op('purchase_archive',{purchaseId:inv.id,expectedVersion:1}),/cannot be deleted/);
await reject(()=>op('purchase_create',{...invoicePayload,invoiceNumber:'OVER',paidAmount:41}),/Invalid purchase/);
await reject(()=>op('purchase_create',{...invoicePayload,invoiceNumber:'UNIT',items:[{...line,unit:'pcs'}]}),/inventory product unit/);
await reject(()=>op('purchase_create',{...invoicePayload,invoiceNumber:'DUP',items:[line,line]}),/duplicate products/);
await asUser(admin); const crossProduct=await create('Other branch',10,2);
await reject(()=>op('purchase_create',{...invoicePayload,invoiceNumber:'CROSS',items:[{...line,inventoryItemId:crossProduct.id}]}),/not in this branch/);
await reject(()=>op('usage',{appointmentId:appointment,expectedVersion:4,items:[{materialId:crossProduct.id,quantity:1}]}),/unavailable/);
await asUser(manager);await reject(()=>op('transfer',{targetShopId:2,lines:[{itemId:id,quantity:1}]}),/Administrator/);
await asUser(admin);
const transfer=randomUUID(),transferPayload={targetShopId:2,lines:[{itemId:id,quantity:1.5}]};
const transferBefore=Number((await row('inventory_items',id)).stock);await op('transfer',transferPayload,1,transfer);await op('transfer',transferPayload,1,transfer);
const target=(await db.query("select * from inventory_items where shop_id=2 and name='Shampoo'")).rows[0];
check(Number((await row('inventory_items',id)).stock)===transferBefore-1.5&&Number(target.stock)===1.5);
await reject(()=>op('transfer',{targetShopId:2,lines:[{itemId:id,quantity:1},{itemId:id,quantity:1}]}),/duplicate/);
await reject(()=>op('transfer',{targetShopId:2,lines:[{itemId:id,quantity:999}]}),/insufficient/);
check(Number((await row('inventory_items',id)).stock)===transferBefore-1.5);
// An error after a stock write must roll the complete invoice, balance and journal back.
await db.exec('reset role');
await db.exec(`create function fail_receipt() returns trigger language plpgsql as $$begin if new.invoice_number='ROLLBACK' and new.inventory_received_at is not null then raise exception 'Injected receipt failure';end if;return new;end$$;
create trigger fail_receipt before update on purchases for each row execute function fail_receipt();`);
await asUser(admin);const rollbackId=randomUUID(),rollbackBefore=Number((await row('inventory_items',id)).stock);
await reject(()=>op('purchase_create',{...invoicePayload,invoiceNumber:'ROLLBACK',paidAmount:40},1,rollbackId),/Injected receipt failure/);
check(Number((await row('inventory_items',id)).stock)===rollbackBefore);
check(!(await row('purchases',rollbackId)));
await db.exec('reset role');check(Number((await db.query('select count(*) n from inventory_operation_requests where id=$1',[rollbackId])).rows[0].n)===0);
await db.exec('drop trigger fail_receipt on purchases');
await asUser(admin);
// Use the existing real store completion implementation, now under the shared stock lock.
const retail=(await op('create_item',{name:'Retail bottle',stock:5,unit:'pcs',price:100})).item;
await db.exec('reset role');const listing=randomUUID(),order=randomUUID();
await db.query("insert into store_products(id,shop_id,inventory_item_id,name,stock) values($1,1,$2,'Retail bottle',5)",[listing,retail.id]);
await db.query('insert into store_orders(id,shop_id) values($1,1)',[order]);
await db.query("insert into store_order_items(order_id,product_id,product_name,quantity) values($1,$2,'Retail bottle',2)",[order,listing]);
await asUser(manager);
await reject(()=>op('open',{itemId:retail.id,quantity:0.5,expectedVersion:0}),/whole sale units/);
await db.query("select * from set_store_order_status($1,'completed')",[order]);await db.query("select * from set_store_order_status($1,'completed')",[order]);
check(Number((await row('inventory_items',retail.id)).stock)===3);
check(Number((await row('store_products',listing)).stock)===3);
await reject(()=>db.query("select * from inventory_store_completion_impl($1,'completed')",[order]),/permission denied/);
check(Number((await db.query("select count(*) n from inventory_stock_ledger where item_id=$1 and action='store_completion'",[retail.id])).rows[0].n)===1);
await reject(()=>db.exec('delete from inventory_stock_ledger'),/permission denied/);
await reject(()=>db.query("update appointments set materials_used='[]' where id=$1",[legacy]),/material usage operation/);

await asUser(admin);
const publish=async(item,shop=1)=>db.query("select * from public.publish_store_product_from_inventory($1,$2,'Listing','Hair','Brand','','pcs',999,1,20,'','','active')",[shop,item]);
await rejectedPublish();
async function rejectedPublish(){
  await reject(()=>publish(id),/whole sale units/);
  await reject(()=>publish(crossProduct.id),/verified inventory product/);
}
const publishItem=(await op('create_item',{name:'Publish test',stock:4,unit:'pcs',price:20})).item;
const published=(await publish(publishItem.id)).rows[0];
check(Number(published.stock)===4); // Ignore forged browser stock 999.
await asUser(manager);
await reject(()=>db.query('update store_products set stock=100 where id=$1',[published.id]),/controlled by inventory/);
await reject(()=>db.query('update store_products set inventory_item_id=null where id=$1',[published.id]),/cannot be detached/);
await db.query("update store_products set name='Updated name' where id=$1",[published.id]);
check((await row('store_products',published.id)).name==='Updated name');
await asUser(staff);await reject(()=>publish(publishItem.id),/Not authorized/);
await asUser(admin);
// A historical receipt explicitly marked not counted is received just once.
await db.exec('reset role');const oldUnreceived=randomUUID();
await db.query("insert into purchases(id,shop_id,invoice_number,supplier_name,items,total_amount,paid_amount,balance_amount,stock_review_required) values($1,1,'OLD-UNRECEIVED','Supplier',$2,10,10,0,true)",[oldUnreceived,JSON.stringify([{inventoryItemId:id,productName:'Shampoo',quantity:1,rate:10,unit:'ml'}])]);
await asUser(admin);const oldBefore=Number((await row('inventory_items',id)).stock),oldReview=randomUUID(),oldPayload={purchaseId:oldUnreceived,alreadyReceived:false,note:'Original receipt and count verified',expectedVersion:0};
await op('review_purchase',oldPayload,1,oldReview);await op('review_purchase',oldPayload,1,oldReview);
check(Number((await row('inventory_items',id)).stock)===oldBefore+1);
// Two stale editors cannot overwrite one another, even when requests arrive together.
const contested=await create('Contested',5),racePayload={itemId:contested.id,quantity:4,expectedVersion:0};
const race=await Promise.allSettled([op('open',racePayload),op('open',racePayload)]);
check(race.filter(r=>r.status==='fulfilled').length===1&&race.filter(r=>r.status==='rejected').length===1);
check(Number((await row('inventory_items',contested.id)).stock)===1);
// A later invalid transfer line rolls back earlier line movements as well.
const rollbackA=await create('Transfer A',5),rollbackB=await create('Transfer B',0);
await reject(()=>op('transfer',{targetShopId:2,lines:[{itemId:rollbackA.id,quantity:1},{itemId:rollbackB.id,quantity:1}]}),/insufficient/);
check(Number((await row('inventory_items',rollbackA.id)).stock)===5);
check(Number((await db.query("select count(*) n from inventory_items where shop_id=2 and name='Transfer A'")).rows[0].n)===0);
const blank=(await op('create_item',{name:'Empty archived',stock:0})).item;await op('archive_item',{itemId:blank.id});check((await row('inventory_items',blank.id)).is_archived===true);
await reject(()=>op('archive_item',{itemId:id}),/empty, unlinked/);

const receivedInvoice=await row('purchases',inv.id),renamedProduct=await row('inventory_items',id);
await op('edit_item',{itemId:id,name:'Shampoo renamed',expectedVersion:renamedProduct.stock_version});
await op('purchase_edit',{purchaseId:inv.id,expectedVersion:receivedInvoice.stock_version,items:receivedInvoice.items,notes:'Verified metadata correction'});
check((await row('purchases',inv.id)).notes==='Verified metadata correction');
const unpaidProduct=await create('Unpaid invoice item',0);
await op('purchase_create',{...invoicePayload,invoiceNumber:'UNPAID',paidAmount:0,items:[{inventoryItemId:unpaidProduct.id,productName:'Unpaid invoice item',quantity:1,rate:10,unit:'ml'}]});
await reject(()=>op('archive_item',{itemId:unpaidProduct.id}),/empty, unlinked/);
const beforeCorrection=await row('inventory_items',contested.id);
const correctionNote=`Stock count corrected from ${beforeCorrection.stock} to 3`;
await op('edit_item',{itemId:contested.id,stock:3,reason:correctionNote,expectedVersion:beforeCorrection.stock_version});
check(Number((await row('inventory_items',contested.id)).stock)===3);
check((await db.query("select note from inventory_stock_ledger where item_id=$1 and action='edit_item' order by created_at desc limit 1",[contested.id])).rows[0].note===correctionNote);
await db.exec('reset role');await db.exec(sql);
check((await row('inventory_items',oldItem)).stock_review_required===false);
check((await row('purchases',oldPurchase)).stock_review_required===false);
check((await row('appointments',legacy)).materials_review_required===false);
await db.exec('reset role');await db.query('update profiles set is_active=false where id=$1',[manager]);await asUser(manager);await reject(()=>create(),/Not authorized/);
console.log('Inventory SQL checks passed:',checks);

}finally{await db.close();}
