import { subscribeTableRefresh } from '@/services/realtimeRefresh';
import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { createId, isUuid, reportPersistenceError } from '@/services/salonDataService';
import { useAuth } from '@/contexts/AuthContext-Loginpage';

export type NotificationAudience = 'public' | 'manager' | 'staff';

export interface PublicNotificationItem {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  readCount?: number;
  status?: 'published' | 'draft' | 'cancelled';
  // Optional backward compatibility fields
  type?: string;
  imageUrl?: string;
  durationType?: string;
  expiresAt?: string;
  category?: string;
  audiences: NotificationAudience[];
}

type PublicNotificationInput = Pick<PublicNotificationItem, 'title' | 'message'> &
  Partial<Omit<PublicNotificationItem, 'id' | 'title' | 'message' | 'createdAt'>> &
  Record<string, unknown>;

interface PublicNotificationRow {
  id: string; title?: string; message?: string; created_at: string;
  status?: PublicNotificationItem['status']; read_count?: number;
  audiences?: NotificationAudience[];
}

export function isFlyerNotification(item: PublicNotificationItem): boolean {
  return false;
}

export function getClientDeviceId(): string {
  try {
    let id = localStorage.getItem('saloniq_visitor_device_id_v2');
    if (!id) {
      id = 'dev_' + Math.random().toString(36).substring(2, 10) + '_' + Date.now().toString(36);
      localStorage.setItem('saloniq_visitor_device_id_v2', id);
    }
    return id;
  } catch {
    return 'dev_default';
  }
}

interface PublicNotificationsContextType {
  notifications: PublicNotificationItem[];
  publicNotifications: PublicNotificationItem[];
  unreadCount: number;
  isLoading: boolean;
  createNotification: (
    data: PublicNotificationInput
  ) => Promise<PublicNotificationItem>;
  deleteNotification: (id: string) => Promise<void>;
  deleteNotificationGlobal: (id: string) => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  dismissNotificationUser: (id: string) => Promise<void>;
  isRead: (id: string) => boolean;
  isDismissed: (id: string) => boolean;
  updateNotification: (id: string, updates: Partial<PublicNotificationItem>) => Promise<void>;
  togglePublish: (id: string) => Promise<void>;
}

export const INITIAL_PUBLIC_NOTIFICATIONS: PublicNotificationItem[] = [];

const LOCAL_STORAGE_NOTIFS = 'saloniq_public_text_notifications_v4';
const LOCAL_STORAGE_READS = 'saloniq_user_reads_v4';
const LOCAL_STORAGE_DISMISSALS = 'saloniq_user_dismissals_v4';

const PublicNotificationsContext = createContext<PublicNotificationsContextType | undefined>(undefined);

export const PublicNotificationsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const currentUserId = user?.authUserId && isUuid(user.authUserId) ? user.authUserId : null;
  const clientDeviceId = useMemo(() => getClientDeviceId(), []);

  // All notifications list (for admin management)
  const [refreshKey,setRefreshKey]=useState(0);
  useEffect(()=>subscribeTableRefresh(["public_notifications"],()=>setRefreshKey(value=>value+1)),[]);
  const [notifications, setNotifications] = useState<PublicNotificationItem[]>(() => {
    if (isSupabaseConfigured) return [];
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_NOTIFS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((item: PublicNotificationItem) => ({ ...item, audiences: item.audiences?.length ? item.audiences : ['public'] }));
        }
      }
    } catch {
      // Fall back to the initial notifications when browser storage is unavailable.
    }
    return INITIAL_PUBLIC_NOTIFICATIONS;
  });

  // Read notifications by current user/device
  const [readIds, setReadIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_READS);
      if (saved) {
        return new Set(JSON.parse(saved));
      }
    } catch {
      // Fall back to an empty read set when browser storage is unavailable.
    }
    return new Set();
  });

  // Notifications dismissed by current user/device (removed for this user only)
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_DISMISSALS);
      if (saved) {
        return new Set(JSON.parse(saved));
      }
    } catch {
      // Fall back to an empty dismissal set when browser storage is unavailable.
    }
    return new Set();
  });

  const [isLoading, setIsLoading] = useState(false);

  // Sync notifications to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_NOTIFS, JSON.stringify(notifications));
    } catch (e) {
      console.error('Failed to cache notifications:', e);
    }
  }, [notifications]);

  // Sync read status to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_READS, JSON.stringify(Array.from(readIds)));
    } catch (e) {
      console.error('Failed to cache read status:', e);
    }
  }, [readIds]);

  // Sync dismissed status to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_DISMISSALS, JSON.stringify(Array.from(dismissedIds)));
    } catch (e) {
      console.error('Failed to cache dismissals:', e);
    }
  }, [dismissedIds]);

  // Load notifications, user reads, and user dismissals from Supabase
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let active = true;
    (async () => {
      try {
        setIsLoading(true);

        // 1. Fetch published notifications
        const { data: notifsData, error: notifsError } = await supabase
          .from('public_notifications')
          .select('*')
          .order('created_at', { ascending: false });

        if (notifsError) throw notifsError;

        if (active && notifsData) {
          const mapped: PublicNotificationItem[] = notifsData
            .filter((row: PublicNotificationRow) => row.title && row.title.trim())
            .map((row: PublicNotificationRow) => ({
              id: row.id,
              title: row.title,
              message: row.message || '',
              createdAt: row.created_at,
              status: row.status || 'published',
              readCount: row.read_count || 0,
              audiences: row.audiences?.length ? row.audiences : ['public'],
            }));

          setNotifications(mapped);
        }

        // 2. Fetch user reads
        try {
          let readQuery = supabase
            .from('user_notification_reads')
            .select('notification_id');

          if (currentUserId) {
            readQuery = readQuery.or(`user_id.eq.${currentUserId},device_id.eq.${clientDeviceId}`);
          } else {
            readQuery = readQuery.eq('device_id', clientDeviceId);
          }

          const { data: readsData } = await readQuery;
          if (active && readsData) {
            setReadIds((prev) => {
              const updated = new Set(prev);
              readsData.forEach((r: { notification_id: string }) => updated.add(r.notification_id));
              return updated;
            });
          }
        } catch (e) {
          console.warn('Note: user_notification_reads table not queryable, using local cache:', e);
        }

        // 3. Fetch user dismissals
        try {
          let dismissQuery = supabase
            .from('user_notification_dismissals')
            .select('notification_id');

          if (currentUserId) {
            dismissQuery = dismissQuery.or(`user_id.eq.${currentUserId},device_id.eq.${clientDeviceId}`);
          } else {
            dismissQuery = dismissQuery.eq('device_id', clientDeviceId);
          }

          const { data: dismissData } = await dismissQuery;
          if (active && dismissData) {
            setDismissedIds((prev) => {
              const updated = new Set(prev);
              dismissData.forEach((d: { notification_id: string }) => updated.add(d.notification_id));
              return updated;
            });
          }
        } catch (e) {
          console.warn('Note: user_notification_dismissals table not queryable, using local cache:', e);
        }
      } catch (err) {
        reportPersistenceError('public_notifications.load', err);
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [currentUserId, clientDeviceId, refreshKey]);

  // Compute broadcasts for this viewer. Admin manages all rows on the page but
  // does not receive its own broadcasts in the dashboard notification bell.
  const publicNotifications = useMemo(() => {
    const audience: NotificationAudience | null = user?.role === 'MANAGER'
      ? 'manager'
      : user?.role === 'STAFF'
        ? 'staff'
        : user?.role === 'ADMIN'
          ? null
          : 'public';
    return notifications
      .filter((n) => {
        if (!audience || !(n.audiences || ['public']).includes(audience)) return false;
        if (n.status && n.status !== 'published') return false;
        if (dismissedIds.has(n.id)) return false; // Hidden for this user
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [notifications, dismissedIds, user?.role]);

  // Compute unread count for visible notifications
  const unreadCount = useMemo(() => {
    return publicNotifications.filter((n) => !readIds.has(n.id)).length;
  }, [publicNotifications, readIds]);

  const isRead = (id: string) => readIds.has(id);
  const isDismissed = (id: string) => dismissedIds.has(id);

  // User marks a notification as read
  const markAsRead = async (id: string) => {
    if (readIds.has(id)) return;

    setReadIds((prev) => new Set([...prev, id]));

    if (isSupabaseConfigured && supabase && currentUserId && isUuid(id)) {
      try {
        await supabase.from('user_notification_reads').insert({
          notification_id: id,
          user_id: currentUserId || null,
          device_id: clientDeviceId,
          read_at: new Date().toISOString(),
        });
      } catch (err) {
        console.warn('Failed to record read status in Supabase:', err);
      }
    }
  };

  // User marks all currently visible notifications as read
  const markAllAsRead = async () => {
    const unreadVisible = publicNotifications.filter((n) => !readIds.has(n.id));
    if (unreadVisible.length === 0) return;

    const newReadIds = new Set(readIds);
    unreadVisible.forEach((n) => newReadIds.add(n.id));
    setReadIds(newReadIds);

    if (isSupabaseConfigured && supabase && currentUserId) {
      try {
        const rows = unreadVisible.filter((n) => isUuid(n.id)).map((n) => ({
          notification_id: n.id,
          user_id: currentUserId || null,
          device_id: clientDeviceId,
          read_at: new Date().toISOString(),
        }));
        if (rows.length) await supabase.from('user_notification_reads').insert(rows);
      } catch (err) {
        console.warn('Failed to batch record read status in Supabase:', err);
      }
    }
  };

  // User removes/deletes a read notification for themselves only
  const dismissNotificationUser = async (id: string) => {
    // Only allowed if user has already read the notification
    setDismissedIds((prev) => new Set([...prev, id]));

    if (isSupabaseConfigured && supabase && currentUserId && isUuid(id)) {
      try {
        await supabase.from('user_notification_dismissals').insert({
          notification_id: id,
          user_id: currentUserId || null,
          device_id: clientDeviceId,
          dismissed_at: new Date().toISOString(),
        });
      } catch (err) {
        console.warn('Failed to record user dismissal in Supabase:', err);
      }
    }
  };

  // Admin creates notification (instantly available to all public users)
  const createNotification = async (data: PublicNotificationInput) => {
    const newId = createId();
    const newNotif: PublicNotificationItem = {
      id: newId,
      title: data.title.trim(),
      message: data.message.trim(),
      status: 'published',
      createdAt: new Date().toISOString(),
      readCount: 0,
      audiences: data.audiences?.length ? data.audiences : ['public'],
    };

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('public_notifications').insert({
          id: newNotif.id,
          title: newNotif.title,
          message: newNotif.message,
          status: 'published',
          duration_type: 'permanent',
          created_at: newNotif.createdAt,
          audiences: newNotif.audiences,
        });
      if (error) {
        reportPersistenceError('public_notifications.insert', error);
        throw new Error(error.message);
      }
    }

    setNotifications((prev) => [newNotif, ...prev]);
    return newNotif;
  };

  // Admin deletes notification globally for everyone
  const deleteNotificationGlobal = async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    setReadIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('public_notifications').delete().eq('id', id);
      } catch (err) {
        reportPersistenceError('public_notifications.delete', err);
      }
    }
  };

  const updateNotification = async (id: string, updates: Partial<PublicNotificationItem>) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, ...updates } : n))
    );

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('public_notifications').update(updates).eq('id', id);
      } catch (err) {
        reportPersistenceError('public_notifications.update', err);
      }
    }
  };

  const togglePublish = async (id: string) => {
    const target = notifications.find((n) => n.id === id);
    if (!target) return;
    await updateNotification(id, {
      status: target.status === 'published' ? 'draft' : 'published',
    });
  };

  return (
    <PublicNotificationsContext.Provider
      value={{
        notifications,
        publicNotifications,
        unreadCount,
        isLoading,
        createNotification,
        deleteNotification: deleteNotificationGlobal,
        deleteNotificationGlobal,
        markAsRead,
        markAllAsRead,
        dismissNotificationUser,
        isRead,
        isDismissed,
        updateNotification,
        togglePublish,
      }}
    >
      {children}
    </PublicNotificationsContext.Provider>
  );
};

export const usePublicNotifications = () => {
  const context = useContext(PublicNotificationsContext);
  if (!context) {
    throw new Error('usePublicNotifications must be used within a PublicNotificationsProvider');
  }
  return context;
};

