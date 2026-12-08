import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const analyticsSource = fs.readFileSync(new URL('../src/utils/storeSalesAnalytics.ts', import.meta.url), 'utf8');
const contextSource = fs.readFileSync(new URL('../src/contexts/StoreContext.tsx', import.meta.url), 'utf8');
const pageSource = fs.readFileSync(new URL('../src/pages/Store.tsx', import.meta.url), 'utf8');
const exports = {};

function businessDay(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(+date)) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  return ['year', 'month', 'day'].map((key) => parts.find((part) => part.type === key)?.value).join('-');
}
const money = (value) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : 0;

vm.runInNewContext(ts.transpileModule(analyticsSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, {
  exports,
  require: (name) => {
    if (name === '@/utils/reporting') return { businessDay, money };
    if (name === '@/contexts/StoreContext') return {};
    throw new Error(`Unexpected import: ${name}`);
  },
});

const item = { productId: 'p1', productName: 'Shampoo', productImage: '', price: 500, quantity: 1 };
const orders = [
  { id: '1', orderDate: '2026-10-31T20:00:00.000Z', totalAmount: 500, paymentStatus: 'completed', orderStatus: 'completed', items: [item] },
  { id: '2', orderDate: '2026-11-18T08:00:00.000Z', totalAmount: 700, paymentStatus: 'pending', orderStatus: 'pending', items: [item] },
  { id: '3', orderDate: '2026-11-18T09:00:00.000Z', totalAmount: 900, paymentStatus: 'completed', orderStatus: 'cancelled', items: [item] },
  { id: '4', orderDate: '2025-11-18T09:00:00.000Z', totalAmount: 1000, paymentStatus: 'completed', orderStatus: 'completed', items: [item] },
];

const daily = exports.filterStoreOrdersByPeriod(orders, {
  timeframe: 'daily', selectedDate: '2026-11-01', selectedMonth: '11', selectedYear: '2026',
});
assert.deepEqual(Array.from(daily, (order) => order.id), ['1'], 'UTC timestamps must use the salon IST business day');

const empty = exports.filterStoreOrdersByPeriod(orders, {
  timeframe: 'daily', selectedDate: '2026-11-17', selectedMonth: '11', selectedYear: '2026',
});
assert.equal(empty.length, 0, 'an empty selected date must stay empty instead of falling back to all orders');

const monthly = exports.filterStoreOrdersByPeriod(orders, {
  timeframe: 'monthly', selectedDate: '2026-11-18', selectedMonth: '11', selectedYear: '2026',
});
assert.deepEqual(Array.from(monthly, (order) => order.id), ['1', '2', '3']);

const summary = exports.summarizeStoreSales(monthly);
assert.equal(summary.totalOrders, 3, 'all orders in the selected period remain visible in the order log');
assert.equal(summary.completedPayments, 1, 'cancelled and unpaid orders are not completed payments');
assert.equal(summary.totalRevenue, 500, 'revenue includes only completed, non-cancelled payments');
assert.equal(summary.averageOrderValue, 500, 'AOV divides paid revenue by paid orders');
assert.equal(summary.topSellingProducts[0].quantity, 1, 'top products derive only from paid orders');

assert.ok(!pageSource.includes('filteredAnalyticsOrders.length > 0 ? filteredAnalyticsOrders : orders'));
assert.ok(contextSource.includes('orderDate: row.created_at || new Date().toISOString()'));
assert.ok(contextSource.includes(".from('store_orders')") && contextSource.includes(".select('*, store_order_items(*)'"));
assert.ok(contextSource.includes("table: 'store_orders'") && contextSource.includes("table: 'store_order_items'"));
assert.ok(contextSource.includes("rpc('create_public_store_order'") && contextSource.includes("rpc('set_store_order_status'"));

console.log('Store sales analytics period filtering, paid revenue semantics, Supabase persistence, and realtime refresh checks passed.');
