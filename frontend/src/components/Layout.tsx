"use client";

import { useState, useEffect, useRef, type ChangeEvent } from "react";
import { Outlet, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Calendar,
  Store,
  LayoutDashboard,
  Users,
  Clock,
  Menu,
  X,
  Receipt,
  LogIn,
  LogOut,
  User as UserIcon,
  UserPlus,
  MapPin,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Crown,
  Package,
  ShoppingBag,
  Megaphone,
  BarChart3,
  Settings,
  CreditCard,
  UserCheck,
  Building2,
  Pencil,
  Calculator,
  Palette,
  Coins,
  Image as ImageIcon,
  Scissors,
  CalendarCheck,
  Flame,
  Globe
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";
import { NotificationPopover } from "./NotificationPopover";
import { useAuth } from "@/contexts/AuthContext-Loginpage";
import { useAdminTheme } from "@/contexts/AdminThemeContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useSalonLogo } from "@/hooks/useSalonLogo";
import { toast } from "sonner";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { getActiveShopIdSync, setActiveShopId, subscribeToActiveShop } from '@/services/salonDataService';
import { MobileBottomNav } from "@/components/navigation/MobileBottomNav";
import { imageHint } from '@/services/imageUploadPolicy';
import { useAppointments } from '@/contexts/AppointmentsContext';
import { useCustomers } from '@/contexts/CustomersContext';
import { businessDay } from '@/utils/reporting';

interface NavItemDef {
  name: string;
  href: string;
  managerHref?: string;
  adminHref?: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  staffOnly?: boolean;
}

const allNavigation: NavItemDef[] = [
  {
    name: "Dashboard",
    href: "/admin",
    managerHref: "/manager",
    icon: LayoutDashboard,
  },
  {
    name: "Appointments",
    href: "/booking",
    managerHref: "/manager/booking",
    icon: Calendar,
  },
  {
    name: "Services",
    href: "/admin/services",
    managerHref: "/manager/services",
    icon: Scissors,
  },
  {
    name: "Add Expenses",
    href: "/staff/expenses",
    icon: Receipt,
  },
  {
    name: "In Use Products",
    href: "/staff/in-use-products",
    icon: Flame,
    staffOnly: true,
  },
  {
    name: "Customers",
    href: "/customers",
    managerHref: "/manager/customers",
    icon: Users,
  },
  {
    name: "Shops",
    href: "/shops",
    icon: Building2,
    adminOnly: true,
  },
  {
    name: "Billing & POS",
    href: "/tally",
    managerHref: "/manager/tally",
    icon: Receipt,
  },
  {
    name: "Payments Tally",
    href: "/payments-tally",
    managerHref: "/manager/payments-tally",
    icon: Coins,
  },
  {
    name: "Inventory",
    href: "/inventory",
    managerHref: "/manager/inventory",
    icon: Package,
  },
  {
    name: "Purchase",
    href: "/purchases",
    managerHref: "/manager/purchases",
    icon: ShoppingBag,
  },
  {
    name: "Reports",
    href: "/reports",
    managerHref: "/manager/reports",
    icon: BarChart3,
  },
  {
    name: "Expenses",
    href: "/expenses",
    managerHref: "/manager/expenses",
    icon: Calculator,
  },
  {
    name: "Staff",
    href: "/schedule",
    managerHref: "/manager/schedule",
    icon: UserCheck,
  },
  {
    name: "Attendance",
    href: "/admin/attendance",
    managerHref: "/manager/attendance",
    icon: CalendarCheck,
  },
  {
    name: "Store",
    href: "/store",
    icon: Store,
    adminOnly: true,
  },
  {
    name: "Styles Showcase",
    href: "/admin/styles",
    icon: Sparkles,
    adminOnly: true,
  },
  {
    name: "Homepage Content",
    href: "/admin/homepage-content",
    icon: Globe,
    adminOnly: true,
  },
  {
    name: "Settings",
    href: "/settings",
    managerHref: "/manager/settings",
    icon: Settings,
  },
];

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('saloniq_sidebar_collapsed') === 'true';
    }
    return false;
  });

  const toggleCollapse = () => {
    setIsCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('saloniq_sidebar_collapsed', String(next));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('saloniq_sidebar_collapsed_change'));
      }
      return next;
    });
  };

  const [branches, setBranches] = useState<Array<{ id: number; name: string; isAvailable: boolean }>>([]);
  const [selectedBranch, setSelectedBranch] = useState('Your Salon');
  const location = useLocation();
  const navigate = useNavigate();
  const dashboardTab = location.pathname.startsWith('/staff')
    ? new URLSearchParams(location.search).get('tab')
    : null;
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [location.pathname, dashboardTab]);
  const { user, isAuthenticated, logout } = useAuth();
  const { appointments } = useAppointments();
  const { customers } = useCustomers();
  const profileDisplayName = user?.fullName || user?.staffName || user?.userName || '';
  const isStaff = user?.role === 'STAFF' || location.pathname.startsWith('/staff');
  const isManager = !isStaff && (user?.role === 'MANAGER' || location.pathname.startsWith('/manager'));
  const isAdmin = !isStaff && !isManager;
  const isDarkNavRole = isAdmin || isManager;
  const activeHeaderShopId = String(isManager ? (user?.shopId || getActiveShopIdSync()) : getActiveShopIdSync());
  const todayKey = businessDay(new Date().toISOString());
  const todayAppointmentsCount = appointments.filter(
    appointment => appointment.date === todayKey
      && appointment.status !== 'cancelled'
      && String(appointment.shopId ?? appointment.shop_id) === activeHeaderShopId,
  ).length;
  const pendingPaymentCustomers = customers.filter(customer =>
    String(customer.shopId) === activeHeaderShopId && Number(customer.pendingAmount || 0) > 0,
  );
  const pendingPaymentAmount = pendingPaymentCustomers.reduce(
    (sum, customer) => sum + Number(customer.pendingAmount || 0),
    0,
  );

  const managerAssignedShopName = (() => {
    const targetShopId = user?.shopId ? String(user.shopId) : (isManager ? String(getActiveShopIdSync() || '2') : null);
    if (!targetShopId) return selectedBranch;
    const matched = branches.find(b => String(b.id) === targetShopId);
    if (matched) return matched.name;
    return `Branch #${targetShopId}`;
  })();
  const { adminTheme, toggleAdminTheme } = useAdminTheme();
  const [mounted, setMounted] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const logoInputRef = useRef<HTMLInputElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const { logo, saveLogo } = useSalonLogo();

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;

    const applyHeaderHeight = () => {
      document.documentElement.style.setProperty('--app-header-height', `${header.offsetHeight}px`);
    };

    applyHeaderHeight();
    const observer = new ResizeObserver(applyHeaderHeight);
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--app-header-height');
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (sidebarOpen) setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sidebarOpen]);

  useEffect(() => {
    setMounted(true);
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      toast.error('Database connection is not configured. Branches could not be loaded.');
      return;
    }
    let active = true;
    void (async () => {
      try {
        // Admins must be able to manage a closed shop, including the main branch.
        const { data, error } = await supabase.from('shops').select('id, shop_name, is_available').order('id');
        if (error) throw error;
        if (!active) return;
        const available = (data || []).map(shop => ({ id: Number(shop.id), name: shop.shop_name, isAvailable: shop.is_available !== false }));
        setBranches(available);
        const current = available.find(branch => branch.id === getActiveShopIdSync()) || available[0];
        if (current) {
          if (isAdmin && current.id !== getActiveShopIdSync()) setActiveShopId(current.id);
          setSelectedBranch(current.name);
        } else setSelectedBranch('No available branches');
      } catch (error) {
        if (active) {
          setBranches([]);
          setSelectedBranch('Branches unavailable');
          toast.error('Unable to load saved branches. Please check your database connection and sign in again.');
          console.error('Failed to load saved branches:', error);
        }
      }
    })();
    return () => { active = false; };
  }, [user?.email, isAdmin]);

  useEffect(() => {
    return subscribeToActiveShop((newShopId) => {
      const match = branches.find(b => b.id === newShopId);
      if (match) setSelectedBranch(match.name);
    });
  }, [branches]);

  useEffect(() => {
    const handleShopUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: number; name?: string }>).detail;
      if (!Number.isSafeInteger(detail?.id) || !detail?.name) return;
      setBranches(current => current.map(branch => branch.id === detail.id ? { ...branch, name: detail.name! } : branch));
      if (detail.id === getActiveShopIdSync()) setSelectedBranch(detail.name);
    };
    window.addEventListener('saloniq_shop_updated', handleShopUpdated);
    return () => window.removeEventListener('saloniq_shop_updated', handleShopUpdated);
  }, []);

  const handleLogout = async () => {
    try {
      await logout();
      if (isStaff) {
        navigate('/staff');
      } else if (isManager) {
        navigate('/manager');
      } else {
        navigate('/admin');
      }
    } catch (error) {
      console.error('Logout failed:', error);
    }
  };

  const handleLogoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error('Please choose a PNG, JPG, or WebP logo.');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Logo must be smaller than 2 MB.');
      return;
    }

    void (async () => {
      if (!(await saveLogo(file))) {
        toast.error('Logo could not be saved. Try a smaller image.');
        return;
      }
      toast.success('Logo updated on admin and public pages.');
    })();
  };

  return (
    <div className={cn("min-h-screen bg-background text-foreground flex flex-col lg:flex-row", adminTheme === 'hr-management' && "admin-theme-hr")}>
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className={cn(
            "fixed inset-0 z-50 bg-black/80 backdrop-blur-sm lg:hidden transition-opacity",
            isStaff && "hidden md:block"
          )}
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar - Dark & Gold ApplePai Theme */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 bg-[#111827] text-white border-r border-gray-800 shadow-2xl transition-all duration-300 ease-in-out flex flex-col w-[82vw] max-w-[280px] sm:w-64",
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          isCollapsed ? "lg:w-20" : "lg:w-64",
          isStaff && "hidden md:flex"
        )}
        role="dialog"
        aria-modal={sidebarOpen}
        aria-label="Navigation sidebar"
      >
        <div className="flex h-full flex-col justify-between">
          <div>
            {/* ApplePai Brand Header */}
            <div className={cn("p-4 border-b border-gray-800/80 flex items-center justify-between", isCollapsed && "lg:p-3 lg:justify-center")}>
              <div className="flex items-center space-x-3 min-w-0">
                <button
                  type="button"
                  className="group relative w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-600 via-amber-400 to-yellow-200 flex items-center justify-center overflow-hidden shadow-lg shadow-amber-500/20 text-slate-950 font-bold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#111827]"
                  onClick={() => logoInputRef.current?.click()}
                  aria-label={logo ? 'Change salon logo' : 'Upload salon logo'}
                  title={`${logo ? 'Change salon logo' : 'Upload salon logo'}. ${imageHint('logo')}`}
                >
                  {logo ? (
                    <img src={logo} alt="Salon logo" className="h-full w-full object-contain bg-white" />
                  ) : (
                    <Sparkles className="h-5 w-5 fill-current text-slate-950" />
                  )}
                  <span className="absolute inset-0 grid place-items-center bg-slate-950/70 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                    <Pencil className="h-3.5 w-3.5" />
                  </span>
                </button>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={handleLogoChange}
                  tabIndex={-1}
                  aria-hidden="true"
                />
                <div className={cn("min-w-0 cursor-pointer", isCollapsed && "lg:hidden")} onClick={() => navigate(isStaff ? '/staff' : isManager ? '/manager' : '/admin')}>
                  <h2 className="text-base font-extrabold tracking-wider text-amber-300">
                    ApplePai
                  </h2>
                  <p className="text-[9px] uppercase tracking-widest text-amber-400/70 font-semibold">
                    {isStaff ? 'Stylist & Staff Workspace' : isManager ? 'Branch Management' : 'Manage • Grow • Succeed'}
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden text-gray-400 hover:text-white hover:bg-gray-800 h-9 w-9 p-0"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close navigation drawer"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            {/* Navigation Links */}
            <nav className="p-3 space-y-1 overflow-y-auto max-h-[calc(100dvh-175px)] sm:max-h-[calc(100vh-180px)] pb-6 scrollbar-thin scrollbar-thumb-gray-800">
              {(isStaff
                ? allNavigation.filter(item => item.name === 'Appointments' || item.name === 'Add Expenses' || item.name === 'Attendance' || item.name === 'In Use Products')
                : isManager
                  ? allNavigation.filter(item => !item.adminOnly && !item.staffOnly && item.name !== 'Add Expenses')
                  : allNavigation.filter(item => !item.staffOnly && item.name !== 'Add Expenses')
              ).map((item) => {
                const itemHref = isStaff && item.name === 'Appointments'
                  ? '/staff'
                  : isStaff && item.name === 'Add Expenses'
                    ? '/staff/expenses'
                    : isStaff && item.name === 'Attendance'
                      ? '/staff/attendance'
                    : isStaff && item.name === 'In Use Products'
                      ? '/staff/in-use-products'
                      : isManager && item.managerHref
                        ? item.managerHref
                        : isAdmin
                          ? (item.adminHref || (item.href.startsWith('/admin') ? item.href : `/admin${item.href}`))
                          : item.href;
                const isActive = location.pathname === itemHref ||
                  (itemHref !== '/admin' && itemHref !== '/manager' && itemHref !== '/staff' && location.pathname.startsWith(itemHref + '/')) ||
                  (itemHref === '/admin' && (location.pathname === '/admin' || location.pathname === '/index')) ||
                  (itemHref === '/manager' && location.pathname === '/manager') ||
                  (isAdmin && (
                    (item.name === 'Appointments' && (location.pathname === '/admin/booking' || location.pathname === '/booking')) ||
                    (item.name === 'Customers' && (location.pathname === '/admin/customers' || location.pathname === '/customers')) ||
                    (item.name === 'Billing & POS' && (location.pathname === '/admin/tally' || location.pathname === '/tally')) ||
                    (item.name === 'Payments Tally' && (location.pathname === '/admin/payments-tally' || location.pathname === '/payments-tally')) ||
                    (item.name === 'Inventory' && (location.pathname === '/admin/inventory' || location.pathname === '/inventory')) ||
                    (item.name === 'Purchase' && (location.pathname === '/admin/purchases' || location.pathname === '/purchases')) ||
                    (item.name === 'Shops' && (location.pathname === '/admin/shops' || location.pathname.startsWith('/admin/shops/') || location.pathname === '/shops' || location.pathname.startsWith('/shops/'))) ||
                    (item.name === 'Reports' && (location.pathname === '/admin/reports' || location.pathname === '/reports')) ||
                    (item.name === 'Expenses' && (location.pathname === '/admin/expenses' || location.pathname === '/expenses')) ||
                    (item.name === 'Staff' && (location.pathname === '/admin/schedule' || location.pathname === '/schedule')) ||
                    (item.name === 'Store' && (location.pathname === '/admin/store' || location.pathname === '/store')) ||
                    (item.name === 'Settings' && (location.pathname === '/admin/settings' || location.pathname === '/settings' || location.pathname === '/admin/profile' || location.pathname === '/manager/settings' || location.pathname === '/manager/profile' || location.pathname === '/profile'))
                  )) ||
                  (isStaff && (
                    (item.name === 'Appointments' && (
                      (location.pathname === '/staff' && !location.search.includes('tab=expenses') && !location.search.includes('tab=attendance') && !location.search.includes('tab=profile')) ||
                      (location.pathname.startsWith('/staff/') && location.pathname !== '/staff/expenses' && location.pathname !== '/staff/attendance' && location.pathname !== '/staff/profile') ||
                      location.pathname === '/booking'
                    )) ||
                    (item.name === 'Add Expenses' && (
                      location.pathname === '/staff/expenses' ||
                      (location.pathname === '/staff' && location.search.includes('tab=expenses'))
                    )) ||
                    (item.name === 'Attendance' && (
                      location.pathname === '/staff/attendance' ||
                      (location.pathname === '/staff' && location.search.includes('tab=attendance'))
                    ))
                  )) ||
                  (isManager && (
                    (item.name === 'Appointments' && (location.pathname === '/manager/booking' || location.pathname === '/booking')) ||
                    (item.name === 'Customers' && (location.pathname === '/manager/customers' || location.pathname === '/customers')) ||
                    (item.name === 'Billing & POS' && (location.pathname === '/manager/tally' || location.pathname === '/tally')) ||
                    (item.name === 'Payments Tally' && (location.pathname === '/manager/payments-tally' || location.pathname === '/payments-tally')) ||
                    (item.name === 'Inventory' && (location.pathname === '/manager/inventory' || location.pathname === '/inventory')) ||
                    (item.name === 'Reports' && (location.pathname === '/manager/reports' || location.pathname === '/reports')) ||
                    (item.name === 'Expenses' && (location.pathname === '/manager/expenses' || location.pathname === '/expenses')) ||
                    (item.name === 'Staff' && (location.pathname === '/manager/schedule' || location.pathname === '/schedule')) ||
                    (item.name === 'Attendance' && (location.pathname === '/manager/attendance' || location.pathname === '/attendance'))
                  ));
                const shouldHideOnMobileDrawer =
                  (!isStaff && !isManager && ['Dashboard', 'Payments Tally', 'Styles Showcase', 'Attendance', 'Purchase'].includes(item.name)) ||
                  (isManager && ['Dashboard', 'Payments Tally', 'Inventory', 'Attendance', 'Customers'].includes(item.name));
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.name}
                    to={itemHref}
                    end={itemHref === '/admin' || itemHref === '/manager' || itemHref === '/staff'}
                    title={item.name}
                    className={cn(
                      "items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 group cursor-pointer",
                      shouldHideOnMobileDrawer ? "hidden md:flex" : "flex",
                      isActive
                        ? "bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold shadow-md shadow-amber-500/20"
                        : "text-gray-300 hover:text-white hover:bg-gray-800/60",
                      isCollapsed && "lg:justify-center lg:px-2 lg:space-x-0"
                    )}
                    onClick={() => setSidebarOpen(false)}
                  >
                    <Icon className={cn(
                      "h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110",
                      isActive ? "text-slate-950" : "text-amber-400/80 group-hover:text-amber-300"
                    )} />
                    <span className={cn("truncate", isCollapsed && "lg:hidden")}>{item.name}</span>
                  </NavLink>
                );
              })}

              {/* Collapse Sidebar Button below Settings tab */}
              <button
                type="button"
                onClick={toggleCollapse}
                className={cn(
                  "w-full flex items-center space-x-3 px-3.5 py-2.5 mt-1 rounded-xl text-xs font-semibold text-gray-400 hover:text-amber-300 hover:bg-gray-800/60 transition-all duration-200 group cursor-pointer",
                  isCollapsed && "lg:justify-center lg:px-2 lg:space-x-0"
                )}
                title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              >
                {isCollapsed ? (
                  <ChevronRight className="h-4 w-4 shrink-0 text-amber-400 transition-transform duration-200 group-hover:scale-110" />
                ) : (
                  <ChevronLeft className="h-4 w-4 shrink-0 text-amber-400 transition-transform duration-200 group-hover:scale-110" />
                )}
                <span className={cn("truncate", isCollapsed && "lg:hidden")}>
                  {isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
                </span>
              </button>
            </nav>
          </div>

          {/* Footer */}
          <div className="p-3 border-t border-gray-800/80 bg-gray-950/60">
            <PwaInstallButton kind={isStaff ? 'staff' : isManager ? 'manager' : 'admin'} compact className={cn("mb-2.5", isCollapsed && "lg:hidden")} />
            <div className={cn("text-center text-[10px] text-gray-500 font-medium py-1", isCollapsed && "lg:hidden")}>
              ApplePai SALON • CENTRAL
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className={cn(
        "flex-1 flex flex-col min-w-0 transition-all duration-300 ease-in-out",
        isCollapsed ? "lg:pl-20" : "lg:pl-64"
      )}>
        {/* Top Header Bar */}
        <header ref={headerRef} className={cn(
          "sticky top-0 z-40 shadow-xs backdrop-blur-md transition-colors",
          isDarkNavRole
            ? "bg-[#111827] border-b border-gray-800 text-white px-2.5 sm:px-4 py-2 sm:py-2.5 md:bg-background/95 md:border-border/60 md:text-foreground md:px-4 md:py-2.5"
            : "bg-background/95 border-b border-border/60 text-foreground px-4 py-2.5"
        )}>
          <div className={cn(
            "flex items-center justify-between",
            isDarkNavRole ? "gap-1 sm:gap-2 md:gap-4" : "gap-4"
          )}>
            <div className={cn(
              "flex items-center flex-1 min-w-0",
              isDarkNavRole ? "space-x-1.5 sm:space-x-2.5 md:space-x-3" : "space-x-3"
            )}>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  "shrink-0 h-8 w-8 sm:h-9 sm:w-9 cursor-pointer",
                  isDarkNavRole
                    ? "text-gray-300 hover:text-white hover:bg-gray-800/80 md:text-foreground md:hover:bg-muted"
                    : "text-foreground hover:bg-muted",
                  isStaff ? "hidden md:flex lg:hidden" : "lg:hidden"
                )}
                onClick={() => setSidebarOpen(!sidebarOpen)}
                aria-label="Toggle navigation menu"
                aria-expanded={sidebarOpen}
              >
                <Menu className="h-4 w-4 sm:h-5 sm:w-5 md:h-5 md:w-5" />
              </Button>

              {/* Outlet Dropdown or Manager/Staff Assigned Shop Badge */}
              {isStaff ? (
                <div className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] sm:text-xs font-semibold h-8 sm:h-9 shrink-0">
                  <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-amber-500 shrink-0" />
                  <span className="truncate max-w-[90px] xs:max-w-[120px] sm:max-w-[170px]">
                    <span className="font-extrabold bg-gradient-to-r from-[#ec4899] via-[#8b5cf6] to-[#22c55e] bg-clip-text text-transparent">
                      {branches.find(b => String(b.id) === String(user?.shopId))?.name || selectedBranch}
                    </span>
                  </span>
                  <span className="hidden sm:inline text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 ml-1">Assigned</span>
                </div>
              ) : isManager ? (
                <div
                  className={cn(
                    "flex items-center gap-1 sm:gap-1.5 text-xs font-semibold h-8 sm:h-9 px-2 sm:px-2.5 md:px-3 rounded-lg shrink min-w-0 md:shrink-0 transition-all select-none",
                    "bg-[#1f2937]/90 text-white border border-amber-500/40 shadow-xs",
                    "md:bg-amber-500/10 md:border-amber-500/30"
                  )}
                  title={`Assigned Branch: ${managerAssignedShopName}`}
                >
                  <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 md:h-3.5 md:w-3.5 text-amber-400 md:text-amber-500 shrink-0" />
                  <span className="truncate min-w-0 text-[11px] sm:text-xs max-w-[80px] min-[360px]:max-w-[105px] min-[390px]:max-w-[130px] min-[430px]:max-w-[160px] sm:max-w-[180px] md:max-w-none">
                    <span className="font-extrabold bg-gradient-to-r from-[#ec4899] via-[#8b5cf6] to-[#22c55e] bg-clip-text text-transparent">
                      {managerAssignedShopName}
                    </span>
                  </span>
                  <span className="hidden sm:inline text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 ml-1 shrink-0">
                    Branch
                  </span>
                </div>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className={cn(
                        "flex items-center gap-1 sm:gap-1.5 md:gap-1.5 text-xs font-semibold h-8 sm:h-9 px-2 sm:px-2.5 md:px-3 rounded-lg transition-all cursor-pointer shrink min-w-0 md:shrink-0",
                        "bg-[#1f2937]/90 text-white border-amber-500/40 hover:bg-[#283548] hover:border-amber-400 focus-visible:ring-amber-500/50",
                        "md:bg-background md:text-foreground md:border-input md:hover:bg-accent md:hover:text-accent-foreground"
                      )}
                    >
                      <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 md:h-3.5 md:w-3.5 text-amber-400 md:text-amber-500 shrink-0" />
                      <span className="truncate min-w-0 text-[11px] sm:text-xs md:text-xs max-w-[68px] min-[360px]:max-w-[88px] min-[390px]:max-w-[110px] min-[430px]:max-w-[135px] sm:max-w-[160px] md:max-w-[180px]">
                        <span className="font-extrabold bg-gradient-to-r from-[#ec4899] via-[#8b5cf6] to-[#22c55e] bg-clip-text text-transparent">
                          {selectedBranch}
                        </span>
                      </span>
                      <ChevronDown className="h-2.5 w-2.5 sm:h-3 sm:w-3 md:h-3 md:w-3 text-amber-400/80 md:text-muted-foreground shrink-0" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="w-64 bg-[#111827] text-white border border-gray-800 shadow-2xl p-1.5 rounded-xl z-50 md:bg-popover md:text-popover-foreground md:border-border"
                  >
                    <div className="flex items-center justify-between px-2.5 py-1.5">
                      <DropdownMenuLabel className="text-[11px] font-bold uppercase tracking-wider text-amber-400 p-0">
                        Select Salon Branch
                      </DropdownMenuLabel>
                      <span className="text-[10px] text-gray-400 font-medium">({branches.length} branches)</span>
                    </div>
                    <DropdownMenuSeparator className="bg-gray-800 md:bg-border my-1" />
                    <div className="max-h-64 overflow-y-auto space-y-0.5">
                      {branches.map(branch => {
                        const isSelected = branch.name === selectedBranch || branch.id === getActiveShopIdSync();
                        return (
                          <DropdownMenuItem
                            key={branch.id}
                            onClick={() => {
                              if (setActiveShopId(branch.id, isAdmin)) {
                                setSelectedBranch(branch.name);
                              } else {
                                toast.error('This account is locked to its assigned branch.');
                              }
                            }}
                            className={cn(
                              "text-xs px-2.5 py-2.5 rounded-lg cursor-pointer flex items-center justify-between gap-2 transition-colors",
                              isSelected
                                ? "bg-amber-500/15 border border-amber-500/40 shadow-xs"
                                : "text-gray-300 hover:text-white hover:bg-gray-800/80 md:text-foreground md:hover:bg-accent"
                            )}
                          >
                            <span className="truncate flex-1">
                              <span
                                className={cn(
                                  "font-semibold",
                                  isSelected && "font-extrabold bg-gradient-to-r from-[#ec4899] via-[#8b5cf6] to-[#22c55e] bg-clip-text text-transparent"
                                )}
                              >
                                {branch.name}
                              </span>
                            </span>
                            {!branch.isAvailable && <span className="text-[10px] text-amber-500 shrink-0">Closed</span>}
                            {isSelected && (
                              <Check className="h-3.5 w-3.5 text-[#22c55e] shrink-0" />
                            )}
                          </DropdownMenuItem>
                        );
                      })}
                    </div>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

            </div>

            {/* Header Right Controls */}
            <div className={cn(
              "flex items-center shrink-0",
              isDarkNavRole
                ? "gap-0.5 min-[360px]:gap-1 sm:gap-1.5 md:gap-1.5 xl:gap-2 2xl:gap-3"
                : "space-x-1 sm:space-x-2 md:space-x-3"
            )}>
              {!isStaff && (
                <div className="hidden items-center gap-1.5 md:flex xl:gap-2" aria-label="Today's salon status">
                  {isAdmin && <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-9 w-9 shrink-0 gap-2 rounded-xl border-slate-200 bg-background px-0 text-foreground shadow-none hover:bg-muted xl:w-auto xl:px-3"
                        aria-label="Open quick actions"
                        title="Quick Actions"
                      >
                        <Sparkles className="h-4 w-4 text-amber-500" />
                        <span className="hidden text-xs font-bold xl:inline">Quick Actions</span>
                        <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground xl:inline" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56 p-1.5">
                      <DropdownMenuLabel className="px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Go directly to
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {[
                        { label: 'Inventory', href: isManager ? '/manager/inventory' : '/admin/inventory', icon: Package },
                        ...(isAdmin ? [{ label: 'Store', href: '/admin/store', icon: Store }] : []),
                        { label: 'Purchase', href: isManager ? '/manager/purchases' : '/admin/purchases', icon: ShoppingBag },
                        { label: 'Staff', href: isManager ? '/manager/schedule' : '/admin/schedule', icon: UserCheck },
                        { label: 'Attendance', href: isManager ? '/manager/attendance' : '/admin/attendance', icon: CalendarCheck },
                      ].map(action => {
                        const ActionIcon = action.icon;
                        return (
                          <DropdownMenuItem
                            key={action.label}
                            onClick={() => navigate(action.href)}
                            className="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold"
                          >
                            <ActionIcon className="h-4 w-4 text-amber-500" />
                            {action.label}
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>}
                  <button
                    type="button"
                    onClick={() => navigate(`${isManager ? '/manager/booking' : '/admin/booking'}?tab=today`)}
                    className="flex h-9 min-w-[116px] items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50/80 px-2 text-left transition-colors hover:border-sky-300 hover:bg-sky-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 xl:min-w-[128px] xl:gap-2 xl:px-2.5 2xl:min-w-[142px] 2xl:px-3 dark:border-sky-900 dark:bg-sky-950/40 dark:hover:bg-sky-950/70"
                  >
                    <CalendarCheck className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                    <span className="min-w-0 leading-tight">
                      <span className="block whitespace-nowrap text-[9px] font-semibold text-sky-800 xl:text-[10px] dark:text-sky-200">
                        <span className="2xl:hidden">Today's Appts</span>
                        <span className="hidden 2xl:inline">Today's Appointments</span>
                      </span>
                      <span className="block text-xs font-extrabold text-sky-950 dark:text-sky-50">{todayAppointmentsCount}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(
                      `${isManager ? '/manager/customers' : '/admin/customers'}?payment=pending&shop=${encodeURIComponent(activeHeaderShopId)}`,
                    )}
                    className="flex h-9 min-w-[128px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/80 px-2 text-left transition-colors hover:border-amber-300 hover:bg-amber-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 xl:min-w-[144px] xl:gap-2 xl:px-2.5 2xl:min-w-[158px] 2xl:px-3 dark:border-amber-900 dark:bg-amber-950/40 dark:hover:bg-amber-950/70"
                  >
                    <CreditCard className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="min-w-0 leading-tight">
                      <span className="block whitespace-nowrap text-[9px] font-semibold text-amber-800 xl:text-[10px] dark:text-amber-200">Pending Payments</span>
                      <span className="block text-xs font-extrabold text-amber-950 dark:text-amber-50">₹{pendingPaymentAmount.toLocaleString('en-IN')} · {pendingPaymentCustomers.length}</span>
                    </span>
                  </button>
                </div>
              )}

              {/* Notifications */}
              <div className={cn(isDarkNavRole && "text-gray-300 [&_button]:hover:bg-gray-800/80 [&_button]:hover:text-white md:text-foreground md:[&_button]:hover:bg-muted")}>
                <NotificationPopover triggerClassName="shrink-0" />
              </div>

              {/* Real-time Clock */}
              <div className="hidden xl:flex items-center text-xs text-muted-foreground bg-muted/30 px-3 py-1.5 rounded-lg border border-border/40">
                <Clock className="h-3.5 w-3.5 mr-1.5 text-amber-500" />
                <span>{currentTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}</span>
              </div>

              {/* Theme Switcher Palette Icon (Classic Gold vs HR Modern) */}
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleAdminTheme}
                className={cn(
                  "h-8 w-8 sm:h-9 sm:w-9 rounded-full transition-colors cursor-pointer shrink-0",
                  adminTheme === 'classic-gold'
                    ? "text-amber-500 hover:text-amber-400 hover:bg-amber-500/10"
                    : "text-indigo-500 hover:text-indigo-400 hover:bg-indigo-500/10"
                )}
                title={adminTheme === 'classic-gold' ? "Switch to HR Modern Theme" : "Switch to Classic Gold Theme"}
              >
                <Palette className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Button>

              {/* Theme Toggle */}
              <ThemeToggle className={cn(
                "h-8 w-8 sm:h-9 sm:w-9 shrink-0",
                isDarkNavRole && "text-gray-300 hover:text-white hover:bg-gray-800/80 md:text-foreground md:hover:bg-accent"
              )} />

              {/* Profile Menu */}
              {isAuthenticated && user && mounted ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      className={cn(
                        "relative h-8 sm:h-9 flex items-center gap-1.5 sm:gap-2 rounded-full cursor-pointer shrink-0",
                        isDarkNavRole
                          ? "p-0 sm:px-2 hover:bg-gray-800/80 text-white md:hover:bg-muted md:text-foreground"
                          : "px-1.5 sm:px-2 hover:bg-muted"
                      )}
                    >
                      <Avatar className="h-7 w-7 sm:h-7 sm:w-7 bg-amber-500 text-slate-950 font-bold shrink-0">
                        <AvatarFallback className="bg-amber-500 text-slate-950 font-bold text-xs">
                          {(profileDisplayName || (isStaff ? 'S' : isManager ? 'M' : 'A')).charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="hidden 2xl:flex flex-col text-left">
                        <span className="text-xs font-bold leading-none">{profileDisplayName || (isStaff ? 'Salon Stylist' : isManager ? 'Branch Manager' : 'Salon Owner')}</span>
                        <span className="text-[10px] text-muted-foreground">{isStaff ? 'Salon Stylist' : isManager ? 'Branch Manager' : 'Owner'}</span>
                      </div>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="font-normal">
                      <div className="flex flex-col space-y-1">
                        <p className="text-xs font-bold">{profileDisplayName}</p>
                        <p className="text-[10px] text-muted-foreground">{isStaff ? 'Salon Stylist' : isManager ? 'Branch Manager' : 'Salon Owner'}</p>
                      </div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => navigate(isStaff ? '/staff/profile' : isManager ? '/manager/profile' : '/admin/profile')}
                      className="text-xs cursor-pointer"
                    >
                      <UserIcon className="mr-2 h-3.5 w-3.5" /> Profile Settings
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <div className="p-1">
                      <PwaInstallButton kind={isStaff ? 'staff' : isManager ? 'manager' : 'admin'} compact className="w-full" />
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={handleLogout} className="text-xs text-red-600 cursor-pointer">
                      <LogOut className="mr-2 h-3.5 w-3.5" /> Logout
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <div className="flex items-center space-x-1.5">
                  <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => navigate('/admin')}>
                    <LogIn className="h-3.5 w-3.5 mr-1" /> Login
                  </Button>
                </div>
              )}
            </div>
          </div>

        </header>

        {/* Page View Body */}
        <main className="admin-content-container p-3 sm:p-5 md:p-6 pb-20 md:pb-6 flex-1 overflow-x-clip min-w-0">
          {children || <Outlet />}
        </main>

        {/* Mobile Bottom Navigation Bar (md:hidden) */}
        <MobileBottomNav />
      </div>
    </div>
  );
}
