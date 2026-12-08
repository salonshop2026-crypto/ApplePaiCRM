import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const files = {
  app: fileURLToPath(new URL('../src/App.tsx', import.meta.url)),
  layout: fileURLToPath(new URL('../src/components/Layout.tsx', import.meta.url)),
  popover: fileURLToPath(new URL('../src/components/NotificationPopover.tsx', import.meta.url)),
  context: fileURLToPath(new URL('../src/contexts/NotificationsContext.tsx', import.meta.url)),
  center: fileURLToPath(new URL('../src/pages/DashboardNotifications.tsx', import.meta.url)),
};

for (const [name, path] of Object.entries(files)) {
  if (!existsSync(path)) throw new Error(`${name} source is missing: ${path}`);
}

const source = Object.fromEntries(Object.entries(files).map(([name, path]) => [name, readFileSync(path, 'utf8')]));
let passed = 0;
const assert = (condition, message) => {
  if (!condition) throw new Error(`FAILED: ${message}`);
  console.log(`PASS: ${message}`);
  passed += 1;
};

assert(
  source.popover.includes('Number(a.read) - Number(b.read)'),
  'Notification popover keeps unread items above read items',
);
assert(
  source.popover.includes("'/manager/notifications'") && source.popover.includes("'/staff/notifications'") && source.popover.includes("'/admin/notifications'"),
  'View-all action resolves to the correct role-scoped notification center',
);
assert(
  source.popover.includes("user?.role === 'ADMIN'") &&
  source.popover.includes("navigate('/admin/notifications/push')") &&
  source.popover.includes('Push Notification'),
  'Popover footer exposes Push Notification beside View All only for admins',
);
assert(
  source.app.includes('path="/admin/notifications"') && source.app.includes('path="/manager/notifications"') && source.app.includes('path="/staff/notifications"'),
  'Admin, manager, and staff notification center routes are registered',
);
assert(
  source.app.includes('path="/admin/notifications/push"') && source.app.includes("allowedRoles={['ADMIN']}"),
  'Push-notification management remains protected by an admin-only route',
);
assert(
  !source.layout.includes('name: "Push Notifications"'),
  'Push Notifications was removed from the admin sidebar',
);
assert(
  source.center.includes("user?.role === 'ADMIN'") && source.center.includes("navigate('/admin/notifications/push')"),
  'Only admins receive the Push Notifications action in the shared notification center',
);
assert(
  source.center.includes("renderSection('Unread'") && source.center.includes("renderSection('Notification history'"),
  'Notification center separates unread updates from recent and past history',
);
assert(
  source.context.includes('salon_notification_history_v1') && source.context.includes('notificationHistory'),
  'Operational notification history is persisted and exposed to the shared page',
);
assert(
  source.context.includes('...notificationHistory.map(n => n.id)'),
  'Mark-all-read covers both current notifications and retained history',
);

console.log(`\nDashboard notification center verification passed (${passed} assertions).`);
