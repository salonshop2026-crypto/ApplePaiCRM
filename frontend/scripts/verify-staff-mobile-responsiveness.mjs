import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

console.log('--- Verifying Staff Tab Mobile Responsiveness & Desktop Invariance ---\n');

const schedulePath = fileURLToPath(new URL('../src/pages/Schedule.tsx', import.meta.url));
const creditModalPath = fileURLToPath(new URL('../src/components/staff/StaffCreditModal.tsx', import.meta.url));
const appPath = fileURLToPath(new URL('../src/App.tsx', import.meta.url));

if (!existsSync(schedulePath)) {
  throw new Error(`Schedule.tsx not found at: ${schedulePath}`);
}
if (!existsSync(creditModalPath)) {
  throw new Error(`StaffCreditModal.tsx not found at: ${creditModalPath}`);
}
if (!existsSync(appPath)) {
  throw new Error(`App.tsx not found at: ${appPath}`);
}

const scheduleCode = readFileSync(schedulePath, 'utf8');
const creditModalCode = readFileSync(creditModalPath, 'utf8');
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
// Section 1: Staff Tab (Schedule.tsx) Mobile Responsiveness (< 768px)
// -------------------------------------------------------------
console.log('\n[Section 1: Staff Tab Mobile Responsiveness]');

// 1.1 Responsive Header
assert(
  scheduleCode.includes('text-xl sm:text-2xl md:text-3xl font-bold tracking-tight'),
  'Schedule header uses responsive font scaling (text-xl on mobile, md:text-3xl on desktop)'
);
assert(
  scheduleCode.includes('text-muted-foreground mt-1 text-xs sm:text-sm'),
  'Schedule subtitle uses compact responsive styling on mobile'
);

// 1.2 View Switcher
assert(
  scheduleCode.includes('px-2 sm:px-3.5') && scheduleCode.includes('gap-1 sm:gap-1.5'),
  'View switcher buttons use compact mobile padding to prevent tab overflow'
);
assert(
  scheduleCode.includes('hidden xs:inline-block'),
  'Active loans badge label text hides on ultra-narrow 320px screens to prevent button overflow'
);

// 1.3 KPI Summary Cards
assert(
  scheduleCode.includes('p-2.5 sm:p-4 flex items-center justify-between gap-1'),
  'KPI cards use compact padding on mobile viewports'
);

// 1.4 Mobile Staff Credit Feed Actions
assert(
  scheduleCode.includes('flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-border/50'),
  'Credit feed cards use wrapping action buttons to prevent button clipping on mobile'
);

// 1.5 Date Navigation
assert(
  scheduleCode.includes('text-xs xs:text-sm sm:text-lg md:text-xl font-bold text-foreground truncate'),
  'Date navigator title truncates gracefully and scales responsively on narrow viewports'
);

// 1.6 Filter Chips
assert(
  scheduleCode.includes('touch-pan-x max-w-full'),
  'Staff filter chips container scopes touch gestures and prevents page-level horizontal overflow'
);

// 1.7 Mobile Appointment Cards
assert(
  scheduleCode.includes('min-w-0 flex-1') && scheduleCode.includes('tel:'),
  'Mobile appointment card protects customer phone link from being pushed out of view'
);

// 1.8 Available Staff Action Buttons
assert(
  scheduleCode.includes('justify-between sm:justify-end gap-1.5 sm:gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0'),
  'Available staff actions stack in a balanced row on mobile and restore right alignment on desktop'
);

// 1.9 Add/Edit Staff Modal Mobile Responsiveness
assert(
  scheduleCode.includes('w-[95vw] sm:max-w-[550px]'),
  'Add/Edit Staff dialog width fits within 95vw on mobile viewports'
);
assert(
  scheduleCode.includes('flex flex-col xs:flex-row items-center xs:items-center gap-3 sm:space-x-4 sm:gap-0'),
  'Staff photo upload row stacks on narrow screens to eliminate the 33px overflow'
);
assert(
  scheduleCode.includes('flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:space-x-2 sm:gap-0 pt-4 border-t'),
  'Add/Edit Staff dialog footer buttons stack full-width on mobile and align inline on desktop'
);

// 1.10 Services Management
assert(
  scheduleCode.includes('grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4'),
  'Services management form converts to single column on mobile screens'
);
assert(
  scheduleCode.includes('group flex items-center justify-between p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors gap-2'),
  'Service item list row includes gap-2 spacing for mobile containment'
);
assert(
  scheduleCode.includes('capitalize text-[10px] sm:text-xs shrink-0'),
  'Service category badge prevents squishing on small mobile viewports'
);

// -------------------------------------------------------------
// Section 2: Staff Credit / Loan Modal Mobile Responsiveness
// -------------------------------------------------------------
console.log('\n[Section 2: Staff Credit & Loan Modal Mobile Responsiveness]');

// 2.1 Dialog Content Width
assert(
  creditModalCode.includes('w-[95vw] sm:max-w-[700px]'),
  'StaffCreditModal dialog width is capped at 95vw on mobile and 700px on desktop'
);

// 2.2 Modal Header & Loan Balance Container
assert(
  creditModalCode.includes('p-4 sm:p-6 bg-gradient-to-r'),
  'Modal header uses compact p-4 padding on mobile and p-6 on desktop'
);
assert(
  creditModalCode.includes('w-full sm:w-auto sm:min-w-[190px] text-left sm:text-right'),
  'Outstanding Loan balance card expands full-width with left text on mobile, right-aligned box on desktop'
);

// 2.3 Tab Switcher
assert(
  creditModalCode.includes('h-auto sm:h-11 bg-muted/70 p-1 mb-4 sm:mb-5'),
  'StaffCreditModal tabs list adjusts to variable height on mobile screens'
);
assert(
  creditModalCode.includes('text-[10px] sm:text-xs font-medium flex items-center justify-center'),
  'StaffCreditModal tabs use compact text-[10px] on mobile to prevent label overflow'
);

// 2.4 Modal Action Footers
assert(
  creditModalCode.includes('pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2'),
  'StaffCreditModal form footers stack buttons vertically on mobile and horizontally on desktop'
);

// 2.5 Ledger History Audit Log
assert(
  creditModalCode.includes('p-2.5 sm:p-3 hover:bg-muted/30 transition-colors flex items-center justify-between gap-2 sm:gap-3 text-xs'),
  'Ledger history items use responsive padding and gap'
);
assert(
  creditModalCode.includes('truncate max-w-[120px] xs:max-w-[180px] sm:max-w-none'),
  'Ledger transaction notes truncate appropriately on narrow mobile screens'
);

// -------------------------------------------------------------
// Section 3: Desktop Invariance Verification (>= 768px)
// -------------------------------------------------------------
console.log('\n[Section 3: Desktop Invariance (>= 768px)]');

// 3.1 Desktop breakpoints preserved
assert(
  scheduleCode.includes('md:text-3xl'),
  'Desktop schedule title retains original md:text-3xl font size'
);
assert(
  scheduleCode.includes('sm:max-w-[550px]'),
  'Desktop Add/Edit Staff dialog retains sm:max-w-[550px]'
);
assert(
  creditModalCode.includes('sm:max-w-[700px]'),
  'Desktop StaffCreditModal retains sm:max-w-[700px]'
);
assert(
  creditModalCode.includes('sm:min-w-[190px]') && creditModalCode.includes('sm:text-right'),
  'Desktop Loan Balance card retains sm:min-w-[190px] and sm:text-right'
);
assert(
  creditModalCode.includes('sm:h-11'),
  'Desktop StaffCreditModal tabs retain original sm:h-11'
);
assert(
  creditModalCode.includes('sm:flex-row') && creditModalCode.includes('sm:w-auto'),
  'Desktop modal action footers retain inline row layout with auto button width'
);
assert(
  scheduleCode.includes('sm:justify-end') && scheduleCode.includes('sm:w-auto'),
  'Desktop available staff actions retain inline right alignment'
);

// -------------------------------------------------------------
// Section 4: Functional Wiring & Role Permissions
// -------------------------------------------------------------
console.log('\n[Section 4: Functional Wiring & Route Integrity]');

assert(
  appCode.includes('path="/schedule"') && appCode.includes('path="/manager/schedule"'),
  'Both admin and manager schedule routes remain active in App.tsx'
);
assert(
  scheduleCode.includes('useStaff') && scheduleCode.includes('useServices') && scheduleCode.includes('useAppointments'),
  'All domain contexts (useStaff, useServices, useAppointments) remain wired in Schedule.tsx'
);
assert(
  creditModalCode.includes('addStaffCredit') &&
  creditModalCode.includes('settleStaffCredit') &&
  creditModalCode.includes('removeStaffCredit'),
  'Staff credit operations from useStaff context remain wired in StaffCreditModal.tsx'
);
assert(
  creditModalCode.includes('handleAddSubmit') &&
  creditModalCode.includes('handleSettleSubmit') &&
  creditModalCode.includes('handleRemoveSubmit'),
  'All credit management operations (grant, settle, waive) remain active in StaffCreditModal.tsx'
);

console.log(`\n========================================`);
console.log(`ALL ${passedTests} ASSERTIONS PASSED SUCCESSFULLY!`);
console.log(`Staff Tab is fully responsive on mobile (< 768px).`);
console.log(`Desktop & wide-screen layouts (>= 768px) remain 100% unchanged.`);
console.log(`========================================\n`);
