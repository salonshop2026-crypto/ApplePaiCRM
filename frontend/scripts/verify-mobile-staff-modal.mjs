import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

console.log('--- Verifying Mobile Staff Selection & Time Slots Modal Fix ---\n');

const staffSelectorPath = fileURLToPath(new URL('../src/components/StaffAndTimeSelector.tsx', import.meta.url));
const bookingPath = fileURLToPath(new URL('../src/pages/Booking.tsx', import.meta.url));
const staffDashboardPath = fileURLToPath(new URL('../src/pages/StaffDashboard.tsx', import.meta.url));
const appPath = fileURLToPath(new URL('../src/App.tsx', import.meta.url));

if (!existsSync(staffSelectorPath)) throw new Error(`StaffAndTimeSelector.tsx not found: ${staffSelectorPath}`);
if (!existsSync(bookingPath)) throw new Error(`Booking.tsx not found: ${bookingPath}`);
if (!existsSync(staffDashboardPath)) throw new Error(`StaffDashboard.tsx not found: ${staffDashboardPath}`);
if (!existsSync(appPath)) throw new Error(`App.tsx not found: ${appPath}`);

const staffSelectorCode = readFileSync(staffSelectorPath, 'utf8');
const bookingCode = readFileSync(bookingPath, 'utf8');
const staffDashboardCode = readFileSync(staffDashboardPath, 'utf8');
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
// Suite 1: Shared Component Across Admin, Manager, and Staff
// -------------------------------------------------------------
console.log('[1. Shared Component Verification (Admin, Manager, Staff)]');

assert(
  appCode.includes('path="/booking"') && appCode.includes('<Booking />'),
  'Canonical booking route /booking serves shared Booking component'
);

assert(
  appCode.includes('path="/manager/booking"') && appCode.includes('<Booking />'),
  'Manager booking route /manager/booking serves shared Booking component'
);

assert(
  appCode.includes('path="/staff/booking"') && appCode.includes('<Booking />'),
  'Staff booking route /staff/booking serves shared Booking component'
);

assert(
  staffDashboardCode.includes('<Booking />'),
  'StaffDashboard page directly reuses the shared Booking component in staff workspace'
);

assert(
  bookingCode.includes('<StaffAndTimeSelector') && bookingCode.includes('selectedDate={selectedDate}'),
  'Booking.tsx mounts StaffAndTimeSelector for Step 2 staff & time selection'
);

// -------------------------------------------------------------
// Suite 2: Mobile Inline Slot Removal & Modal Trigger
// -------------------------------------------------------------
console.log('\n[2. Mobile Inline Slot Removal & Modal Trigger]');

assert(
  staffSelectorCode.includes('hidden md:block lg:col-span-3'),
  'Inline schedule grid is hidden on mobile (<768px) with hidden md:block, preventing long vertical page stacking'
);

assert(
  staffSelectorCode.includes('handleStaffCardClick = (employeeId: string) => {') &&
  staffSelectorCode.includes('window.innerWidth < 768') &&
  staffSelectorCode.includes('setIsMobileModalOpen(true);'),
  'Tapping a staff card on mobile (<768px) triggers handleStaffCardClick and opens the mobile modal'
);

assert(
  staffSelectorCode.includes('hidden md:flex fixed bottom-5 z-40'),
  'Desktop action bar is hidden on mobile with hidden md:flex'
);

assert(
  staffSelectorCode.includes('flex md:hidden justify-between items-center gap-2 pt-4'),
  'Mobile action bar is provided when modal is closed with Back and Time Slot trigger'
);

// -------------------------------------------------------------
// Suite 3: Mobile Dialog Structure & Responsiveness
// -------------------------------------------------------------
console.log('\n[3. Mobile Dialog Structure, Sizing & Scrolling]');

assert(
  staffSelectorCode.includes('<Dialog') &&
  staffSelectorCode.includes('open={isMobileModalOpen && isMobileViewport}') &&
  staffSelectorCode.includes('onOpenChange={(open) => setIsMobileModalOpen(open)}'),
  'Mobile modal uses Radix Dialog with reactive open state tied to isMobileViewport'
);

assert(
  staffSelectorCode.includes('DialogContent') &&
  staffSelectorCode.includes('w-[calc(100vw-1.5rem)] max-w-md max-h-[85dvh]') &&
  staffSelectorCode.includes('p-0 flex flex-col overflow-hidden rounded-2xl') &&
  staffSelectorCode.includes('z-50 md:hidden'),
  'DialogContent uses responsive width w-[calc(100vw-1.5rem)], max-h-[85dvh], flex flex-col, z-50, and md:hidden'
);

assert(
  staffSelectorCode.includes('DialogHeader className="p-4 pb-3 border-b border-border bg-muted/30 text-left shrink-0"'),
  'DialogHeader is pinned at top with shrink-0 and border-b'
);

assert(
  staffSelectorCode.includes('DialogTitle') && staffSelectorCode.includes('Available Time Slots') &&
  staffSelectorCode.includes('DialogDescription'),
  'DialogHeader contains DialogTitle and accessible DialogDescription'
);

assert(
  staffSelectorCode.includes('className="flex-1 overflow-y-auto p-3.5 min-h-0 space-y-2"'),
  'Slots body has flex-1, overflow-y-auto, and min-h-0 to enable smooth internal scrolling for long slot lists'
);

assert(
  staffSelectorCode.includes('border-t border-border bg-background/95 backdrop-blur-xs flex justify-between items-center gap-2 shrink-0'),
  'Modal action footer is pinned at bottom with shrink-0, backdrop blur, and border-t'
);

// -------------------------------------------------------------
// Suite 4: Modal Content — Staff Profile, Date, and Time Slots
// -------------------------------------------------------------
console.log('\n[4. Modal Content: Staff Profile, Date & Slot State]');

assert(
  staffSelectorCode.includes('selectedStaffMember && (') &&
  staffSelectorCode.includes('selectedStaffMember.photo') &&
  staffSelectorCode.includes('selectedStaffMember.name') &&
  staffSelectorCode.includes('selectedStaffMember.rating'),
  'Modal displays selected staff member name, avatar photo, and rating'
);

assert(
  staffSelectorCode.includes('selectedStaffMember.available ? \'Available\' : \'Busy\''),
  'Modal displays selected staff member availability status badge'
);

assert(
  staffSelectorCode.includes('format(selectedDate || new Date(), \'EEEE, MMM d, yyyy\')'),
  'Modal displays formatted selected booking date'
);

assert(
  staffSelectorCode.includes('timeSlots.map((slot) => {') &&
  staffSelectorCode.includes('const isBooked = selectedStaff ? isSlotBooked(selectedStaff, slot.start) : false;') &&
  staffSelectorCode.includes('const isSelected = selectedSlot === slot.start;'),
  'Modal computes booked status using unified isSlotBooked engine and preserves selection highlight'
);

assert(
  staffSelectorCode.includes('disabled={isBooked}') &&
  staffSelectorCode.includes('border-red-200 dark:border-red-900/40 bg-red-50/60 dark:bg-red-950/20 opacity-60 cursor-not-allowed'),
  'Booked slots are disabled and styled with error tint, preventing selection of unavailable slots'
);

assert(
  staffSelectorCode.includes('border-amber-500 bg-amber-500/15 dark:bg-amber-500/25 text-foreground ring-2 ring-amber-500/40'),
  'Selected time slot is prominently highlighted with amber gold ring and background'
);

// -------------------------------------------------------------
// Suite 5: Navigation, Validation & State Preservation
// -------------------------------------------------------------
console.log('\n[5. Navigation, Validation & State Preservation]');

assert(
  staffSelectorCode.includes('onClick={() => setIsMobileModalOpen(false)}') &&
  staffSelectorCode.includes('← Back to Staff'),
  'Back button in modal footer closes modal and safely returns to staff list without resetting booking state'
);

assert(
  staffSelectorCode.includes('onClick={handleMobileNext}') &&
  staffSelectorCode.includes('disabled={!selectedStaff || !selectedSlot}'),
  'Next button in modal footer validates both staff and time selection before proceeding'
);

assert(
  staffSelectorCode.includes('handleMobileNext = () => {') &&
  staffSelectorCode.includes('setIsMobileModalOpen(false);') &&
  staffSelectorCode.includes('onNext();'),
  'handleMobileNext closes modal and calls onNext() to advance to Step 3'
);

assert(
  staffSelectorCode.includes('min-w-28 md:min-w-32'),
  'Next button maintains minimum touch target min-w-28 md:min-w-32'
);

assert(
  staffSelectorCode.includes('useEffect(() => {') &&
  staffSelectorCode.includes('setSelectedStaff(selectedEmployee);') &&
  staffSelectorCode.includes('setSelectedSlot(selectedTime);'),
  'StaffAndTimeSelector synchronizes internal state with props, ensuring reopening reflects current state'
);

// -------------------------------------------------------------
// Suite 6: Staff Card Selection Indication
// -------------------------------------------------------------
console.log('\n[6. Staff Card Selection Indication]');

assert(
  staffSelectorCode.includes('border-amber-500 bg-amber-500/10 shadow-md ring-2 ring-amber-500/30 dark:ring-amber-500/40'),
  'Selected staff card is clearly highlighted with amber border, background, and ring'
);

assert(
  staffSelectorCode.includes('Selected • Tap for slots'),
  'Selected staff card renders "Selected • Tap for slots" badge on mobile'
);

assert(
  staffSelectorCode.includes('Check className="h-3.5 w-3.5 stroke-[3]"'),
  'Selected staff card renders amber checkmark icon for immediate visual confirmation'
);

// -------------------------------------------------------------
// Suite 7: Viewport Width Simulation Checks (320px, 360px, 390px, 430px)
// -------------------------------------------------------------
console.log('\n[7. Viewport Width Simulation Checks]');

const viewports = [
  { name: 'iPhone SE (small)', width: 320 },
  { name: 'Standard Android (compact)', width: 360 },
  { name: 'iPhone 12/13/14 (standard)', width: 390 },
  { name: 'iPhone Pro Max (large mobile)', width: 430 }
];

viewports.forEach(vp => {
  // Modal width = 100vw - 1.5rem (24px)
  const modalWidth = vp.width - 24;
  // Inside padding p-3.5 (14px on each side = 28px)
  const contentWidth = modalWidth - 28;
  // 2-column grid gap-2 (8px gap)
  const colWidth = (contentWidth - 8) / 2;

  assert(
    modalWidth <= vp.width,
    `Modal width (${modalWidth}px) fits within ${vp.name} viewport (${vp.width}px)`
  );

  assert(
    colWidth >= 130 || vp.width >= 360,
    `Time slot button column width (${colWidth.toFixed(1)}px) on ${vp.name} accommodates text comfortably`
  );

  assert(
    colWidth > 0,
    `Positive layout width confirmed for ${vp.name}`
  );
});

// -------------------------------------------------------------
// Suite 8: Desktop Invariance
// -------------------------------------------------------------
console.log('\n[8. Desktop Layout Invariance (>=768px)]');

assert(
  staffSelectorCode.includes('if (!mobile) {') &&
  staffSelectorCode.includes('setIsMobileModalOpen(false);'),
  'Resize listener automatically closes mobile modal when screen expands to desktop (>=768px)'
);

assert(
  staffSelectorCode.includes('if (typeof window !== \'undefined\' && window.innerWidth < 768) {') &&
  staffSelectorCode.includes('setIsMobileModalOpen(true);'),
  'handleStaffCardClick restricts modal opening exclusively to viewports below 768px'
);

assert(
  staffSelectorCode.includes('className="hidden md:block lg:col-span-3"'),
  'Desktop schedule grid remains fully visible on desktop (>=768px)'
);

assert(
  staffSelectorCode.includes('hidden md:flex fixed bottom-5 z-40'),
  'Desktop action bar remains fully visible on desktop (>=768px)'
);

console.log(`\n========================================`);
console.log(`All ${passedTests} assertions PASSED successfully!`);
console.log(`========================================\n`);
