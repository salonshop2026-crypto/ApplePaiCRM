import { useState, useEffect } from "react";

/**
 * Hook to track whether the desktop sidebar is currently collapsed.
 * Listens to local storage updates and custom events dispatched on toggle.
 */
export function useSidebarCollapsed(): boolean {
  const [isCollapsed, setIsCollapsed] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("saloniq_sidebar_collapsed") === "true";
    }
    return false;
  });

  useEffect(() => {
    const handleChange = () => {
      if (typeof window !== "undefined") {
        setIsCollapsed(localStorage.getItem("saloniq_sidebar_collapsed") === "true");
      }
    };

    window.addEventListener("saloniq_sidebar_collapsed_change", handleChange);
    window.addEventListener("storage", handleChange);

    return () => {
      window.removeEventListener("saloniq_sidebar_collapsed_change", handleChange);
      window.removeEventListener("storage", handleChange);
    };
  }, []);

  return isCollapsed;
}

/**
 * Helper to compute responsive horizontal positioning for floating/popped-up bottom bars
 * on large screens (md: and lg:), accounting for the fixed desktop sidebar width.
 */
export function getFloatingBarPositionClasses(isSidebarCollapsed: boolean): string {
  // Mobile (< 768px): inset-x-2.5 or inset-x-4
  // Tablet (768px - 1023px): sidebar is closed/overlay, so left-6 right-6
  // Desktop (>= 1024px):
  //   - Collapsed sidebar (w-20 / 80px): lg:left-24 lg:right-8
  //   - Expanded sidebar (w-64 / 256px): lg:left-[17.5rem] lg:right-8
  return isSidebarCollapsed
    ? "left-4 md:left-6 lg:left-24 right-4 md:right-6 lg:right-8"
    : "left-4 md:left-6 lg:left-[17.5rem] right-4 md:right-6 lg:right-8";
}
