import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Receipt,
  Package,
  CalendarCheck,
  Users,
  Sparkles,
  ShoppingBag,
  Calendar,
  User as UserIcon,
  Flame
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext-Loginpage";

interface BottomTabItem {
  name: string;
  href: string;
  icon: LucideIcon;
  isActive: (pathname: string, search: string) => boolean;
}

export function MobileBottomNav() {
  const location = useLocation();
  const { user, isAuthenticated } = useAuth();
  const pathname = location.pathname;
  const search = location.search;

  if (!isAuthenticated && !user) {
    return null;
  }

  const isStaff = user?.role === "STAFF" || pathname.startsWith("/staff");
  const isManager = !isStaff && (user?.role === "MANAGER" || pathname.startsWith("/manager"));
  const isAdmin = !isStaff && !isManager;
  const isDarkNavRole = isAdmin || isManager;

  // Admin Tabs configuration (Inventory, Customers) - now displayed on Manager dashboard (/manager)
  const adminTabs: BottomTabItem[] = [
    {
      name: "Dashboard",
      href: isManager ? "/manager" : "/admin",
      icon: LayoutDashboard,
      isActive: (p) => p === "/admin" || p === "/index" || p === "/manager"
    },
    {
      name: "Tally",
      href: isManager ? "/manager/payments-tally" : "/admin/payments-tally",
      icon: Receipt,
      isActive: (p) =>
        p === "/manager/payments-tally" ||
        p.startsWith("/manager/payments-tally/") ||
        p === "/admin/payments-tally" ||
        p.startsWith("/admin/payments-tally/") ||
        p === "/payments-tally" ||
        p.startsWith("/payments-tally/")
    },
    {
      name: "Inventory",
      href: isManager ? "/manager/inventory" : "/admin/inventory",
      icon: Package,
      isActive: (p) => p === "/inventory" || p.startsWith("/inventory/") || p === "/admin/inventory" || p.startsWith("/admin/inventory/") || p === "/manager/inventory"
    },
    {
      name: "Attendance",
      href: isManager ? "/manager/attendance" : "/admin/attendance",
      icon: CalendarCheck,
      isActive: (p) => p === "/admin/attendance" || p === "/attendance" || p === "/manager/attendance"
    },
    {
      name: "Customers",
      href: isManager ? "/manager/customers" : "/admin/customers",
      icon: Users,
      isActive: (p) => p === "/customers" || p.startsWith("/customers/") || p === "/admin/customers" || p.startsWith("/admin/customers/") || p === "/manager/customers"
    }
  ];

  // Manager Tabs configuration (Styles, Purchase) - now displayed on Admin dashboard (/admin)
  const managerTabs: BottomTabItem[] = [
    {
      name: "Dashboard",
      href: isManager ? "/manager" : "/admin",
      icon: LayoutDashboard,
      isActive: (p) => p === "/manager" || p === "/admin" || p === "/index"
    },
    {
      name: "Tally",
      href: isManager ? "/manager/payments-tally" : "/admin/payments-tally",
      icon: Receipt,
      isActive: (p) =>
        p === "/payments-tally" ||
        p.startsWith("/payments-tally/") ||
        p === "/admin/payments-tally" ||
        p.startsWith("/admin/payments-tally/") ||
        p === "/manager/payments-tally" ||
        p.startsWith("/manager/payments-tally/")
    },
    {
      name: "Styles",
      href: isManager ? "/manager/styles" : "/admin/styles",
      icon: Sparkles,
      isActive: (p) => p === "/manager/styles" || p === "/admin/styles"
    },
    {
      name: "Attendance",
      href: isManager ? "/manager/attendance" : "/admin/attendance",
      icon: CalendarCheck,
      isActive: (p) => p === "/manager/attendance" || p === "/attendance" || p === "/admin/attendance"
    },
    {
      name: "Purchase",
      href: isManager ? "/manager/purchases" : "/admin/purchases",
      icon: ShoppingBag,
      isActive: (p) => p === "/manager/purchases" || p === "/admin/purchases" || p === "/purchases"
    }
  ];

  // Staff tabs include access to the branch's open materials.
  const staffTabs: BottomTabItem[] = [
    {
      name: "Appointments",
      href: "/staff",
      icon: Calendar,
      isActive: (p, s) =>
        (p === "/staff" && !s.includes("tab=expenses") && !s.includes("tab=attendance") && !s.includes("tab=profile")) ||
        p === "/staff/booking" ||
        p === "/booking"
    },
    {
      name: "In Use",
      href: "/staff/in-use-products",
      icon: Flame,
      isActive: (p) => p === "/staff/in-use-products"
    },
    {
      name: "Expenses",
      href: "/staff/expenses",
      icon: Receipt,
      isActive: (p, s) => p === "/staff/expenses" || (p === "/staff" && s.includes("tab=expenses"))
    },
    {
      name: "Attendance",
      href: "/staff/attendance",
      icon: CalendarCheck,
      isActive: (p, s) => p === "/staff/attendance" || (p === "/staff" && s.includes("tab=attendance"))
    },
    {
      name: "Profile",
      href: "/staff/profile",
      icon: UserIcon,
      isActive: (p, s) => p === "/staff/profile" || (p === "/staff" && s.includes("tab=profile"))
    }
  ];

  // Swapped footer configuration per user specification:
  // Admin (/admin) displays managerTabs: Dashboard, Tally, Styles, Attendance, Purchase
  // Manager (/manager) displays adminTabs: Dashboard, Tally, Inventory, Attendance, Customers
  const currentTabs = isStaff ? staffTabs : isManager ? adminTabs : managerTabs;
  const colClass = "grid-cols-5";

  return (
    <nav
      data-testid="mobile-bottom-navbar"
      role="navigation"
      aria-label="Mobile Bottom Navigation"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 md:hidden",
        isDarkNavRole
          ? "bg-[#111827] border-t border-gray-800 shadow-[0_-4px_20px_rgba(0,0,0,0.45)]"
          : "bg-background/95 dark:bg-[#111827]/95 border-t border-border/80 dark:border-gray-800/80 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.4)]",
        "backdrop-blur-md pb-[env(safe-area-inset-bottom,0px)]"
      )}
    >
      <div className={cn("grid w-full h-14 items-center px-1", colClass)}>
        {currentTabs.map((tab) => {
          const active = tab.isActive(pathname, search);
          const Icon = tab.icon;

          return (
            <NavLink
              key={tab.name}
              to={tab.href}
              title={tab.name}
              aria-label={tab.name}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center py-1 px-0.5 min-h-[48px] rounded-lg transition-all duration-150 select-none",
                isDarkNavRole
                  ? active
                    ? "text-amber-400 font-bold"
                    : "text-gray-400 hover:text-gray-200 hover:bg-gray-800/50"
                  : active
                    ? "text-amber-600 dark:text-amber-400 font-bold"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/30"
              )}
            >
              <div
                className={cn(
                  "p-1 rounded-md transition-all duration-150 flex items-center justify-center",
                  isDarkNavRole
                    ? active
                      ? "bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/30 scale-105"
                      : "text-gray-400"
                    : active
                      ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 scale-105"
                      : "text-muted-foreground"
                )}
              >
                <Icon className="h-5 w-5" />
              </div>
              <span
                className={cn(
                  "text-[10px] leading-tight tracking-tight truncate max-w-full mt-0.5",
                  isDarkNavRole
                    ? active
                      ? "font-bold text-amber-400"
                      : "font-medium text-gray-400"
                    : active
                      ? "font-bold text-amber-600 dark:text-amber-400"
                      : "font-medium text-muted-foreground"
                )}
              >
                {tab.name}
              </span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

export default MobileBottomNav;
