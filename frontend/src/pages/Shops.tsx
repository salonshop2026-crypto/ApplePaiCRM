import { formatIndianPhoneInput, validateIndianPhone } from '@/utils/validation';
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Store,
  Users,
  UserCheck,
  Search,
  Grid,
  List,
  MapPin,
  Phone,
  Clock,
  Edit,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { ShopRecord, shopService } from '@/services/shopService';
import { ShopDetailsModal } from '@/components/shops/ShopDetailsModal';
import { cn } from '@/lib/utils';
import {
  FIXED_SHOP_CLOSES_AT,
  FIXED_SHOP_OPENS_AT,
  normalizeShopName,
  serializeOpeningHours,
} from '@/lib/shopHours';

export default function Shops() {
  const { shopId: routeShopId } = useParams<{ shopId?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [shops, setShops] = useState<ShopRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Selected shop for full details modal
  const [selectedShopId, setSelectedShopId] = useState<string | null>(routeShopId || null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(Boolean(routeShopId));

  // Quick edit modal
  const [quickEditShop, setQuickEditShop] = useState<ShopRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [isSavingQuickEdit, setIsSavingQuickEdit] = useState(false);

  const fetchShops = async () => {
    try {
      setLoading(true);
      const data = await shopService.getShopsList();
      setShops(data);
    } catch (err) {
      console.error('Error fetching shops:', err);
      toast.error('Failed to load shops');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShops();
  }, []);

  useEffect(() => {
    if (routeShopId) {
      setSelectedShopId(routeShopId);
      setIsDetailsOpen(true);
    }
  }, [routeShopId]);

  const handleOpenDetails = (shopId: string) => {
    setSelectedShopId(shopId);
    setIsDetailsOpen(true);
  };

  const handleCloseDetails = () => {
    setIsDetailsOpen(false);
    setSelectedShopId(null);
    if (routeShopId) {
      navigate('/shops', { replace: true });
    }
  };

  const handleQuickEditOpen = (shop: ShopRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    setQuickEditShop(shop);
    setEditName(shop.name);
    setEditAddress(shop.address);
    setEditPhone(shop.phone);
    setEditEmail(shop.email);
  };

  const quickEditNameExists = Boolean(
    quickEditShop && editName.trim() && shops.some(
      shop => shop.id !== quickEditShop.id && normalizeShopName(shop.name) === normalizeShopName(editName)
    )
  );

  const handleQuickEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEditShop) return;
    if (quickEditNameExists) {
      toast.error('Shop name already exists.');
      return;
    }
    const phoneVal = validateIndianPhone(editPhone);
    if (!phoneVal.isValid) {
      toast.error(phoneVal.error);
      return;
    }
    setIsSavingQuickEdit(true);
    try {
      await shopService.updateShop(quickEditShop.id, {
        name: editName.trim(),
        address: editAddress.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim(),
        openingHours: serializeOpeningHours(FIXED_SHOP_OPENS_AT, FIXED_SHOP_CLOSES_AT),
      });
      toast.success(`${editName} updated successfully`);
      setQuickEditShop(null);
      fetchShops();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update shop');
    } finally {
      setIsSavingQuickEdit(false);
    }
  };

  const handleToggleShopStatus = async (shop: ShopRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    const newStatus = shop.status === 'active' ? 'inactive' : 'active';
    try {
      await shopService.updateShop(shop.id, { status: newStatus });
      toast.success(`${shop.name} is now ${newStatus.toUpperCase()}`);
      fetchShops();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to toggle status');
    }
  };

  // KPIs
  const totalShopsCount = shops.length;
  const activeShopsCount = shops.filter(s => s.status === 'active').length;
  const managersAssignedCount = shops.filter(s => s.id === '1'
    ? Boolean(s.adminManagers?.length)
    : Boolean(s.manager && s.manager.status === 'active')).length;
  const totalStaffCount = shops.reduce((acc, s) => acc + (s.staffCount || 0), 0);

  // Filtered Shops
  const filteredShops = useMemo(() => {
    return shops.filter(shop => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        shop.name.toLowerCase().includes(q) ||
        shop.address.toLowerCase().includes(q) ||
        (shop.id !== '1' && shop.manager && shop.manager.fullName.toLowerCase().includes(q)) ||
        Boolean(shop.adminManagers?.some(admin => admin.fullName.toLowerCase().includes(q)));

      const matchesStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'active'
            ? shop.status === 'active'
            : shop.status === 'inactive';

      return matchesSearch && matchesStatus;
    });
  }, [shops, searchQuery, statusFilter]);

  const isManager = user?.role === 'MANAGER' && Boolean(user.shopId);

  return (
    <div className="min-w-0 max-w-full space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex flex-wrap items-center gap-2.5">
            <span className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              <Store className="h-6 w-6" />
            </span>
            <span>Shops Management</span>
            <Badge variant="outline" className="text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 ml-1.5">
              {totalShopsCount} Real Branches
            </Badge>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Manage the real ApplePai Salon branches, assigned managers, staff teams, and branch availability.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchShops}
            className="h-9 text-xs font-semibold border-slate-300 dark:border-slate-700 bg-background hover:bg-muted cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Manager Scope Banner (Data Isolation Indication) */}
      {isManager && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-300 dark:border-amber-800 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <ShieldCheck className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            You are signed in as Shop Manager for <strong>Shop #{user.shopId}</strong>. You have dedicated operational access to your branch.
          </span>
        </div>
      )}

      {/* KPI Cards Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="h-full border-2 border-slate-300 dark:border-slate-700 shadow-md bg-gradient-card hover:border-amber-500/80 transition-all">
          <CardContent className="p-4 h-full min-h-[112px] flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total ApplePai Shops</p>
              <h3 className="text-xl sm:text-2xl font-extrabold text-foreground mt-0.5">{totalShopsCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-1">Live Supabase Branches</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Store className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="h-full border-2 border-slate-300 dark:border-slate-700 shadow-md bg-gradient-card hover:border-amber-500/80 transition-all">
          <CardContent className="p-4 h-full min-h-[112px] flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Active Branches</p>
              <h3 className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">{activeShopsCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-1">of {totalShopsCount} Open</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="h-full border-2 border-slate-300 dark:border-slate-700 shadow-md bg-gradient-card hover:border-amber-500/80 transition-all">
          <CardContent className="p-4 h-full min-h-[112px] flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Assigned Managers</p>
              <h3 className="text-xl sm:text-2xl font-extrabold text-blue-600 dark:text-blue-400 mt-0.5">{managersAssignedCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-1">of {totalShopsCount} Branches</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <UserCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="h-full border-2 border-slate-300 dark:border-slate-700 shadow-md bg-gradient-card hover:border-amber-500/80 transition-all">
          <CardContent className="p-4 h-full min-h-[112px] flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Staff Members</p>
              <h3 className="text-xl sm:text-2xl font-extrabold text-purple-600 dark:text-purple-400 mt-0.5">{totalStaffCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-1">Across All Shops</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center text-purple-600 dark:text-purple-400">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter and View Toolbar */}
      <Card className="bg-gradient-card border-2 border-slate-300 dark:border-slate-700 shadow-md">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1 min-w-0 w-full">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Search shops by name, address, or manager..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-xs sm:text-sm bg-background border-slate-300 dark:border-slate-700"
              />
            </div>

            {/* Filters & View Toggle */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-[140px] sm:w-[155px]">
                <Select value={statusFilter} onValueChange={(val: typeof statusFilter) => setStatusFilter(val)}>
                  <SelectTrigger className="h-9 text-xs font-semibold bg-background border-slate-300 dark:border-slate-700">
                    <SelectValue placeholder="All Branches" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs font-bold">All Branches</SelectItem>
                    <SelectItem value="active" className="text-xs">Active Only</SelectItem>
                    <SelectItem value="inactive" className="text-xs">Closed / Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {searchQuery && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSearchQuery('')}
                  className="h-9 px-2.5 text-xs font-bold text-muted-foreground hover:text-foreground border-dashed border-slate-400 dark:border-slate-600 gap-1 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-rose-500" />
                  <span>Clear</span>
                </Button>
              )}

              <div className="flex items-center border-2 border-slate-300 dark:border-slate-700 rounded-lg p-0.5 bg-muted/40 ml-auto">
                <Button
                  variant={viewMode === 'grid' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('grid')}
                  className="h-7 w-7 p-0 cursor-pointer"
                  title="Card Grid View"
                >
                  <Grid className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant={viewMode === 'table' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('table')}
                  className="h-7 w-7 p-0 cursor-pointer"
                  title="Table View"
                >
                  <List className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Showing Count */}
      <div className="flex items-center justify-between text-sm text-muted-foreground px-0.5">
        <span>
          Showing <strong className="font-extrabold text-foreground">{filteredShops.length}</strong> of <strong className="font-extrabold text-foreground">{shops.length}</strong> shops
        </span>
        {statusFilter !== 'all' && (
          <Badge variant="outline" className="text-xs font-bold capitalize">
            Status: {statusFilter}
          </Badge>
        )}
      </div>

      {/* Main Content: Grid vs Table */}
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 lg:gap-3 items-stretch">
          {filteredShops.map(shop => {
            const displayManager = shop.id === '1' ? shop.adminManagers?.[0] : shop.manager;
            const hasManager = shop.id === '1' ? Boolean(shop.adminManagers?.length) : Boolean(shop.manager);
            const isAssignedToUser = isManager && String(user.shopId) === String(shop.id);

            return (
              <Card
                key={shop.id}
                className={cn(
                  "bg-card/50 dark:bg-card border-2 border-slate-300 dark:border-slate-700 shadow-md hover:shadow-lg hover:border-amber-500/80 transition-all duration-300 group flex flex-col justify-between h-full",
                  isAssignedToUser && "ring-2 ring-amber-500/60 border-amber-500"
                )}
              >
                <CardHeader className="p-2.5 sm:p-4 pb-2 sm:pb-3">
                  <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                    <div className="space-y-0.5 sm:space-y-1 min-w-0">
                      <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                        <Badge variant="outline" className="text-[9px] sm:text-[11px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 px-1 sm:px-2 py-0">
                          Shop #{shop.id}
                        </Badge>
                        {shop.id === '1' && <Badge className="bg-amber-500 text-slate-950 font-bold text-[8px] sm:text-[10px] px-1 py-0">Admin Shop</Badge>}
                        {isAssignedToUser && (
                          <Badge className="bg-amber-500 text-slate-950 font-bold text-[8px] sm:text-[10px] px-1 py-0">
                            Your Shop
                          </Badge>
                        )}
                      </div>
                      <CardTitle className="text-xs sm:text-lg font-bold text-foreground group-hover:text-primary transition-colors truncate">
                        {shop.name}
                      </CardTitle>
                      <p className="text-[10px] sm:text-xs text-muted-foreground flex items-center gap-1 truncate">
                        <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-amber-500 shrink-0" />
                        <span className="truncate">{shop.address}</span>
                      </p>
                    </div>

                    {/* Status Pill Badge */}
                    <button
                      type="button"
                      onClick={(e) => handleToggleShopStatus(shop, e)}
                      className={cn(
                        "shrink-0 text-[9px] sm:text-[11px] font-bold px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full border transition-all flex items-center gap-1 sm:gap-1.5 cursor-pointer",
                        shop.status === 'active'
                          ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300"
                          : "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300"
                      )}
                      title="Click to toggle Open / Closed"
                    >
                      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", shop.status === 'active' ? "bg-emerald-600 dark:bg-emerald-400 animate-pulse" : "bg-rose-600 dark:bg-rose-400")} />
                      <span>{shop.status === 'active' ? 'Active' : 'Closed'}</span>
                    </button>
                  </div>
                </CardHeader>

                <CardContent className="p-2.5 sm:p-4 pt-0 sm:pt-0 space-y-2 sm:space-y-3 pb-2.5 sm:pb-3 flex-1 flex flex-col justify-between">
                  {/* Mobile-Only Compact View (< sm) */}
                  <div className="sm:hidden space-y-2 flex-1 flex flex-col justify-between">
                    <div className="rounded-lg border border-border/60 bg-muted/30 p-2 space-y-1 text-xs">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-muted-foreground font-semibold flex items-center gap-1">
                          <UserCheck className="h-3 w-3 text-primary" /> Manager
                        </span>
                        <span className="font-bold text-foreground truncate max-w-[80px]">
                          {displayManager?.fullName || 'Unassigned'}{shop.id === '1' && (shop.adminManagers?.length || 0) > 1 ? ` +${shop.adminManagers!.length - 1}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] pt-1 border-t border-border/40">
                        <span className="text-muted-foreground font-semibold flex items-center gap-1">
                          <Users className="h-3 w-3 text-purple-500" /> Staff
                        </span>
                        <span className="font-bold text-foreground">
                          {shop.staffCount || 0}
                        </span>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      onClick={() => handleOpenDetails(shop.id)}
                      className="w-full h-8 text-[11px] bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold shadow-xs cursor-pointer mt-auto"
                    >
                      <span>Manage Shop</span>
                      <ExternalLink className="h-3 w-3 ml-1" />
                    </Button>
                  </div>

                  {/* Tablet & Desktop Detailed View (>= sm) */}
                  <div className="hidden sm:block space-y-3">
                    {/* Branch Manager Box */}
                    <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-muted/30 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                          <UserCheck className="h-3.5 w-3.5 text-primary" />
                          {shop.id === '1' ? 'Admin Managers' : 'Branch Manager'}
                        </span>
                        {hasManager ? (
                          <Badge variant="outline" className="text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300">
                            Assigned
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] font-bold text-amber-600 border-amber-300">
                            Unassigned
                          </Badge>
                        )}
                      </div>

                      {hasManager ? (
                        <div className="flex items-center gap-2.5 pt-0.5">
                          <div className="w-10 h-10 rounded-full bg-gradient-primary flex items-center justify-center text-white font-bold text-xs overflow-hidden shrink-0 shadow-xs">
                            {displayManager?.photoUrl ? (
                              <img src={displayManager.photoUrl} alt={displayManager.fullName} className="w-full h-full object-cover" />
                            ) : (
                              displayManager?.fullName.slice(0, 2).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">{displayManager?.fullName}{shop.id === '1' && (shop.adminManagers?.length || 0) > 1 ? ` +${shop.adminManagers!.length - 1}` : ''}</p>
                            <a
                              href={`tel:${displayManager?.phone}`}
                              onClick={e => e.stopPropagation()}
                              className="text-[11px] text-muted-foreground hover:text-primary flex items-center gap-1 truncate"
                            >
                              <Phone className="h-2.5 w-2.5 text-primary" />
                              {displayManager?.phone}
                            </a>
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-muted-foreground italic py-1 flex items-center gap-1.5">
                          <AlertCircle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                          <span>No manager assigned yet</span>
                        </div>
                      )}
                    </div>

                    {/* Staff Members & Opening Hours */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="flex items-center gap-2 p-2.5 rounded-lg bg-muted/40 border border-border">
                        <Users className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-[10px] text-muted-foreground block font-medium">Staff Members</span>
                          <span className="font-bold text-foreground">{shop.staffCount || 0} Staff</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 p-2.5 rounded-lg bg-muted/40 border border-border">
                        <Clock className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-[10px] text-muted-foreground block font-medium">Opening Hours</span>
                          <span className="font-bold text-foreground truncate block">
                            {shop.openingHours?.split('-')[0]?.trim() || '09:00 AM'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>

                <CardFooter className="hidden sm:flex px-3 xl:px-4 pb-3 pt-3 border-t-2 border-slate-200 dark:border-slate-800 items-center gap-1.5 bg-muted/10">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={(e) => handleQuickEditOpen(shop, e)}
                    className="h-8 flex-1 min-w-0 px-2 text-xs font-semibold border-slate-300 dark:border-slate-700 cursor-pointer"
                  >
                    <Edit className="h-3.5 w-3.5 mr-1 text-primary shrink-0" />
                    <span className="truncate">Edit Shop</span>
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleOpenDetails(shop.id)}
                    className="h-8 flex-1 min-w-0 px-2 text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold shadow-xs cursor-pointer"
                  >
                    <span className="truncate">Manage Shop</span>
                    <ExternalLink className="h-3 w-3 ml-1 shrink-0" />
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="border-b-2 border-slate-200 dark:border-slate-700 bg-muted/50 text-muted-foreground text-left">
                <tr>
                  <th className="p-3 font-bold">Branch ID</th>
                  <th className="p-3 font-bold">Shop Name</th>
                  <th className="p-3 font-bold">Status</th>
                  <th className="p-3 font-bold">Branch Manager</th>
                  <th className="p-3 font-bold">Manager Contact</th>
                  <th className="p-3 font-bold">Staff Count</th>
                  <th className="p-3 font-bold">Location</th>
                  <th className="p-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredShops.map(shop => (
                  <tr
                    key={shop.id}
                    onClick={() => handleOpenDetails(shop.id)}
                    className="hover:bg-muted/30 cursor-pointer transition-colors"
                  >
                    <td className="p-3 font-mono font-bold text-primary">
                      #{shop.id}
                    </td>
                    <td className="p-3 font-bold text-foreground">
                      {shop.name} {shop.id === '1' && <Badge className="ml-2 bg-amber-500 text-slate-950 text-[10px]">Admin Shop</Badge>}
                    </td>
                    <td className="p-3">
                      <Badge
                        className={cn(
                          "text-[10px] font-bold",
                          shop.status === 'active'
                            ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300"
                            : "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300"
                        )}
                      >
                        {shop.status === 'active' ? 'Active' : 'Closed'}
                      </Badge>
                    </td>
                    <td className="p-3 font-semibold text-foreground">
                      {(shop.id === '1' ? shop.adminManagers?.length : shop.manager) ? (
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-gradient-primary text-white text-[10px] flex items-center justify-center font-bold">
                            {(shop.id === '1' ? shop.adminManagers![0] : shop.manager!).fullName.slice(0, 2).toUpperCase()}
                          </div>
                          <span>{shop.id === '1' ? shop.adminManagers!.map(admin => admin.fullName).join(', ') : shop.manager!.fullName}</span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground italic text-xs">Unassigned</span>
                      )}
                    </td>
                    <td className="p-3 text-muted-foreground">
                      {(shop.id === '1' ? shop.adminManagers?.map(admin => admin.phone).filter(Boolean).join(', ') : shop.manager?.phone) || '—'}
                    </td>
                    <td className="p-3 font-bold text-foreground">
                      <Badge variant="secondary" className="text-xs">
                        {shop.staffCount || 0} Staff
                      </Badge>
                    </td>
                    <td className="p-3 text-muted-foreground truncate max-w-[200px]" title={shop.address}>
                      {shop.address}
                    </td>
                    <td className="p-3 text-right space-x-1" onClick={e => e.stopPropagation()}>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => handleQuickEditOpen(shop, e)}
                        className="h-8 text-xs font-semibold border-slate-300 dark:border-slate-700"
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleOpenDetails(shop.id)}
                        className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                      >
                        Manage
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Empty State */}
      {filteredShops.length === 0 && (
        <Card className="border-2 border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-3 bg-card/40">
          <div className="h-12 w-12 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 mx-auto">
            <Store className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-foreground">No shops match your criteria</h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Try adjusting your search query or clear the active filter to view all ApplePai Salon branches.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
            }}
            className="text-xs mt-2 border-slate-300 dark:border-slate-700"
          >
            Clear Filters
          </Button>
        </Card>
      )}

      {/* Full Shop Details Modal */}
      {selectedShopId && (
        <ShopDetailsModal
          isOpen={isDetailsOpen}
          onClose={handleCloseDetails}
          shopId={selectedShopId}
          initialShop={shops.find(s => s.id === selectedShopId)}
          knownShops={shops}
          onShopUpdated={fetchShops}
        />
      )}

      {/* Quick Edit Modal */}
      {quickEditShop && (
        <Dialog open={Boolean(quickEditShop)} onOpenChange={open => !open && setQuickEditShop(null)}>
          <DialogContent className="sm:max-w-md bg-background text-foreground border border-border p-6 shadow-xl">
            <DialogHeader className="space-y-1">
              <div className="flex items-center space-x-2 text-primary">
                <Edit className="h-5 w-5" />
                <DialogTitle className="text-lg font-bold text-foreground">
                  Edit Shop #{quickEditShop.id}
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs text-muted-foreground">
                Update salon branch details, phone number, and address.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleQuickEditSave} className="space-y-3.5 my-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Shop Name</Label>
                <Input
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  aria-invalid={quickEditNameExists}
                  aria-describedby={quickEditNameExists ? 'quick-edit-shop-name-error' : undefined}
                  className={cn(
                    'h-9 text-xs bg-background text-foreground',
                    quickEditNameExists && 'border-destructive focus-visible:ring-destructive'
                  )}
                  required
                />
                {quickEditNameExists && (
                  <div id="quick-edit-shop-name-error" role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>Shop name already exists. Enter a different branch name.</span>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Address / Location</Label>
                <Input
                  value={editAddress}
                  onChange={e => setEditAddress(e.target.value)}
                  className="h-9 text-xs bg-background border-input text-foreground"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-foreground">Contact Phone</Label>
                  <Input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10-digit phone number"
                    value={editPhone}
                    onChange={e => setEditPhone(formatIndianPhoneInput(e.target.value))}
                    className="h-9 text-xs bg-background border-input text-foreground font-mono"
                    required
                  />
                  <span className="text-[10px] text-muted-foreground block mt-0.5">
                    10 digits starting with 6, 7, 8, or 9
                  </span>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-foreground">Opens At</Label>
                  <Input value="09:00 AM" readOnly aria-readonly="true" className="h-9 text-xs bg-muted border-input text-foreground cursor-not-allowed" />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Closes At</Label>
                <Input value="12:00 AM" readOnly aria-readonly="true" className="h-9 text-xs bg-muted border-input text-foreground cursor-not-allowed" />
                <span className="text-[10px] text-muted-foreground block mt-0.5">
                  Fixed closing time (midnight)
                </span>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Email Address</Label>
                <Input
                  type="email"
                  value={editEmail}
                  onChange={e => setEditEmail(e.target.value)}
                  className="h-9 text-xs bg-background border-input text-foreground"
                  required
                />
              </div>

              <DialogFooter className="pt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setQuickEditShop(null)}
                  disabled={isSavingQuickEdit}
                  className="border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSavingQuickEdit || quickEditNameExists}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4"
                >
                  {isSavingQuickEdit ? 'Saving...' : 'Save Changes'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
