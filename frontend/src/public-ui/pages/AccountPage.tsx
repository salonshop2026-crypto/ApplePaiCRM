import { useState, useEffect, useMemo, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { 
  Sparkles, 
  CheckCircle2, 
  Calendar, 
  LogOut, 
  ShoppingBag, 
  Clock, 
  MapPin, 
  User, 
  Truck, 
  Package, 
  FileText, 
  RefreshCw, 
  Scissors,
  Bookmark,
  Trash2,
  ExternalLink,
  Heart,
  ShieldCheck,
  Cake,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  Check,
  X,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { useStyles } from "@/contexts/StylesContext";
import { useStore, StoreOrder } from "@/contexts/StoreContext";
import { ProductCard, getLikedProductStorageKey } from "../components/ProductCard";

import { useServices } from "@/contexts/ServicesContext";
import { useAppointments, type Appointment } from "@/contexts/AppointmentsContext";
import { useCustomers } from "@/contexts/CustomersContext";
import { useStaff } from "@/contexts/StaffContext";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { useCustomerAuth } from "@/contexts/CustomerAuthContext";
import { CustomerAuthPanel } from "@/public-ui/components/CustomerAuthPanel";
import {
  PublicAppointmentBookingForm,
  type PublicBookingConfirmation,
} from "@/public-ui/components/PublicAppointmentBookingForm";
import { formatDateOfBirth } from "@/lib/dateUtils";

type AccountTab = "appointments" | "orders" | "favorites" | "saved" | "profile";
type AppointmentFilter = "all" | "upcoming" | "completed" | "cancelled";
type OrderFilter = "all" | "upcoming" | "completed" | "cancelled";

export function AccountPage() {
  const customerAuth = useCustomerAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");

  const { styles, savedStyleIds, toggleSaveStyle } = useStyles();
  const {
    products: storeProducts,
    orders: allStoreOrders,
    fetchCustomerOrders,
    cancelCustomerOrder
  } = useStore();
  const { services, catalogError } = useServices();
  const { appointments: contextAppointments } = useAppointments();
  const { customers } = useCustomers();
  const { employees } = useStaff();
  const [confirmedBooking, setConfirmedBooking] = useState<PublicBookingConfirmation | null>(null);
  const [selectedBookingIds, setSelectedBookingIds] = useState<string[]>(() => {
    try {
      const parsed: unknown = JSON.parse(sessionStorage.getItem('saloniq_public_booking_service_ids') || '[]');
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const selectedBookingServices = useMemo(
    () => services.filter(service => service.isActive !== false && selectedBookingIds.includes(service.id)),
    [selectedBookingIds, services],
  );

  // Re-sync selected booking services from sessionStorage on route change
  useEffect(() => {
    try {
      const parsed: unknown = JSON.parse(sessionStorage.getItem('saloniq_public_booking_service_ids') || '[]');
      const ids = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
      setSelectedBookingIds(ids);
    } catch {
      setSelectedBookingIds([]);
    }
  }, [searchParams]);

  const isLoggedIn = customerAuth.isCustomer;
  const customerPhone = customerAuth.profile?.phone.replace(/^\+91/, '') || '';
  const cleanPhone = customerPhone.replace(/\D/g, '').slice(-10);
  const customerName = customerAuth.profile?.name.trim() || 'ApplePai Customer';
  const customerInitial = customerName.charAt(0).toLocaleUpperCase();
  const customerRecord = useMemo(() => {
    if (!cleanPhone && !customerAuth.profile?.id) return null;
    return customers.find(c =>
      (customerAuth.profile?.id && c.id === customerAuth.profile.id) ||
      (cleanPhone && (c.phone || '').replace(/\D/g, '').slice(-10) === cleanPhone)
    ) || null;
  }, [customers, cleanPhone, customerAuth.profile?.id]);
  const customerTotalSpent = customerRecord?.totalSpent || 0;
  const customerVisitCount = customerRecord?.visitCount || 0;
  const customerTier = customerTotalSpent >= 10000
    ? "VIP Platinum Client"
    : customerTotalSpent >= 5000
    ? "VIP Gold Client"
    : customerTotalSpent >= 1500
    ? "Silver Member"
    : "ApplePai Member";

  // Query genuine customer appointments from database
  const [dbAppointments, setDbAppointments] = useState<Appointment[]>([]);
  const [loadingAppointments, setLoadingAppointments] = useState(true);
  const [appointmentFilter, setAppointmentFilter] = useState<AppointmentFilter>("all");

  const fetchCustomerAppointments = useCallback(async () => {
    if (!isLoggedIn || !customerAuth.profile?.id || !isSupabaseConfigured || !supabase) {
      setDbAppointments([]);
      setLoadingAppointments(false);
      return;
    }
    setLoadingAppointments(true);
    try {
      const [rpcResult, tableResult] = await Promise.all([
        supabase.rpc('get_current_customer_appointments'),
        supabase
          .from('appointments')
          .select('id, customer_id, customer_name, customer_phone, staff_member_id, service_ids, appointment_date, appointment_time, status, total, notes, shop_id')
          .eq('customer_id', customerAuth.profile.id)
          .order('appointment_date', { ascending: false })
          .order('appointment_time', { ascending: false }),
      ]);

      if (rpcResult.error && tableResult.error) throw rpcResult.error;

      const rows = [
        ...(Array.isArray(tableResult.data) ? tableResult.data : []),
        ...(Array.isArray(rpcResult.data) ? rpcResult.data : []),
      ];
      const uniqueRows = Array.from(new Map(rows.map(row => [String(row.id), row])).values());

      if (uniqueRows.length > 0 || !rpcResult.error || !tableResult.error) {
        const mapped: Appointment[] = uniqueRows.map(row => ({
          id: row.id,
          customerId: row.customer_id || '',
          employeeId: row.staff_member_id || '',
          employeeName: row.employee_name || row.staff_name || '',
          serviceIds: (Array.isArray(row.service_ids) ? row.service_ids : []).map(String),
          date: row.appointment_date,
          time: row.appointment_time,
          status: row.status,
          total: Number(row.total || 0),
          notes: row.notes || '',
          shopId: String(row.shop_id || '1'),
          customerName: row.customer_name || customerName,
          phone: row.customer_phone || customerPhone,
        }));
        setDbAppointments(mapped);
      }
    } catch (err) {
      console.warn('[AccountPage] Error querying customer appointments:', err);
      // Preserve any already rendered or optimistically confirmed bookings when
      // a refresh fails instead of replacing the customer's history with empty UI.
    } finally {
      setLoadingAppointments(false);
    }
  }, [isLoggedIn, customerPhone, customerAuth.profile?.id, customerName]);

  useEffect(() => {
    void fetchCustomerAppointments();
  }, [fetchCustomerAppointments]);

  const handlePublicBookingConfirmed = (confirmation: PublicBookingConfirmation) => {
    setConfirmedBooking(confirmation);
    setDbAppointments(previous => {
      const bookedAppointment: Appointment = {
        id: confirmation.id,
        customerId: customerAuth.profile?.id || '',
        customerName: customerAuth.profile?.name || confirmation.name,
        phone: customerAuth.profile?.phone || confirmation.phone,
        employeeId: confirmation.staffId,
        employeeName: confirmation.staffName,
        serviceIds: confirmation.services.map(service => service.id),
        date: confirmation.date,
        time: confirmation.time,
        status: 'scheduled',
        total: confirmation.total,
        notes: 'Public Booking',
        bookingMode: 'online',
      };
      return [bookedAppointment, ...previous.filter(item => item.id !== confirmation.id)];
    });
    sessionStorage.removeItem('saloniq_public_booking_service_ids');
    sessionStorage.removeItem('saloniq_public_booking_services_cache');
    setSelectedBookingIds([]);
    try {
      localStorage.setItem('enrich_customer_phone', confirmation.phone);
    } catch {
      // A disabled browser cache must not invalidate a confirmed appointment.
    }
    window.dispatchEvent(new CustomEvent('saloniq_appointment_created', {
      detail: {
        id: confirmation.id,
        date: confirmation.date,
        time: confirmation.time,
        staffName: confirmation.staffName,
        customerName: confirmation.name,
        customerPhone: confirmation.phone,
      },
    }));
    if (isLoggedIn) void fetchCustomerAppointments();
  };

  const [likedProductIds, setLikedProductIds] = useState<string[]>(() => {
    try {
      const key = getLikedProductStorageKey();
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const syncLikes = () => {
      try {
        const key = getLikedProductStorageKey();
        const saved = localStorage.getItem(key);
        setLikedProductIds(saved ? JSON.parse(saved) : []);
      } catch {
        setLikedProductIds([]);
      }
    };

    window.addEventListener("applepai_liked_updated", syncLikes);
    window.addEventListener("saloniq_customer_auth", syncLikes);
    window.addEventListener("saloniq_customer_signed_out", syncLikes);
    return () => {
      window.removeEventListener("applepai_liked_updated", syncLikes);
      window.removeEventListener("saloniq_customer_auth", syncLikes);
      window.removeEventListener("saloniq_customer_signed_out", syncLikes);
    };
  }, []);

  const favoriteProducts = useMemo(() => {
    const all = storeProducts.filter((p) => p.status !== "draft");

    const uniqueMap = new Map();
    all.forEach((item) => {
      if (!uniqueMap.has(item.id)) uniqueMap.set(item.id, item);
    });

    return likedProductIds
      .map((id) => uniqueMap.get(id))
      .filter(Boolean);
  }, [likedProductIds, storeProducts]);

  const [activeTab, setActiveTab] = useState<AccountTab>(() => {
    if (tabParam === "orders") return "orders";
    if (tabParam === "favorites" || tabParam === "wishlist") return "favorites";
    if (tabParam === "saved") return "saved";
    if (tabParam === "profile" || tabParam === "details") return "profile";
    return "appointments";
  });

  // Combine real database appointments with matching context appointments
  const allCustomerAppointments = useMemo(() => {
    if (!isLoggedIn) return [];
    const map = new Map<string, Appointment>();

    dbAppointments.forEach(apt => map.set(apt.id, apt));

    contextAppointments.forEach(apt => {
      const aptPhone = (apt.phone || apt.notes || '').replace(/\D/g, '').slice(-10);
      const matchesPhone = Boolean(cleanPhone && aptPhone === cleanPhone);
      const matchesCustId = Boolean(customerAuth.profile?.id && apt.customerId === customerAuth.profile.id);
      if (matchesPhone || matchesCustId) {
        map.set(apt.id, apt);
      }
    });

    return Array.from(map.values()).sort((a, b) =>
      `${b.date}T${b.time || '00:00'}`.localeCompare(`${a.date}T${a.time || '00:00'}`)
    );
  }, [dbAppointments, contextAppointments, isLoggedIn, cleanPhone, customerAuth.profile?.id]);

  const upcomingAppointments = useMemo(() => {
    return allCustomerAppointments.filter(apt =>
      !['completed', 'cancelled'].includes(String(apt.status || 'scheduled').toLowerCase())
    );
  }, [allCustomerAppointments]);

  const completedAppointments = useMemo(
    () => allCustomerAppointments.filter(apt => String(apt.status || '').toLowerCase() === 'completed'),
    [allCustomerAppointments],
  );
  const cancelledAppointments = useMemo(
    () => allCustomerAppointments.filter(apt => String(apt.status || '').toLowerCase() === 'cancelled'),
    [allCustomerAppointments],
  );
  const historicalAppointments = useMemo(() => {
    if (appointmentFilter === 'completed') return completedAppointments;
    if (appointmentFilter === 'cancelled') return cancelledAppointments;
    return [...completedAppointments, ...cancelledAppointments].sort((a, b) =>
      `${b.date}T${b.time || '00:00'}`.localeCompare(`${a.date}T${a.time || '00:00'}`)
    );
  }, [appointmentFilter, cancelledAppointments, completedAppointments]);
  const filteredAppointmentCount = appointmentFilter === 'all'
    ? allCustomerAppointments.length
    : appointmentFilter === 'upcoming'
      ? upcomingAppointments.length
      : appointmentFilter === 'completed'
        ? completedAppointments.length
        : cancelledAppointments.length;

  // Real database customer store orders
  const [customerDbOrders, setCustomerDbOrders] = useState<StoreOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("all");

  const loadCustomerOrders = useCallback(async () => {
    const phoneToUse = cleanPhone || (customerPhone ? customerPhone.replace(/\D/g, '').slice(-10) : '');
    if (!phoneToUse || phoneToUse.length < 10) {
      setCustomerDbOrders([]);
      setLoadingOrders(false);
      return;
    }
    setLoadingOrders(true);
    try {
      const fetched = await fetchCustomerOrders(phoneToUse);
      setCustomerDbOrders(fetched);
    } catch (err) {
      console.warn('Error loading customer orders:', err);
    } finally {
      setLoadingOrders(false);
    }
  }, [cleanPhone, customerPhone, fetchCustomerOrders]);

  useEffect(() => {
    void loadCustomerOrders();
  }, [loadCustomerOrders]);

  useEffect(() => {
    const handleOrderEvents = () => {
      void loadCustomerOrders();
    };
    window.addEventListener('saloniq_order_created', handleOrderEvents);
    window.addEventListener('saloniq_order_status_updated', handleOrderEvents);
    window.addEventListener('saloniq_order_cancelled', handleOrderEvents);
    return () => {
      window.removeEventListener('saloniq_order_created', handleOrderEvents);
      window.removeEventListener('saloniq_order_status_updated', handleOrderEvents);
      window.removeEventListener('saloniq_order_cancelled', handleOrderEvents);
    };
  }, [loadCustomerOrders]);

  // Combine real database orders with local store context orders
  const customerOrders = useMemo(() => {
    const phoneToUse = cleanPhone || (customerPhone ? customerPhone.replace(/\D/g, '').slice(-10) : '');
    if (!phoneToUse) return [];
    const map = new Map<string, StoreOrder>();
    customerDbOrders.forEach(o => map.set(o.id, o));
    const localFiltered = allStoreOrders.filter(o => {
      const oPhone = (o.customerPhone || '').replace(/\D/g, '').slice(-10);
      return phoneToUse && oPhone === phoneToUse;
    });
    localFiltered.forEach(o => {
      if (!map.has(o.id)) map.set(o.id, o);
    });
    return Array.from(map.values()).sort((a, b) => (b.orderDate || '').localeCompare(a.orderDate || ''));
  }, [customerDbOrders, allStoreOrders, cleanPhone, customerPhone]);

  const upcomingOrders = useMemo(
    () => customerOrders.filter(order => !['completed', 'cancelled'].includes(String(order.orderStatus).toLowerCase())),
    [customerOrders],
  );
  const completedOrders = useMemo(
    () => customerOrders.filter(order => String(order.orderStatus).toLowerCase() === 'completed'),
    [customerOrders],
  );
  const cancelledOrders = useMemo(
    () => customerOrders.filter(order => String(order.orderStatus).toLowerCase() === 'cancelled'),
    [customerOrders],
  );
  const filteredOrders = orderFilter === 'all'
    ? customerOrders
    : orderFilter === 'upcoming'
      ? upcomingOrders
      : orderFilter === 'completed'
        ? completedOrders
        : cancelledOrders;

  // Appointment cancellation dialog state
  const [aptToCancel, setAptToCancel] = useState<Appointment | null>(null);
  const [isCancellingApt, setIsCancellingApt] = useState(false);

  const queueConfirmedBookingCancellation = () => {
    if (!confirmedBooking) return;
    const bookedAppointment = dbAppointments.find(item => item.id === confirmedBooking.id);
    setAptToCancel(bookedAppointment || {
      id: confirmedBooking.id,
      customerId: customerAuth.profile?.id || '',
      customerName: customerAuth.profile?.name || confirmedBooking.name,
      phone: customerAuth.profile?.phone || confirmedBooking.phone,
      employeeId: confirmedBooking.staffId,
      employeeName: confirmedBooking.staffName,
      serviceIds: confirmedBooking.services.map(service => service.id),
      date: confirmedBooking.date,
      time: confirmedBooking.time,
      status: 'scheduled',
      total: confirmedBooking.total,
      notes: 'Public Booking',
      bookingMode: 'online',
    });
  };

  const handleConfirmCancelAppointment = async () => {
    if (!aptToCancel) return;
    if (!customerAuth.isCustomer || !customerAuth.profile) {
      toast.error('Sign in to cancel your appointment.');
      return;
    }

    setIsCancellingApt(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.rpc('cancel_current_customer_appointment', {
          p_appointment_id: aptToCancel.id,
        });
        if (error) throw error;
      }

      setDbAppointments(prev =>
        prev.map(a => (a.id === aptToCancel.id ? { ...a, status: 'cancelled' as const } : a))
      );
      setConfirmedBooking(current => current?.id === aptToCancel.id ? null : current);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('saloniq_appointment_cancelled', { detail: { appointmentId: aptToCancel.id } })
        );
      }

      toast.success('Appointment cancelled successfully.', {
        description: `Your appointment for ${aptToCancel.date} has been cancelled.`
      });
      setAptToCancel(null);
      void fetchCustomerAppointments();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to cancel this appointment.');
    } finally {
      setIsCancellingApt(false);
    }
  };

  // Order cancellation dialog state
  const [orderToCancel, setOrderToCancel] = useState<StoreOrder | null>(null);
  const [isCancellingOrder, setIsCancellingOrder] = useState(false);

  const handleConfirmCancelOrder = async () => {
    if (!orderToCancel) return;
    const phoneToUse = cleanPhone || (customerPhone ? customerPhone.replace(/\D/g, '').slice(-10) : '');
    if (!phoneToUse || phoneToUse.length < 10) {
      toast.error('A valid customer phone number is required to cancel an order.');
      return;
    }

    setIsCancellingOrder(true);
    try {
      const res = await cancelCustomerOrder(orderToCancel.id, phoneToUse);
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setOrderToCancel(null);
      await loadCustomerOrders();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to cancel this order.');
    } finally {
      setIsCancellingOrder(false);
    }
  };

  // Sync with searchParams
  useEffect(() => {
    const isBookingRequested = searchParams.get("booking") === "1";
    if (isBookingRequested || tabParam === "appointments" || tabParam === "bookings") {
      setActiveTab("appointments");
    } else if (tabParam === "orders") {
      setActiveTab("orders");
    } else if (tabParam === "favorites" || tabParam === "wishlist") {
      setActiveTab("favorites");
    } else if (tabParam === "saved" || tabParam === "bookmarks") {
      setActiveTab("saved");
    } else if (tabParam === "profile" || tabParam === "details") {
      setActiveTab("profile");
    } else {
      setActiveTab("appointments");
    }
  }, [tabParam, searchParams]);

  const handleTabChange = (tab: AccountTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const handleSignOut = async () => {
    setLikedProductIds([]);
    setDbAppointments([]);
    try {
      const key = getLikedProductStorageKey();
      localStorage.removeItem(key);
      localStorage.removeItem('enrich_customer_phone');
    } catch {
      // ignore
    }
    await customerAuth.signOut();
    toast.info("Signed out of your customer account.");
  };

  const handleRemoveSavedPost = async (styleId: string, styleTitle: string) => {
    await toggleSaveStyle(styleId, customerPhone);
    toast.info(`Removed "${styleTitle}" from saved posts`);
  };

  const savedPosts = styles.filter((s) => savedStyleIds.includes(s.id));

  const getAppointmentServiceNames = (serviceIds: string[]) => {
    if (!serviceIds || serviceIds.length === 0) return 'Salon Service';
    const names = serviceIds
      .map(id => services.find(s => s.id === id || String(s.id) === String(id))?.name)
      .filter(Boolean);
    return names.length > 0 ? names.join(' & ') : 'Salon Service';
  };

  const getStylistName = (employeeId?: string) => {
    if (!employeeId) return null;
    const emp = employees.find(e => e.id === employeeId || String(e.id) === String(employeeId));
    return emp ? emp.name : null;
  };

  const formatAppointmentDate = (dateStr: string, timeStr?: string) => {
    try {
      const d = new Date(dateStr);
      const formatted = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      return timeStr ? `${formatted} · ${timeStr}` : formatted;
    } catch {
      return dateStr;
    }
  };

  // Change Password state for Details tab
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [isSendingResetEmail, setIsSendingResetEmail] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentPassword) {
      toast.error("Please enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }

    const userEmail = customerAuth.user?.email || customerAuth.profile?.email;
    if (!userEmail) {
      toast.error("No verified email associated with this session.");
      return;
    }

    setIsChangingPassword(true);
    try {
      // Re-authenticate with current password to verify identity
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: userEmail,
        password: currentPassword,
      });

      if (signInError) {
        toast.error("Incorrect current password. Please try again.");
        return;
      }

      // Update to new password via Supabase Auth
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        toast.error(updateError.message || "Failed to update password.");
        return;
      }

      toast.success("Password changed successfully!");
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to change password.");
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleSendResetEmail = async () => {
    const userEmail = customerAuth.user?.email || customerAuth.profile?.email;
    if (!userEmail) {
      toast.error("No verified email found to send reset instructions.");
      return;
    }

    setIsSendingResetEmail(true);
    try {
      const result = await customerAuth.requestPasswordReset(userEmail);
      if (result.success) {
        toast.success(result.message || "Password recovery email sent. Please check your inbox.");
      } else {
        toast.error(result.message || "Failed to send recovery email.");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to send password reset email.");
    } finally {
      setIsSendingResetEmail(false);
    }
  };

  if (isLoggedIn) {
    return (
      <main className="container-x max-w-2xl py-6 md:py-10 pb-24 md:pb-10">
        {/* Customer Header Banner */}
        <div className="rounded-3xl border border-border bg-card p-5 sm:p-7 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3.5">
              <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl bg-gradient-to-tr from-amber-500 via-amber-400 to-yellow-300 p-0.5 shadow-md flex items-center justify-center font-black text-slate-950 text-lg sm:text-xl">
                {customerInitial}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    {customerTier}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold px-2 py-0.5 rounded-full border border-emerald-500/20">
                    <ShieldCheck className="h-3 w-3" /> Verified
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground mt-0.5">
                  {customerName}
                </h1>
                <p className="text-[11px] sm:text-xs text-muted-foreground">
                  {customerPhone ? `+91 ${customerPhone}` : (customerAuth.profile?.email || customerAuth.user?.email || "")}
                  {customerVisitCount > 0 && ` · ${customerVisitCount} Salon ${customerVisitCount === 1 ? 'Visit' : 'Visits'}`}
                </p>
              </div>
            </div>

            <button
              onClick={handleSignOut}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-muted/80 hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-bold transition-all active:scale-95 border border-border/50"
              title="Sign Out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>

          {/* Navigation Tab Pills (5 Tabs) */}
          <div className="mt-6 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 px-1 sm:grid sm:grid-cols-5 sm:gap-2 rounded-2xl bg-muted/70 border border-border/60">
            <button
              onClick={() => handleTabChange("appointments")}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 sm:shrink ${
                activeTab === "appointments"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Calendar className="h-4 w-4 text-amber-500" />
              <span>Appointments</span>
              {upcomingAppointments.length > 0 && (
                <span className="hidden sm:inline-block text-[10px] bg-amber-500/15 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 rounded-full font-bold">
                  {upcomingAppointments.length}
                </span>
              )}
            </button>

            <button
              onClick={() => handleTabChange("orders")}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 sm:shrink ${
                activeTab === "orders"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <ShoppingBag className="h-4 w-4 text-brand" />
              <span>Orders</span>
              {customerOrders.length > 0 && (
                <span className="hidden sm:inline-block text-[10px] bg-brand/15 text-brand px-1.5 py-0.5 rounded-full font-bold">
                  {customerOrders.length}
                </span>
              )}
            </button>

            <button
              onClick={() => handleTabChange("favorites")}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 sm:shrink ${
                activeTab === "favorites"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Heart className="h-4 w-4 text-rose-500 fill-rose-500/20" />
              <span>Favorites</span>
              {favoriteProducts.length > 0 && (
                <span className="text-[10px] bg-rose-500/20 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 rounded-full font-bold">
                  {favoriteProducts.length}
                </span>
              )}
            </button>

            <button
              onClick={() => handleTabChange("saved")}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 sm:shrink ${
                activeTab === "saved"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Bookmark className="h-4 w-4 text-amber-500" />
              <span>Saved Posts</span>
              {savedStyleIds.length > 0 && (
                <span className="text-[10px] bg-amber-500/20 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 rounded-full font-bold">
                  {savedStyleIds.length}
                </span>
              )}
            </button>

            <button
              onClick={() => handleTabChange("profile")}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 sm:shrink ${
                activeTab === "profile"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <User className="h-4 w-4 text-emerald-500" />
              <span>Details</span>
            </button>
          </div>
        </div>

        {/* ============================================================== */}
        {/* TAB 1: MY APPOINTMENTS                                         */}
        {/* ============================================================== */}
        {activeTab === "appointments" && (
          <div className="mt-6 space-y-5 animate-in fade-in duration-200">
            {confirmedBooking && (
              <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/20 p-5 space-y-3 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                      <Check className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-base text-foreground">Appointment Confirmed!</h3>
                      <p className="text-xs text-muted-foreground">Reference: {confirmedBooking.id.slice(0, 8)}</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    Scheduled
                  </span>
                </div>
                <div className="text-xs space-y-1.5 p-3 rounded-xl bg-background/80 border border-border/50">
                  <div className="flex justify-between"><span className="text-muted-foreground">Customer:</span><span className="font-bold text-foreground">{confirmedBooking.name} ({confirmedBooking.phone})</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Date & Time:</span><span className="font-bold text-foreground">{formatAppointmentDate(confirmedBooking.date)} · {confirmedBooking.time}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Salon professional:</span><span className="font-bold text-foreground">{confirmedBooking.staffName}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Services:</span><span className="font-bold text-foreground text-right">{confirmedBooking.services.map(s => s.name).join(', ')}</span></div>
                  <div className="flex justify-between border-t border-border/50 pt-1.5"><span className="font-bold text-foreground">Total:</span><span className="font-black text-amber-600 dark:text-amber-400">₹{confirmedBooking.total.toLocaleString('en-IN')}</span></div>
                </div>
                <div className="pt-1 flex gap-2">
                  <Link to="/services" className="px-4 py-1.5 rounded-full bg-primary text-primary-foreground text-xs font-bold shadow-xs">
                    Book Another Service
                  </Link>
                  <button type="button" onClick={queueConfirmedBookingCancellation} className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/60 text-xs font-bold">
                    <X className="h-3.5 w-3.5" /> Cancel Appointment
                  </button>
                </div>
              </div>
            )}
            {selectedBookingIds.length > 0 && (
              <PublicAppointmentBookingForm
                selectedServices={selectedBookingServices}
                catalogError={catalogError}
                defaultName={customerAuth.profile?.name || ''}
                defaultPhone={customerPhone}
                onBooked={handlePublicBookingConfirmed}
              />
            )}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-foreground">
                  My Salon Appointments
                </h2>
                <p className="text-xs text-muted-foreground">
                  View and manage your upcoming treatments and visit history
                </p>
              </div>
              <Link
                to="/services"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-maroon text-maroon-foreground text-xs font-bold hover:bg-maroon/90 transition-colors shadow-xs"
              >
                <Scissors className="h-3.5 w-3.5" /> Book Service
              </Link>
            </div>

            <div
              className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-muted/60 p-1"
              role="tablist"
              aria-label="Filter salon appointments"
            >
              {([
                ['all', 'All', allCustomerAppointments.length],
                ['upcoming', 'Upcoming', upcomingAppointments.length],
                ['completed', 'Completed', completedAppointments.length],
                ['cancelled', 'Cancelled', cancelledAppointments.length],
              ] as const).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={appointmentFilter === value}
                  onClick={() => setAppointmentFilter(value)}
                  className={`min-w-0 rounded-lg px-1.5 py-2 text-[10px] font-extrabold transition-colors sm:px-3 sm:text-xs ${
                    appointmentFilter === value
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:bg-background/60 hover:text-foreground'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  <span className="ms-1 text-[9px] font-bold text-muted-foreground sm:text-[10px]">{count}</span>
                </button>
              ))}
            </div>

            {/* Real Appointments or Empty State */}
            {loadingAppointments ? (
              <div role="status" className="rounded-3xl border border-border bg-card p-10 text-center">
                <Loader2 className="mx-auto h-7 w-7 animate-spin text-amber-500" />
                <p className="mt-3 text-xs font-semibold text-muted-foreground">Loading your appointments…</p>
              </div>
            ) : allCustomerAppointments.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center space-y-3">
                <div className="h-14 w-14 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 grid place-items-center mx-auto">
                  <Calendar className="h-7 w-7 text-amber-500" />
                </div>
                <h3 className="font-bold text-base text-foreground">
                  No Appointments Booked Yet
                </h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  You haven't booked any salon appointments yet. Explore our bespoke haircare and grooming services to schedule your next visit.
                </p>
                <div className="pt-2">
                  <Link
                    to="/services"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-maroon text-maroon-foreground font-bold text-xs shadow-sm hover:bg-maroon/90 active:scale-95 transition-all"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                    <span>Book a Service</span>
                  </Link>
                </div>
              </div>
            ) : filteredAppointmentCount === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/60 p-8 text-center">
                <Calendar className="mx-auto h-6 w-6 text-amber-500" />
                <h3 className="mt-3 text-sm font-bold text-foreground">No {appointmentFilter} appointments</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choose another filter to view the rest of your appointment history.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Upcoming Appointments Section */}
                {(appointmentFilter === 'all' || appointmentFilter === 'upcoming') && upcomingAppointments.length > 0 && (
                  <div className="space-y-4">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                      Upcoming ({upcomingAppointments.length})
                    </h3>
                    {upcomingAppointments.map((apt) => {
                      const serviceNames = getAppointmentServiceNames(apt.serviceIds);
                      const stylist = getStylistName(apt.employeeId);
                      return (
                        <div
                          key={apt.id}
                          className="rounded-2xl border-2 border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-transparent p-5 shadow-xs"
                        >
                          <div className="flex items-center justify-between mb-3 pb-3 border-b border-amber-500/20">
                            <div className="flex items-center gap-2">
                              <span className="relative flex h-2.5 w-2.5">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                              </span>
                              <span className="text-xs font-extrabold text-foreground tracking-wide uppercase">
                                Upcoming Appointment
                              </span>
                            </div>
                            <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                              #GS-APT-{apt.id.slice(-4).toUpperCase()}
                            </span>
                          </div>

                          <div className="space-y-2">
                            <div className="text-base sm:text-lg font-black text-foreground">
                              {serviceNames}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground">
                              <div className="flex items-center gap-2 font-medium">
                                <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                                <span className="text-foreground font-semibold">
                                  {formatAppointmentDate(apt.date, apt.time)}
                                </span>
                              </div>
                              {stylist && (
                                <div className="flex items-center gap-2 font-medium">
                                  <User className="h-4 w-4 text-amber-500 shrink-0" />
                                  <span>Stylist: <strong className="text-foreground">{stylist}</strong></span>
                                </div>
                              )}
                              <div className="flex items-center gap-2 font-medium sm:col-span-2">
                                <MapPin className="h-4 w-4 text-amber-500 shrink-0" />
                                <span>ApplePai Flagship Salon</span>
                              </div>
                            </div>

                            <div className="mt-4 pt-3 border-t border-amber-500/20 flex flex-wrap items-center justify-between gap-3">
                              <div className="text-xs">
                                <span className="text-muted-foreground">Total Payable:</span>{" "}
                                <span className="text-base font-black text-foreground">₹{apt.total.toLocaleString('en-IN')}</span>
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setAptToCancel(apt)}
                                  className="px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 dark:text-rose-300 text-xs font-bold border border-rose-200 dark:border-rose-800 shadow-xs transition-colors flex items-center gap-1"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  <span>Cancel</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    toast.success("Reschedule request initiated", {
                                      description: "Our salon concierge will contact you to select a new time slot."
                                    })
                                  }
                                  className="px-3 py-1.5 rounded-full bg-background hover:bg-muted text-foreground text-xs font-bold border border-border shadow-xs transition-colors"
                                >
                                  Reschedule
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Past Appointments Section */}
                {appointmentFilter !== 'upcoming' && historicalAppointments.length > 0 && (
                  <div className="pt-2">
                    <h3 className="text-sm font-bold text-foreground mb-3">
                      {appointmentFilter === 'all'
                        ? 'Appointment History'
                        : appointmentFilter === 'completed'
                          ? 'Completed Appointments'
                          : 'Cancelled Appointments'}
                    </h3>
                    <div className="space-y-3">
                      {historicalAppointments.map((apt) => {
                        const serviceNames = getAppointmentServiceNames(apt.serviceIds);
                        const stylist = getStylistName(apt.employeeId);
                        return (
                          <div
                            key={apt.id}
                            className="rounded-2xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                          >
                            <div>
                              <div className="flex items-center gap-2 text-xs">
                                <span className="text-muted-foreground font-semibold">
                                  {formatAppointmentDate(apt.date)}
                                </span>
                                <span className="inline-block h-1 w-1 rounded-full bg-muted-foreground/60" />
                                <span className={`font-bold flex items-center gap-1 ${
                                  apt.status === 'cancelled' ? 'text-destructive' : 'text-success'
                                }`}>
                                  {apt.status === 'cancelled' ? (
                                    'Cancelled'
                                  ) : (
                                    <>
                                      <CheckCircle2 className="h-3 w-3" /> Completed
                                    </>
                                  )}
                                </span>
                              </div>
                              <div className="font-bold text-foreground text-sm mt-1">
                                {serviceNames}
                              </div>
                              <div className="text-xs text-muted-foreground mt-0.5">
                                ApplePai Salon {stylist ? `· Stylist: ${stylist}` : ''} · ₹{apt.total.toLocaleString('en-IN')}
                              </div>
                            </div>

                            <Link
                              to="/services"
                              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-full bg-muted hover:bg-muted/80 text-foreground text-xs font-bold transition-colors"
                            >
                              <RefreshCw className="h-3 w-3 text-amber-500" /> Re-book Service
                            </Link>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: MY ORDERS                                               */}
        {/* ============================================================== */}
        {activeTab === "orders" && (
          <div className="mt-6 space-y-5 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-foreground">
                  My Retail Orders
                </h2>
                <p className="text-xs text-muted-foreground">
                  Track deliveries and view invoices for haircare & skincare products
                </p>
              </div>
              <Link
                to="/products"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-maroon text-maroon-foreground text-xs font-bold hover:bg-maroon/90 transition-colors shadow-xs"
              >
                <ShoppingBag className="h-3.5 w-3.5" /> Visit Store
              </Link>
            </div>

            <div
              className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-muted/60 p-1"
              role="tablist"
              aria-label="Filter retail orders"
            >
              {([
                ['all', 'All', customerOrders.length],
                ['upcoming', 'Upcoming', upcomingOrders.length],
                ['completed', 'Completed', completedOrders.length],
                ['cancelled', 'Cancelled', cancelledOrders.length],
              ] as const).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={orderFilter === value}
                  onClick={() => setOrderFilter(value)}
                  className={`min-w-0 rounded-lg px-1.5 py-2 text-[10px] font-extrabold transition-colors sm:px-3 sm:text-xs ${
                    orderFilter === value
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:bg-background/60 hover:text-foreground'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  <span className="ms-1 text-[9px] font-bold text-muted-foreground sm:text-[10px]">{count}</span>
                </button>
              ))}
            </div>

            {/* Real Orders or Empty State */}
            {loadingOrders ? (
              <div role="status" className="rounded-3xl border border-border bg-card p-10 text-center">
                <Loader2 className="mx-auto h-7 w-7 animate-spin text-brand" />
                <p className="mt-3 text-xs font-semibold text-muted-foreground">Loading your orders…</p>
              </div>
            ) : customerOrders.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center space-y-3">
                <div className="h-14 w-14 rounded-2xl bg-brand/10 text-brand grid place-items-center mx-auto">
                  <ShoppingBag className="h-7 w-7 text-brand" />
                </div>
                <h3 className="font-bold text-base text-foreground">
                  No Retail Orders Yet
                </h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  You haven't placed any retail product orders yet. Explore our professional haircare, styling, and skincare treatments.
                </p>
                <div className="pt-2">
                  <Link
                    to="/products"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-stone-900 text-white dark:bg-white dark:text-stone-950 font-bold text-xs shadow-sm hover:opacity-90 active:scale-95 transition-all"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>Browse Salon Store</span>
                  </Link>
                </div>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/60 p-8 text-center">
                <ShoppingBag className="mx-auto h-6 w-6 text-brand" />
                <h3 className="mt-3 text-sm font-bold text-foreground">No {orderFilter} orders</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choose another filter to view the rest of your retail order history.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredOrders.map((order) => (
                  <div key={order.id} className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-border">
                      <div>
                        <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                          Order #{order.orderNumber || order.id.slice(-8).toUpperCase()}
                        </span>
                        <div className="text-[11px] text-muted-foreground">
                          Placed on {order.orderDate}
                        </div>
                      </div>
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-bold ${
                        order.orderStatus === 'completed'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          : order.orderStatus === 'ready_for_pickup'
                          ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30'
                          : order.orderStatus === 'accepted'
                          ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
                          : order.orderStatus === 'cancelled'
                          ? 'bg-destructive/10 text-destructive border-destructive/30'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                      }`}>
                        {order.orderStatus === 'completed' ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Completed
                          </>
                        ) : order.orderStatus === 'ready_for_pickup' ? (
                          <>
                            <Package className="h-3.5 w-3.5" /> {order.deliveryType === 'delivery' ? 'Out for Delivery' : 'Ready for Pickup'}
                          </>
                        ) : order.orderStatus === 'accepted' ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Order Accepted
                          </>
                        ) : order.orderStatus === 'cancelled' ? (
                          <>
                            <X className="h-3.5 w-3.5" /> Order Cancelled
                          </>
                        ) : (
                          <>
                            <Clock className="h-3.5 w-3.5" /> Order Pending
                          </>
                        )}
                      </span>
                    </div>

                    {/* Delivery & Address */}
                    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground bg-muted/20 p-2.5 rounded-xl border border-border/40">
                      <div className="flex items-center gap-1.5 font-medium">
                        {order.deliveryType === 'delivery' ? <Truck className="h-3.5 w-3.5 text-amber-500" /> : <MapPin className="h-3.5 w-3.5 text-blue-500" />}
                        <span className="text-foreground font-semibold">
                          {order.deliveryType === 'delivery' ? 'Home Delivery' : 'Salon Counter Pickup'}
                        </span>
                      </div>
                      {order.address && (
                        <div className="text-[11px] truncate flex-1 min-w-[200px]">
                          Address: <span className="text-foreground">{order.address}</span>
                        </div>
                      )}
                    </div>

                    {/* Items */}
                    <div className="space-y-3">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2.5">
                            <div className="h-10 w-10 rounded-xl bg-muted grid place-items-center shrink-0 overflow-hidden">
                              {item.productImage ? (
                                <img src={item.productImage} alt={item.productName} className="h-full w-full object-cover" />
                              ) : (
                                <Package className="h-5 w-5 text-muted-foreground" />
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-foreground">{item.productName}</div>
                              <div className="text-[11px] text-muted-foreground">Qty: {item.quantity} × ₹{item.price.toLocaleString('en-IN')}</div>
                            </div>
                          </div>
                          <span className="font-bold text-foreground">₹{(item.price * item.quantity).toLocaleString('en-IN')}</span>
                        </div>
                      ))}
                    </div>

                    {/* Transparent Financial Price Breakdown */}
                    <div className="bg-muted/30 p-3 rounded-xl border border-border/40 space-y-1 text-xs">
                      <div className="flex justify-between text-muted-foreground">
                        <span>Items Subtotal:</span>
                        <span className="font-medium text-foreground">₹{(order.subtotalAmount || order.totalAmount).toLocaleString('en-IN')}</span>
                      </div>
                      {order.taxAmount !== undefined && order.taxAmount > 0 && (
                        <div className="flex justify-between text-muted-foreground text-[11px]">
                          <span>
                            {order.taxDetails && order.taxDetails.length > 0
                              ? order.taxDetails.map(t => `${t.name} (${t.rate || 18}%)`).join(', ')
                              : 'Applicable Taxes (GST)'}
                          </span>
                          <span className="font-medium text-foreground">+₹{order.taxAmount.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                      {order.feeAmount !== undefined && order.feeAmount > 0 && (
                        <div className="flex justify-between text-muted-foreground text-[11px]">
                          <span>
                            {order.feeDetails && order.feeDetails.length > 0
                              ? order.feeDetails.map(f => f.name).join(', ')
                              : 'Delivery & Handling Fees'}
                          </span>
                          <span className="font-medium text-foreground">+₹{order.feeAmount.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-border/40">
                        <span className="text-foreground">Total Paid:</span>
                        <span className="font-black text-amber-600 dark:text-amber-400">₹{order.totalAmount.toLocaleString('en-IN')}</span>
                      </div>
                    </div>

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border">
                      <div>
                        {order.orderStatus === 'pending' ? (
                          <button
                            type="button"
                            onClick={() => setOrderToCancel(order)}
                            className="px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 dark:text-rose-300 text-xs font-bold border border-rose-200 dark:border-rose-800 shadow-2xs transition-colors flex items-center gap-1.5"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Cancel Order</span>
                          </button>
                        ) : order.orderStatus !== 'cancelled' ? (
                          <span className="text-[11px] text-muted-foreground italic font-medium">
                            Order accepted by salon. Cannot be cancelled online.
                          </span>
                        ) : (
                          <span className="text-[11px] text-rose-600 font-semibold">
                            Order has been cancelled.
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            toast.info("Shipment Tracking", {
                              description: `Order #${order.orderNumber || order.id.slice(-8).toUpperCase()} status: ${order.orderStatus}.`
                            })
                          }
                          className="px-3 py-1.5 rounded-full bg-foreground text-background text-xs font-bold shadow-xs hover:bg-foreground/90 transition-colors"
                        >
                          Track Delivery
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            toast.success("Invoice Ready", {
                              description: `Invoice for order #${order.orderNumber || order.id.slice(-8).toUpperCase()} is ready.`
                            })
                          }
                          className="px-3 py-1.5 rounded-full bg-muted hover:bg-muted/80 text-foreground text-xs font-bold border border-border transition-colors flex items-center gap-1"
                        >
                          <FileText className="h-3.5 w-3.5" /> Invoice
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB: FAVORITES (LIKED MATERIALS & PRODUCTS)                    */}
        {/* ============================================================== */}
        {activeTab === "favorites" && (
          <div className="mt-6 space-y-5 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-foreground flex items-center gap-2">
                  <span>My Favorite Materials & Products</span>
                  {favoriteProducts.length > 0 && (
                    <span className="text-xs bg-rose-500/15 text-rose-700 dark:text-rose-300 px-2.5 py-0.5 rounded-full font-bold">
                      {favoriteProducts.length} {favoriteProducts.length === 1 ? 'item' : 'items'}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Your saved salon haircare, skincare, and beauty materials
                </p>
              </div>
              <Link
                to="/products"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-[#F0C968] via-[#E2B755] to-[#D4A33B] text-stone-950 text-xs font-bold shadow-xs hover:brightness-105 transition-all"
              >
                <ShoppingBag className="h-3.5 w-3.5" /> Explore Store
              </Link>
            </div>

            {favoriteProducts.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 items-stretch">
                {favoriteProducts.map((p) => (
                  <ProductCard key={p.id} p={p} variant="store" />
                ))}
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center space-y-3">
                <div className="h-14 w-14 rounded-2xl bg-rose-500/10 text-rose-600 grid place-items-center mx-auto">
                  <Heart className="h-7 w-7 text-rose-500" />
                </div>
                <h3 className="font-bold text-base text-foreground">
                  No Liked Materials Yet
                </h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Browse our professional salon products and tap the heart icon on any product to save it here for quick access.
                </p>
                <div className="pt-2">
                  <Link
                    to="/products"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-stone-900 text-white dark:bg-white dark:text-stone-950 font-bold text-xs shadow-sm hover:opacity-90 active:scale-95 transition-all"
                  >
                    <span>Browse Salon Store</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 3: SAVED POSTS (STYLES SHOWCASE BOOKMARKS)                */}
        {/* ============================================================== */}
        {activeTab === "saved" && (
          <div className="mt-6 space-y-5 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-foreground">
                  Saved Styles & Looks
                </h2>
                <p className="text-xs text-muted-foreground">
                  Hairstyle and grooming inspiration saved to show your stylist
                </p>
              </div>
              <Link
                to="/styles"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-maroon text-maroon-foreground text-xs font-bold hover:bg-maroon/90 transition-colors shadow-xs"
              >
                <Sparkles className="h-3.5 w-3.5" /> Explore Showcase
              </Link>
            </div>

            {savedPosts.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {savedPosts.map((post) => {
                  const isSingle = post.imageMode === "single" || !post.beforeImage;
                  const displayImg = post.afterImage || post.beforeImage;

                  return (
                    <div 
                      key={post.id} 
                      className="group rounded-3xl border border-border bg-card overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                    >
                      {/* Image Thumbnail */}
                      <div className="relative aspect-[16/10] overflow-hidden bg-black/5">
                        <img 
                          src={displayImg} 
                          alt={post.title} 
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute top-2.5 left-2.5">
                          <span className="px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white text-[10px] font-bold tracking-wide">
                            {post.category}
                          </span>
                        </div>
                        {!isSingle && (
                          <div className="absolute top-2.5 right-2.5">
                            <span className="px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 text-[10px] font-black uppercase shadow-xs">
                              Before & After
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Content */}
                      <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-black text-base text-foreground leading-snug line-clamp-1">
                              {post.title}
                            </h3>
                            <span className="text-xs font-black text-primary shrink-0">
                              ₹{post.price}
                            </span>
                          </div>
                          {post.description && (
                            <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">
                              {post.description}
                            </p>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="pt-3 border-t border-border flex items-center justify-between gap-2 mt-auto">
                          <Link
                            to={`/styles?styleId=${post.id}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold transition-colors"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>View in Showcase</span>
                          </Link>

                          <button
                            type="button"
                            onClick={() => handleRemoveSavedPost(post.id, post.title)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            title="Remove from saved"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Remove</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed border-border bg-card/50 p-8 sm:p-10 text-center space-y-3">
                <div className="h-12 w-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
                  <Bookmark className="h-6 w-6" />
                </div>
                <h3 className="text-base font-bold text-foreground">No saved styles yet</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                  Browse our transformation showcase and bookmark looks you love to show your stylist during your visit.
                </p>
                <div className="pt-2">
                  <Link
                    to="/styles"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary text-primary-foreground text-xs font-bold shadow-xs hover:opacity-95"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Browse Styles Showcase
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 5: DETAILS & SECURITY                                      */}
        {/* ============================================================== */}
        {activeTab === "profile" && (
          <div className="mt-6 space-y-6 animate-in fade-in duration-200">
            {/* Personal Profile Details Card */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-border/60">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                    <User className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-foreground">
                      Personal Details
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Your verified account and membership information
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  Verified Member
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div className="p-3 rounded-xl bg-muted/40 border border-border/50">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block mb-1">
                    Full Name
                  </span>
                  <span className="font-bold text-foreground text-sm">
                    {customerAuth.profile?.name || customerName}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-muted/40 border border-border/50">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block mb-1">
                    Indian Mobile Number
                  </span>
                  <span className="font-bold text-foreground text-sm">
                    {customerAuth.profile?.phone || (customerPhone ? `+91 ${customerPhone}` : "Not provided")}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-muted/40 border border-border/50">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block mb-1">
                    Email Address
                  </span>
                  <span className="font-bold text-foreground text-sm truncate block">
                    {customerAuth.profile?.email || customerAuth.user?.email || "Not provided"}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-muted/40 border border-border/50">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block mb-1">
                    Gender
                  </span>
                  <span className="font-bold text-foreground text-sm capitalize">
                    {customerAuth.profile?.gender || "Not specified"}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-muted/40 border border-border/50 sm:col-span-2">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block mb-1">
                      Date of Birth
                    </span>
                    <span className="font-bold text-foreground text-sm flex items-center gap-1.5">
                      <Cake className="h-4 w-4 text-amber-500 shrink-0" />
                      {customerAuth.profile?.dob
                        ? formatDateOfBirth(customerAuth.profile.dob)
                        : "Not provided (Special birthday rewards unlock once added)"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Security & Password Card */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-border/60">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-full bg-stone-500/10 text-stone-700 dark:text-stone-300 flex items-center justify-center font-bold">
                    <KeyRound className="h-4 w-4 text-amber-500" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-foreground">
                      Security & Password
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Change your password to keep your salon account secure
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/50 flex items-center gap-1">
                  <Lock className="h-3 w-3" /> Protected
                </span>
              </div>

              <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">Current Password</label>
                  <div className="relative">
                    <input
                      type={showCurrentPassword ? "text" : "password"}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter your current password"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                    >
                      {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-foreground">New Password</label>
                    <div className="relative">
                      <input
                        type={showNewPassword ? "text" : "password"}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        required
                        minLength={8}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                      >
                        {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-foreground">Confirm New Password</label>
                    <input
                      type={showNewPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                      required
                      minLength={8}
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleSendResetEmail}
                    disabled={isSendingResetEmail}
                    className="text-xs text-amber-600 hover:text-amber-700 font-bold hover:underline transition-colors text-left"
                  >
                    {isSendingResetEmail ? "Sending recovery email..." : "Forgot current password? Send recovery link"}
                  </button>

                  <button
                    type="submit"
                    disabled={isChangingPassword}
                    className="py-2.5 px-5 rounded-full bg-black text-white text-xs font-bold hover:bg-stone-800 transition-all shadow-xs active:scale-95 disabled:opacity-50"
                  >
                    {isChangingPassword ? "Updating Password..." : "Update Password"}
                  </button>
                </div>
              </form>
            </div>

            <div className="pt-2 flex flex-col gap-2.5">
              <Link
                to="/services"
                className="w-full text-center py-2.5 rounded-full bg-maroon text-maroon-foreground text-sm font-bold hover:bg-maroon/90 transition-colors shadow-xs"
              >
                Book Another Service
              </Link>
              <Link
                to="/products"
                className="w-full text-center py-2.5 rounded-full border border-border text-sm font-bold hover:bg-muted transition-colors"
              >
                Browse Retail Products
              </Link>
            </div>
          </div>
        )}

        {aptToCancel && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-appointment-title"
          >
            <div className="w-full max-w-md space-y-4 rounded-2xl border-2 border-border bg-card p-5 shadow-2xl animate-in zoom-in-95">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-500/15 text-rose-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="cancel-appointment-title" className="text-base font-bold text-foreground">Cancel Appointment</h3>
                  <p className="text-xs text-muted-foreground">This will release the selected staff time for another customer.</p>
                </div>
              </div>

              <div className="space-y-1.5 rounded-xl border border-border/50 bg-muted/40 p-3.5 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Date & Time:</span>
                  <span className="text-right font-bold text-foreground">{aptToCancel.date} · {aptToCancel.time}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Services:</span>
                  <span className="text-right font-bold text-foreground">{getAppointmentServiceNames(aptToCancel.serviceIds)}</span>
                </div>
                <div className="flex justify-between gap-4 border-t border-border/40 pt-1.5">
                  <span className="text-muted-foreground">Total:</span>
                  <span className="font-black text-amber-600 dark:text-amber-400">₹{aptToCancel.total.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isCancellingApt}
                  onClick={() => setAptToCancel(null)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                >
                  Keep Appointment
                </button>
                <button
                  type="button"
                  disabled={isCancellingApt}
                  onClick={handleConfirmCancelAppointment}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-rose-700 disabled:opacity-50"
                >
                  {isCancellingApt ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Cancelling…</> : 'Yes, Cancel Appointment'}
                </button>
              </div>
            </div>
          </div>
        )}

      </main>
    );
  }

  // Not logged in: real Supabase customer authentication.
  return (
    <main className="container-x max-w-md py-12 pb-24 md:pb-12">
      <div className="rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
        <div className="text-center sm:text-left">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-amber-400 to-yellow-300 p-0.5 shadow-md flex items-center justify-center font-black text-slate-950 text-xl mx-auto sm:mx-0 mb-3">
            G
          </div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">
            {tabParam === "orders"
              ? "Track Your Orders"
              : tabParam === "saved"
              ? "View Saved Looks"
              : tabParam === "appointments" || tabParam === "bookings"
              ? "Salon Appointments"
              : "Your ApplePai Account"}
          </h1>
          <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
            {selectedBookingIds.length > 0
              ? `Sign in or register to complete your appointment booking (${selectedBookingIds.length} service${selectedBookingIds.length > 1 ? "s" : ""} selected).`
              : "Sign in securely or create a verified customer account."}
          </p>
        </div>

        <div className="mt-6">
          {confirmedBooking ? (
            <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/20 p-5 space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                  <Check className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-foreground">Appointment Confirmed!</h3>
                  <p className="text-xs text-muted-foreground">Reference: {confirmedBooking.id.slice(0, 8)}</p>
                </div>
              </div>
              <div className="text-xs space-y-1.5 p-3 rounded-xl bg-background/80 border border-border/50">
                <div className="flex justify-between"><span className="text-muted-foreground">Customer:</span><span className="font-bold text-foreground">{confirmedBooking.name} ({confirmedBooking.phone})</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Date & Time:</span><span className="font-bold text-foreground">{formatAppointmentDate(confirmedBooking.date)} · {confirmedBooking.time}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Salon professional:</span><span className="font-bold text-foreground">{confirmedBooking.staffName}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Services:</span><span className="font-bold text-foreground text-right">{confirmedBooking.services.map(s => s.name).join(', ')}</span></div>
                <div className="flex justify-between border-t border-border/50 pt-1.5"><span className="font-bold text-foreground">Total:</span><span className="font-black text-amber-600 dark:text-amber-400">₹{confirmedBooking.total.toLocaleString('en-IN')}</span></div>
              </div>
              <div className="pt-2 flex flex-col gap-2">
                <Link to="/services" className="w-full text-center py-2.5 rounded-full bg-primary text-primary-foreground text-xs font-bold shadow-xs">
                  Book Another Service
                </Link>
                <button type="button" onClick={queueConfirmedBookingCancellation} className="inline-flex w-full items-center justify-center gap-1 rounded-full border border-rose-200 bg-rose-50 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100">
                  <X className="h-3.5 w-3.5" /> Cancel Appointment
                </button>
              </div>
            </div>
          ) : selectedBookingIds.length > 0 ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-300/70 bg-amber-50/70 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-100">
                <p className="font-black">Sign in to book your selected services</p>
                <p className="mt-1 text-xs opacity-80">Appointments can only be created from a verified ApplePai customer account.</p>
              </div>
              <CustomerAuthPanel />
            </div>
          ) : (
            <CustomerAuthPanel />
          )}
        </div>
      </div>

      {/* Appointment Cancellation Confirmation Modal */}
      {aptToCancel && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-card w-full max-w-md rounded-2xl border-2 border-border shadow-2xl p-5 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-rose-500/15 text-rose-600 grid place-items-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-foreground">Cancel Appointment</h3>
                <p className="text-xs text-muted-foreground">Are you sure you want to cancel this appointment?</p>
              </div>
            </div>

            <div className="text-xs p-3.5 rounded-xl bg-muted/40 border border-border/50 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Date & Time:</span>
                <span className="font-bold text-foreground">{aptToCancel.date} · {aptToCancel.time}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Services:</span>
                <span className="font-bold text-foreground text-right">{getAppointmentServiceNames(aptToCancel.serviceIds)}</span>
              </div>
              <div className="flex justify-between border-t border-border/40 pt-1.5">
                <span className="text-muted-foreground">Total:</span>
                <span className="font-black text-amber-600 dark:text-amber-400">₹{aptToCancel.total.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground">
              Once cancelled, this time slot will be made available for other salon clients.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isCancellingApt}
                onClick={() => setAptToCancel(null)}
                className="px-4 py-2 rounded-xl border border-border text-xs font-bold text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                Keep Appointment
              </button>
              <button
                type="button"
                disabled={isCancellingApt}
                onClick={handleConfirmCancelAppointment}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                {isCancellingApt ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Cancelling…</span>
                  </>
                ) : (
                  <span>Yes, Cancel Appointment</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Cancellation Confirmation Modal */}
      {orderToCancel && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-card w-full max-w-md rounded-2xl border-2 border-border shadow-2xl p-5 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-rose-500/15 text-rose-600 grid place-items-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-foreground">Cancel Store Order</h3>
                <p className="text-xs text-muted-foreground">
                  Order #{orderToCancel.orderNumber || orderToCancel.id.slice(-8).toUpperCase()}
                </p>
              </div>
            </div>

            <div className="text-xs p-3.5 rounded-xl bg-muted/40 border border-border/50 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Items:</span>
                <span className="font-bold text-foreground">{orderToCancel.items.reduce((s, i) => s + i.quantity, 0)} units</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Fulfillment:</span>
                <span className="font-bold text-foreground uppercase">{orderToCancel.deliveryType}</span>
              </div>
              <div className="flex justify-between border-t border-border/40 pt-1.5">
                <span className="text-muted-foreground">Refund / Total:</span>
                <span className="font-black text-amber-600 dark:text-amber-400">₹{orderToCancel.totalAmount.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground">
              Are you sure you want to cancel this order? This action will replenish reserved product stock.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isCancellingOrder}
                onClick={() => setOrderToCancel(null)}
                className="px-4 py-2 rounded-xl border border-border text-xs font-bold text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={isCancellingOrder}
                onClick={handleConfirmCancelOrder}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                {isCancellingOrder ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Cancelling…</span>
                  </>
                ) : (
                  <span>Yes, Cancel Order</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default AccountPage;
