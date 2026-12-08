import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@/components/theme-provider'
import './index.css'
import { areSalonV2ShadowReadsEnabled } from '@/lib/salonV2'

const operationalPrefixes = [
  '/admin', '/manager', '/staff', '/booking', '/inventory', '/purchases',
  '/store', '/customers', '/tally', '/payments-tally', '/reports', '/expenses',
  '/attendance', '/schedule', '/shops', '/staff-dashboard',
  '/plans', '/settings', '/profile', '/index', '/login', '/forgot-password',
  '/change-password', '/reset-password', '/admiin',
];

const initialPath = window.location.pathname;
const isOperationalEntry = operationalPrefixes.some(
  (prefix) => initialPath === prefix || initialPath.startsWith(`${prefix}/`),
);

const App = lazy(() => isOperationalEntry ? import('./App.tsx') : import('./PublicApp.tsx'));


if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error) => {
    console.warn('ApplePai service worker registration failed:', error);
  });
}

if (areSalonV2ShadowReadsEnabled) {
  void import('@/services/salonV2ShadowReadService')
    .then(({ runSalonV2ShadowReadAudit }) => runSalonV2ShadowReadAudit())
    .then((result) => {
      if (result && !result.matches) console.warn('salon_v2 shadow-read mismatch detected.', result.comparisons);
    })
    .catch((error) => console.warn('salon_v2 shadow-read audit failed safely; legacy data remains active.', error));
}

createRoot(document.getElementById("root")!).render(
  <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} storageKey="saloniq_admin_theme_mode">
    <Suspense fallback={<div role="status" className="min-h-screen bg-[#FAF8F5]" aria-label="Loading application" />}>
      <App />
    </Suspense>
  </ThemeProvider>
);
