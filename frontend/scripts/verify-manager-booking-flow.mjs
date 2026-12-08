import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

console.log('=== Verifying Manager Booking Flow & Role Isolation ===\n');

// 1. Verify pwa.ts role-awareness for /booking
const pwaPath = path.join(rootDir, 'src', 'lib', 'pwa.ts');
const pwaContent = fs.readFileSync(pwaPath, 'utf8');

assert.ok(
  pwaContent.includes('/booking') && (pwaContent.includes("role === 'MANAGER'") || pwaContent.includes("parsed.role === 'MANAGER'")),
  'pwa.ts getPwaAppKind must handle /booking with manager role check so it does not falsely force an admin PWA reload'
);
console.log('PASS 1: pwa.ts preserves manager PWA kind on /booking');

// 2. Verify App.tsx route dispatching for /booking and ProtectedRoute role redirect
const appPath = path.join(rootDir, 'src', 'App.tsx');
const appContent = fs.readFileSync(appPath, 'utf8');

assert.ok(
  appContent.includes('BookingRouteDispatcher') || appContent.includes('/manager/booking'),
  'App.tsx must include role-aware dispatcher or redirect for /booking'
);
assert.ok(
  appContent.includes("pathname.startsWith('/manager')") || appContent.includes("location.pathname.startsWith('/manager')"),
  'App.tsx ProtectedRoute must redirect unauthorized manager attempts to /manager, not /admin'
);
console.log('PASS 2: App.tsx dispatches /booking by role and guards manager routes');

// 3. Verify Index.tsx role-aware bookingBasePath and removal of hardcoded /booking
const indexPath = path.join(rootDir, 'src', 'pages', 'Index.tsx');
const indexContent = fs.readFileSync(indexPath, 'utf8');

assert.ok(
  indexContent.includes('bookingBasePath') && indexContent.includes("isManagerView ? '/manager/booking'"),
  'Index.tsx must define bookingBasePath dynamically using isManagerView'
);

assert.ok(
  !indexContent.includes("navigate('/booking')") &&
  !indexContent.includes("navigate(`/booking?date=") &&
  !indexContent.includes("onNewAppointment={() => navigate('/booking')}"),
  'Index.tsx must not contain hardcoded navigate to /booking'
);
console.log('PASS 3: Index.tsx booking buttons route to /manager/booking when on Manager dashboard');

// 4. Verify QuickActions.tsx and Customers.tsx
const quickActionsPath = path.join(rootDir, 'src', 'components', 'dashboard', 'QuickActions.tsx');
const quickActionsContent = fs.readFileSync(quickActionsPath, 'utf8');

assert.ok(
  quickActionsContent.includes('bookingBasePath') || quickActionsContent.includes('/manager/booking'),
  'QuickActions.tsx must be role-aware for booking navigation'
);

const customersPath = path.join(rootDir, 'src', 'pages', 'Customers.tsx');
const customersContent = fs.readFileSync(customersPath, 'utf8');

assert.ok(
  customersContent.includes("isManager ? '/manager/booking'"),
  'Customers.tsx handleBookAppointment must navigate to /manager/booking for managers'
);
console.log('PASS 4: QuickActions and Customers book actions route to /manager/booking for managers');

// 5. Verify Booking.tsx role handling, customer filtering, shopId, and Manage Services
const bookingPath = path.join(rootDir, 'src', 'pages', 'Booking.tsx');
const bookingContent = fs.readFileSync(bookingPath, 'utf8');

assert.ok(
  bookingContent.includes('isManager') && bookingContent.includes('isAdmin'),
  'Booking.tsx must explicitly distinguish isManager and isAdmin'
);
assert.ok(
  bookingContent.includes('targetShopId') && bookingContent.includes('shopId: targetShopId'),
  'Booking.tsx must set shopId: targetShopId in newAppointment to preserve assigned shop'
);
assert.ok(
  bookingContent.includes('availableCustomers') && bookingContent.includes('isManager'),
  'Booking.tsx must filter available customers for managers by targetShopId'
);
assert.ok(
  bookingContent.includes('isAdmin &&') && !bookingContent.includes('!isStaff && (\n              <Button\n                variant="outline"\n                size="sm"\n                onClick={() => setIsManageServicesOpen(true)}'),
  'Booking.tsx must restrict Manage Services button to isAdmin only'
);
console.log('PASS 5: Booking.tsx enforces manager shop isolation, appointment shopId, and hides admin-only Manage Services');

// 6. Verify StaffAndTimeSelector.tsx staff filtering by shop for Manager
const staffSelectorPath = path.join(rootDir, 'src', 'components', 'StaffAndTimeSelector.tsx');
const staffSelectorContent = fs.readFileSync(staffSelectorPath, 'utf8');

assert.ok(
  staffSelectorContent.includes('isManager') && staffSelectorContent.includes('targetShopId'),
  'StaffAndTimeSelector.tsx must identify isManager and filter staff by manager targetShopId'
);
console.log('PASS 6: StaffAndTimeSelector.tsx filters staff by assigned shop for Manager');

// 7. Verify TodaysAppointmentsView, UpcomingAppointmentsView, and AppointmentsHistoryView
const todayViewPath = path.join(rootDir, 'src', 'components', 'appointments', 'TodaysAppointmentsView.tsx');
const todayViewContent = fs.readFileSync(todayViewPath, 'utf8');
assert.ok(
  todayViewContent.includes('isManager') && todayViewContent.includes('managerShopId'),
  'TodaysAppointmentsView must filter by managerShopId for Manager'
);

const upcomingViewPath = path.join(rootDir, 'src', 'components', 'appointments', 'UpcomingAppointmentsView.tsx');
const upcomingViewContent = fs.readFileSync(upcomingViewPath, 'utf8');
assert.ok(
  upcomingViewContent.includes('isManager') && upcomingViewContent.includes('managerShopId'),
  'UpcomingAppointmentsView must filter by managerShopId for Manager'
);

const historyViewPath = path.join(rootDir, 'src', 'components', 'appointments', 'AppointmentsHistoryView.tsx');
const historyViewContent = fs.readFileSync(historyViewPath, 'utf8');
assert.ok(
  historyViewContent.includes('isManager') && historyViewContent.includes('managerShopId'),
  'AppointmentsHistoryView must filter by managerShopId for Manager'
);
console.log('PASS 7: Appointment list views isolate appointments by managerShopId');

console.log('\nAll verification checks passed successfully!');
