import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useEffect, lazy, Suspense } from "react";
import { RouteErrorBoundary } from "./components/RouteErrorBoundary";
import { AuthProvider, useAuth } from "./contexts/AuthContext-Loginpage";
import ForgotPasswordPage from "@/components/ForgotPasswordPage";
import { ChangePassword } from "@/components/ChangePassword";
import Layout from "@/components/Layout";









import Login from "@/components/LoginPage";


import { Loader2 } from "lucide-react";



import { StoreProvider } from "./contexts/StoreContext";

import { PublicLayout } from "./public-ui/components/PublicLayout";








import { CustomerAuthProvider } from "./contexts/CustomerAuthContext";



import { ServicesProvider } from "./contexts/ServicesContext";
import { AdminThemeProvider } from "./contexts/AdminThemeContext";

import { StylesProvider } from "./contexts/StylesContext";




import { HeroBannersProvider } from "./contexts/HeroBannersContext";
import { HomepageContentProvider } from "./contexts/HomepageContentContext";
import { PublicNotificationsProvider } from "./contexts/PublicNotificationsContext";
import { CartProvider } from "./contexts/CartContext";
import { configurePwaIdentity, getPwaAppKind } from "./lib/pwa";

const AttendanceManagement = lazy(() => import("./pages/AttendanceManagement"));
const Dashboard = lazy(() => import("@/pages/Index"));
const Booking = lazy(() => import("@/pages/Booking"));
const Store = lazy(() => import("@/pages/Store"));
const Customers = lazy(() => import("@/pages/Customers"));
const Shops = lazy(() => import("@/pages/Shops"));
const Schedule = lazy(() => import("@/pages/Schedule"));
const Tally = lazy(() => import("@/pages/Tally"));
const PaymentsTally = lazy(() => import("@/pages/PaymentsTally"));
const Inventory = lazy(() => import("@/pages/Inventory"));
const Profile = lazy(() => import("@/pages/profile"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const StaffDashboard = lazy(() => import("./pages/StaffDashboard"));
const ManagerDashboard = lazy(() => import("./pages/ManagerDashboard"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const HomePage = lazy(() => import("./public-ui/pages/HomePage"));
const ServicesPage = lazy(() => import("./public-ui/pages/ServicesPage"));
const ProductsPage = lazy(() => import("./public-ui/pages/ProductsPage"));
const ProductDetailPage = lazy(() => import("./public-ui/pages/ProductDetailPage"));
const StoresPage = lazy(() => import("./public-ui/pages/StoresPage"));
const StylesPage = lazy(() => import("./public-ui/pages/StylesPage"));
const AccountPage = lazy(() => import("./public-ui/pages/AccountPage"));
const CustomerResetPasswordPage = lazy(() => import("./public-ui/pages/CustomerResetPasswordPage"));
const Reports = lazy(() => import("./pages/Reports"));
const Expenses = lazy(() => import("./pages/Expenses"));
const Purchases = lazy(() => import("./pages/Purchases"));
const StylesManagement = lazy(() => import("./pages/StylesManagement"));
const HeroManagement = lazy(() => import("./pages/HeroManagement"));
const HomepageContentManagement = lazy(() => import("./pages/HomepageContentManagement"));
const PushNotificationsManagement = lazy(() => import("./pages/PushNotificationsManagement"));
const DashboardNotifications = lazy(() => import("./pages/DashboardNotifications"));
const ServicesManagement = lazy(() => import("./pages/ServicesManagement"));
const AccountDataProviders = lazy(() => import("./app/AccountDataProviders"));
const OperationalDataProviders = lazy(() => import("./app/OperationalDataProviders"));

const queryClient = new QueryClient();

const OPERATIONAL_ROUTE_PREFIXES = [
  '/admin', '/manager', '/staff', '/booking', '/inventory', '/purchases',
  '/store', '/customers', '/tally', '/payments-tally', '/reports', '/expenses',
  '/attendance', '/schedule', '/shops', '/staff-dashboard',
  '/plans', '/settings', '/profile', '/index', '/login', '/forgot-password',
  '/change-password', '/reset-password', '/admiin',
];

const DataScopeProviders = ({ children }: { children: React.ReactNode }) => {
  const { pathname } = useLocation();

  if (pathname === '/account' || pathname === '/account/') {
    return <AccountDataProviders>{children}</AccountDataProviders>;
  }

  if (OPERATIONAL_ROUTE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return <OperationalDataProviders>{children}</OperationalDataProviders>;
  }

  return <>{children}</>;
};

const PwaIdentitySync = () => {
  const location = useLocation();

  useEffect(() => {
    const kind = getPwaAppKind(location.pathname);
    const normalizedKind = kind === 'customer' ? 'public' : kind;
    const initialKind = document.documentElement.dataset.pwaKind;
    const normalizedInitial = initialKind === 'customer' ? 'public' : initialKind;

    // Crossing from one SPA to the other needs a fresh document so Chromium
    // creates the install prompt from the newly selected manifest. If a host
    // serves the wrong entry HTML twice, avoid a same-URL reload loop.
    const reloadKey = 'saloniq:pwa-identity-reload';
    if (normalizedInitial && normalizedInitial !== normalizedKind) {
      const requestedUrl = window.location.href;
      if (sessionStorage.getItem(reloadKey) !== requestedUrl) {
        sessionStorage.setItem(reloadKey, requestedUrl);
        window.location.replace(`${location.pathname}${location.search}${location.hash}`);
        return;
      }
    }

    sessionStorage.removeItem(reloadKey);
    configurePwaIdentity(normalizedKind);
  }, [location.pathname, location.search, location.hash]);

  return null;
};

const CanonicalNotFound = () => {
  const location = useLocation();
  const normalizedPath = location.pathname.replace(/\/{2,}/g, '/');

  if (normalizedPath !== location.pathname) {
    return <Navigate to={`${normalizedPath}${location.search}${location.hash}`} replace />;
  }

  return <NotFound />;
};

// Protected route component with role-based access control
interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: ('ADMIN' | 'MANAGER' | 'STAFF')[];
}

const ProtectedRoute = ({ children, allowedRoles }: ProtectedRouteProps) => {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
    if (pathname.startsWith('/manager')) {
      return <Navigate to="/manager" replace />;
    }
    if (pathname.startsWith('/staff')) {
      return <Navigate to="/staff" replace />;
    }
    return <Navigate to="/admin" replace />;
  }

  // Check if user has required role
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    if (user.role === 'STAFF') {
      return <Navigate to="/staff" replace />;
    } else if (user.role === 'MANAGER') {
      return <Navigate to="/manager" replace />;
    } else if (user.role === 'ADMIN') {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to="/admin" replace />;
  }

  return <>{children}</>;
};

// Public only route component
const PublicOnlyRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (isAuthenticated && user) {
    switch (user.role) {
      case 'STAFF':
        return <Navigate to="/staff" replace />;
      case 'MANAGER':
        return <Navigate to="/manager" replace />;
      case 'ADMIN':
      default:
        return <Navigate to="/admin" replace />;
    }
  }

  return <>{children}</>;
};

// Dispatcher for shared /booking route to preserve Manager, Staff, and Admin workflows
const BookingRouteDispatcher = () => {
  const { user } = useAuth();
  const location = useLocation();

  if (user?.role === 'MANAGER') {
    return <Navigate to={`/manager/booking${location.search}${location.hash}`} replace />;
  }

  if (user?.role === 'STAFF') {
    return <Navigate to={`/staff/booking${location.search}${location.hash}`} replace />;
  }

  if (user?.role === 'ADMIN') {
    return <Navigate to={`/admin/booking${location.search}${location.hash}`} replace />;
  }

  return (
    <Layout>
      <Booking />
    </Layout>
  );
};

// Dispatcher to preserve Admin and Manager scoped URL patterns for root routes
const RoleRouteRedirect = ({
  adminTo,
  managerTo,
  children
}: {
  adminTo?: string;
  managerTo?: string;
  children: React.ReactNode;
}) => {
  const { user } = useAuth();
  const location = useLocation();

  if (user?.role === 'ADMIN' && adminTo) {
    return <Navigate to={`${adminTo}${location.search}${location.hash}`} replace />;
  }

  if (user?.role === 'MANAGER' && managerTo) {
    return <Navigate to={`${managerTo}${location.search}${location.hash}`} replace />;
  }

  return <>{children}</>;
};

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <PwaIdentitySync />
          <AuthProvider>
            <CustomerAuthProvider>
            <ServicesProvider>
                        <StoreProvider>
                          <StylesProvider>
                            <HeroBannersProvider>
                            <HomepageContentProvider>
                            <PublicNotificationsProvider>
                            <AdminThemeProvider>
                            <CartProvider>
                            <RouteErrorBoundary>
                            <Suspense fallback={<div role="status" className="min-h-screen flex items-center justify-center"><Loader2 className="h-8 w-8 animate-spin" aria-label="Loading page" /></div>}>
                            <DataScopeProviders>
                            <Routes>
                            {/* Public Website Routes (powered by public-ui) */}
                            <Route path="/" element={<PublicLayout><HomePage /></PublicLayout>} />
                            <Route path="/install" element={<PublicLayout><HomePage /></PublicLayout>} />
                            <Route path="/public" element={<Navigate to="/" replace />} />
                            <Route path="/services" element={<PublicLayout><ServicesPage /></PublicLayout>} />
                            <Route path="/products" element={<PublicLayout><ProductsPage /></PublicLayout>} />
                            <Route path="/products/:id" element={<PublicLayout><ProductDetailPage /></PublicLayout>} />
                            <Route path="/product/:id" element={<PublicLayout><ProductDetailPage /></PublicLayout>} />
                            <Route path="/shop" element={<Navigate to="/products" replace />} />
                            <Route path="/stores" element={<PublicLayout><StoresPage /></PublicLayout>} />
                            <Route path="/membership" element={<Navigate to="/services" replace />} />
                            <Route path="/styles" element={<PublicLayout><StylesPage /></PublicLayout>} />
                            <Route path="/account" element={<PublicLayout><AccountPage /></PublicLayout>} />
                            <Route path="/account/reset-password" element={<PublicLayout><CustomerResetPasswordPage /></PublicLayout>} />
                            <Route path="/customer" element={<Navigate to="/account" replace />} />
                            <Route path="/legacy-portal" element={<Navigate to="/" replace />} />

                            {/* Manager PWA Routes */}
                            <Route path="/manager" element={<ManagerDashboard />} />
                            <Route path="/manager/booking" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Booking /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/customers" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Customers /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/tally" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Tally /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/payments-tally" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><PaymentsTally /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/inventory" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Inventory /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/reports" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Reports /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/expenses" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Expenses /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/schedule" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Schedule /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/services" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><ServicesManagement /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/attendance" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><AttendanceManagement /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/styles" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><StylesManagement /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/purchases" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Purchases /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/profile" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Profile /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/settings" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><Profile /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/notifications" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><DashboardNotifications /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/manager/*" element={<ManagerDashboard />} />

                            {/* Staff PWA Routes */}
                            <Route path="/staff" element={<StaffDashboard />} />
                            <Route path="/staff/booking" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'STAFF']}>
                                <Layout><Booking /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/staff/expenses" element={<StaffDashboard />} />
                            <Route path="/staff/attendance" element={<StaffDashboard />} />
                            <Route path="/staff/profile" element={<StaffDashboard />} />
                            <Route path="/staff/notifications" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'STAFF']}>
                                <Layout><DashboardNotifications /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/staff/*" element={<StaffDashboard />} />
                            <Route path="/staff-dashboard" element={<Navigate to="/staff" replace />} />

                            {/* Canonical Admin PWA Scoped Routes */}
                            <Route path="/admin" element={<AdminDashboard />} />
                            <Route path="/admin/booking" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Booking /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/customers" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Customers /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/inventory" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Inventory /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/purchases" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Purchases /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/store" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Store /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/shops" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Shops /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/shops/:shopId" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Shops /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/schedule" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Schedule /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/attendance" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><AttendanceManagement /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/tally" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Tally /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/payments-tally" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><PaymentsTally /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/reports" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Reports /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/expenses" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Expenses /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/settings" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Profile /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/profile" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><Profile /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/styles" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><StylesManagement /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/homepage-content" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><HomepageContentManagement /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/hero" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><HomepageContentManagement /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/notifications" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><DashboardNotifications /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/notifications/push" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <Layout><PushNotificationsManagement /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/services" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <Layout><ServicesManagement /></Layout>
                              </ProtectedRoute>
                            } />
                            <Route path="/admin/forgot-password" element={
                              <PublicOnlyRoute>
                                <ForgotPasswordPage />
                              </PublicOnlyRoute>
                            } />
                            <Route path="/admin/change-password" element={<ChangePassword />} />
                            <Route path="/admin/reset-password" element={<ChangePassword />} />
                            <Route path="/admin/login" element={<Navigate to="/admin" replace />} />
                            <Route path="/admin/dashboard" element={<Navigate to="/admin" replace />} />
                            <Route path="/admin/register" element={<Navigate to="/admin" replace />} />
                            <Route path="/admin/*" element={<AdminDashboard />} />

                            {/* Redirect misspelled admin routes */}
                            <Route path="/admiin" element={<Navigate to="/admin" replace />} />
                            <Route path="/admiin/*" element={<Navigate to="/admin" replace />} />

                            {/* Legacy /index route redirecting to canonical /admin */}
                            <Route path="/index" element={<Navigate to="/admin" replace />} />

                            {/* Legacy Admin Login Routes redirecting to canonical /admin */}
                            <Route path="/login" element={<Navigate to="/admin" replace />} />
                            <Route path="/forgot-password" element={
                              <PublicOnlyRoute>
                                <ForgotPasswordPage />
                              </PublicOnlyRoute>
                            } />
                            <Route path="/change-password" element={<ChangePassword />} />
                            <Route path="/reset-password" element={<ChangePassword />} />

                            {/* Root routes with automatic role redirection for Admin and Manager */}
                            <Route path="/booking" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER', 'STAFF']}>
                                <BookingRouteDispatcher />
                              </ProtectedRoute>
                            } />
                            <Route path="/index/booking" element={<Navigate to="/booking" replace />} />

                            <Route path="/inventory" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <RoleRouteRedirect adminTo="/admin/inventory" managerTo="/manager/inventory">
                                  <Layout><Inventory /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/inventory" element={<Navigate to="/inventory" replace />} />

                            <Route path="/purchases" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <RoleRouteRedirect adminTo="/admin/purchases" managerTo="/manager/purchases">
                                  <Layout><Purchases /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/purchases" element={<Navigate to="/purchases" replace />} />

                            <Route path="/store" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <RoleRouteRedirect adminTo="/admin/store">
                                  <Layout><Store /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/store" element={<Navigate to="/store" replace />} />

                            <Route path="/customers" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <RoleRouteRedirect adminTo="/admin/customers" managerTo="/manager/customers">
                                  <Layout><Customers /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/customers" element={<Navigate to="/customers" replace />} />

                            <Route path="/shops" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <RoleRouteRedirect adminTo="/admin/shops">
                                  <Layout><Shops /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/shops" element={<Navigate to="/shops" replace />} />
                            <Route path="/shops/:shopId" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <RoleRouteRedirect adminTo="/admin/shops">
                                  <Layout><Shops /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />

                            <Route path="/schedule" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <RoleRouteRedirect adminTo="/admin/schedule" managerTo="/manager/schedule">
                                  <Layout><Schedule /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/schedule" element={<Navigate to="/schedule" replace />} />

                            <Route path="/attendance" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <RoleRouteRedirect adminTo="/admin/attendance" managerTo="/manager/attendance">
                                  <Layout><AttendanceManagement /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/attendance" element={<Navigate to="/admin/attendance" replace />} />

                            <Route path="/tally" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <RoleRouteRedirect adminTo="/admin/tally" managerTo="/manager/tally">
                                  <Layout><Tally /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/tally" element={<Navigate to="/tally" replace />} />

                            <Route path="/payments-tally" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <RoleRouteRedirect adminTo="/admin/payments-tally" managerTo="/manager/payments-tally">
                                  <Layout><PaymentsTally /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/payments-tally" element={<Navigate to="/payments-tally" replace />} />

                            <Route path="/reports" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <RoleRouteRedirect adminTo="/admin/reports" managerTo="/manager/reports">
                                  <Layout><Reports /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/reports" element={<Navigate to="/reports" replace />} />

                            <Route path="/expenses" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                                <RoleRouteRedirect adminTo="/admin/expenses" managerTo="/manager/expenses">
                                  <Layout><Expenses /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/expenses" element={<Navigate to="/expenses" replace />} />

                            <Route path="/plans" element={<Navigate to="/admin" replace />} />
                            <Route path="/index/plans" element={<Navigate to="/admin" replace />} />

                            <Route path="/settings" element={
                              <ProtectedRoute allowedRoles={['ADMIN']}>
                                <RoleRouteRedirect adminTo="/admin/settings">
                                  <Layout><Profile /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="/index/settings" element={<Navigate to="/settings" replace />} />

                            <Route path="/index/styles" element={<Navigate to="/admin/styles" replace />} />
                            <Route path="/index/hero" element={<Navigate to="/admin/homepage-content" replace />} />
                            <Route path="/index/homepage-content" element={<Navigate to="/admin/homepage-content" replace />} />
                            <Route path="/index/notifications" element={<Navigate to="/admin/notifications" replace />} />
                            <Route path="/index/services" element={<Navigate to="/admin/services" replace />} />

                            <Route path="/profile" element={
                              <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER', 'STAFF']}>
                                <RoleRouteRedirect adminTo="/admin/profile" managerTo="/manager/profile">
                                  <Layout><Profile /></Layout>
                                </RoleRouteRedirect>
                              </ProtectedRoute>
                            } />
                            <Route path="*" element={<CanonicalNotFound />} />
                          </Routes>
                          </DataScopeProviders>
                          </Suspense>
                          </RouteErrorBoundary>
                          </CartProvider>
                        </AdminThemeProvider>
                        </PublicNotificationsProvider>
                        </HomepageContentProvider>
                        </HeroBannersProvider>
                      </StylesProvider>
                    </StoreProvider>
            </ServicesProvider>
            </CustomerAuthProvider>
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
