import { getCachedUserForScope } from '@/lib/portalAuthStorage';

export type PwaAppKind = 'customer' | 'admin' | 'manager' | 'staff' | 'public';

export const getPwaAppKind = (pathname: string): PwaAppKind => {
  if (pathname === '/manager' || pathname.startsWith('/manager/')) {
    return 'manager';
  }
  if (
    pathname === '/staff' ||
    pathname.startsWith('/staff/') ||
    pathname === '/staff-dashboard' ||
    pathname.startsWith('/staff-dashboard/')
  ) {
    return 'staff';
  }
  if (pathname === '/booking' || pathname.startsWith('/booking/')) {
    try {
      if (typeof window !== 'undefined') {
        const storedUser = getCachedUserForScope('manager') || getCachedUserForScope('staff');
        if (storedUser) {
          const parsed = JSON.parse(storedUser);
          if (parsed.role === 'MANAGER') {
            return 'manager';
          }
          if (parsed.role === 'STAFF') {
            return 'staff';
          }
        }
      }
    } catch {
      // Fallback to admin
    }
  }
  if (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/admiin' ||
    pathname.startsWith('/admiin/') ||
    pathname === '/login' ||
    pathname === '/forgot-password' ||
    pathname === '/change-password' ||
    pathname === '/reset-password' ||
    pathname === '/index' ||
    pathname.startsWith('/index/') ||
    pathname === '/booking' ||
    pathname === '/inventory' ||
    pathname === '/purchases' ||
    pathname === '/store' ||
    pathname === '/customers' ||
    pathname === '/shops' ||
    pathname.startsWith('/shops/') ||
    pathname === '/schedule' ||
    pathname === '/tally' ||
    pathname === '/payments-tally' ||
    pathname.startsWith('/payments-tally/') ||
    pathname === '/reports' ||
    pathname === '/expenses' ||
    pathname === '/plans' ||
    pathname === '/settings' ||
    pathname === '/profile'
  ) {
    return 'admin';
  }
  return 'public';
};

const config = {
  customer: {
    name: 'ApplePai Salon — Public',
    manifest: '/manifest-public.webmanifest',
    icon: '/pwa-public-192.png',
    appleIcon: '/pwa-public-180.png',
    themeColor: '#FAF8F5',
  },
  public: {
    name: 'ApplePai Salon — Public',
    manifest: '/manifest-public.webmanifest',
    icon: '/pwa-public-192.png',
    appleIcon: '/pwa-public-180.png',
    themeColor: '#FAF8F5',
  },
  admin: {
    name: 'ApplePai Admin',
    manifest: '/manifest-admin.webmanifest',
    icon: '/pwa-admin-192.png',
    appleIcon: '/pwa-admin-180.png',
    themeColor: '#071827',
  },
  manager: {
    name: 'ApplePai Manager',
    manifest: '/manifest-manager.webmanifest',
    icon: '/pwa-manager-192.png',
    appleIcon: '/pwa-manager-180.png',
    themeColor: '#1e1b4b',
  },
  staff: {
    name: 'ApplePai Staff',
    manifest: '/manifest-staff.webmanifest',
    icon: '/pwa-staff-192.png',
    appleIcon: '/pwa-staff-180.png',
    themeColor: '#064e3b',
  },
} satisfies Record<
  PwaAppKind,
  { name: string; manifest: string; icon: string; appleIcon: string; themeColor: string }
>;

export function configurePwaIdentity(kind: PwaAppKind) {
  const normalizedKind = kind === 'customer' ? 'public' : kind;
  const selected = config[normalizedKind] || config.public;
  const manifest = document.querySelector<HTMLLinkElement>('#app-manifest');
  const favicon = document.querySelector<HTMLLinkElement>('#app-favicon');
  const appleIcon = document.querySelector<HTMLLinkElement>('#apple-touch-icon');
  const appleTitle = document.querySelector<HTMLMetaElement>('#apple-mobile-web-app-title');
  const themeColor = document.querySelector<HTMLMetaElement>('#app-theme-color');

  if (manifest) {
    if (manifest.getAttribute('href') !== selected.manifest) {
      const newManifest = document.createElement('link');
      newManifest.id = 'app-manifest';
      newManifest.rel = 'manifest';
      newManifest.href = selected.manifest;
      manifest.replaceWith(newManifest);
    }
  } else {
    const newManifest = document.createElement('link');
    newManifest.id = 'app-manifest';
    newManifest.rel = 'manifest';
    newManifest.href = selected.manifest;
    document.head.appendChild(newManifest);
  }

  if (favicon && favicon.getAttribute('href') !== selected.icon) {
    favicon.setAttribute('href', selected.icon);
  }
  if (appleIcon && appleIcon.getAttribute('href') !== selected.appleIcon) {
    appleIcon.setAttribute('href', selected.appleIcon);
  }
  if (appleTitle && appleTitle.getAttribute('content') !== selected.name) {
    appleTitle.setAttribute('content', selected.name);
  }
  if (themeColor && themeColor.getAttribute('content') !== selected.themeColor) {
    themeColor.setAttribute('content', selected.themeColor);
  }
  if (document.documentElement.dataset.pwaKind !== normalizedKind) {
    document.documentElement.dataset.pwaKind = normalizedKind;
  }
}
