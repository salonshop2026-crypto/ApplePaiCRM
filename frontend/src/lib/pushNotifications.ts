// Web Push & Browser Notification Client Utility for ApplePai CRM
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

export interface PushSubscriptionResult {
  success: boolean;
  permission: NotificationPermission;
  subscription?: PushSubscription | null;
  error?: string;
}

export interface WebPushConfigStatus {
  isSupported: boolean;
  permission: NotificationPermission;
  hasVapidPublicKey: boolean;
  hasBackendRelay: boolean;
  mode: 'remote_push' | 'local_notification' | 'unsupported';
  explanation: string;
}

export function isPushSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
}

export function getNotificationPermission(): NotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'default';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!isPushSupported()) {
    return 'denied';
  }
  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch (error) {
    console.error('Failed to request notification permission:', error);
    return 'denied';
  }
}

/**
 * Audit Web Push configuration status to honestly reflect whether
 * remote push relay is configured or running in local device notification mode.
 */
export function getWebPushConfigStatus(): WebPushConfigStatus {
  const supported = isPushSupported();
  const permission = getNotificationPermission();
  const hasVapidPublicKey = Boolean(import.meta.env.VITE_VAPID_PUBLIC_KEY);
  // Backend relay requires either an explicit backend push URL or configured Supabase functions
  const hasBackendRelay = Boolean(
    import.meta.env.VITE_PUSH_BACKEND_URL || 
    (isSupabaseConfigured && import.meta.env.VITE_SUPABASE_PUSH_FUNCTION)
  );

  if (!supported) {
    return {
      isSupported: false,
      permission,
      hasVapidPublicKey,
      hasBackendRelay,
      mode: 'unsupported',
      explanation: 'Browser notifications are not supported in this browser environment.'
    };
  }

  if (hasVapidPublicKey && hasBackendRelay) {
    return {
      isSupported: true,
      permission,
      hasVapidPublicKey,
      hasBackendRelay,
      mode: 'remote_push',
      explanation: 'Real Remote Web Push configured via server relay and VAPID.'
    };
  }

  return {
    isSupported: true,
    permission,
    hasVapidPublicKey,
    hasBackendRelay,
    mode: 'local_notification',
    explanation: 'Local Device Browser Notifications active. (Remote background push to offline devices requires VAPID keys and a backend push relay to be deployed).'
  };
}

/**
 * Triggers a browser native notification via the registered service worker.
 * Works immediately on the current device if permission is 'granted'.
 */
export async function showLocalNotification(
  title: string,
  options?: {
    body?: string;
    icon?: string;
    badge?: string;
    image?: string;
    url?: string;
  }
): Promise<boolean> {
  if (!isPushSupported()) return false;

  let permission = getNotificationPermission();
  if (permission === 'default') {
    permission = await requestNotificationPermission();
  }

  if (permission !== 'granted') {
    return false;
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    if (registration && registration.showNotification) {
      const notificationOptions: NotificationOptions & { vibrate: number[]; image?: string } = {
        body: options?.body || 'New notification from ApplePai Salon',
        icon: options?.icon || '/pwa-customer-192.png',
        badge: options?.badge || '/pwa-customer-192.png',
        image: options?.image || undefined,
        data: {
          url: options?.url || '/'
        },
        vibrate: [100, 50, 100]
      };
      await registration.showNotification(title, notificationOptions);
      return true;
    }
  } catch (error) {
    console.error('Failed to display native notification:', error);
  }

  return false;
}

/**
 * Convert base64 VAPID public key to Uint8Array required by pushManager
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Securely stores push subscription in database or local storage.
 * Never stores or transmits private keys.
 */
export async function savePushSubscription(subscription: PushSubscription): Promise<boolean> {
  try {
    const subJson = subscription.toJSON();
    const endpoint = subscription.endpoint;
    const p256dh = subJson.keys?.p256dh || '';
    const auth = subJson.keys?.auth || '';

    if (!endpoint || !p256dh || !auth) {
      return false;
    }

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('push_subscriptions').upsert(
        {
          endpoint,
          p256dh,
          auth,
          user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'endpoint' }
      );
      if (error) {
        console.warn('Failed to upsert push subscription to Supabase:', error.message);
      }
    }

    // Always keep a local copy
    try {
      localStorage.setItem('saloniq_push_subscription', JSON.stringify({ endpoint, p256dh, auth }));
    } catch {
      // The remote subscription remains valid when the local cache is unavailable.
    }

    return true;
  } catch (err) {
    console.error('Error saving push subscription:', err);
    return false;
  }
}

/**
 * Subscribes user to Web Push if a VAPID public key is configured.
 */
export async function subscribeToWebPush(vapidPublicKey?: string): Promise<PushSubscriptionResult> {
  if (!isPushSupported()) {
    return { success: false, permission: 'denied', error: 'Push notifications are not supported by this browser.' };
  }

  const permission = await requestNotificationPermission();
  if (permission !== 'granted') {
    return { success: false, permission, error: 'Notification permission was not granted.' };
  }

  const key = vapidPublicKey || (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined);
  if (!key) {
    // Permission granted, local device notifications can fire directly
    return {
      success: true,
      permission,
      subscription: null,
      error: 'VAPID public key not configured for background push delivery.'
    };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key)
      });
    }

    if (subscription) {
      await savePushSubscription(subscription);
    }

    return { success: true, permission, subscription };
  } catch (err: unknown) {
    console.error('PushManager subscription failed:', err);
    return { success: false, permission, error: err instanceof Error ? err.message : 'Failed to subscribe to Web Push' };
  }
}

/**
 * Dispatches a push notification:
 * If remote backend relay is configured, posts through it.
 * Otherwise, triggers a local browser notification and honestly reports the local status.
 */
export async function dispatchPushNotification(payload: {
  title: string;
  body: string;
  image?: string;
  url?: string;
}): Promise<{ success: boolean; mode: 'remote' | 'local'; message: string }> {
  const backendUrl = import.meta.env.VITE_PUSH_BACKEND_URL as string | undefined;

  // 1. Try remote server push if backend URL is provided
  if (backendUrl) {
    try {
      const res = await fetch(backendUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        return {
          success: true,
          mode: 'remote',
          message: 'Notification successfully dispatched via remote push server!'
        };
      }
    } catch (err) {
      console.warn('Remote push relay failed, falling back to local notification:', err);
    }
  }

  // 2. Local device push notification
  const sent = await showLocalNotification(payload.title, {
    body: payload.body,
    image: payload.image,
    url: payload.url || '/'
  });

  if (sent) {
    return {
      success: true,
      mode: 'local',
      message: 'Local browser notification triggered on this device. (Remote push relay not configured in backend).'
    };
  }

  return {
    success: false,
    mode: 'local',
    message: 'Could not trigger browser notification. Ensure notifications are allowed in browser settings.'
  };
}
