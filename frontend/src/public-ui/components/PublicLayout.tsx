import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Navbar } from "./Navbar";
import { MobileTabBar } from "./MobileTabBar";
import { Footer } from "./Footer";

interface PublicLayoutProps {
  children: React.ReactNode;
}

export function PublicLayout({ children }: PublicLayoutProps) {
  const location = useLocation();
  const isStylesPage = location.pathname === "/styles";

  // Instantly reset scroll position to top when navigating between public routes
  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTo(0, 0);
    document.body.scrollTo(0, 0);
  }, [location.pathname]);

  // Permanently enforce light mode on all public pages, regardless of device system dark mode
  useEffect(() => {
    const enforceLightMode = () => {
      if (document.documentElement.classList.contains("dark")) {
        document.documentElement.classList.remove("dark");
      }
      document.documentElement.style.colorScheme = "light";
      document.body.style.colorScheme = "light";

      const themeColorMeta = document.getElementById("app-theme-color");
      if (themeColorMeta) {
        themeColorMeta.setAttribute("content", "#FAF8F5");
      }

      try {
        if (localStorage.getItem("theme") === "dark" || localStorage.getItem("theme") === "system") {
          localStorage.setItem("theme", "light");
        }
      } catch {
        // Theme normalization is best-effort when browser storage is unavailable.
      }
    };

    enforceLightMode();

    // Guard against any external or asynchronous script adding 'dark' class
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "attributes" && mutation.attributeName === "class") {
          if (document.documentElement.classList.contains("dark")) {
            document.documentElement.classList.remove("dark");
          }
        }
      }
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => {
      observer.disconnect();
    };
  }, [location.pathname]);

  if (isStylesPage) {
    return (
      <div className="public-theme-root h-[100dvh] h-[100vh] w-full flex flex-col overflow-hidden bg-black text-stone-900 font-sans antialiased selection:bg-[#E5B558]/30">
        <Navbar />
        <div className="flex-1 min-h-0 relative w-full overflow-hidden">
          {children}
        </div>
        {/* Safe spacer for bottom mobile navigation bar */}
        <div className="h-[calc(62px+env(safe-area-inset-bottom))] md:hidden shrink-0 pointer-events-none" />
        <MobileTabBar />
      </div>
    );
  }

  return (
    <div className="public-theme-root min-h-screen flex flex-col bg-[#FAF8F5] text-stone-900 font-sans antialiased selection:bg-[#E5B558]/30">
      <Navbar />
      <div className="flex-1 pb-20 md:pb-0">
        {children}
      </div>
      <div className="hidden md:block">
        <Footer />
      </div>
      <MobileTabBar />
    </div>
  );
}

export default PublicLayout;
