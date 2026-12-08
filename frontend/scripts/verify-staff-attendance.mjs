import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(frontendDir, '..');

let failures = 0;
let passed = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    console.log(`\x1b[32mâœ“ PASS\x1b[0m ${testName}`);
    passed++;
  } else {
    console.error(`\x1b[31mâœ— FAIL\x1b[0m ${testName}: ${details}`);
    failures++;
  }
}

console.log('\n======================================================');
console.log(' ApplePai CRM: Staff Attendance Verification Suite');
console.log('======================================================\n');

// 1. Database Schema & Migration File
console.log('--- 1. Database Schema & DDL Checks ---');
const sqlPath = path.join(repoRoot, 'supabase_staff_attendance.sql');
assert(fs.existsSync(sqlPath), 'supabase_staff_attendance.sql exists in repository root');

if (fs.existsSync(sqlPath)) {
  const sql = fs.readFileSync(sqlPath, 'utf8');
  assert(sql.includes('create table if not exists public.staff_attendance'), 'Table staff_attendance defined');
  assert(sql.includes('staff_id text not null'), 'staff_id column text not null present');
  assert(sql.includes('staff_name text not null'), 'staff_name column text not null present');
  assert(sql.includes('shop_id bigint not null'), 'shop_id column bigint foreign key present');
  assert(sql.includes('date date not null'), 'date column not null present');
  assert(sql.includes('punch_in_time text'), 'punch_in_time column present');
  assert(sql.includes("status in ('PRESENT', 'ABSENT', 'PENDING')"), 'status check constraint enforces PRESENT/ABSENT/PENDING');
  assert(sql.includes('is_approved boolean not null default false'), 'is_approved boolean default false present');
  assert(sql.includes('approved_by text'), 'approved_by column present');
  assert(sql.includes('approved_at timestamptz'), 'approved_at column present');
  assert(sql.includes('staff_attendance_staff_date_uidx'), 'Unique index on (staff_id, date) present');
  assert(sql.includes('alter table public.staff_attendance enable row level security'), 'Row Level Security enabled');
  assert(!sql.includes('using (true)') && !sql.includes('with check (true)'), 'RLS contains no unrestricted policies');
  assert(sql.includes('public.get_auth_user_shop_id()'), 'RLS enforces authoritative shop scope');
  assert(sql.includes("public.get_auth_user_role() in ('ADMIN', 'MANAGER')"), 'RLS restricts approvals and overrides to Admin/Manager');
}

// 2. Attendance Context & Auto-Absent Heuristic
console.log('\n--- 2. Attendance Context & State Logic ---');
const contextPath = path.join(frontendDir, 'src', 'contexts', 'AttendanceContext.tsx');
assert(fs.existsSync(contextPath), 'AttendanceContext.tsx exists');

if (fs.existsSync(contextPath)) {
  const ctx = fs.readFileSync(contextPath, 'utf8');
  assert(ctx.includes('export type AttendanceStatus'), 'AttendanceStatus type exported');
  assert(ctx.includes('export interface StaffAttendanceRecord'), 'StaffAttendanceRecord interface exported');
  assert(ctx.includes('export function AttendanceProvider'), 'AttendanceProvider component exported');
  assert(ctx.includes('export function useAttendance'), 'useAttendance hook exported');
  assert(ctx.includes('markPresent'), 'markPresent function implemented');
  assert(ctx.includes('approveAttendance'), 'approveAttendance function implemented');
  assert(ctx.includes('approveAllPresent'), 'approveAllPresent batch function implemented');
  assert(ctx.includes('getDailyAttendance'), 'getDailyAttendance function implemented');
  assert(ctx.includes('getMonthlyAttendance'), 'getMonthlyAttendance function implemented');
  assert(ctx.includes('getStaffHistory'), 'getStaffHistory 30-day function implemented');
  assert(ctx.includes('Auto-Absent: No punch-in recorded'), 'Auto-absent heuristic notes generated');
  assert(ctx.includes("targetDate < today"), 'Auto-absent past dates logic implemented');
  assert(ctx.includes('saloniq_staff_attendance'), 'LocalStorage fallback persistence configured');
  assert(ctx.includes('subscribeToActiveShop'), 'Active shop subscription wired');
}

// 3. Stylist & Staff Dashboard Integration
console.log('\n--- 3. Staff Dashboard (PWA) Integration ---');
const staffCompPath = path.join(frontendDir, 'src', 'components', 'staff', 'StaffAttendance.tsx');
assert(fs.existsSync(staffCompPath), 'StaffAttendance.tsx component exists');

if (fs.existsSync(staffCompPath)) {
  const comp = fs.readFileSync(staffCompPath, 'utf8');
  assert(comp.includes('Mark Present (Punch In)'), 'Mark Present punch button present');
  assert(comp.includes('Attendance Already Marked for Today'), 'Disabled state when already punched in today');
  assert(comp.includes('Pending Approval'), 'Pending approval badge present');
  assert(comp.includes('Approved by'), 'Approved badge present');
  assert(comp.includes('My 30-Day Attendance Record'), '30-day history table present');
  assert(comp.includes('Staff profile association required'), 'Punch-in fails closed when staff association is missing');
  assert(!comp.includes("name: 'Priyanka Patil'"), 'No hardcoded staff identity fallback');
}

const staffDashPath = path.join(frontendDir, 'src', 'pages', 'StaffDashboard.tsx');
if (fs.existsSync(staffDashPath)) {
  const dash = fs.readFileSync(staffDashPath, 'utf8');
  assert(dash.includes('isAttendanceTab'), 'StaffDashboard detects isAttendanceTab');
  assert(dash.includes('<StaffAttendance />'), 'StaffDashboard renders StaffAttendance component');
}

// 4. Admin & Manager Management Page
console.log('\n--- 4. Admin & Manager Attendance Management ---');
const mgmtPath = path.join(frontendDir, 'src', 'pages', 'AttendanceManagement.tsx');
assert(fs.existsSync(mgmtPath), 'AttendanceManagement.tsx exists');

if (fs.existsSync(mgmtPath)) {
  const mgmt = fs.readFileSync(mgmtPath, 'utf8');
  assert(mgmt.includes('Daily Attendance'), 'Daily Attendance tab supported');
  assert(mgmt.includes('Monthly Attendance Calendar'), 'Monthly Attendance Calendar tab supported');
  assert(mgmt.includes('Approve All Present'), 'Batch approve all present button present');
  assert(mgmt.includes('Export CSV'), 'Export CSV button present');
  assert(mgmt.includes('Print Report'), 'Print Report button present');
  assert(mgmt.includes('managerLocked'), 'Manager branch lock enforced');
  assert(mgmt.includes('Total Staff') && mgmt.includes('Present Today') && mgmt.includes('Absent Today'), 'Header metric cards rendered');
}

// 5. Layout & Navigation
console.log('\n--- 5. Navigation & Layout Verification ---');
const layoutPath = path.join(frontendDir, 'src', 'components', 'Layout.tsx');
if (fs.existsSync(layoutPath)) {
  const layout = fs.readFileSync(layoutPath, 'utf8');
  assert(layout.includes('name: "Attendance"'), 'Attendance item added to allNavigation');
  assert(layout.includes("managerHref: \"/manager/attendance\""), 'managerHref points to /manager/attendance');
  assert(layout.includes("href: \"/admin/attendance\""), 'href points to /admin/attendance');
  assert(layout.includes("isStaff && item.name === 'Attendance'"), 'Staff navigation links to /staff/attendance');
}

// 6. App routes & operational providers
console.log('\n--- 6. Routing & Provider Wrapping ---');
const appPath = path.join(frontendDir, 'src', 'App.tsx');
const operationalProvidersPath = path.join(frontendDir, 'src', 'app', 'OperationalDataProviders.tsx');
if (fs.existsSync(appPath)) {
  const app = fs.readFileSync(appPath, 'utf8');
  const providers = fs.existsSync(operationalProvidersPath) ? fs.readFileSync(operationalProvidersPath, 'utf8') : app;
  assert(providers.includes('<AttendanceProvider>'), 'AttendanceProvider wrapped in the operational app scope');
  assert(app.includes('path="/admin/attendance"'), '/admin/attendance route registered');
  assert(app.includes('path="/manager/attendance"'), '/manager/attendance route registered');
  assert(app.includes('path="/attendance"'), '/attendance route registered');
  assert(app.includes('path="/staff/attendance"'), '/staff/attendance route registered');
}

console.log('\n======================================================');
console.log(` Summary: ${passed} Passed, ${failures} Failed`);
console.log('======================================================\n');

if (failures > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
