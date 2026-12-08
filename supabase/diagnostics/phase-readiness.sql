-- READ ONLY: inspect structure, not customer/payment/stock data.
-- Run in the SQL editor for the intended project and retain the result.
-- This is a focused compatibility check, not proof of complete migration/RLS readiness.
with required(table_name, column_name, phase) as (values
  ('appointments','payment_status','2: payments'),
  ('appointments','paid_amount','2: payments'),
  ('appointments','payment_method','2: payments'),
  ('appointments','payment_reconciliation_required','2: payments'),
  ('inventory_items','is_archived','3: inventory'),
  ('inventory_items','stock_version','3: inventory'),
  ('inventory_items','stock_review_required','3: inventory'),
  ('inventory_in_use','closed_at','3: inventory'),
  ('purchases','is_archived','3: inventory'),
  ('purchases','stock_version','3: inventory'),
  ('purchases','inventory_received_at','3: inventory'),
  ('appointments','materials_used','3: inventory'),
  ('appointments','materials_revision','3: inventory'),
  ('appointments','materials_review_required','3: inventory'),
  ('inventory_stock_ledger','id','3: inventory'),
  ('store_orders','payment_collected_at','4: reporting'),
  ('appointments','booked_duration_minutes','5: bookings'),
  ('staff_members','credit_revision','staff credit'),
  ('staff_credit_requests','request_id','staff credit'),
  ('staff_directory','public_data','staff privacy'),
  ('homepage_promotional_banners','id','homepage content'),
  ('homepage_salon_spaces','id','homepage content'),
  ('user_notification_reads','user_id','notifications'),
  ('user_notification_dismissals','user_id','notifications')
)
select r.phase, r.table_name, r.column_name,
  case when c.column_name is null then 'MISSING' else 'PRESENT' end as status,
  c.data_type
from required r
left join information_schema.columns c on c.table_schema='public'
  and c.table_name=r.table_name and c.column_name=r.column_name
order by r.phase,r.table_name,r.column_name;

select routine_name,security_type from information_schema.routines
where routine_schema='public' and routine_name in
('record_staff_credit','reset_homepage_collection','reorder_homepage_collection',
 'get_public_staff_directory','get_shop_staff_counts');

select tablename from pg_publication_tables where pubname='supabase_realtime'
order by tablename;

select has_table_privilege('anon','public.staff_members','SELECT')
as anonymous_private_staff_select_must_be_false;
