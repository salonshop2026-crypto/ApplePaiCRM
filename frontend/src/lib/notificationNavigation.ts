import type { NotificationItem } from '@/contexts/NotificationsContext';

type DashboardRole = 'ADMIN' | 'MANAGER' | 'STAFF';

export function getNotificationCenterPath(role: DashboardRole | undefined) {
  const base = role === 'MANAGER' ? '/manager' : role === 'STAFF' ? '/staff' : '/admin';
  return `${base}/notifications`;
}

/** Resolve operational notification links inside the signed-in user's dashboard. */
export function getNotificationPath(
  role: DashboardRole | undefined,
  item: Pick<NotificationItem, 'id' | 'type' | 'actionUrl'> & { source?: 'operational' | 'broadcast' },
) {
  const base = role === 'MANAGER' ? '/manager' : role === 'STAFF' ? '/staff' : '/admin';
  const notificationsPath = getNotificationCenterPath(role);

  if (item.source === 'broadcast') return notificationsPath;

  if (item.id.startsWith('financial-year-backup-')) return `${base}/reports`;

  if (item.id.startsWith('payment-cust-')) {
    if (role === 'STAFF') return `${base}/booking`;
    return `${base}/customers?payment=pending`;
  }

  if (item.id.startsWith('payment-tally-')) {
    return role === 'STAFF' ? `${base}/booking` : `${base}/payments-tally`;
  }

  switch (item.type) {
    case 'stock':
      return role === 'STAFF' ? `${base}/in-use-products` : `${base}/inventory`;
    case 'appointment':
    case 'cancelled':
      return `${base}/booking`;
    case 'staff':
      return role === 'STAFF' ? `${base}/attendance` : `${base}/schedule`;
    case 'payment':
      return role === 'STAFF' ? `${base}/booking` : `${base}/payments-tally`;
  }

  // Old or unclassified notifications still land somewhere useful.
  return notificationsPath;
}
