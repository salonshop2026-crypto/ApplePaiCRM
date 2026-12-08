alter table public.purchases
  add column if not exists inventory_received_at timestamptz;
