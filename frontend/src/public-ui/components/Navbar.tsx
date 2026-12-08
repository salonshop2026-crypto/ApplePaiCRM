import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useState, useEffect, useMemo, useCallback } from "react";
import { 
  Menu, 
  X, 
  Bell, 
  Calendar, 
  ShoppingBag, 
  Sparkles, 
  CheckCircle2, 
  Scissors,
  Home,
  MapPin,
  Crown,
  User,
  Trash2,
  Clock,
  ArrowLeft,
  Heart,
  Bookmark,
  LogOut
} from "lucide-react";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { usePublicNotifications, PublicNotificationItem } from "@/contexts/PublicNotificationsContext";
import { useCart } from "@/contexts/CartContext";
import { CartDrawer } from "./CartDrawer";
import { CustomerAuthModal } from "./CustomerAuthModal";
import { useCustomerAuth } from "@/contexts/CustomerAuthContext";
import { useStyles } from "@/contexts/StylesContext";
import { useOverlayHistory, OverlayId } from "@/hooks/useOverlayHistory";
import { toast } from "sonner";
import { useSalonLogo } from "@/hooks/useSalonLogo";

const links = [
  { to: "/services", label: "Services" },
  { to: "/products", label: "Products" },
  { to: "/stores", label: "Salons" },
  { to: "/styles", label: "Styles" },
] as const;

export function Navbar() {
  const { logo } = useSalonLogo();
  const [open, setOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState<PublicNotificationItem | null>(null);
  const [isBookingAuthOpen, setIsBookingAuthOpen] = useState(false);
  const [isAccountAuthOpen, setIsAccountAuthOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const customerAuth = useCustomerAuth();
  const customerInitial = customerAuth.profile?.name?.trim().charAt(0).toLocaleUpperCase() || 'G';
  const customerAvatar = (() => {
    const metadata = customerAuth.user?.user_metadata as Record<string, unknown> | undefined;
    const candidate = metadata?.avatar_url ?? metadata?.picture;
    return typeof candidate === 'string' && candidate.trim() ? candidate : '';
  })();

  const { totalItemsCount, isCartOpen, setIsCartOpen } = useCart();

  // Compute topmost active overlay priority: Detail Modal (Level 2) > Drawers (Level 1)
  const activeOverlay: OverlayId | null = useMemo(() => {
    if (selectedNotification) return 'notification_detail';
    if (notificationsOpen) return 'notifications';
    if (isCartOpen) return 'cart';
    if (open) return 'sidebar';
    return null;
  }, [selectedNotification, notificationsOpen, isCartOpen, open]);

  // Popstate handler invoked on hardware/gesture Back button
  const handlePopStateClose = useCallback((overlayId: OverlayId) => {
    if (overlayId === 'notification_detail') {
      setSelectedNotification(null);
    } else if (overlayId === 'notifications') {
      setSelectedNotification(null);
      setNotificationsOpen(false);
    } else if (overlayId === 'cart') {
      setIsCartOpen(false);
    } else if (overlayId === 'sidebar') {
      setOpen(false);
    }
  }, [setIsCartOpen]);

  const { closeProgrammatically, navigateFromOverlay, switchOverlay } = useOverlayHistory({
    activeOverlay,
    onPopStateClose: handlePopStateClose,
  });

  const handleCustomerSignOut = async () => {
    await customerAuth.signOut();
    navigateFromOverlay('/account', 'sidebar', () => setOpen(false));
    toast.info('Signed out of your customer account.');
  };

  const handleSidebarNav = (e: React.MouseEvent, to: string) => {
    e.preventDefault();
    navigateFromOverlay(to, 'sidebar', () => setOpen(false));
  };

  const handleBookAppointment = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();

    let hasSelectedServices = false;
    try {
      const savedIds = JSON.parse(
        sessionStorage.getItem('saloniq_public_booking_service_ids') || '[]',
      );
      hasSelectedServices = Array.isArray(savedIds) && savedIds.length > 0;
    } catch {
      hasSelectedServices = false;
    }

    if (hasSelectedServices) {
      if (customerAuth.isLoading) {
        toast.info('Checking your customer account…');
        return;
      }
      if (!customerAuth.isCustomer) {
        setIsBookingAuthOpen(true);
        return;
      }
      navigate('/account?tab=appointments&booking=1');
      return;
    }

    if (location.pathname === '/services') {
      document.getElementById('service-catalog')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      toast.info('Select at least one service to continue booking.');
      return;
    }

    navigate('/services#service-catalog');
  };

  const [likedCount, setLikedCount] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("applepai_liked_products");
      if (saved) {
        const list = JSON.parse(saved);
        return Array.isArray(list) ? list.length : 0;
      }
    } catch {
      return 0;
    }
    return 0;
  });

  useEffect(() => {
    const syncLikes = () => {
      try {
        const saved = localStorage.getItem("applepai_liked_products");
        if (saved) {
          const list = JSON.parse(saved);
          setLikedCount(Array.isArray(list) ? list.length : 0);
          return;
        }
      } catch {
        // fallback
      }
      setLikedCount(0);
    };

    window.addEventListener("applepai_liked_updated", syncLikes);
    return () => window.removeEventListener("applepai_liked_updated", syncLikes);
  }, []);

  const {
    publicNotifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    dismissNotificationUser,
    isRead,
  } = usePublicNotifications();

  // Prevent background scrolling while notification drawer, cart drawer or left sidebar is open
  useEffect(() => {
    if (notificationsOpen || open || isCartOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [notificationsOpen, open, isCartOpen]);

  // Handle Escape key navigation with programmatic history synchronization
  useEffect(() => {
    if (!activeOverlay) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedNotification) {
          // If viewing details, back to list
          closeProgrammatically('notification_detail', () => setSelectedNotification(null));
        } else if (notificationsOpen) {
          // If viewing notification list, close drawer
          closeProgrammatically('notifications', () => {
            setSelectedNotification(null);
            setNotificationsOpen(false);
          });
        } else if (isCartOpen) {
          // If shopping bag is open, close bag
          closeProgrammatically('cart', () => setIsCartOpen(false));
        } else if (open) {
          // If left sidebar open, close it
          closeProgrammatically('sidebar', () => setOpen(false));
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeOverlay, selectedNotification, notificationsOpen, open, isCartOpen, closeProgrammatically, setIsCartOpen]);

  const handleOpenNotificationDetail = (item: PublicNotificationItem) => {
    if (!isRead(item.id)) {
      markAsRead(item.id);
    }
    setSelectedNotification(item);
  };

  const { savedStyleIds } = useStyles();

  // Group notifications chronologically by calendar day in descending order
  const groupedNotifications = useMemo(() => {
    if (!publicNotifications || publicNotifications.length === 0) return [];

    const now = new Date();
    const getCalendarDayKey = (date: Date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    const todayKey = getCalendarDayKey(now);
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayKey = getCalendarDayKey(yesterday);

    const groupsMap = new Map<string, { label: string; dateVal: number; items: PublicNotificationItem[] }>();

    for (const item of publicNotifications) {
      const itemDate = new Date(item.createdAt);
      const safeTime = isNaN(itemDate.getTime()) ? new Date() : itemDate;
      const dayKey = getCalendarDayKey(safeTime);

      let group = groupsMap.get(dayKey);
      if (!group) {
        let label = '';
        if (dayKey === todayKey) {
          label = 'Today';
        } else if (dayKey === yesterdayKey) {
          label = 'Yesterday';
        } else {
          label = safeTime.toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
          });
        }
        const startOfDay = new Date(safeTime.getFullYear(), safeTime.getMonth(), safeTime.getDate()).getTime();
        group = { label, dateVal: startOfDay, items: [] };
        groupsMap.set(dayKey, group);
      }
      group.items.push(item);
    }

    // Sort groups descending by dateVal (Today first, then Yesterday, then older dates descending)
    const sortedGroups = Array.from(groupsMap.values()).sort((a, b) => b.dateVal - a.dateVal);

    // Within each group, sort items newest first
    for (const g of sortedGroups) {
      g.items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return sortedGroups;
  }, [publicNotifications]);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#EAE4D9] bg-[#FAF8F5]/95 backdrop-blur-md">
        <div className="container-x flex h-[68px] sm:h-[74px] items-center justify-between gap-3 px-2 sm:px-4">
          {/* Top Left: Squircle Sidebar Menu Button + Desktop Branding */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button
              aria-label="Toggle Sidebar Menu"
              onClick={() => {
                if (activeOverlay && activeOverlay !== 'sidebar') {
                  switchOverlay('sidebar');
                }
                setOpen(true);
                setNotificationsOpen(false);
                setSelectedNotification(null);
                setIsCartOpen(false);
              }}
              className="grid h-10 w-10 sm:h-11 sm:w-11 place-items-center rounded-2xl bg-white border border-[#EAE4D9] text-stone-900 shadow-2xs hover:bg-[#F4EFE6] transition-all active:scale-95 cursor-pointer"
            >
              <Menu className="h-5 w-5 text-stone-900" />
            </button>

            {/* Desktop Brand Logo (md+) */}
            <Link to="/" className="hidden md:inline-flex items-center group">
              {logo ? <img
                src={logo}
                alt="ApplePai"
                className="h-10 sm:h-11 w-auto object-contain transition-transform duration-200 group-hover:scale-102"
              /> : <span className="font-bold">ApplePai</span>}
            </Link>
          </div>

          {/* Center: Mobile Branding (< md) OR Desktop Navigation Links (md+) */}
          <div className="flex-1 min-w-0 px-2 flex justify-center">
            {/* Mobile Branding (< md) */}
            <Link to="/" className="inline-flex md:hidden items-center justify-center group">
              {logo ? <img
                src={logo}
                alt="ApplePai"
                className="h-9 sm:h-10 max-w-[170px] sm:max-w-[200px] w-auto object-contain transition-transform duration-200 group-hover:scale-102"
              /> : <span className="font-bold">ApplePai</span>}
            </Link>

            {/* Desktop Navigation Menu (md+) */}
            <nav className="hidden md:flex items-center gap-6 lg:gap-8">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `text-xs lg:text-sm font-semibold tracking-wide transition-colors py-1 relative ${
                    isActive
                      ? "text-[#A8792F] font-bold"
                      : "text-stone-700 hover:text-stone-950"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>Home</span>
                    {isActive && (
                      <span className="absolute -bottom-1 inset-x-0 h-0.5 bg-[#C9982E] rounded-full" />
                    )}
                  </>
                )}
              </NavLink>

              <NavLink
                to="/services"
                className={({ isActive }) =>
                  `text-xs lg:text-sm font-semibold tracking-wide transition-colors py-1 relative ${
                    isActive
                      ? "text-[#A8792F] font-bold"
                      : "text-stone-700 hover:text-stone-950"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>Services</span>
                    {isActive && (
                      <span className="absolute -bottom-1 inset-x-0 h-0.5 bg-[#C9982E] rounded-full" />
                    )}
                  </>
                )}
              </NavLink>

              <NavLink
                to="/products"
                className={({ isActive }) =>
                  `text-xs lg:text-sm font-semibold tracking-wide transition-colors py-1 relative ${
                    isActive
                      ? "text-[#A8792F] font-bold"
                      : "text-stone-700 hover:text-stone-950"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>Store</span>
                    {isActive && (
                      <span className="absolute -bottom-1 inset-x-0 h-0.5 bg-[#C9982E] rounded-full" />
                    )}
                  </>
                )}
              </NavLink>

              <NavLink
                to="/styles"
                className={({ isActive }) =>
                  `text-xs lg:text-sm font-semibold tracking-wide transition-colors py-1 relative ${
                    isActive
                      ? "text-[#A8792F] font-bold"
                      : "text-stone-700 hover:text-stone-950"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>Styles</span>
                    {isActive && (
                      <span className="absolute -bottom-1 inset-x-0 h-0.5 bg-[#C9982E] rounded-full" />
                    )}
                  </>
                )}
              </NavLink>

              <NavLink
                to="/stores"
                className={({ isActive }) =>
                  `text-xs lg:text-sm font-semibold tracking-wide transition-colors py-1 relative ${
                    isActive
                      ? "text-[#A8792F] font-bold"
                      : "text-stone-700 hover:text-stone-950"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>Salons</span>
                    {isActive && (
                      <span className="absolute -bottom-1 inset-x-0 h-0.5 bg-[#C9982E] rounded-full" />
                    )}
                  </>
                )}
              </NavLink>
            </nav>
          </div>

          {/* Top Right: Book Appointment CTA + Cart / Bag Icon & Notification Bell */}
          <div className="flex items-center justify-end gap-2 sm:gap-3 shrink-0">
            {/* Book Appointment CTA on Desktop */}
            <Link
              to="/services"
              onClick={handleBookAppointment}
              className="hidden lg:inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#C9982E] via-[#DDB04E] to-[#B38328] hover:from-[#B88722] hover:to-[#9F721E] text-stone-950 font-serif font-bold text-xs tracking-wider shadow-2xs hover:shadow-md transition-all active:scale-95"
            >
              <Calendar className="h-3.5 w-3.5 text-stone-950" />
              <span>Book Appointment</span>
            </Link>

            {/* Cart / Bag Icon */}
            <button
              onClick={() => {
                if (activeOverlay && activeOverlay !== 'cart') {
                  switchOverlay('cart');
                }
                setIsCartOpen(true);
                setNotificationsOpen(false);
                setSelectedNotification(null);
                setOpen(false);
              }}
              className="relative grid h-10 w-10 sm:h-11 sm:w-11 place-items-center rounded-2xl bg-white border border-[#EAE4D9] text-stone-900 shadow-2xs hover:bg-[#F4EFE6] transition-all active:scale-95 cursor-pointer"
              title="Shopping Bag"
              aria-label="Shopping Bag"
            >
              <ShoppingBag className="h-5 w-5 text-stone-900" />
              {totalItemsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C9982E] text-stone-950 text-[10px] font-black flex items-center justify-center ring-2 ring-white shadow-xs">
                  {totalItemsCount > 99 ? '99+' : totalItemsCount}
                </span>
              )}
            </button>

            {/* Notification Bell */}
            <button
              onClick={() => {
                if (activeOverlay && activeOverlay !== 'notifications') {
                  switchOverlay('notifications');
                }
                setNotificationsOpen(true);
                setSelectedNotification(null);
                setOpen(false);
                setIsCartOpen(false);
              }}
              className="relative grid h-10 w-10 sm:h-11 sm:w-11 place-items-center rounded-2xl bg-white border border-[#EAE4D9] text-stone-900 shadow-2xs hover:bg-[#F4EFE6] transition-all active:scale-95 cursor-pointer"
              title="Notifications & Offers"
              aria-label="Notifications & Offers"
            >
              <Bell className="h-5 w-5 text-stone-900" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF3B69] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white shadow-xs">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Customer account control is intentionally desktop/tablet-only; mobile uses the Account bottom tab. */}
            {customerAuth.isLoading ? (
              <span
                className="hidden h-11 w-[86px] animate-pulse rounded-xl bg-stone-200 md:block"
                role="status"
                aria-label="Checking customer account"
              />
            ) : customerAuth.isCustomer && customerAuth.profile ? (
              <Link
                to="/account?tab=profile"
                className="hidden h-11 items-center gap-2 rounded-xl border border-[#EAE4D9] bg-white px-2.5 text-stone-900 shadow-2xs transition-colors hover:bg-[#F4EFE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9982E] focus-visible:ring-offset-2 md:inline-flex"
                title={`Open ${customerAuth.profile.name}'s profile`}
                aria-label={`Open profile for ${customerAuth.profile.name}`}
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[#F1DFC0] text-xs font-black text-[#6F4C16]">
                  {customerAvatar ? (
                    <img src={customerAvatar} alt="" className="h-full w-full object-cover" />
                  ) : customerInitial}
                </span>
                <span className="hidden max-w-20 truncate text-xs font-bold xl:inline">Profile</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setIsAccountAuthOpen(true)}
                className="hidden h-11 items-center gap-1.5 rounded-xl border border-[#C9982E] bg-[#FFF8E8] px-3 text-xs font-bold text-[#6F4C16] transition-colors hover:bg-[#F8E8C8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9982E] focus-visible:ring-offset-2 md:inline-flex"
                aria-label="Sign in to your customer account"
              >
                <User className="h-4 w-4" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Notification Slide-over Drawer - Opens from RIGHT */}
      {notificationsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => {
            closeProgrammatically('notifications', () => {
              setNotificationsOpen(false);
              setSelectedNotification(null);
            });
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Salon Notifications"
        >
          <aside
            className="ml-auto flex h-full w-full sm:w-[420px] max-w-[100vw] sm:max-w-[420px] flex-col bg-white dark:bg-zinc-900 shadow-2xl border-l border-stone-200 dark:border-zinc-800 animate-in slide-in-from-right duration-200 relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Notification Drawer Header */}
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-[#F5B800] grid place-items-center text-stone-950 shrink-0 shadow-xs">
                  <Bell className="h-5 w-5 fill-stone-950 text-stone-950" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-xl tracking-tight text-stone-900 dark:text-stone-100 leading-none">
                      Notifications
                    </h2>
                    {unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#FF3B69] text-white text-[10px] font-black">
                        {unreadCount}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-stone-500 dark:text-zinc-400 mt-1">
                    Updates, exclusive offers & announcements
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllAsRead}
                    className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:text-amber-500 px-2 py-1 rounded-md hover:bg-amber-500/10 transition-colors mr-1"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close notifications"
                  onClick={() => {
                    closeProgrammatically('notifications', () => {
                      setNotificationsOpen(false);
                      setSelectedNotification(null);
                    });
                  }}
                  className="p-1 rounded-full text-stone-900 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>
            </div>

            {/* Scrollable Notification List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {groupedNotifications.length === 0 ? (
                <div className="text-center py-16 px-4 flex flex-col items-center justify-center">
                  <div className="h-14 w-14 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mb-3">
                    <Bell className="h-7 w-7 opacity-70" />
                  </div>
                  <p className="text-sm font-bold text-foreground">You're all caught up!</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-[220px]">
                    No notifications or updates right now. Check back soon for exclusive salon offers.
                  </p>
                </div>
              ) : (
                groupedNotifications.map((group) => (
                  <div key={group.label} className="space-y-2.5">
                    <div className="sticky top-0 z-10 py-1 px-3 rounded-lg bg-stone-100/95 dark:bg-zinc-800/95 backdrop-blur-md text-[11px] font-extrabold uppercase tracking-wider text-stone-500 dark:text-zinc-400 border border-stone-200/50 dark:border-zinc-700/50 shadow-2xs">
                      {group.label}
                    </div>
                    <div className="space-y-2.5">
                      {group.items.map((item) => {
                        const read = isRead(item.id);
                        const formattedDate = new Date(item.createdAt).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        });

                        return (
                          <div
                            key={item.id}
                            onClick={() => handleOpenNotificationDetail(item)}
                            className={`rounded-2xl border p-4 flex flex-col transition-all duration-150 cursor-pointer active:scale-[0.99] select-none ${
                              read
                                ? 'border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-stone-800 hover:bg-stone-50/70 dark:hover:bg-zinc-800/60 shadow-2xs'
                                : 'border-amber-400/80 bg-gradient-to-br from-amber-50/70 to-white dark:from-amber-950/20 dark:to-zinc-900 shadow-2xs ring-1 ring-amber-400/40 hover:shadow-xs'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div
                                  className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${
                                    read
                                      ? 'bg-stone-100 dark:bg-zinc-800 text-stone-400 dark:text-zinc-400'
                                      : 'bg-[#FEF3C7] text-[#D97706]'
                                  }`}
                                >
                                  <Bell className="h-4 w-4" />
                                </div>
                                <h4
                                  className={`text-sm font-bold leading-snug truncate ${
                                    read ? 'text-stone-800 dark:text-stone-200' : 'text-stone-900 dark:text-white'
                                  }`}
                                >
                                  {item.title}
                                </h4>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {!read ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#FF3B69] text-white shadow-2xs">
                                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                                    NEW
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      dismissNotificationUser(item.id);
                                      if (selectedNotification?.id === item.id) {
                                        setSelectedNotification(null);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 text-xs font-normal text-[#FF4D6D] hover:text-[#E63956] transition-colors"
                                    title="Remove notification"
                                    aria-label="Remove notification"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Remove</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {item.message && (
                              <p
                                className={`text-xs leading-relaxed pl-10 mt-1 line-clamp-2 ${
                                  read ? 'text-stone-600 dark:text-zinc-400' : 'text-stone-700 dark:text-zinc-300'
                                }`}
                              >
                                {item.message}
                              </p>
                            )}

                            <div className="flex items-center justify-between pl-10 mt-2 text-[11px]">
                              <span className="text-stone-400 dark:text-zinc-500">{formattedDate}</span>
                              <span
                                className={`font-medium ${
                                  read ? 'text-stone-600 dark:text-zinc-400' : 'text-amber-600 dark:text-amber-400 font-bold'
                                }`}
                              >
                                {read ? 'Read' : 'Unread'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Notification Drawer Bottom Footer */}
            <div className="p-4 border-t border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => {
                  navigateFromOverlay("/services", 'notifications', () => {
                    setNotificationsOpen(false);
                    setSelectedNotification(null);
                  });
                }}
                className="w-full py-3.5 rounded-2xl bg-[#1C1B1F] hover:bg-black text-white text-xs font-bold transition-all shadow-xs active:scale-[0.99] flex items-center justify-center gap-2"
              >
                <Scissors className="h-4 w-4" />
                <span>Explore Salon Services</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Centered Notification Detail Modal Popup (Overlays drawer, keeps drawer open behind it) */}
      {selectedNotification && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => {
            closeProgrammatically('notification_detail', () => setSelectedNotification(null));
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="notification-detail-title"
        >
          <div
            className="relative w-full max-w-sm sm:max-w-md max-h-[88vh] bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl border border-stone-200/90 dark:border-zinc-800 flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-stone-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => {
                  closeProgrammatically('notification_detail', () => setSelectedNotification(null));
                }}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-semibold text-stone-800 dark:text-stone-200 shadow-2xs hover:bg-stone-50 dark:hover:bg-zinc-700 active:scale-95 transition-all"
                aria-label="Back to notifications"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>

              <span className="text-[11px] font-bold tracking-wider uppercase text-stone-500 dark:text-zinc-400">
                NOTIFICATION DETAILS
              </span>

              <button
                type="button"
                onClick={() => {
                  closeProgrammatically('notification_detail', () => setSelectedNotification(null));
                }}
                className="grid h-8 w-8 place-items-center rounded-full border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-zinc-700 transition-colors shadow-2xs"
                aria-label="Close notification details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-3.5">
              {/* Category Announcement Badge */}
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-full bg-[#FEF3C7] dark:bg-amber-950/40 text-[#D97706] dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Bell className="h-3.5 w-3.5" />
                </div>
                <span className="text-[11px] font-bold tracking-wider uppercase text-[#D97706] dark:text-amber-400">
                  SALON ANNOUNCEMENT
                </span>
              </div>

              {/* Title */}
              <h3
                id="notification-detail-title"
                className="text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100 leading-snug break-words"
              >
                {selectedNotification.title}
              </h3>

              {/* Timestamp & Read Badge */}
              <div className="flex items-center gap-2.5 flex-wrap text-xs text-stone-500 dark:text-zinc-400">
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-stone-400" />
                  <span>
                    {new Date(selectedNotification.createdAt).toLocaleString(undefined, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#059669] dark:text-emerald-400 bg-[#ECFDF5] dark:bg-emerald-950/40 border border-[#A7F3D0] dark:border-emerald-800 px-2.5 py-0.5 rounded-full">
                  <CheckCircle2 className="h-3 w-3" /> Read
                </span>
              </div>

              <div className="h-px bg-stone-200/80 dark:bg-zinc-800 my-3" />

              {/* Message Box */}
              <div className="rounded-2xl border border-stone-200/90 dark:border-zinc-800 bg-[#FAFAFA] dark:bg-zinc-800/40 p-4 sm:p-5">
                <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-wrap break-words">
                  {selectedNotification.message || 'No additional message details provided.'}
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:p-5 border-t border-stone-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  closeProgrammatically('notification_detail', () => setSelectedNotification(null));
                }}
                className="w-full py-3 rounded-2xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-700 text-xs font-bold text-stone-900 dark:text-stone-100 transition-colors shadow-2xs text-center"
              >
                Back to Notifications
              </button>
              <button
                type="button"
                onClick={() => {
                  navigateFromOverlay("/services", 'notification_detail', () => {
                    setSelectedNotification(null);
                    setNotificationsOpen(false);
                  });
                }}
                className="w-full py-3 rounded-2xl bg-[#1C1B1F] dark:bg-amber-500 hover:bg-black dark:hover:bg-amber-400 text-white dark:text-amber-950 text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 active:scale-[0.99]"
              >
                <Scissors className="h-3.5 w-3.5" />
                <span>Explore Salon Services</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar Slide-over Drawer with >90% Blur & Bold Black Text - Opens from LEFT */}
      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-2xl animate-in fade-in duration-200"
          onClick={() => closeProgrammatically('sidebar', () => setOpen(false))}
        >
          <aside
            className="mr-auto flex h-full w-80 max-w-[85vw] flex-col gap-2 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-3xl p-5 shadow-2xl border-r border-zinc-200 dark:border-zinc-800 animate-in slide-in-from-left duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                {logo ? <img
                  src={logo}
                  alt="ApplePai"
                  className="h-9 w-auto object-contain"
                /> : <span className="font-bold">ApplePai</span>}
              </div>
              <button
                aria-label="Close"
                onClick={() => closeProgrammatically('sidebar', () => setOpen(false))}
                className="grid h-9 w-9 place-items-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable menu options */}
            <div className="flex-1 overflow-y-auto space-y-1 pr-1">
              <NavLink
                to="/"
                onClick={(e) => handleSidebarNav(e, "/")}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive
                      ? "text-black dark:text-white font-extrabold bg-zinc-100 dark:bg-zinc-800 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <Home className="h-4.5 w-4.5 text-amber-500 shrink-0" />
                <span>Home</span>
              </NavLink>

              <NavLink
                to="/services"
                onClick={(e) => handleSidebarNav(e, "/services")}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive
                      ? "text-black dark:text-white font-extrabold bg-zinc-100 dark:bg-zinc-800 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <Scissors className="h-4.5 w-4.5 text-amber-500 shrink-0" />
                <span>Services</span>
              </NavLink>

              <NavLink
                to="/products"
                onClick={(e) => handleSidebarNav(e, "/products")}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive
                      ? "text-black dark:text-white font-extrabold bg-zinc-100 dark:bg-zinc-800 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <ShoppingBag className="h-4.5 w-4.5 text-brand shrink-0" />
                <span>Store</span>
              </NavLink>

              <NavLink
                to="/stores"
                onClick={(e) => handleSidebarNav(e, "/stores")}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive
                      ? "text-black dark:text-white font-extrabold bg-zinc-100 dark:bg-zinc-800 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <MapPin className="h-4.5 w-4.5 text-amber-500 shrink-0" />
                <span>Salons & Stores</span>
              </NavLink>

              <NavLink
                to="/styles"
                onClick={(e) => handleSidebarNav(e, "/styles")}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive
                      ? "text-black dark:text-white font-extrabold bg-zinc-100 dark:bg-zinc-800 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <Sparkles className="h-4.5 w-4.5 text-amber-500 shrink-0" />
                <span>Styles Lookbook</span>
              </NavLink>

              {/* Dedicated Customer Section: My Appointments & My Orders */}
              <div className="pt-3 pb-1 border-t border-zinc-200 dark:border-zinc-800 mt-2">
                <div className="px-4 text-[10px] font-extrabold tracking-wider uppercase text-zinc-500 dark:text-zinc-400">
                  Customer Hub
                </div>
              </div>

              <NavLink
                to="/account?tab=appointments"
                onClick={(e) => handleSidebarNav(e, "/account?tab=appointments")}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive && (location.search.includes("appointments") || location.search.includes("bookings"))
                      ? "text-black dark:text-white font-extrabold bg-amber-500/15 border border-amber-500/30 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <div className="flex items-center gap-3">
                  <Calendar className="h-4.5 w-4.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>My Appointments</span>
                </div>
                <span className="text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full font-bold">
                  Bookings
                </span>
              </NavLink>

              <NavLink
                to="/account?tab=orders"
                onClick={(e) => handleSidebarNav(e, "/account?tab=orders")}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive && location.search.includes("orders")
                      ? "text-black dark:text-white font-extrabold bg-amber-500/15 border border-amber-500/30 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <div className="flex items-center gap-3">
                  <ShoppingBag className="h-4.5 w-4.5 text-brand shrink-0" />
                  <span>My Orders</span>
                </div>
                <span className="text-[10px] bg-brand/15 text-brand px-2 py-0.5 rounded-full font-bold">
                  Orders
                </span>
              </NavLink>

              {/* Favorites / Liked Materials Option */}
              <NavLink
                to="/account?tab=favorites"
                onClick={(e) => handleSidebarNav(e, "/account?tab=favorites")}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive && location.search.includes("favorites")
                      ? "text-black dark:text-white font-extrabold bg-rose-500/15 border border-rose-500/30 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <div className="flex items-center gap-3">
                  <Heart className="h-4.5 w-4.5 text-rose-500 shrink-0 fill-rose-500/20" />
                  <span>Favorites</span>
                </div>
                {likedCount > 0 ? (
                  <span className="text-[10px] bg-rose-500/20 text-rose-700 dark:text-rose-300 px-2 py-0.5 rounded-full font-bold">
                    {likedCount} {likedCount === 1 ? 'item' : 'items'}
                  </span>
                ) : (
                  <span className="text-[10px] bg-zinc-100 dark:bg-zinc-800 text-zinc-500 px-2 py-0.5 rounded-full font-bold">
                    Wishlist
                  </span>
                )}
              </NavLink>

              {/* Saved Posts Option (Directly below Favorites) */}
              <NavLink
                to="/account?tab=saved"
                onClick={(e) => handleSidebarNav(e, "/account?tab=saved")}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive && location.search.includes("saved")
                      ? "text-black dark:text-white font-extrabold bg-amber-500/15 border border-amber-500/30 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <div className="flex items-center gap-3">
                  <Bookmark className="h-4.5 w-4.5 text-amber-500 shrink-0 fill-amber-500/20" />
                  <span>Saved Posts</span>
                </div>
                {savedStyleIds.length > 0 ? (
                  <span className="text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full font-bold">
                    {savedStyleIds.length} {savedStyleIds.length === 1 ? 'look' : 'looks'}
                  </span>
                ) : (
                  <span className="text-[10px] bg-zinc-100 dark:bg-zinc-800 text-zinc-500 px-2 py-0.5 rounded-full font-bold">
                    Styles
                  </span>
                )}
              </NavLink>

              <NavLink
                to="/account"
                onClick={(e) => handleSidebarNav(e, "/account")}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                    isActive && !location.search.includes("tab=")
                      ? "text-black dark:text-white font-extrabold bg-zinc-100 dark:bg-zinc-800 shadow-xs"
                      : "text-black dark:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80"
                  }`
                }
              >
                <User className="h-4.5 w-4.5 text-slate-700 dark:text-slate-300 shrink-0" />
                <span>My Profile</span>
              </NavLink>

              {customerAuth.isCustomer && (
                <button
                  type="button"
                  onClick={handleCustomerSignOut}
                  className="flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-bold text-rose-700 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 dark:text-rose-300 dark:hover:bg-rose-950/30"
                >
                  <LogOut className="h-4.5 w-4.5 shrink-0" />
                  <span>Sign out</span>
                </button>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="mt-auto border-t border-zinc-200 dark:border-zinc-800 pt-3">
              <PwaInstallButton kind="customer" className="w-full justify-center rounded-full text-xs font-bold" />
            </div>
          </aside>
        </div>
      )}
      {/* Shopping Bag Slide-Over Drawer */}
      <CartDrawer
        onClose={() => closeProgrammatically('cart', () => setIsCartOpen(false))}
        onNavigate={(to) => navigateFromOverlay(to, 'cart', () => setIsCartOpen(false))}
      />
      <CustomerAuthModal
        isOpen={isBookingAuthOpen}
        onClose={() => setIsBookingAuthOpen(false)}
        onSuccess={() => navigate('/account?tab=appointments&booking=1')}
        title="Sign in to book"
        description="Sign in or create your verified ApplePai customer account before booking an appointment."
      />
      <CustomerAuthModal
        isOpen={isAccountAuthOpen}
        onClose={() => setIsAccountAuthOpen(false)}
        onSuccess={() => navigate('/account?tab=profile')}
        title="Sign in to your account"
        description="Access your profile, appointments, orders, favorites, and saved salon looks."
      />
    </>
  );
}
