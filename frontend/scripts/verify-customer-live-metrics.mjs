import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const assertIncludes = (source, expected, label) => {
  if (!source.includes(expected)) throw new Error(`Missing ${label}: ${expected}`);
};

const context = read('src/contexts/CustomersContext.tsx');
const page = read('src/pages/Customers.tsx');
const migration = read('../supabase/migrations/20261211_customer_live_business_metrics.sql');
const reusableSchema = read('supabase_schema.sql');

assertIncludes(context, "supabase.rpc('get_customer_live_metrics'", 'live metrics RPC call');
assertIncludes(context,
  "['customers', 'appointments', 'tally_items', 'store_orders']",
  'customer and business record realtime invalidation',
);
assertIncludes(context, 'pollIntervalMs: 60_000', 'missed-event resync');
assertIncludes(page, 'completedOrdersCount', 'admin completed order metric');
assertIncludes(page, 'cancelledOrdersCount', 'admin cancelled order metric');
assertIncludes(page, 'isAdmin &&', 'admin-only order metrics guard');
assertIncludes(migration, 'create or replace function public.get_customer_live_metrics', 'database read model');
assertIncludes(migration, "appointment.status = 'completed'", 'completed visit calculation');
assertIncludes(migration, "store_order.order_status = 'cancelled'", 'cancelled order calculation');
assertIncludes(migration, 'grant execute on function public.get_customer_live_metrics(bigint) to authenticated', 'RPC authorization');
assertIncludes(migration, "array['customers', 'appointments', 'tally_items', 'store_orders']", 'realtime publication contract');
assertIncludes(reusableSchema, 'create or replace function public.get_customer_live_metrics', 'future-project schema RPC');
assertIncludes(reusableSchema, 'add column if not exists customer_id uuid', 'future-project order/customer linkage');
assertIncludes(reusableSchema, 'add column if not exists paid_amount', 'future-project appointment payment field');

console.log('Customer live metrics verification passed.');
