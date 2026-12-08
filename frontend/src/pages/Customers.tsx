import {normalizeIndianPhone,findMatchingCustomer} from '@/utils/customerMatching';
import { useState, useMemo, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext-Loginpage";
import { useActiveBranch } from '@/hooks/useActiveBranch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import ImageModal from "@/components/ImageModal";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  Search, 
  Phone, 
  Calendar, 
  Star, 
  ArrowRight, 
  Filter, 
  User, 
  Users, 
  User2, 
  List, 
  Grid,
  Store,
  UserCheck,
  RotateCcw,
  X,
  Mail,
  CreditCard,
  PackageCheck,
  PackageX
} from "lucide-react";
import { AddCustomerButton } from "@/components/AddCustomerButton";
import { CustomerProfileModal } from "@/components/CustomerProfileModal";
import { useCustomers } from "@/contexts/CustomersContext";
import type { Customer } from "@/contexts/CustomersContext";
import { format } from "date-fns";
import { useAppointments } from "@/contexts/AppointmentsContext";
import { useStaff } from "@/contexts/StaffContext";
import { useTally } from '@/contexts/TallyContext';
import { shopService } from "@/services/shopService";

// Define Transaction interface
interface Transaction {
  id: string;
  customerId: string;
  date: string;
  items: Array<{ id: string; name: string; price: number }>;
  total: number;
}

type GenderFilter = 'all' | 'male' | 'female';
type SortBy = 'name' | 'visits' | 'spent' | 'lastVisit';

interface ShopOption {
  id: string;
  name: string;
}

const DEFAULT_SHOPS: ShopOption[] = [];

interface ZoomedImage {
  src: string;
  alt: string;
}

function customerContactNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  const mobile = normalizeIndianPhone(phone);
  if (!mobile || !(
    digits === mobile || digits === `0${mobile}` ||
    digits === `91${mobile}` || digits === `091${mobile}`
  )) return null;
  return `91${mobile}`;
}

function WhatsAppIcon() {
  return <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
  </svg>;
}

function CustomerContactActions({ customer }: { customer: Customer }) {
  const number = customerContactNumber(customer.phone);
  if (!number) return null;
  return <div className="flex items-center gap-1.5" aria-label={`Contact ${customer.name}`}>
    <Button asChild variant="outline" size="sm" className="h-10 min-w-10 px-2.5 text-xs" title={`Call ${customer.name}`}>
      <a href={`tel:+${number}`} aria-label={`Call ${customer.name}`}><Phone className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Call</span></a>
    </Button>
    <Button asChild variant="outline" size="sm" className="h-10 min-w-10 px-2.5 text-xs text-emerald-700 dark:text-emerald-400" title={`WhatsApp ${customer.name}`}>
      <a href={`https://wa.me/${number}`} target="_blank" rel="noopener noreferrer" aria-label={`Open WhatsApp chat with ${customer.name}`}>
        <WhatsAppIcon /><span className="hidden sm:inline ml-1">WhatsApp</span>
      </a>
    </Button>
  </div>;
}

export default function Customers() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { customers } = useCustomers();
  const { setSelectedCustomerId, appointments } = useAppointments();
  const { employees } = useStaff();
  const { tallyItems } = useTally();

  const isStaff = user?.role === 'STAFF' || location.pathname.startsWith('/staff');
  const isManager = !isStaff && (user?.role === 'MANAGER' || location.pathname.startsWith('/manager'));
  const isAdmin = !isStaff && !isManager;
  const activeShopId = useActiveBranch();
  const managerShopId = String(user?.shopId || activeShopId);
  const selectedShop = isManager ? managerShopId : String(activeShopId);
  const routeFilters = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const showPendingOnly = routeFilters.get('payment') === 'pending';

  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("name");
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');
  const [selectedStaff, setSelectedStaff] = useState<string>("all");
  const [shops, setShops] = useState<ShopOption[]>(DEFAULT_SHOPS);
  const [zoomedImage, setZoomedImage] = useState<ZoomedImage | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  useEffect(() => {
    setSelectedStaff('all');
    setSelectedProfileCustomer(null);
    setIsProfileModalOpen(false);
  }, [selectedShop]);

  // Customer Profile Modal state
  const [selectedProfileCustomer, setSelectedProfileCustomer] = useState<Customer | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  // Load registered salons/shops dynamically
  useEffect(() => {
    let active = true;
    const fetchShops = async () => {
      try {
        const shopMap = await shopService.getAllShops();
        if (!active) return;
        const mapped = Object.entries(shopMap).map(([id, name]) => ({
          id: String(id),
          name: String(name),
        }));
        if (mapped.length > 0) {
          setShops(mapped);
        }
      } catch (error) {
        console.error('Failed to load shops for customer filter:', error);
      }
    };
    void fetchShops();
    return () => {
      active = false;
    };
  }, []);

  // Handle booking appointment for a customer
  const handleBookAppointment = (customerId: string) => {
    // Set the selected customer in the appointments context
    setSelectedCustomerId(customerId);
    // Navigate to the booking page
    navigate(isManager ? '/manager/booking' : isStaff ? '/staff/booking' : '/booking');
  };

  // Format phone number to Indian format
  const formatPhoneNumber = (phone: string) => {
    const cleaned = ('' + phone).replace(/\D/g, '');
    const match = cleaned.match(/^(\d{2})(\d{5})(\d{5})$/);
    if (match) {
      return `+${match[1]} ${match[2]} ${match[3]}`;
    }
    return phone;
  };

  const handleImageClick = (e: React.MouseEvent | React.TouchEvent, src: string, alt: string) => {
    e.stopPropagation();
    e.preventDefault();
    setZoomedImage({ src, alt });
  };

  // Helper to resolve associated shop name for a customer
  const getCustomerShopName = (custShopId?: string) => {
    const id = String(custShopId || '1');
    const found = shops.find(s => s.id === id);
    if (found) return found.name;
    return `Shop ${id}`;
  };

  // Reset all filters and search to default
  const handleResetFilters = () => {
    setSelectedStaff("all");
    setGenderFilter("all");
    setSearchTerm("");
    if (location.search) navigate(location.pathname, { replace: true });
  };

  // Check if a customer matches the active Shop and Staff filters
  const doesCustomerMatchShopAndStaff=(customer:Customer):boolean=>{
    if(!customer.shopId||String(customer.shopId)!==selectedShop)return false;
    if(selectedStaff==='all')return true;
    const staff=employees.find(e=>String(e.id)===String(selectedStaff));
    const phone=normalizeIndianPhone(customer.phone);
    return appointments.some(apt=>String(apt.shopId??apt.shop_id)===String(customer.shopId)&&String(apt.employeeId)===String(selectedStaff)&&findMatchingCustomer(apt,[customer],customer.shopId)?.id===customer.id)
      ||!!staff&&tallyItems.some(tx=>String(tx.shopId)===String(customer.shopId)&&tx.staffName===staff.name&&!!phone&&normalizeIndianPhone(tx.customerPhone)===phone);
  };

  const filteredCustomers = useMemo(() => {
    return customers
      .filter((customer: Customer) => {
        // Apply search filter
        const matchesSearch = 
          customer.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          customer.phone.includes(searchTerm) ||
          (customer.email && customer.email.toLowerCase().includes(searchTerm.toLowerCase()));
        
        // Apply gender filter
        const matchesGender = genderFilter === 'all' || customer.gender === genderFilter;

        // Apply shop and staff filter
        const matchesShopAndStaff = doesCustomerMatchShopAndStaff(customer);
        const matchesPayment = !showPendingOnly || Number(customer.pendingAmount || 0) > 0;
        
        return matchesSearch && matchesGender && matchesShopAndStaff && matchesPayment;
      })
      .sort((a: Customer, b: Customer) => {
        // Apply sorting based on sortBy state
        switch (sortBy) {
          case 'name':
            return a.name.localeCompare(b.name);
          case 'visits':
            return (b.visitCount || 0) - (a.visitCount || 0);
          case 'spent':
            return (b.totalSpent || 0) - (a.totalSpent || 0);
          case 'lastVisit':
            return new Date(b.lastVisit).getTime() - new Date(a.lastVisit).getTime();
          default:
            return 0;
        }
      });
  }, [customers, searchTerm, genderFilter, sortBy, selectedShop, selectedStaff, appointments, tallyItems, employees, showPendingOnly]);

  // Format price with Indian Rupee symbol
  const formatPrice = (price: number = 0) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(price);
  };

  // Format date to a readable format
  const formatDate = (dateString: string | Date) => {
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return 'N/A';
      return format(date, 'dd MMM yyyy');
    } catch (error) {
      console.error('Error formatting date:', error);
      return 'N/A';
    }
  };

  const getDaysSinceLastVisit = (lastVisit?: string) => {
    if (!lastVisit) return '—';
    const timestamp = new Date(lastVisit).getTime();
    if (!Number.isFinite(timestamp)) return '—';
    return Math.max(0, Math.floor((Date.now() - timestamp) / (1000 * 60 * 60 * 24)));
  };

  const getLoyaltyLevel = (visitCount: number = 0) => {
    if (visitCount >= 20) return { level: "VIP", color: "bg-gradient-primary" };
    if (visitCount >= 10) return { level: "Gold", color: "bg-yellow-500" };
    return { level: "Bronze", color: "bg-amber-600" };
  };

  const getRecentTransactions = (customerId: string): Transaction[] => {
    const customer = customers.find(item => item.id === customerId);
    if (!customer) return [];
    return tallyItems
      .filter(item => String(item.shopId) === selectedShop && (item.customerPhone === customer.phone || item.customerName?.toLowerCase() === customer.name.toLowerCase()))
      .map(item => ({
        id: item.id,
        customerId,
        date: item.date,
        items: item.services.map((service, index) => ({ id: `${item.id}-${index}`, name: service.name, price: service.price })),
        total: item.totalCost,
      }))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 2);
  };

  return (
    <div className="min-w-0 max-w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Customer Management</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Manage customer records, history, and preferences
          </p>
        </div>
        
        <div className="w-full sm:w-auto">
          <AddCustomerButton key={selectedShop} variant="salon" shopId={selectedShop} />
        </div>
      </div>

      {/* Filters Toolbar */}
      <Card className="bg-gradient-card border-2 border-slate-300 dark:border-slate-700 shadow-md">
        <CardContent className="p-3.5 sm:p-4">
          <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-[minmax(180px,1fr)_auto] xl:items-center">
            {/* Search */}
            <div className="relative w-full min-w-0">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Search customers..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-9 text-xs sm:text-sm bg-background w-full"
              />
            </div>
            
            {/* Dropdown Filters & Sort Options */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 min-w-0 xl:justify-end">
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 min-w-0">
                <div className="col-span-1 flex h-9 min-w-0 items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 text-xs font-semibold text-amber-700 dark:text-amber-300" title="Customers for the selected branch">
                  <Store className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{shops.find(s => s.id === selectedShop)?.name || `Branch #${selectedShop}`}</span>
                </div>

                {/* Filter B: Staff-Wise Dropdown */}
                <div className="col-span-1 sm:w-[135px]">
                  <Select 
                    value={selectedStaff}
                    onValueChange={setSelectedStaff}
                  >
                    <SelectTrigger className="h-9 text-xs font-semibold bg-background border-slate-300 dark:border-slate-700 w-full">
                      <div className="flex items-center gap-1.5 truncate">
                        <UserCheck className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                        <SelectValue placeholder="All Staff" />
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs font-bold">
                        <div className="flex items-center gap-2">
                          <Users className="h-3.5 w-3.5 text-purple-600" />
                          <span>All Staff</span>
                        </div>
                      </SelectItem>
                      {employees.filter(emp => String(emp.shopId) === selectedShop).map((emp) => (
                        <SelectItem key={emp.id} value={emp.id} className="text-xs">
                          <div className="flex items-center gap-2">
                            <User className="h-3.5 w-3.5 text-muted-foreground opacity-70" />
                            <span className="truncate">{emp.name}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Gender Filter */}
                <div className="col-span-1 sm:w-[90px]">
                  <Select 
                    value={genderFilter}
                    onValueChange={(value: GenderFilter) => setGenderFilter(value)}
                  >
                    <SelectTrigger className="h-9 text-xs font-semibold bg-background border-slate-300 dark:border-slate-700 w-full">
                      <SelectValue placeholder="Gender" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs">
                        <div className="flex items-center">
                          <Users className="h-3.5 w-3.5 mr-1.5" />
                          All
                        </div>
                      </SelectItem>
                      <SelectItem value="male" className="text-xs">
                        <div className="flex items-center">
                          <User className="h-3.5 w-3.5 mr-1.5" />
                          Gents
                        </div>
                      </SelectItem>
                      <SelectItem value="female" className="text-xs">
                        <div className="flex items-center">
                          <User2 className="h-3.5 w-3.5 mr-1.5" />
                          Ladies
                        </div>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Reset Button (shows when any filter or search is active) */}
                {(selectedStaff !== 'all' || genderFilter !== 'all' || searchTerm.trim() !== '' || showPendingOnly) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleResetFilters}
                    className="h-9 px-2.5 text-xs font-bold text-muted-foreground hover:text-foreground border-dashed border-slate-400 dark:border-slate-600 gap-1 cursor-pointer col-span-1 sm:w-auto"
                    title="Reset all filters to default"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-rose-500" />
                    <span>Reset</span>
                  </Button>
                )}
              </div>

              {/* Sorting Controls */}
              <div className="flex items-center gap-1 overflow-x-auto scrollbar-none pb-1 sm:pb-0 w-full sm:w-auto border-t sm:border-t-0 sm:border-l border-border/80 pt-2 sm:pt-0 sm:pl-2 shrink-0">
                <Filter className="h-3.5 w-3.5 text-muted-foreground hidden sm:block mr-0.5 shrink-0" />
                {([
                  { key: "name", label: "Name" },
                  { key: "visits", label: "Visits" },
                  { key: "spent", label: "Spent" },
                  { key: "lastVisit", label: "Recent" }
                ] as const).map((option) => (
                  <Button
                    key={option.key}
                    variant={sortBy === option.key ? "default" : "outline"}
                    size="sm"
                    onClick={() => setSortBy(option.key)}
                    className="h-9 text-xs px-2.5 font-semibold shrink-0 cursor-pointer"
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* View Toggle, Customer Count, and Filter Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>
            Showing <strong className="font-extrabold text-foreground">{filteredCustomers.length}</strong> of <strong className="font-extrabold text-foreground">{customers.length}</strong> customers
          </span>
          {selectedStaff !== 'all' && (
            <Badge variant="outline" className="text-[11px] font-bold bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 border-purple-300 dark:border-purple-800 gap-1 pl-2 pr-1.5 py-0.5">
              <UserCheck className="h-3 w-3 text-purple-600 dark:text-purple-400" />
              <span>{employees.find(e => e.id === selectedStaff)?.name || `Staff #${selectedStaff}`}</span>
              <button
                type="button"
                onClick={() => setSelectedStaff('all')}
                className="ml-1 hover:text-rose-500 rounded-full p-0.5 hover:bg-purple-200/50 dark:hover:bg-purple-900/50 cursor-pointer"
                title="Remove staff filter"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {showPendingOnly && (
            <Badge variant="outline" className="gap-1 border-rose-300 bg-rose-50 py-0.5 pl-2 pr-1.5 text-[11px] font-bold text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
              <CreditCard className="h-3 w-3 text-rose-600 dark:text-rose-400" />
              <span>Pending payments only</span>
              <button
                type="button"
                onClick={() => {
                  const next = new URLSearchParams(location.search);
                  next.delete('payment');
                  navigate(`${location.pathname}${next.size ? `?${next.toString()}` : ''}`, { replace: true });
                }}
                className="ml-1 cursor-pointer rounded-full p-0.5 hover:bg-rose-200/60 hover:text-rose-600 dark:hover:bg-rose-900/60"
                aria-label="Show all customers"
                title="Show all customers"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
        </div>
        <div className="flex items-center space-x-2 self-end sm:self-auto">
          <Button
            variant={viewMode === 'grid' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setViewMode('grid')}
            className="h-8 w-8 p-0"
          >
            <Grid className="h-4 w-4" />
          </Button>
          <Button
            variant={viewMode === 'list' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setViewMode('list')}
            className="h-8 w-8 p-0"
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Customers Grid */}
      <div className={viewMode === 'grid' ? 'grid grid-cols-2 lg:grid-cols-2 gap-2.5 sm:gap-6 items-stretch' : 'space-y-2'}>
        {filteredCustomers.map((customer) => {
          if (viewMode === 'list') {
            return (
              <Card key={customer.id} className="bg-card/50 dark:bg-card border-2 border-slate-300 dark:border-slate-700 shadow-md hover:shadow-glow transition-all duration-300">
                <CardContent className="p-3.5 sm:p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center space-x-3 sm:space-x-4">
                      <div 
                        className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-gradient-primary flex items-center justify-center text-white font-bold overflow-hidden cursor-pointer shrink-0"
                        onClick={(e) => customer.photo && handleImageClick(e, customer.photo, customer.name)}
                        onTouchEnd={(e) => customer.photo && handleImageClick(e, customer.photo, customer.name)}
                      >
                        {customer.photo ? (
                          <img 
                            src={customer.photo} 
                            alt={customer.name}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              const target = e.target as HTMLImageElement;
                              target.style.display = 'none';
                              const fallback = target.nextElementSibling as HTMLElement;
                              if (fallback) fallback.style.display = 'flex';
                            }}
                          />
                        ) : null}
                        <div className="w-full h-full flex items-center justify-center" style={{ display: customer.photo ? 'none' : 'flex' }}>
                          {customer.name.split(' ').map(n => n[0]).join('')}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold flex items-center gap-2 flex-wrap">
                          <span className="truncate">{customer.name}</span>
                          <Badge variant="outline" className="text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 px-1.5 py-0 shrink-0">
                            <Store className="h-2.5 w-2.5 mr-1" />
                            {getCustomerShopName(customer.shopId)}
                          </Badge>
                        </div>
                        <div className="flex items-center flex-wrap gap-x-3 text-xs sm:text-sm text-muted-foreground mt-0.5">
                          <span className="flex items-center">
                            <Phone className="h-3 w-3 mr-1 text-amber-500 shrink-0" />
                            <span>{formatPhoneNumber(customer.phone)}</span>
                          </span>
                          {customer.email && (
                            <span className="flex items-center truncate max-w-[220px]">
                              <Mail className="h-3 w-3 mr-1 text-blue-500 shrink-0" />
                              <span className="truncate">{customer.email}</span>
                            </span>
                          )}
                        </div>
                        {isAdmin && <div className="mt-2"><CustomerContactActions customer={customer} /></div>}
                      </div>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/60">
                      <div className="font-bold text-sm sm:text-base text-foreground">{formatPrice(customer.totalSpent)}</div>
                      <div className="text-xs text-muted-foreground">{customer.visitCount} visits</div>
                      {customer.pendingAmount && customer.pendingAmount > 0 ? (
                        <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-900 inline-block">
                          Pending: ₹{customer.pendingAmount.toLocaleString('en-IN')}
                        </div>
                      ) : (
                        <div className="text-[11px] text-muted-foreground hidden sm:block">Last: {formatDate(customer.lastVisit)}</div>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 pt-3 border-t-2 border-slate-300 dark:border-slate-700">
                    <div className="text-sm">
                      <span className="text-muted-foreground">Preferred Services: </span>
                      <span className="font-medium">{customer.preferredServices.join(', ')}</span>
                    </div>
                    {customer.notes && (
                      <div className="text-sm mt-1">
                        <span className="text-muted-foreground">Notes: </span>
                        <span>{customer.notes}</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          }
          
          // Grid view (original implementation)
          const loyalty = getLoyaltyLevel(customer.visitCount);
          const recentTransactions = getRecentTransactions(customer.id);
          
          return (
            <Card key={customer.id} className="bg-card/50 dark:bg-card border-2 border-slate-300 dark:border-slate-700 shadow-md hover:shadow-glow transition-all duration-300 group flex flex-col justify-between h-full min-h-0 sm:min-h-[460px]">
              <CardHeader className="p-2.5 sm:p-6 pb-2 sm:pb-4">
                <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                  <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
                    <div 
                      className="w-9 h-9 sm:w-12 sm:h-12 rounded-full bg-gradient-primary flex items-center justify-center text-white font-bold overflow-hidden cursor-pointer shrink-0 text-xs sm:text-base"
                      onClick={(e) => customer.photo && handleImageClick(e, customer.photo, customer.name)}
                      onTouchEnd={(e) => customer.photo && handleImageClick(e, customer.photo, customer.name)}
                    >
                      {customer.photo ? (
                        <img 
                          src={customer.photo} 
                          alt={customer.name}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            target.style.display = 'none';
                            const fallback = target.nextElementSibling as HTMLElement;
                            if (fallback) fallback.style.display = 'flex';
                          }}
                        />
                      ) : null}
                      <div className="w-full h-full flex items-center justify-center" style={{ display: customer.photo ? 'none' : 'flex' }}>
                        {customer.name.split(' ').map(n => n[0]).join('')}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <CardTitle className="text-xs sm:text-lg flex items-center gap-1 sm:gap-2 leading-snug">
                        <span className="truncate">{customer.name}</span>
                        {customer.pendingAmount && customer.pendingAmount > 0 ? (
                          <Badge variant="destructive" className="text-[9px] sm:text-[10px] bg-rose-500 text-white font-bold px-1 sm:px-1.5 py-0 shrink-0">
                            ₹{customer.pendingAmount.toLocaleString('en-IN')}
                          </Badge>
                        ) : null}
                      </CardTitle>
                      <CardDescription className="flex items-center flex-wrap gap-1 sm:gap-2 mt-0.5 sm:mt-1">
                        <span className="flex items-center text-[10px] sm:text-xs text-muted-foreground truncate">
                          <Phone className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1 shrink-0" />
                          <span className="truncate">{customer.phone}</span>
                        </span>
                        {customer.email && (
                          <span className="flex items-center text-[10px] sm:text-xs text-muted-foreground truncate max-w-[130px] sm:max-w-[200px]">
                            <Mail className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1 text-blue-500 shrink-0" />
                            <span className="truncate">{customer.email}</span>
                          </span>
                        )}
                        <Badge variant="outline" className="text-[8px] sm:text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 px-1 sm:px-1.5 py-0 truncate max-w-full">
                          <Store className="h-2 w-2 sm:h-2.5 sm:w-2.5 mr-0.5 shrink-0" />
                          <span className="truncate">{getCustomerShopName(customer.shopId)}</span>
                        </Badge>
                      </CardDescription>
                      {isAdmin && <div className="mt-2"><CustomerContactActions customer={customer} /></div>}
                    </div>
                  </div>
                  
                  <Badge className={`${loyalty.color} text-white border-0 text-[9px] sm:text-xs px-1 sm:px-2 py-0.5 shrink-0`}>
                    {loyalty.level}
                  </Badge>
                </div>
              </CardHeader>
              
              <CardContent className="p-2.5 sm:p-6 pt-0 sm:pt-0 flex-1 flex flex-col justify-between space-y-3 sm:space-y-4">
                {/* Mobile-Only Compact View (< sm) */}
                <div className="sm:hidden space-y-2.5">
                  <div className="grid grid-cols-2 gap-1.5 text-center">
                    <div className="p-1.5 bg-accent/50 rounded-lg">
                      <div className="text-xs font-bold text-primary truncate">{customer.visitCount}</div>
                      <div className="text-[9px] text-muted-foreground uppercase font-semibold">Visits</div>
                    </div>
                    <div className="p-1.5 bg-accent/50 rounded-lg">
                      <div className="text-xs font-bold text-primary truncate">₹{customer.totalSpent.toLocaleString('en-IN')}</div>
                      <div className="text-[9px] text-muted-foreground uppercase font-semibold">Spent</div>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="grid grid-cols-2 gap-1.5 text-center">
                      <div className="p-1.5 bg-emerald-50 dark:bg-emerald-950/30 rounded-lg">
                        <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 truncate">
                          {customer.completedOrdersCount || 0}
                        </div>
                        <div className="text-[9px] text-emerald-700 dark:text-emerald-300 uppercase font-semibold">Completed orders</div>
                      </div>
                      <div className="p-1.5 bg-rose-50 dark:bg-rose-950/30 rounded-lg">
                        <div className="text-xs font-bold text-rose-700 dark:text-rose-300 truncate">
                          {customer.cancelledOrdersCount || 0}
                        </div>
                        <div className="text-[9px] text-rose-700 dark:text-rose-300 uppercase font-semibold">Cancelled orders</div>
                      </div>
                    </div>
                  )}

                  <Button 
                    size="sm" 
                    variant="outline" 
                    className="w-full h-8 text-[11px] font-semibold border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
                    onClick={() => {
                      setSelectedProfileCustomer(customer);
                      setIsProfileModalOpen(true);
                    }}
                  >
                    <User className="h-3 w-3 mr-1" />
                    View Full Profile
                  </Button>
                </div>

                {/* Tablet & Desktop Detailed View (>= sm) */}
                <div className="hidden sm:block space-y-4 flex-1">
                  {/* Manager sees salon metrics; admin also sees store-order outcomes. */}
                  <div className={`grid grid-cols-2 gap-2 sm:gap-2.5 text-center ${isAdmin ? 'lg:grid-cols-3 2xl:grid-cols-6' : 'sm:grid-cols-4'}`}>
                    <div className="p-2 sm:p-2.5 bg-accent/50 rounded-lg">
                      <div className="text-sm sm:text-base font-bold text-primary truncate">{customer.visitCount}</div>
                      <div className="text-[10px] sm:text-[11px] text-muted-foreground uppercase font-semibold">Visits</div>
                    </div>
                    <div className="p-2 sm:p-2.5 bg-accent/50 rounded-lg">
                      <div className="text-sm sm:text-base font-bold text-primary truncate">
                        ₹{customer.totalSpent.toLocaleString('en-IN')}
                      </div>
                      <div className="text-[10px] sm:text-[11px] text-muted-foreground uppercase font-semibold">Spent</div>
                    </div>
                    <div 
                      className={`p-2 sm:p-2.5 rounded-lg border cursor-pointer transition-colors ${
                        (customer.pendingAmount || 0) > 0 
                          ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-100' 
                          : 'bg-accent/50 border-transparent'
                      }`}
                      onClick={() => {
                        setSelectedProfileCustomer(customer);
                        setIsProfileModalOpen(true);
                      }}
                    >
                      <div className="text-sm sm:text-base font-extrabold truncate">
                        ₹{(customer.pendingAmount || 0).toLocaleString('en-IN')}
                      </div>
                      <div className="text-[10px] sm:text-[11px] font-semibold uppercase">Pending</div>
                    </div>
                    <div className="p-2 sm:p-2.5 bg-accent/50 rounded-lg">
                      <div className="text-sm sm:text-base font-bold text-primary truncate">
                        {getDaysSinceLastVisit(customer.lastVisit)}
                      </div>
                      <div className="text-[10px] sm:text-[11px] text-muted-foreground uppercase font-semibold">Days ago</div>
                    </div>
                    {isAdmin && (
                      <>
                        <div className="p-2 sm:p-2.5 bg-emerald-50 dark:bg-emerald-950/30 rounded-lg">
                          <PackageCheck className="mx-auto mb-1 h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                          <div className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-300 truncate">
                            {customer.completedOrdersCount || 0}
                          </div>
                          <div className="text-[10px] sm:text-[11px] text-emerald-700 dark:text-emerald-300 uppercase font-semibold">Completed orders</div>
                        </div>
                        <div className="p-2 sm:p-2.5 bg-rose-50 dark:bg-rose-950/30 rounded-lg">
                          <PackageX className="mx-auto mb-1 h-4 w-4 text-rose-600 dark:text-rose-300" aria-hidden="true" />
                          <div className="text-sm sm:text-base font-bold text-rose-700 dark:text-rose-300 truncate">
                            {customer.cancelledOrdersCount || 0}
                          </div>
                          <div className="text-[10px] sm:text-[11px] text-rose-700 dark:text-rose-300 uppercase font-semibold">Cancelled orders</div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Pending Amount Alert Box */}
                  {customer.pendingAmount && customer.pendingAmount > 0 ? (
                    <div 
                      className="p-2.5 bg-rose-50 dark:bg-rose-950/40 rounded-lg border border-rose-200 dark:border-rose-900/60 flex items-center justify-between text-xs cursor-pointer hover:bg-rose-100/60 transition-colors"
                      onClick={() => {
                        setSelectedProfileCustomer(customer);
                        setIsProfileModalOpen(true);
                      }}
                    >
                      <span className="font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" /> Pending Payment:
                      </span>
                      <span className="font-extrabold text-rose-700 dark:text-rose-300 text-sm underline">
                        ₹{customer.pendingAmount.toLocaleString('en-IN')} (Click for details)
                      </span>
                    </div>
                  ) : null}

                  {/* Preferred Services */}
                  <div>
                    <div className="text-sm font-medium mb-2 flex items-center">
                      <Star className="h-4 w-4 mr-1 text-primary" />
                      Preferred Services
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {customer.preferredServices.map((service) => (
                        <Badge key={service} variant="secondary" className="text-xs">
                          {service}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {/* Recent Activity */}
                  {recentTransactions.length > 0 && (
                    <div>
                      <div className="text-sm font-medium mb-2 flex items-center">
                        <Calendar className="h-4 w-4 mr-1 text-primary" />
                        Recent Activity
                      </div>
                      <div className="space-y-2">
                        {recentTransactions.map((transaction) => (
                          <div key={transaction.id} className="flex justify-between items-center text-xs p-2 bg-accent/30 rounded">
                            <div>
                              <div className="font-medium">{transaction.items[0].name}</div>
                              <div className="text-muted-foreground">{transaction.date}</div>
                            </div>
                            <div className="font-medium text-primary">
                              ₹{transaction.total.toLocaleString('en-IN')}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Notes */}
                  {customer.notes && (
                    <div>
                      <div className="text-sm font-medium mb-1">Notes</div>
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {customer.notes}
                      </p>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="hidden sm:flex space-x-2 pt-4 border-t border-slate-300 dark:border-slate-700 mt-auto">
                  <Button 
                    size="sm" 
                    variant="outline" 
                    className="flex-1 h-10 min-h-[44px] text-xs font-semibold cursor-pointer"
                    onClick={() => {
                      setSelectedProfileCustomer(customer);
                      setIsProfileModalOpen(true);
                    }}
                  >
                    <User className="h-3.5 w-3.5 mr-1" />
                    View Profile
                  </Button>
                  <Button 
                    size="sm" 
                    variant="salon" 
                    className="flex-1 h-10 min-h-[44px] text-xs font-semibold cursor-pointer"
                    onClick={() => handleBookAppointment(customer.id)}
                  >
                    <Calendar className="h-3.5 w-3.5 mr-1" />
                    Book Appointment
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Empty State */}
      {filteredCustomers.length === 0 && (
        <Card className="bg-gradient-card border-border/50 shadow-card">
          <CardContent className="text-center py-12">
            <div className="text-muted-foreground mb-4">
              <Users className="h-12 w-12 mx-auto mb-4 opacity-40 text-muted-foreground" />
              <p className="text-lg font-semibold text-foreground">No customers found</p>
              <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
                {selectedStaff !== 'all' || genderFilter !== 'all' || searchTerm.trim() !== '' || showPendingOnly
                  ? 'No customer records match the selected shop, staff, payment, gender, or search criteria.'
                  : 'There are currently no customers recorded in the system.'}
              </p>
            </div>
            {(selectedStaff !== 'all' || genderFilter !== 'all' || searchTerm.trim() !== '' || showPendingOnly) && (
              <Button onClick={handleResetFilters} variant="salon" className="gap-2 font-bold cursor-pointer">
                <RotateCcw className="h-4 w-4" />
                Reset All Filters
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="bg-gradient-card border-border/50 shadow-soft">
          <CardContent className="p-4 text-center">
            <div className="text-2xl font-bold text-primary">
              {filteredCustomers.length}
              {filteredCustomers.length !== customers.length && (
                <span className="text-sm font-normal text-muted-foreground ml-1.5">
                  / {customers.length}
                </span>
              )}
            </div>
            <div className="text-sm text-muted-foreground">
              {filteredCustomers.length !== customers.length ? 'Filtered Customers' : 'Total Customers'}
            </div>
          </CardContent>
        </Card>
        
        <Card className="bg-gradient-card border-border/50 shadow-soft">
          <CardContent className="p-4 text-center">
            <div className="text-2xl font-bold text-primary">
              {filteredCustomers.filter(c => c.visitCount >= 10).length}
            </div>
            <div className="text-sm text-muted-foreground">Loyal Customers (10+ visits)</div>
          </CardContent>
        </Card>
        
        <Card className="bg-gradient-card border-border/50 shadow-soft">
          <CardContent className="p-4 text-center">
            <div className="text-2xl font-bold text-primary">
              {filteredCustomers.length > 0 
                ? formatPrice(Math.round(filteredCustomers.reduce((acc, c) => acc + c.totalSpent, 0) / filteredCustomers.length))
                : '₹0'}
            </div>
            <div className="text-sm text-muted-foreground">Avg. Lifetime Value</div>
          </CardContent>
        </Card>
        
        <Card className="bg-gradient-card border-border/50 shadow-soft">
          <CardContent className="p-4 text-center">
            <div className="text-2xl font-bold text-primary">
              {filteredCustomers.length > 0 
                ? Math.round(filteredCustomers.reduce((acc, c) => acc + c.visitCount, 0) / filteredCustomers.length)
                : '0'}
            </div>
            <div className="text-sm text-muted-foreground">Avg. Visit Count</div>
          </CardContent>
        </Card>
      </div>
      
      {/* Customer Profile Modal */}
      <CustomerProfileModal
        customer={selectedProfileCustomer}
        open={isProfileModalOpen}
        onOpenChange={setIsProfileModalOpen}
        onBookAppointment={handleBookAppointment}
      />

      {/* Image Modal */}
      {zoomedImage && (
        <ImageModal 
          src={zoomedImage.src} 
          alt={zoomedImage.alt}
          onClose={() => setZoomedImage(null)}
        />
      )}
    </div>
  );
}
