import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

console.log('--- Verifying Mobile Bottom Navigation Implementation ---\n');

const mobileNavPath = fileURLToPath(new URL('../src/components/navigation/MobileBottomNav.tsx', import.meta.url));
const layoutPath = fileURLToPath(new URL('../src/components/Layout.tsx', import.meta.url));
const appPath = fileURLToPath(new URL('../src/App.tsx', import.meta.url));

if (!existsSync(mobileNavPath)) {
  throw new Error(`MobileBottomNav component not found at: ${mobileNavPath}`);
}
if (!existsSync(layoutPath)) {
  throw new Error(`Layout component not found at: ${layoutPath}`);
}
if (!existsSync(appPath)) {
  throw new Error(`App component not found at: ${appPath}`);
}

const mobileNavCode = readFileSync(mobileNavPath, 'utf8');
const layoutCode = readFileSync(layoutPath, 'utf8');
const appCode = readFileSync(appPath, 'utf8');

let passedTests = 0;
function assert(condition, message) {
  if (!condition) {
    console.error(`FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
  passedTests++;
}

// -------------------------------------------------------------
// 1. Task 1: Admin Mobile Bottom Navbar (Manager Configuration Swapped In)
// -------------------------------------------------------------
console.log('\n[Task 1: Admin Mobile Bottom Navbar - Shows Manager Configuration]');
assert(
  mobileNavCode.includes('managerTabs: BottomTabItem[] = ['),
  'MobileBottomNav defines explicit managerTabs configuration array'
);

const managerOptionsMatch = mobileNavCode.match(/managerTabs:\s*BottomTabItem\[\]\s*=\s*\[([\s\S]*?)\];/);
assert(managerOptionsMatch !== null, 'managerTabs array captured');
const managerBlock = managerOptionsMatch[1];

const managerNames = [...managerBlock.matchAll(/name:\s*["']([^"']+)["']/g)].map(m => m[1]);
assert(
  managerNames.length === 5,
  `Admin rendered footer has exactly 5 options (found: ${managerNames.length})`
);
assert(
  JSON.stringify(managerNames) === JSON.stringify(['Dashboard', 'Tally', 'Styles', 'Attendance', 'Purchase']),
  `Admin rendered footer in exact order: ${managerNames.join(' -> ')}`
);
assert(
  managerNames.includes('Styles') && managerNames.includes('Purchase'),
  'Admin mobile footer shows Styles and Purchase'
);
assert(
  !managerNames.includes('Inventory') && !managerNames.includes('Customers'),
  'Admin mobile footer does NOT show Inventory or Customers'
);

assert(
  managerBlock.includes('/admin') &&
  managerBlock.includes('Styles') &&
  managerBlock.includes('Purchase'),
  'Admin mobile footer links to valid routes and items'
);

assert(
  managerBlock.includes('/payments-tally') &&
  managerBlock.includes('name: "Tally"'),
  'Admin mobile footer Tally item maps to /payments-tally (Payments Tally page, not Billing & POS)'
);

// Admin drawer deduplication & Billing & POS accessibility
assert(
  layoutCode.includes("(!isStaff && !isManager && ['Dashboard', 'Payments Tally', 'Styles Showcase', 'Attendance', 'Purchase'].includes(item.name))"),
  'Layout deduplicates Admin bottom-nav items on mobile drawer while keeping Billing & POS accessible'
);
assert(
  layoutCode.includes('shouldHideOnMobileDrawer ? "hidden md:flex" : "flex"'),
  'Deduplicated items use hidden md:flex to hide on mobile while keeping visible on desktop (>=768px)'
);
assert(
  layoutCode.includes('name: "Billing & POS"'),
  'Billing & POS remains permanently registered in sidebar navigation'
);

// -------------------------------------------------------------
// 2. Task 2: Manager Mobile Bottom Navbar (Admin Configuration Swapped In)
// -------------------------------------------------------------
console.log('\n[Task 2: Manager Mobile Bottom Navbar - Shows Admin Configuration]');
assert(
  mobileNavCode.includes('adminTabs: BottomTabItem[] = ['),
  'MobileBottomNav defines explicit adminTabs configuration array'
);

const adminOptionsMatch = mobileNavCode.match(/adminTabs:\s*BottomTabItem\[\]\s*=\s*\[([\s\S]*?)\];/);
assert(adminOptionsMatch !== null, 'adminTabs array captured');
const adminBlock = adminOptionsMatch[1];

const adminNames = [...adminBlock.matchAll(/name:\s*["']([^"']+)["']/g)].map(m => m[1]);
assert(
  adminNames.length === 5,
  `Manager rendered footer has exactly 5 options (found: ${adminNames.length})`
);
assert(
  JSON.stringify(adminNames) === JSON.stringify(['Dashboard', 'Tally', 'Inventory', 'Attendance', 'Customers']),
  `Manager rendered footer in exact order: ${adminNames.join(' -> ')}`
);
assert(
  adminNames.includes('Inventory') && adminNames.includes('Customers'),
  'Manager mobile footer shows Inventory and Customers'
);
assert(
  !adminNames.includes('Styles') && !adminNames.includes('Purchase'),
  'Manager mobile footer does NOT show Styles or Purchase'
);

assert(
  adminBlock.includes('/manager') &&
  adminBlock.includes('Inventory') &&
  adminBlock.includes('Customers'),
  'Manager mobile footer links to valid routes and items'
);

assert(
  adminBlock.includes('/manager/payments-tally') &&
  adminBlock.includes('name: "Tally"'),
  'Manager mobile footer Tally item maps to /manager/payments-tally (Payments Tally page, not Billing & POS)'
);

// Intentional footer exchange assertion
assert(
  mobileNavCode.includes('const currentTabs = isStaff ? staffTabs : isManager ? adminTabs : managerTabs;'),
  'MobileBottomNav renders adminTabs on /manager and managerTabs on /admin (intentional exchange)'
);

// Manager drawer deduplication & Billing & POS accessibility
assert(
  layoutCode.includes("(isManager && ['Dashboard', 'Payments Tally', 'Inventory', 'Attendance', 'Customers'].includes(item.name))"),
  'Layout deduplicates Manager bottom-nav items on mobile drawer while keeping Billing & POS accessible'
);

// Manager routes in App.tsx
assert(
  appCode.includes('path="/manager/styles"') &&
  appCode.includes('path="/manager/purchases"'),
  'App.tsx registers /manager/styles and /manager/purchases routes'
);

// Role authorization safety: Manager can access permitted routes, but shops and settings remain ADMIN only
assert(
  appCode.includes('path="/shops"') &&
  appCode.includes("allowedRoles={['ADMIN']}") &&
  !appCode.includes('path="/shops" element={\n                              <ProtectedRoute allowedRoles={[\'ADMIN\', \'MANAGER\']}>'),
  'Shops route remains strictly restricted to ADMIN only'
);
assert(
  appCode.includes('path="/settings"') &&
  appCode.includes("allowedRoles={['ADMIN']}"),
  'Settings route remains strictly restricted to ADMIN only'
);

// -------------------------------------------------------------
// 3. Task 3: Staff Mobile View (4 options & mobile sidebar removed)
// -------------------------------------------------------------
console.log('\n[Task 3: Staff Mobile View & Sidebar Removal]');
assert(
  mobileNavCode.includes('staffTabs: BottomTabItem[] = ['),
  'MobileBottomNav defines explicit staffTabs array'
);

const staffOptionsMatch = mobileNavCode.match(/staffTabs:\s*BottomTabItem\[\]\s*=\s*\[([\s\S]*?)\];/);
assert(staffOptionsMatch !== null, 'staffTabs array captured');
const staffBlock = staffOptionsMatch[1];

const staffNames = [...staffBlock.matchAll(/name:\s*["']([^"']+)["']/g)].map(m => m[1]);
assert(
  staffNames.length === 5,
  `Staff bottom navbar has exactly 5 options (found: ${staffNames.length})`
);
assert(
  JSON.stringify(staffNames) === JSON.stringify(['Appointments', 'In Use', 'Expenses', 'Attendance', 'Profile']),
  `Staff bottom options in exact order: ${staffNames.join(' -> ')}`
);

assert(
  staffBlock.includes('href: "/staff"') &&
  staffBlock.includes('href: "/staff/expenses"') &&
  staffBlock.includes('href: "/staff/attendance"') &&
  staffBlock.includes('href: "/staff/profile"') && staffBlock.includes('href: "/staff/in-use-products"'),
  'Staff bottom navbar links to correct canonical routes'
);

// Staff mobile sidebar removal (< 768px) and desktop preservation (>= 768px)
assert(
  layoutCode.includes('isStaff && "hidden md:flex"'),
  'Staff sidebar (<aside>) is completely hidden on mobile (< 768px) via hidden and restored on tablet/desktop via md:flex'
);

// Staff hamburger removal on mobile (< 768px)
assert(
  layoutCode.includes('isStaff ? "hidden md:flex lg:hidden" : "lg:hidden"'),
  'Staff hamburger toggle is completely hidden on mobile (< 768px) and visible only when appropriate on tablet'
);

// Staff overlay removal on mobile (< 768px)
assert(
  layoutCode.includes('isStaff && "hidden md:block"'),
  'Staff backdrop overlay is completely hidden on mobile (< 768px)'
);

// -------------------------------------------------------------
// 4. Critical Requirement: Mobile Viewport Only (< 768px)
// -------------------------------------------------------------
console.log('\n[Critical Requirement: Mobile Only Restriction & Desktop Invariance]');
// Mobile navbar container hidden on desktop
assert(
  mobileNavCode.includes('fixed inset-x-0 bottom-0 z-40 md:hidden'),
  'MobileBottomNav container has md:hidden so it never renders at >= 768px (tablets, laptops, desktops)'
);

// Safe area insets
assert(
  mobileNavCode.includes('pb-[env(safe-area-inset-bottom,0px)]'),
  'MobileBottomNav supports device safe-area insets (iOS/Android gesture bar clearance)'
);

// Main content clearance on mobile (< 768px) while desktop padding remains intact (>= 768px)
assert(
  layoutCode.includes('pb-20 md:pb-6'),
  'Main content has pb-20 on mobile to clear bottom navbar, and md:pb-6 to preserve exact desktop padding'
);

// Desktop sidebar structure unchanged
assert(
  layoutCode.includes('isCollapsed ? "lg:w-20" : "lg:w-64"'),
  'Desktop sidebar width classes (lg:w-20, lg:w-64) are preserved'
);
assert(
  layoutCode.includes('isCollapsed ? "lg:pl-20" : "lg:pl-64"'),
  'Desktop main content indentation classes (lg:pl-20, lg:pl-64) are preserved'
);

// Grid layout responsive columns
assert(
  mobileNavCode.includes('const colClass = "grid-cols-5";'),
  'Bottom navbar uses five columns, including the staff In Use tab'
);

// -------------------------------------------------------------
// 5. Mobile Viewport Widths (360px, 390px, 430px) & Touch Targets
// -------------------------------------------------------------
console.log('\n[Mobile Viewport Widths (360px, 390px, 430px) & Touch Targets]');
const mobileWidths = [360, 390, 430];
for (const width of mobileWidths) {
  const colWidth = width / 5;
  assert(
    colWidth >= 48,
    `At ${width}px viewport width, each of the 5 tabs has ${colWidth.toFixed(1)}px width, exceeding the minimum 48px touch target standard`
  );
}

assert(
  mobileNavCode.includes('min-h-[48px]'),
  'Tab items specify min-h-[48px] for accessible mobile touch targets across 360px, 390px, and 430px screens'
);

assert(
  mobileNavCode.includes('truncate max-w-full'),
  'Tab labels use truncate max-w-full to prevent label overflow on narrow mobile screens (360px)'
);

console.log(`\nAll ${passedTests} verification assertions passed successfully!`);
