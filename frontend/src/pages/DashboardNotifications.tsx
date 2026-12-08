import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Calendar,
  CheckCheck,
  CreditCard,
  Megaphone,
  Package,
  Send,
  Users,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNotifications, type NotificationItem } from '@/contexts/NotificationsContext';
import { usePublicNotifications } from '@/contexts/PublicNotificationsContext';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { cn } from '@/lib/utils';
import { getNotificationPath } from '@/lib/notificationNavigation';

type Filter = 'all' | 'unread' | 'alerts' | 'appointments' | 'broadcasts';
type FeedItem = NotificationItem & {
  source: 'operational' | 'broadcast';
  sourceId?: string;
  createdAt: string;
};

const iconFor = (item: FeedItem) => {
  if (item.source === 'broadcast') return <Megaphone className="h-4 w-4 text-violet-600" />;
  if (item.type === 'stock') return <Package className="h-4 w-4 text-amber-600" />;
  if (item.type === 'payment') return <CreditCard className="h-4 w-4 text-rose-600" />;
  if (item.type === 'appointment') return <Calendar className="h-4 w-4 text-blue-600" />;
  if (item.type === 'cancelled') return <XCircle className="h-4 w-4 text-rose-600" />;
  return <Users className="h-4 w-4 text-emerald-600" />;
};

const formatTimestamp = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recent';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

export default function DashboardNotifications() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    notificationHistory,
    markAsRead: markOperationalRead,
    markAllAsRead: markAllOperationalRead,
  } = useNotifications();
  const {
    publicNotifications: broadcasts,
    isRead: isBroadcastRead,
    markAsRead: markBroadcastRead,
    markAllAsRead: markAllBroadcastRead,
  } = usePublicNotifications();
  const [filter, setFilter] = useState<Filter>('all');

  const feed = useMemo<FeedItem[]>(() => [
    ...broadcasts.map(item => ({
      id: `broadcast-${item.id}`,
      sourceId: item.id,
      source: 'broadcast' as const,
      type: 'staff' as const,
      title: item.title,
      message: item.message,
      time: formatTimestamp(item.createdAt),
      createdAt: item.createdAt,
      read: isBroadcastRead(item.id),
      actionUrl: '',
      priority: 'medium' as const,
    })),
    ...notificationHistory.map(item => ({
      ...item,
      source: 'operational' as const,
      createdAt: item.firstSeenAt,
    })),
  ].sort((a, b) => {
    const unreadOrder = Number(a.read) - Number(b.read);
    if (unreadOrder !== 0) return unreadOrder;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  }), [broadcasts, notificationHistory, isBroadcastRead]);

  const filtered = feed.filter(item => {
    if (filter === 'unread') return !item.read;
    if (filter === 'alerts') return item.type === 'stock' || item.type === 'payment' || item.id.startsWith('financial-year-backup-');
    if (filter === 'appointments') return item.type === 'appointment' || item.type === 'cancelled';
    if (filter === 'broadcasts') return item.source === 'broadcast';
    return true;
  });
  const unread = filtered.filter(item => !item.read);
  const seen = filtered.filter(item => item.read);

  const openNotification = async (item: FeedItem) => {
    if (item.source === 'broadcast' && item.sourceId) await markBroadcastRead(item.sourceId);
    else markOperationalRead(item.id);
    navigate(getNotificationPath(user?.role, item));
  };

  const markEverythingRead = () => {
    markAllOperationalRead();
    void markAllBroadcastRead();
  };

  const renderSection = (title: string, items: FeedItem[], description: string) => {
    if (items.length === 0) return null;
    return (
      <section aria-labelledby={`notification-${title.toLowerCase().replace(/\s+/g, '-')}`} className="space-y-2">
        <div className="flex items-end justify-between gap-3 px-1">
          <div>
            <h2 id={`notification-${title.toLowerCase().replace(/\s+/g, '-')}`} className="text-sm font-black text-foreground">{title}</h2>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
          <span className="text-xs font-bold text-muted-foreground">{items.length}</span>
        </div>
        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card divide-y divide-border/50">
          {items.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => void openNotification(item)}
              className={cn(
                'flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500',
                !item.read && 'bg-amber-500/5',
              )}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border/60 bg-background">
                {iconFor(item)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <span className={cn('text-sm text-foreground', item.read ? 'font-semibold' : 'font-black')}>{item.title}</span>
                  <span className="text-[11px] text-muted-foreground">{formatTimestamp(item.createdAt)}</span>
                </span>
                <span className="mt-1 block text-xs leading-5 text-muted-foreground">{item.message}</span>
                <span className="mt-2 inline-flex rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold capitalize text-muted-foreground">
                  {item.source === 'broadcast' ? 'Broadcast' : item.type}
                </span>
              </span>
              {!item.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-label="Unread" />}
            </button>
          ))}
        </div>
      </section>
    );
  };

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: `All (${feed.length})` },
    { id: 'unread', label: `Unread (${feed.filter(item => !item.read).length})` },
    { id: 'alerts', label: 'Alerts' },
    { id: 'appointments', label: 'Bookings' },
    { id: 'broadcasts', label: 'Broadcasts' },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <header className="flex flex-col gap-4 border-b border-border/60 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-amber-500" />
            <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">Notifications</h1>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Unread updates stay on top. Opened notifications move into your complete history below.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user?.role === 'ADMIN' && (
            <Button onClick={() => navigate('/admin/notifications/push')} className="gap-2 bg-amber-500 font-bold text-amber-950 hover:bg-amber-400">
              <Send className="h-4 w-4" /> Push Notifications
            </Button>
          )}
          {feed.some(item => !item.read) && (
            <Button variant="outline" onClick={markEverythingRead} className="gap-2">
              <CheckCheck className="h-4 w-4" /> Mark all read
            </Button>
          )}
        </div>
      </header>

      <nav aria-label="Notification filters" className="flex gap-2 overflow-x-auto pb-1">
        {filters.map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors',
              filter === item.id ? 'border-amber-500 bg-amber-500 text-amber-950' : 'border-border bg-background text-muted-foreground hover:text-foreground',
            )}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-12 text-center">
          <Bell className="mx-auto h-9 w-9 text-muted-foreground/50" />
          <h2 className="mt-3 text-sm font-bold text-foreground">No notifications in this view</h2>
          <p className="mt-1 text-xs text-muted-foreground">New salon activity and broadcasts will appear here.</p>
        </div>
      ) : (
        <div className="space-y-7">
          {renderSection('Unread', unread, 'New items requiring your attention')}
          {renderSection('Notification history', seen, 'Recent and past notifications you have already opened')}
        </div>
      )}
    </div>
  );
}
