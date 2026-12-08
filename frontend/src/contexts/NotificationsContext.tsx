import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo } from 'react';
import { useAppointments } from './AppointmentsContext';
import { useTally } from './TallyContext';
import { useCustomers } from './CustomersContext';
import { useInventory } from './InventoryContext';
import { useStaff } from './StaffContext';
import { useAuth } from './AuthContext-Loginpage';

export interface NotificationItem {
  id: string;
  type: 'stock' | 'payment' | 'appointment' | 'cancelled' | 'staff';
  title: string;
  message: string;
  time: string;
  read: boolean;
  actionUrl: string;
  priority: 'high' | 'medium' | 'low';
}

export interface NotificationHistoryItem extends NotificationItem {
  firstSeenAt: string;
  lastSeenAt: string;
}

interface NotificationsContextType {
  notifications: NotificationItem[];
  notificationHistory: NotificationHistoryItem[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearNotification: (id: string) => void;
}

const NotificationsContext = createContext<NotificationsContextType | undefined>(undefined);

export const NotificationsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { appointments } = useAppointments();
  const { tallyItems } = useTally();
  const { customers } = useCustomers();
  const { items: inventoryItems } = useInventory();
  const { employees } = useStaff();
  const { user } = useAuth();
  const [calendarTick, setCalendarTick] = useState(() => Date.now());

  // A fresh reminder is generated for every day of the final week in India.
  // This also advances while a dashboard is left open across midnight.
  useEffect(() => {
    const timer = window.setInterval(() => setCalendarTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const [readIds, setReadIds] = useState<Set<string>>(() => {
    const saved = localStorage.getItem('salon_read_notifications');
    return saved ? new Set(JSON.parse(saved)) : new Set();
  });

  const [clearedIds, setClearedIds] = useState<Set<string>>(() => {
    const saved = localStorage.getItem('salon_cleared_notifications');
    return saved ? new Set(JSON.parse(saved)) : new Set();
  });

  const [historyById, setHistoryById] = useState<Record<string, NotificationHistoryItem>>(() => {
    try {
      const saved = localStorage.getItem('salon_notification_history_v1');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    localStorage.setItem('salon_read_notifications', JSON.stringify(Array.from(readIds)));
  }, [readIds]);

  useEffect(() => {
    localStorage.setItem('salon_cleared_notifications', JSON.stringify(Array.from(clearedIds)));
  }, [clearedIds]);

  useEffect(() => {
    try {
      localStorage.setItem('salon_notification_history_v1', JSON.stringify(historyById));
    } catch {
      // Notification history remains available for this session when storage is unavailable.
    }
  }, [historyById]);

  // Dynamically compile real-time notifications from all app modules
  const notifications = useMemo(() => {
    const list: NotificationItem[] = [];

    if (user?.role === 'ADMIN' || user?.role === 'MANAGER') {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      }).formatToParts(calendarTick);
      const part = (name: string) => parts.find(value => value.type === name)?.value || '';
      const month = Number(part('month'));
      const day = Number(part('day'));
      const hour = Number(part('hour'));
      const minute = Number(part('minute'));
      if (month === 3 && day >= 24 && day <= 31 && (day < 31 || hour < 23 || (hour === 23 && minute < 40))) {
        const id = `financial-year-backup-${user.authUserId || user.userName}-${part('year')}-${part('month')}-${part('day')}`;
        list.push({
          id,
          type: 'staff',
          title: 'Financial year backup required',
          message: `Data for 1 Apr ${Number(part('year')) - 1}–31 Mar ${part('year')} is scheduled for cleanup on 31 Mar at 11:40 PM. Download and safely store ${user.role === 'ADMIN' ? 'the all-branch financial-year backup and reports' : 'your branch financial-year backup and reports'} before then.`,
          time: 'Today',
          read: readIds.has(id),
          actionUrl: '/reports',
          priority: 'high',
        });
      }
    }

    // 1. Low Stock Inventory Notifications
    inventoryItems.forEach(item => {
      if (item.stock <= item.minThreshold) {
        list.push({
          id: `stock-${item.id}`,
          type: 'stock',
          title: 'Low Inventory Warning',
          message: `"${item.name}" stock is critical (${item.stock} left, min threshold: ${item.minThreshold}).`,
          time: 'Just now',
          read: readIds.has(`stock-${item.id}`),
          actionUrl: '/inventory',
          priority: item.stock === 0 ? 'high' : 'medium'
        });
      }
    });

    // 2. Pending Payment Notifications (Tally & Customers)
    tallyItems.forEach(tx => {
      if (tx.paymentStatus === 'pending') {
        list.push({
          id: `payment-tally-${tx.id}`,
          type: 'payment',
          title: 'Pending Payment Due',
          message: `${tx.customerName} has pending payment of ₹${tx.totalCost.toLocaleString('en-IN')} for ${tx.services.map(s => s.name).join(', ')}.`,
          time: tx.time || 'Today',
          read: readIds.has(`payment-tally-${tx.id}`),
          actionUrl: '/tally',
          priority: 'high'
        });
      }
    });

    customers.forEach(cust => {
      if (cust.pendingAmount && cust.pendingAmount > 0) {
        list.push({
          id: `payment-cust-${cust.id}`,
          type: 'payment',
          title: 'Customer Pending Balance',
          message: `${cust.name} has total overdue balance of ₹${cust.pendingAmount.toLocaleString('en-IN')}.`,
          time: 'Recent',
          read: readIds.has(`payment-cust-${cust.id}`),
          actionUrl: '/customers',
          priority: 'high'
        });
      }
    });

    // 3. Appointment Notifications (Scheduled & Cancelled)
    appointments.forEach(apt => {
      if (apt.status === 'cancelled') {
        list.push({
          id: `apt-cancelled-${apt.id}`,
          type: 'cancelled',
          title: 'Appointment Cancelled',
          message: `Appointment for ${apt.time} was marked as cancelled.`,
          time: apt.date || 'Today',
          read: readIds.has(`apt-cancelled-${apt.id}`),
          actionUrl: '/booking',
          priority: 'medium'
        });
      } else if (apt.status === 'scheduled') {
        list.push({
          id: `apt-scheduled-${apt.id}`,
          type: 'appointment',
          title: 'Upcoming Appointment',
          message: `Scheduled booking at ${apt.time} (${apt.notes || 'Salon service'}).`,
          time: apt.time || 'Today',
          read: readIds.has(`apt-scheduled-${apt.id}`),
          actionUrl: '/booking',
          priority: 'low'
        });
      }
    });

    // 4. Staff Notifications
    const availableStaffCount = employees.filter(e => e.available).length;
    if (availableStaffCount < employees.length) {
      list.push({
        id: 'staff-status-alert',
        type: 'staff',
        title: 'Staff Duty Alert',
        message: `${availableStaffCount} out of ${employees.length} staff members are currently available.`,
        time: 'Active',
        read: readIds.has('staff-status-alert'),
        actionUrl: '/schedule',
        priority: 'low'
      });
    }

    // Filter out cleared notifications
    return list.filter(item => !clearedIds.has(item.id));
  }, [inventoryItems, tallyItems, customers, appointments, employees, readIds, clearedIds, user, calendarTick]);

  const unreadCount = useMemo(() => {
    return notifications.filter(n => !n.read).length;
  }, [notifications]);

  useEffect(() => {
    if (notifications.length === 0) return;
    const observedAt = new Date().toISOString();
    setHistoryById(previous => {
      const next = { ...previous };
      let changed = false;
      notifications.forEach(notification => {
        const existing = previous[notification.id];
        const updated: NotificationHistoryItem = {
          ...notification,
          firstSeenAt: existing?.firstSeenAt || observedAt,
          lastSeenAt: observedAt,
        };
        if (!existing || existing.title !== updated.title || existing.message !== updated.message || existing.read !== updated.read || existing.actionUrl !== updated.actionUrl) {
          next[notification.id] = updated;
          changed = true;
        }
      });
      return changed ? next : previous;
    });
  }, [notifications]);

  const notificationHistory = useMemo(() => Object.values(historyById)
    .filter(item => !clearedIds.has(item.id))
    .map(item => ({ ...item, read: readIds.has(item.id) }))
    .sort((a, b) => new Date(b.firstSeenAt).getTime() - new Date(a.firstSeenAt).getTime()), [historyById, clearedIds, readIds]);

  const markAsRead = (id: string) => {
    setReadIds(prev => {
      const updated = new Set(prev);
      updated.add(id);
      return updated;
    });
  };

  const markAllAsRead = () => {
    setReadIds(new Set([...notifications.map(n => n.id), ...notificationHistory.map(n => n.id)]));
  };

  const clearNotification = (id: string) => {
    setClearedIds(prev => {
      const updated = new Set(prev);
      updated.add(id);
      return updated;
    });
  };

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        notificationHistory,
        unreadCount,
        markAsRead,
        markAllAsRead,
        clearNotification
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationsContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationsProvider');
  }
  return context;
};
