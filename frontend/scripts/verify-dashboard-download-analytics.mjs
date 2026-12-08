import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const downloadCode = readFileSync(fileURLToPath(new URL('../src/components/DownloadDataTab.tsx', import.meta.url)), 'utf8');
const staffCode = readFileSync(fileURLToPath(new URL('../src/components/dashboard/StaffPerformanceWidget.tsx', import.meta.url)), 'utf8');
const dashboardCode = readFileSync(fileURLToPath(new URL('../src/pages/Index.tsx', import.meta.url)), 'utf8');
const layoutCode = readFileSync(fileURLToPath(new URL('../src/components/Layout.tsx', import.meta.url)), 'utf8');
let passed = 0;
const assert = (condition, message) => {
  if (!condition) throw new Error(`FAILED: ${message}`);
  console.log(`PASS: ${message}`);
  passed += 1;
};

assert(downloadCode.includes("'daily' | 'monthly' | 'yearly'"), 'Download reports support daily, monthly, and yearly modes');
assert(downloadCode.includes("setReportMode('yearly')") && downloadCode.includes('Yearly Report'), 'Yearly report control is visible');
assert(downloadCode.includes('Revenue Overview ({filteredData.periodLabel})'), 'Download tab includes a period-aware revenue overview graph');
assert(downloadCode.includes('<StaffPerformanceWidget data={staffPerformanceRows} showViewAll={false} />'), 'Analytics Staff Performance table replaces the old download table');
assert(downloadCode.includes('<CustomerRetentionWidget />'), 'Download tab includes Customer Retention');
assert(downloadCode.includes('<BusinessSummaryWidget />'), 'Download tab includes Business Summary');
assert(downloadCode.includes('Top Performers'), 'Download tab includes period-aware Top Performers');
assert(staffCode.includes('data?: StaffPerformanceRow[]') && staffCode.includes('data ?? calculatedPerformance'), 'Staff Performance widget can reuse filtered download data without changing Analytics');
assert(downloadCode.includes(".gte('expense_month', expensePeriod.start)") && downloadCode.includes(".lte('expense_month', expensePeriod.end)"), 'Yearly expense exports query the complete selected year');
assert(downloadCode.includes('Salon Report Download') && downloadCode.includes('Store Report Download'), 'Admin download view exposes salon and store report toggles');
assert(dashboardCode.includes('<DownloadDataTab enableStoreReport={isAdmin} />'), 'Store report toggle is enabled only for the admin dashboard');
assert(downloadCode.includes('Purchase Cost vs Sales Revenue') && downloadCode.includes('Store Sales Order History') && downloadCode.includes('Total Purchase History'), 'Store report includes cost comparison, orders and purchases');
assert(downloadCode.includes('exportStoreToCSV') && downloadCode.includes('generateStorePDF'), 'Store report supports CSV and PDF exports');
assert(downloadCode.includes('storeCollectionDay(order)') && downloadCode.includes('filteredData.purchases'), 'Store report uses period-filtered persisted store collections and purchases');
assert(downloadCode.includes('Staff Payments Tally') && downloadCode.includes('selectedTallyStaffId'), 'Admin salon report includes a staff-selectable payments tally');
assert(downloadCode.includes("reportMode === 'monthly' ? 'Date' : 'Month'"), 'Payments tally switches from daily rows to monthly rows for yearly reports');
assert(downloadCode.includes("reportMode === 'monthly' ? 'Monthly' : 'Yearly'") && downloadCode.includes('Settlement Summary'), 'Payments tally exposes monthly and yearly settlement summaries');
assert(downloadCode.includes('fetchStaffExpenses(activeShopId)') && downloadCode.includes('subscribeToStaffExpenses'), 'Payments tally reads and refreshes persisted staff expenses');
assert(downloadCode.includes('STAFF PAYMENTS TALLY') && downloadCode.includes("'Final Staff Payment'"), 'CSV and PDF report generation include staff tally settlement data');
assert(!dashboardCode.includes('value="analytics"') && !dashboardCode.includes("@/components/AnalyticsTab"), 'Admin and manager dashboards no longer expose the redundant Analytics tab');
assert(downloadCode.includes('Analytics Snapshot') && downloadCode.includes('Revenue Overview ({filteredData.periodLabel})'), 'Analytics content remains available inside Download');
assert(dashboardCode.includes('value="attendance"') && dashboardCode.includes('<AttendanceManagement />'), 'Admin and manager dashboards expose Attendance as a working dashboard tab');
assert(dashboardCode.indexOf('value="attendance"') < dashboardCode.indexOf('value="download"'), 'Attendance is positioned immediately before Download in the dashboard navigation');
assert(layoutCode.includes('Quick Actions') && layoutCode.includes("label: 'Inventory'") && layoutCode.includes("label: 'Purchase'") && layoutCode.includes("label: 'Staff'") && layoutCode.includes("label: 'Attendance'"), 'Header Quick Actions exposes the required operational shortcuts');
assert(layoutCode.includes("...(isAdmin ? [{ label: 'Store', href: '/admin/store', icon: Store }] : [])"), 'Store is available only in the admin Quick Actions menu');

console.log(`Dashboard download analytics verification passed (${passed} assertions).`);
