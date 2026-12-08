import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (relativePath) => fs.readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');

const adminPages = [
  'src/pages/Index.tsx',
  'src/pages/Booking.tsx',
  'src/pages/Customers.tsx',
  'src/pages/Inventory.tsx',
  'src/pages/Purchases.tsx',
  'src/pages/Store.tsx',
  'src/pages/Shops.tsx',
  'src/pages/Schedule.tsx',
  'src/pages/AttendanceManagement.tsx',
  'src/pages/Tally.tsx',
  'src/pages/PaymentsTally.tsx',
  'src/pages/Reports.tsx',
  'src/pages/Expenses.tsx',
  'src/pages/profile.tsx',
  'src/pages/StylesManagement.tsx',
  'src/pages/HomepageContentManagement.tsx',
  'src/pages/PushNotificationsManagement.tsx',
  'src/pages/ServicesManagement.tsx',
];

for (const page of adminPages) {
  const source = read(page);
  assert.match(source, /min-w-0/, `${page} must allow tablet-width flex/grid children to shrink`);
}

const layout = read('src/components/Layout.tsx');
assert.match(layout, /overflow-x-clip min-w-0/, 'Admin layout must prevent page-level horizontal overflow');

const dashboard = read('src/pages/Index.tsx');
assert.match(dashboard, /hidden lg:grid lg:grid-cols-2/, 'Dashboard tablet and desktop views must show the two appointment windows');
assert.match(dashboard, /block lg:hidden/, 'Dashboard three-tab appointment view must remain limited to mobile widths');
assert.match(
  dashboard,
  /flex w-full flex-col items-stretch[\s\S]*?Reset to Today[\s\S]*?Stepper with Previous Day, Date Picker, and Next Day/,
  'Reset to Today must sit above the date stepper so tablet navigation cannot overflow',
);

const purchases = read('src/pages/Purchases.tsx');
assert.match(purchases, /block xl:hidden/, 'Purchase cards must remain available on tablet');
assert.match(purchases, /hidden xl:block overflow-hidden/, 'Wide purchase table must wait until desktop width');

const payments = read('src/pages/PaymentsTally.tsx');
assert.doesNotMatch(payments, /xl:grid-cols-10/, 'Payments Tally staff cards must not use a ten-column tablet grid');
assert.match(payments, /sticky top-0/, 'Payments Tally table header must remain at the top of its scroll region');
assert.match(payments, /sticky bottom-0/, 'Payments Tally total footer must remain visible in its scroll region');

const homepage = read('src/pages/HomepageContentManagement.tsx');
assert.doesNotMatch(homepage, /lg:grid-cols-12/, 'Homepage editor/preview split must not activate at tablet width');

const services = read('src/pages/ServicesManagement.tsx');
assert.doesNotMatch(services, /lg:grid-cols-5/, 'Service filters must not compress into five tablet columns');

const report = read('src/components/DownloadDataTab.tsx');
assert.doesNotMatch(report, /md:grid-cols-3 lg:grid-cols-6/, 'Report metrics must not compress into six tablet columns');

for (const page of ['Schedule.tsx', 'AttendanceManagement.tsx', 'Tally.tsx', 'Shops.tsx']) {
  assert.match(read(`src/pages/${page}`), /overflow-x-auto/, `${page} must protect wide tablet data with horizontal scrolling`);
}

console.log(`Admin tablet responsiveness checks passed: ${adminPages.length} tabs plus shared layout and dense data views.`);
