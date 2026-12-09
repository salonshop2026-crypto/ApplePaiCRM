const CACHE_NAME = 'applepai-shell-v16';
const APP_SHELL = [
  '/',
  '/index.html',
  '/index-admin.html',
  '/index-manager.html',
  '/index-staff.html',
  '/index-pwa-public.html',
  '/index-pwa-admin.html',
  '/index-pwa-manager.html',
  '/index-pwa-staff.html',
  '/manifest-customer.webmanifest',
  '/manifest-public.webmanifest',
  '/manifest-admin.webmanifest',
  '/manifest-manager.webmanifest',
  '/manifest-staff.webmanifest',
  '/pwa-customer-180.png',
  '/pwa-customer-192.png',
  '/pwa-customer-512.png',
  '/pwa-public-180.png',
  '/pwa-public-192.png',
  '/pwa-public-512.png',
  '/pwa-admin-180.png',
  '/pwa-admin-192.png',
  '/pwa-admin-512.png',
  '/pwa-manager-180.png',
  '/pwa-manager-192.png',
  '/pwa-manager-512.png',
  '/pwa-staff-180.png',
  '/pwa-staff-192.png',
  '/pwa-staff-512.png',
  '/pwa-public-maskable-512.png',
  '/pwa-admin-maskable-512.png',
  '/pwa-manager-maskable-512.png',
  '/pwa-staff-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('applepai-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Security & Stability: Never cache sensitive Supabase Auth/DB or backend API requests
  if (
    url.hostname.includes('supabase.co') ||
    url.pathname.startsWith('/api') ||
    url.pathname.includes('/rest/v1') ||
    url.pathname.includes('/auth/v1') ||
    url.pathname.includes('/storage/v1')
  ) {
    return;
  }

  // Development: Never cache Vite dev modules, HMR requests, or internal dev routes
  if (
    url.pathname.includes('/@vite/') ||
    url.pathname === '/@react-refresh' ||
    url.pathname.includes('/@fs/') ||
    url.pathname.includes('/src/') ||
    url.pathname.includes('/node_modules/') ||
    url.search.includes('t=')
  ) {
    return;
  }

  // Navigation mode (SPA): Network first, falling back to role-specific entry HTML
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const path = url.pathname;
        if (path === '/manager' || path.startsWith('/manager/')) {
          return (await caches.match('/index-manager.html')) || caches.match('/index.html');
        }
        if (path === '/staff' || path.startsWith('/staff/') || path === '/staff-dashboard' || path.startsWith('/staff-dashboard/')) {
          return (await caches.match('/index-staff.html')) || caches.match('/index.html');
        }
        if (
          path === '/admin' || path.startsWith('/admin/') ||
          path === '/admiin' || path.startsWith('/admiin/') ||
          path === '/login'
        ) {
          return (await caches.match('/index-admin.html')) || caches.match('/index.html');
        }
        return caches.match('/index.html');
      }).catch(() => undefined).then((response) => response || new Response(
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ApplePai is offline</title><h1>ApplePai is offline</h1><p>Reconnect to the internet and refresh this page.</p></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      ))
    );
    return;
  }

  // Manifests: Always prefer fresh manifests from network so switching between
  // Customer, Admin, Manager, and Staff PWAs immediately adopts the correct identity
  if (event.request.destination === 'manifest' || url.pathname.endsWith('.webmanifest')) {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cached = await caches.match(event.request).catch(() => undefined);
        return cached || new Response(null, { status: 503 });
      })
    );
    return;
  }

  // Cache static files only. Browser-managed requests can handle their own failures.
  if (!APP_SHELL.includes(url.pathname) && !['script', 'style', 'image', 'font', 'worker'].includes(event.request.destination)) return;

  event.respondWith((async () => {
    const cached = await caches.match(event.request).catch(() => undefined);
    if (cached) return cached;

    const response = await fetch(event.request).catch(() => new Response(null, { status: 503 }));
    if (response.status === 200 && !response.redirected && response.type !== 'opaque') {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {}));
    }
    return response;
  })());
});

// ==============================================================================
// Web Push & Operating System Background Notifications
// ==============================================================================

self.addEventListener('push', (event) => {
  let payload = {
    title: 'ApplePai Salon',
    body: 'New exclusive beauty offer from ApplePai Salon',
    url: '/',
    icon: '/pwa-customer-192.png',
    badge: '/pwa-customer-192.png',
  };

  if (event.data) {
    try {
      const json = event.data.json();
      payload = { ...payload, ...json };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const notificationOptions = {
    body: payload.body,
    icon: payload.icon || '/pwa-customer-192.png',
    badge: payload.badge || '/pwa-customer-192.png',
    image: payload.image || undefined,
    data: {
      url: payload.url || '/'
    },
    vibrate: [100, 50, 100],
    tag: payload.tag || 'applepai-broadcast'
  };

  event.waitUntil(
    self.registration.showNotification(payload.title, notificationOptions)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(targetUrl) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

