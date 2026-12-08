import assert from 'node:assert/strict';
import fs from 'node:fs';

const dashboard = fs.readFileSync(new URL('../src/pages/Index.tsx', import.meta.url), 'utf8');
const layout = fs.readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');

for (const title of [
  "Today's Apt Revenue",
  'Weekly Apt Revenue',
  'Monthly Apt Revenue',
  'Yearly Apt Revenue',
  "Today's Store Revenue",
  'Weekly Store Revenue',
  'Monthly Store Revenue',
  'Yearly Store Revenue',
]) assert.ok(dashboard.includes(title), `dashboard includes ${title}`);

assert.ok(dashboard.includes('{isAdmin && (') && dashboard.includes('Store Sales Revenue'), 'store revenue row is admin-only');
assert.ok(!dashboard.includes('View More Stats') && !dashboard.includes('Hide Extra Stats'), 'legacy hidden cards are removed');
assert.ok(dashboard.includes("item.paymentStatus === 'completed'") && dashboard.includes('collectionDay(item)'), 'appointment revenue uses completed persisted payments');
assert.ok(dashboard.includes("order.paymentStatus === 'completed'") && dashboard.includes("order.orderStatus !== 'cancelled'") && dashboard.includes('storeCollectionDay(order)'), 'store revenue uses completed non-cancelled persisted orders');
assert.ok(dashboard.includes('sameBranch(item, reportingShopId)') && dashboard.includes('sameBranch(order, reportingShopId)'), 'both revenue groups are branch-scoped');

assert.ok(layout.includes("Today's Appointments") && layout.includes('todayAppointmentsCount'), 'header exposes today appointment count');
assert.ok(layout.includes('Pending Payments') && layout.includes('pendingPaymentAmount'), 'header exposes pending payment amount');
assert.ok(layout.includes("'/manager/booking'") && layout.includes("'/admin/booking'"), 'appointment header card routes by role');
assert.ok(layout.includes("'/manager/tally'") && layout.includes("'/admin/tally'"), 'pending payment header card routes by role');

console.log('Admin/manager dashboard revenue rows and header status card checks passed.');
