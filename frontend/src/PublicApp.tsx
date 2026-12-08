import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AuthProvider } from "@/contexts/AuthContext-Loginpage";
import { CartProvider } from "@/contexts/CartContext";
import { CustomerAuthProvider } from "@/contexts/CustomerAuthContext";
import { HeroBannersProvider } from "@/contexts/HeroBannersContext";
import { HomepageContentProvider } from "@/contexts/HomepageContentContext";
import { PublicNotificationsProvider } from "@/contexts/PublicNotificationsContext";
import { ServicesProvider } from "@/contexts/ServicesContext";
import { StoreProvider } from "@/contexts/StoreContext";
import { StylesProvider } from "@/contexts/StylesContext";
import { PublicLayout } from "@/public-ui/components/PublicLayout";

const AccountDataProviders = lazy(() => import("@/app/AccountDataProviders"));
const AccountPage = lazy(() => import("@/public-ui/pages/AccountPage"));
const CustomerResetPasswordPage = lazy(() => import("@/public-ui/pages/CustomerResetPasswordPage"));
const HomePage = lazy(() => import("@/public-ui/pages/HomePage"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const ProductDetailPage = lazy(() => import("@/public-ui/pages/ProductDetailPage"));
const ProductsPage = lazy(() => import("@/public-ui/pages/ProductsPage"));
const ServicesPage = lazy(() => import("@/public-ui/pages/ServicesPage"));
const StoresPage = lazy(() => import("@/public-ui/pages/StoresPage"));
const StylesPage = lazy(() => import("@/public-ui/pages/StylesPage"));

const PageLoader = () => (
  <div role="status" className="min-h-screen flex items-center justify-center">
    <Loader2 className="h-8 w-8 animate-spin" aria-label="Loading page" />
  </div>
);

const AccountRoute = () => {
  const { pathname } = useLocation();
  if (pathname === "/account/reset-password") return <CustomerResetPasswordPage />;
  return (
    <AccountDataProviders>
      <AccountPage />
    </AccountDataProviders>
  );
};

export default function PublicApp() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CustomerAuthProvider>
          <ServicesProvider>
            <StoreProvider>
              <StylesProvider>
                <HeroBannersProvider>
                  <HomepageContentProvider>
                    <PublicNotificationsProvider>
                      <CartProvider>
                        <Sonner />
                        <RouteErrorBoundary>
                          <Suspense fallback={<PageLoader />}>
                            <Routes>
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
                              <Route path="/account/*" element={<PublicLayout><AccountRoute /></PublicLayout>} />
                              <Route path="/customer" element={<Navigate to="/account" replace />} />
                              <Route path="/legacy-portal" element={<Navigate to="/" replace />} />
                              <Route path="*" element={<NotFound />} />
                            </Routes>
                          </Suspense>
                        </RouteErrorBoundary>
                      </CartProvider>
                    </PublicNotificationsProvider>
                  </HomepageContentProvider>
                </HeroBannersProvider>
              </StylesProvider>
            </StoreProvider>
          </ServicesProvider>
        </CustomerAuthProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
