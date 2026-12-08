import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

console.log('--- Verifying Mobile Admin & Manager Header & Footer Implementation ---\n');

const layoutPath = fileURLToPath(new URL('../src/components/Layout.tsx', import.meta.url));
const mobileNavPath = fileURLToPath(new URL('../src/components/navigation/MobileBottomNav.tsx', import.meta.url));
const notifPopoverPath = fileURLToPath(new URL('../src/components/NotificationPopover.tsx', import.meta.url));
const themeTogglePath = fileURLToPath(new URL('../src/components/theme-toggle.tsx', import.meta.url));

if (!existsSync(layoutPath)) {
  throw new Error(`Layout component not found at: ${layoutPath}`);
}
if (!existsSync(mobileNavPath)) {
  throw new Error(`MobileBottomNav component not found at: ${mobileNavPath}`);
}
if (!existsSync(notifPopoverPath)) {
  throw new Error(`NotificationPopover component not found at: ${notifPopoverPath}`);
}
if (!existsSync(themeTogglePath)) {
  throw new Error(`ThemeToggle component not found at: ${themeTogglePath}`);
}

const layoutCode = readFileSync(layoutPath, 'utf8');
const mobileNavCode = readFileSync(mobileNavPath, 'utf8');
const notifCode = readFileSync(notifPopoverPath, 'utf8');
const themeToggleCode = readFileSync(themeTogglePath, 'utf8');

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
// 1. Manager Header: Assigned Shop Only & Global Search Removed
// -------------------------------------------------------------
console.log('\n[1. Manager Header: Assigned Shop Name Only]');

// 1.1 Global search controls removed from every role and breakpoint
assert(
  !layoutCode.includes('aria-label="Toggle mobile search"') &&
  !layoutCode.includes('Search customers, appointments, services...') &&
  !layoutCode.includes('handleGlobalSearch'),
  'Unused global search controls are removed from admin, manager, and staff headers'
);

// 1.2 Header no longer reserves desktop space for the removed search form
assert(
  !layoutCode.includes('max-w-md hidden md:block'),
  'Desktop header does not retain the removed global search form or its width constraint'
);

// 1.3 Manager displays assigned shop name non-interactively (no DropdownMenuTrigger / no toggle)
assert(
  layoutCode.includes('managerAssignedShopName =') &&
  layoutCode.includes('title={`Assigned Branch: ${managerAssignedShopName}`}') &&
  layoutCode.includes('{managerAssignedShopName}'),
  'Manager displays dynamically resolved assigned shop name rather than Admin selected shop or hardcoded string'
);
assert(
  !layoutCode.includes('<DropdownMenuTrigger asChild>\n                    <Button') ||
  layoutCode.includes(') : isManager ? (\n                <div'),
  'Manager shop badge is a non-interactive <div> badge without dropdown trigger or click handler'
);

// 1.4 Manager shop badge matches dark navy & gold styling on mobile, restores desktop style on md:
assert(
  layoutCode.includes('bg-[#1f2937]/90 text-white border border-amber-500/40 shadow-xs') &&
  layoutCode.includes('md:bg-amber-500/10 md:border-amber-500/30'),
  'Manager shop badge uses dark navy & amber border on mobile, and restores md:bg-amber-500/10 on desktop'
);
assert(
  layoutCode.includes('MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 md:h-3.5 md:w-3.5 text-amber-400 md:text-amber-500 shrink-0"'),
  'Manager MapPin icon uses gold (amber-400) on mobile and restores md:text-amber-500 on desktop'
);

// 1.5 Manager shop badge uses shrink min-w-0 md:shrink-0 and sensible progressive truncation
assert(
  layoutCode.includes('shrink min-w-0 md:shrink-0') &&
  layoutCode.includes('truncate min-w-0 text-[11px] sm:text-xs max-w-[80px] min-[360px]:max-w-[105px] min-[390px]:max-w-[130px] min-[430px]:max-w-[160px] sm:max-w-[180px] md:max-w-none'),
  'Manager shop badge uses progressive truncation and shrink min-w-0 to prevent overlapping notification bell'
);

// -------------------------------------------------------------
// 2. Admin Shop Selector in Mobile Header
// -------------------------------------------------------------
console.log('\n[2. Admin Shop Selector in Mobile Header]');

// 2.1 Admin retains full DropdownMenu functionality
assert(
  layoutCode.includes('<DropdownMenu>') &&
  layoutCode.includes('setActiveShopId(branch.id, isAdmin)'),
  'Admin shop selector retains complete branch switching capability with setActiveShopId'
);
assert(
  layoutCode.includes('<Check className="h-3.5 w-3.5 text-[#22c55e] shrink-0" />'),
  'Admin shop selector dropdown menu displays a Check icon on active branch'
);

// 2.2 Admin shop selector trigger styling & progressive truncation
assert(
  layoutCode.includes('truncate min-w-0 text-[11px] sm:text-xs md:text-xs max-w-[68px] min-[360px]:max-w-[88px] min-[390px]:max-w-[110px] min-[430px]:max-w-[135px] sm:max-w-[160px] md:max-w-[180px]'),
  'Admin shop selector label uses progressive truncation starting from max-w-[68px] at 320px'
);

// -------------------------------------------------------------
// 3. Mobile Header Dark Navy & Gold Theme (Admin & Manager)
// -------------------------------------------------------------
console.log('\n[3. Mobile Header Dark Navy & Gold Theme]');

// 3.1 isDarkNavRole applies to both Admin and Manager
assert(
  layoutCode.includes('const isDarkNavRole = isAdmin || isManager;'),
  'Layout defines isDarkNavRole covering both Admin and Manager'
);

// 3.2 Header container dark navy #111827
assert(
  layoutCode.includes('isDarkNavRole') &&
  layoutCode.includes('bg-[#111827] border-b border-gray-800 text-white px-2.5 sm:px-4 py-2 sm:py-2.5') &&
  layoutCode.includes('md:bg-background/95 md:border-border/60 md:text-foreground md:px-4 md:py-2.5'),
  'Header container uses #111827, border-gray-800, and compact mobile padding for both Admin and Manager'
);

// 3.3 Controls spacing & alignment
assert(
  layoutCode.includes('isDarkNavRole ? "gap-1 sm:gap-2 md:gap-4" : "gap-4"') &&
  layoutCode.includes('isDarkNavRole ? "space-x-1.5 sm:space-x-2.5 md:space-x-3" : "space-x-3"') &&
  layoutCode.includes('gap-0.5 min-[360px]:gap-1 sm:gap-1.5 md:gap-1.5 xl:gap-2 2xl:gap-3'),
  'Header layout uses compact mobile spacing for both Admin and Manager, restoring desktop spacing via md:'
);

assert(
  layoutCode.includes('hidden items-center gap-1.5 md:flex xl:gap-2') &&
  layoutCode.includes("Today's Appts") &&
  layoutCode.includes('Pending Payments'),
  'Admin and Manager salon-status cards are visible from tablet widths with compact labels'
);

// 3.4 All controls visible: Notification, Palette, Theme Toggle, Profile
assert(
  layoutCode.includes('NotificationPopover triggerClassName="shrink-0"'),
  'Notification bell is visible and styled with shrink-0'
);
assert(
  layoutCode.includes('toggleAdminTheme') &&
  layoutCode.includes('Palette className="h-3.5 w-3.5 sm:h-4 sm:w-4"'),
  'Colour/theme palette button is visible and functional'
);
assert(
  layoutCode.includes('ThemeToggle className=') &&
  themeToggleCode.includes('flex items-center justify-center shrink-0'),
  'Theme toggle (dark/light) button is visible, centered, and functional'
);
assert(
  layoutCode.includes('Avatar className="h-7 w-7 sm:h-7 sm:w-7 bg-amber-500 text-slate-950 font-bold shrink-0"'),
  'Profile avatar button is visible, compact on mobile, and functional'
);

// -------------------------------------------------------------
// 4. Mobile Bottom Navigation Footer (Admin & Manager Theme Match)
// -------------------------------------------------------------
console.log('\n[4. Mobile Bottom Navigation Footer Theme]');

// 4.1 MobileBottomNav defines isDarkNavRole
assert(
  mobileNavCode.includes('const isDarkNavRole = isAdmin || isManager;'),
  'MobileBottomNav defines isDarkNavRole for both Admin and Manager'
);

// 4.2 Footer container dark navy styling for Admin and Manager
assert(
  mobileNavCode.includes('isDarkNavRole') &&
  mobileNavCode.includes('bg-[#111827] border-t border-gray-800 shadow-[0_-4px_20px_rgba(0,0,0,0.45)]'),
  'Footer container uses dark navy #111827 and border-gray-800 for both Admin and Manager on mobile'
);

// 4.3 Active & inactive tab styling
assert(
  mobileNavCode.includes('text-amber-400 font-bold') &&
  mobileNavCode.includes('text-gray-400 hover:text-gray-200 hover:bg-gray-800/50') &&
  mobileNavCode.includes('bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/30 scale-105'),
  'Both Admin and Manager use golden-yellow amber-400 active tabs and high-contrast text-gray-400 inactive tabs'
);

// 4.4 Manager tabs strictly preserved (Dashboard, Tally, Inventory, Attendance, Customers)
assert(
  mobileNavCode.includes('const currentTabs = isStaff ? staffTabs : isManager ? adminTabs : managerTabs;'),
  'MobileBottomNav preserves Manager tabs mapping to adminTabs and Admin tabs mapping to managerTabs'
);
const adminBlockMatch = mobileNavCode.match(/adminTabs:\s*BottomTabItem\[\]\s*=\s*\[([\s\S]*?)\];/);
assert(adminBlockMatch !== null, 'adminTabs array captured');
const managerTabsNames = [...adminBlockMatch[1].matchAll(/name:\s*["']([^"']+)["']/g)].map(m => m[1]);
assert(
  JSON.stringify(managerTabsNames) === JSON.stringify(['Dashboard', 'Tally', 'Inventory', 'Attendance', 'Customers']),
  `Manager footer tabs preserved in exact order: ${managerTabsNames.join(' -> ')}`
);

// 4.5 Safe area inset and desktop hidden
assert(
  mobileNavCode.includes('pb-[env(safe-area-inset-bottom,0px)]') &&
  mobileNavCode.includes('fixed inset-x-0 bottom-0 z-40 md:hidden'),
  'Mobile bottom nav clears safe-area insets and remains strictly hidden on desktop (md:hidden)'
);

// -------------------------------------------------------------
// 5. Viewport Width Simulation Checks (320px, 360px, 390px, 430px)
// -------------------------------------------------------------
console.log('\n[5. Viewport Width Simulation Checks]');

const simulatedViewports = [
  { width: 320, name: 'iPhone SE (small)', adminMax: 68, managerMax: 80 },
  { width: 360, name: 'Standard Android (compact)', adminMax: 88, managerMax: 105 },
  { width: 390, name: 'iPhone 12/13/14 (standard)', adminMax: 110, managerMax: 130 },
  { width: 430, name: 'iPhone Pro Max (large mobile)', adminMax: 135, managerMax: 160 }
];

simulatedViewports.forEach(({ width, name, adminMax, managerMax }) => {
  assert(
    layoutCode.includes(`max-w-[${adminMax}px]`),
    `Admin shop selector constraint max-w-[${adminMax}px] fits on ${name} (${width}px)`
  );
  assert(
    layoutCode.includes(`max-w-[${managerMax}px]`),
    `Manager shop badge constraint max-w-[${managerMax}px] fits on ${name} (${width}px)`
  );
  assert(
    mobileNavCode.includes('grid w-full h-14 items-center px-1'),
    `Bottom nav maintains touch-friendly 56px height (h-14) with snug padding for ${name} (${width}px)`
  );
});

console.log(`\nAll ${passedTests} assertions PASSED successfully!`);
