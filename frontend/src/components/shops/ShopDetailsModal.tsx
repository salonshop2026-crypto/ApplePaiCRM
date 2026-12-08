import { formatIndianPhoneInput, validateIndianPhone } from '@/utils/validation';
import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Store,
  Users,
  UserCheck,
  UserPlus,
  ShieldCheck,
  Clock,
  Phone,
  Mail,
  MapPin,
  Edit,
  RefreshCw,
  KeyRound,
  FileText,
  AlertTriangle,
  Search,
  CheckCircle2,
  XCircle,
  ArrowRightLeft,
  Power,
  ChevronRight,
  Shield,
  Lock,
  Plus
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ShopRecord,
  ShopManager,
  ShopStaff,
  shopService
} from '@/services/shopService';
import { ManagerFormModal } from './ManagerFormModal';
import { StaffFormModal } from './StaffFormModal';
import { ReassignStaffModal } from './ReassignStaffModal';
import { ResetPasswordModal } from './ResetPasswordModal';
import { CredentialsGeneratedDialog, CredentialsAccountData } from './CredentialsGeneratedDialog';
import { cn } from '@/lib/utils';
import {
  FIXED_SHOP_CLOSES_AT,
  FIXED_SHOP_OPENS_AT,
  normalizeShopName,
  serializeOpeningHours,
} from '@/lib/shopHours';

interface ShopDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  shopId: string | null;
  initialShop?: ShopRecord;
  knownShops?: ShopRecord[];
  onShopUpdated: () => void;
}

export const ShopDetailsModal: React.FC<ShopDetailsModalProps> = ({
  isOpen,
  onClose,
  shopId,
  initialShop,
  knownShops = [],
  onShopUpdated,
}) => {
  const [shop, setShop] = useState<ShopRecord | null>(initialShop || null);
  const [allShops, setAllShops] = useState<ShopRecord[]>(knownShops);
  const [staffList, setStaffList] = useState<ShopStaff[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'manager' | 'staff' | 'info' | 'accounts'>('overview');
  const [staffSearch, setStaffSearch] = useState('');
  const [staffStatusFilter, setStaffStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Submodals
  const [managerModalOpen, setManagerModalOpen] = useState(false);
  const [managerModalMode, setManagerModalMode] = useState<'assign' | 'replace' | 'edit'>('assign');

  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffModalMode, setStaffModalMode] = useState<'add' | 'edit'>('add');
  const [selectedStaff, setSelectedStaff] = useState<ShopStaff | null>(null);

  const [reassignModalOpen, setReassignModalOpen] = useState(false);
  const [staffToReassign, setStaffToReassign] = useState<ShopStaff | null>(null);

  const [credsDialogData, setCredsDialogData] = useState<CredentialsAccountData | null>(null);

  const [resetPasswordModalOpen, setResetPasswordModalOpen] = useState(false);
  const [resetPasswordTargetUser, setResetPasswordTargetUser] = useState<{
    id: string;
    name: string;
    userName: string;
    email: string;
    role: string;
    shopId: string;
    shopName: string;
    userType: 'manager' | 'staff';
  } | null>(null);

  // Shop Info Form state
  const [infoName, setInfoName] = useState('');
  const [infoAddress, setInfoAddress] = useState('');
  const [infoPhone, setInfoPhone] = useState('');
  const [infoEmail, setInfoEmail] = useState('');
  const infoOpensAt = FIXED_SHOP_OPENS_AT;
  const infoClosesAt = FIXED_SHOP_CLOSES_AT;
  const [isSavingInfo, setIsSavingInfo] = useState(false);

  const loadData = async () => {
    if (!shopId) return;
    try {
      const [shopData, staff] = await Promise.all([
        shopService.getShopById(shopId, initialShop),
        shopService.getShopStaff(shopId),
      ]);
      if (shopData) {
        setShop(shopData);
        setInfoName(shopData.name);
        setInfoAddress(shopData.address);
        setInfoPhone(shopData.phone);
        setInfoEmail(shopData.email);
      }
      setAllShops(knownShops);
      setStaffList(staff);
    } catch (e) {
      console.error('Error loading shop details:', e);
    }
  };

  useEffect(() => {
    if (isOpen && shopId) {
      if (initialShop) setShop(initialShop);
      loadData();
      setActiveTab('overview');
    }
  }, [isOpen, shopId]);

  if (!shop) return null;

  const infoNameExists = Boolean(
    infoName.trim() && allShops.some(
      candidate => candidate.id !== shop.id && normalizeShopName(candidate.name) === normalizeShopName(infoName)
    )
  );

  const handleToggleShopStatus = async () => {
    const newStatus = shop.status === 'active' ? 'inactive' : 'active';
    try {
      const updated = await shopService.updateShop(shop.id, { status: newStatus });
      setShop(updated);
      onShopUpdated();
      toast.success(`${shop.name} is now ${newStatus.toUpperCase()}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to toggle status');
    }
  };

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (infoNameExists) {
      toast.error('Shop name already exists.');
      return;
    }
    const phoneVal = validateIndianPhone(infoPhone);
    if (!phoneVal.isValid) {
      toast.error(phoneVal.error);
      return;
    }
    setIsSavingInfo(true);
    try {
      const updated = await shopService.updateShop(shop.id, {
        name: infoName.trim(),
        address: infoAddress.trim(),
        phone: infoPhone.trim(),
        email: infoEmail.trim(),
        openingHours: serializeOpeningHours(infoOpensAt, infoClosesAt),
      });
      setShop(updated);
      onShopUpdated();
      toast.success('Shop details saved successfully');
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to save shop info');
    } finally {
      setIsSavingInfo(false);
    }
  };

  const handleResetManagerPassword = () => {
    if (!shop.manager) return;
    setResetPasswordTargetUser({
      id: shop.manager.id,
      name: shop.manager.fullName,
      userName: shop.manager.userName,
      email: shop.manager.email,
      role: 'Shop Manager',
      shopId: shop.id,
      shopName: shop.name,
      userType: 'manager',
    });
    setResetPasswordModalOpen(true);
  };

  const handleToggleManagerActive = async () => {
    if (!shop.manager) return;
    const newStatus = shop.manager.status === 'active' ? false : true;
    try {
      const updated = await shopService.toggleManagerStatus(shop.id, shop.manager.id, newStatus);
      setShop(prev => prev ? { ...prev, manager: updated } : null);
      toast.success(`Manager is now ${newStatus ? 'ACTIVE' : 'INACTIVE'}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to toggle manager status');
    }
  };

  const handleResetStaffPassword = (staff: ShopStaff) => {
    setResetPasswordTargetUser({
      id: staff.id,
      name: staff.name,
      userName: staff.userName,
      email: staff.email,
      role: staff.role,
      shopId: shop.id,
      shopName: shop.name,
      userType: 'staff',
    });
    setResetPasswordModalOpen(true);
  };

  const handlePasswordResetSubmit = async (newPassword: string) => {
    if (!resetPasswordTargetUser) return;
    try {
      if (resetPasswordTargetUser.userType === 'manager') {
        const res = await shopService.resetManagerCredentials(
          resetPasswordTargetUser.shopId,
          resetPasswordTargetUser.id,
          newPassword
        );
        toast.success(`Password for manager ${resetPasswordTargetUser.name} updated successfully`);
        setCredsDialogData({
          fullName: resetPasswordTargetUser.name,
          userName: resetPasswordTargetUser.userName,
          email: resetPasswordTargetUser.email,
          role: resetPasswordTargetUser.role,
          shopName: resetPasswordTargetUser.shopName,
          temporaryPassword: newPassword,
          actionType: 'reset',
        });
      } else {
        const res = await shopService.resetStaffCredentials(
          resetPasswordTargetUser.id,
          newPassword
        );
        toast.success(`Password for ${resetPasswordTargetUser.name} updated successfully`);
        setCredsDialogData({
          fullName: resetPasswordTargetUser.name,
          userName: resetPasswordTargetUser.userName,
          email: resetPasswordTargetUser.email,
          role: resetPasswordTargetUser.role,
          shopName: resetPasswordTargetUser.shopName,
          temporaryPassword: newPassword,
          actionType: 'reset',
        });
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to update password');
    }
  };

  const handleToggleStaffStatus = async (staff: ShopStaff) => {
    const nextActive = staff.status !== 'active';
    try {
      const updated = await shopService.toggleStaffStatus(shop.id, staff.id, nextActive);
      setStaffList(prev => prev.map(s => s.id === staff.id ? updated : s));
      toast.success(`Staff member ${staff.name} is now ${nextActive ? 'ACTIVE' : 'INACTIVE'}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to toggle staff status');
    }
  };

  // Filter staff
  const filteredStaff = staffList.filter(s => {
    const matchesSearch = s.name.toLowerCase().includes(staffSearch.toLowerCase()) ||
      s.role.toLowerCase().includes(staffSearch.toLowerCase()) ||
      s.specialties.some(sp => sp.toLowerCase().includes(staffSearch.toLowerCase()));

    const matchesStatus = staffStatusFilter === 'all'
      ? true
      : staffStatusFilter === 'active'
        ? s.status === 'active'
        : s.status === 'inactive';

    return matchesSearch && matchesStatus;
  });

  return (
    <>
      <Dialog open={isOpen} onOpenChange={open => !open && onClose()}>
        <DialogContent className="sm:max-w-4xl max-h-[92vh] bg-background text-foreground border border-border p-0 overflow-hidden flex flex-col shadow-2xl">
          {/* Header Banner */}
          <div className="p-5 bg-card border-b border-border shrink-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center space-x-3">
                <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 font-black shadow-md shadow-amber-500/20 shrink-0">
                  <Store className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle className="text-xl font-bold text-foreground tracking-tight">{shop.name}</DialogTitle>
                    {shop.id === '1' && <Badge className="bg-amber-500 text-slate-950 text-[10px]">Admin Shop</Badge>}
                    <Badge
                      className={
                        shop.status === 'active'
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[10px]'
                          : 'bg-red-500/20 text-red-400 border border-red-500/40 text-[10px]'
                      }
                    >
                      {shop.status === 'active' ? 'Active Shop' : 'Inactive'}
                    </Badge>
                  </div>
                  <DialogDescription className="sr-only">
                    View branch details and manage staff and accounts.
                  </DialogDescription>
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                    <MapPin className="h-3 w-3 text-amber-400 shrink-0" />
                    <span>{shop.address}</span>
                  </p>
                </div>
              </div>

              {/* Status Toggle Quick Action */}
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleToggleShopStatus}
                  className={`h-8 text-xs font-semibold ${
                    shop.status === 'active'
                      ? 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10'
                      : 'border-red-500/40 text-red-300 hover:bg-red-500/10'
                  }`}
                >
                  <Power className="h-3.5 w-3.5 mr-1" />
                  {shop.status === 'active' ? 'Shop is Open' : 'Shop is Closed'}
                </Button>
              </div>
            </div>

            {/* Top Navigation Tabs */}
            <div className="flex items-center space-x-1 mt-4 pt-3 border-t border-border overflow-x-auto scrollbar-none">
              {([
                { id: 'overview', label: 'Overview', icon: Store },
                { id: 'manager', label: shop.id === '1' ? 'Admin Managers' : 'Manager', count: shop.id === '1' ? String(shop.adminManagers?.length || 0) : shop.manager ? '1' : 'None', icon: UserCheck },
                { id: 'staff', label: 'Staff Members', count: String(staffList.length), icon: Users },
                { id: 'info', label: 'Shop Info', icon: Edit },
                { id: 'accounts', label: 'Account Management', icon: ShieldCheck },
              ] as const).map(tab => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                    {'count' in tab && tab.count !== undefined && (
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                        isActive ? 'bg-slate-950/20 text-slate-950' : 'bg-muted text-muted-foreground'
                      }`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Modal Tab Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* TAB 1: OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="space-y-4">
                {/* 3 Metric Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-card border border-border shadow-sm flex items-center justify-between">
                    <div>
                      <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">{shop.id === '1' ? 'Admin Managers' : 'Assigned Manager'}</p>
                      <p className="text-base font-bold text-foreground mt-0.5 truncate">
                        {shop.id === '1' ? `${shop.adminManagers?.length || 0} active admins` : shop.manager ? shop.manager.fullName : 'Not Assigned'}
                      </p>
                    </div>
                    <div className="h-9 w-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
                      <UserCheck className="h-4 w-4" />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-card border border-border shadow-sm flex items-center justify-between">
                    <div>
                      <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">Total Staff</p>
                      <p className="text-base font-bold text-foreground mt-0.5">
                        {staffList.length} Active Staff
                      </p>
                    </div>
                    <div className="h-9 w-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
                      <Users className="h-4 w-4" />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-card border border-border shadow-sm flex items-center justify-between">
                    <div>
                      <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">Working Hours</p>
                      <p className="text-xs font-bold text-foreground mt-1">
                        {shop.openingHours || '09:00 - 00:00'}
                      </p>
                    </div>
                    <div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                      <Clock className="h-4 w-4" />
                    </div>
                  </div>
                </div>

                {/* Manager Quick Banner */}
                <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5" />
                      Shop Leadership
                    </h3>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setActiveTab('manager')}
                      className="text-xs text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 h-7"
                    >
                      Manage Leadership <ChevronRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  </div>

                  {shop.id === '1' ? (
                    <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-foreground">
                      {shop.adminManagers?.length ? shop.adminManagers.map(admin => admin.fullName).join(', ') : 'No active admin profiles found'}
                    </div>
                  ) : shop.manager ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-muted/40 border border-border">
                      <div className="flex items-center space-x-3">
                        <div className="h-12 w-12 rounded-full overflow-hidden border-2 border-amber-500/40 bg-muted flex items-center justify-center text-foreground font-bold text-sm shrink-0">
                          {shop.manager.photoUrl ? (
                            <img src={shop.manager.photoUrl} alt={shop.manager.fullName} className="h-full w-full object-cover" />
                          ) : (
                            shop.manager.fullName.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-foreground">{shop.manager.fullName}</span>
                            <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px]">
                              Shop Manager
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mt-1">
                            <a href={`tel:${shop.manager.phone}`} className="hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1">
                              <Phone className="h-3 w-3 text-amber-400" />
                              {shop.manager.phone}
                            </a>
                            <a href={`mailto:${shop.manager.email}`} className="hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1">
                              <Mail className="h-3 w-3 text-amber-400" />
                              {shop.manager.email}
                            </a>
                          </div>
                        </div>
                      </div>
                      <Badge className="self-start sm:self-center bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-xs">
                        Active Manager
                      </Badge>
                    </div>
                  ) : (
                    <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-amber-800 dark:text-amber-300">No Manager Currently Assigned</p>
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                          Every shop requires one assigned manager to coordinate salon schedules and team operations.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => {
                          setManagerModalMode('assign');
                          setManagerModalOpen(true);
                        }}
                        className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold shrink-0 h-8 text-xs"
                      >
                        <UserPlus className="h-3.5 w-3.5 mr-1" />
                        Assign Manager
                      </Button>
                    </div>
                  )}
                </div>

                {/* Contact & Location Card */}
                <div className="rounded-xl border border-border bg-card p-4 space-y-2.5 shadow-sm">
                  <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <Store className="h-3.5 w-3.5 text-amber-400" />
                    Salon Location & Contact
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="flex items-start space-x-2 text-foreground">
                      <MapPin className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Address</p>
                        <p>{shop.address}</p>
                      </div>
                    </div>
                    <div className="flex items-start space-x-2 text-foreground">
                      <Phone className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Contact Phone</p>
                        <a href={`tel:${shop.phone}`} className="hover:text-amber-600 dark:hover:text-amber-400">{shop.phone}</a>
                      </div>
                    </div>
                    <div className="flex items-start space-x-2 text-foreground">
                      <Mail className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Official Email</p>
                        <a href={`mailto:${shop.email}`} className="hover:text-amber-600 dark:hover:text-amber-400">{shop.email}</a>
                      </div>
                    </div>
                    <div className="flex items-start space-x-2 text-foreground">
                      <Clock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Hours of Operation</p>
                        <p>{shop.openingHours || '09:00 - 00:00'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: MANAGER */}
            {activeTab === 'manager' && (
              <div className="space-y-4">
                {shop.id === '1' ? (
                  <>
                    <div className="pb-2 border-b border-border">
                      <h3 className="text-sm font-bold text-foreground">Admin Managers</h3>
                      <p className="text-xs text-muted-foreground">Active admin accounts manage the main shop. Update each account in Admin Details.</p>
                    </div>
                    {shop.adminManagers?.length ? shop.adminManagers.map(admin => (
                      <div key={admin.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-card p-4">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-amber-500/40 bg-muted grid place-items-center font-bold">
                          {admin.photoUrl ? <img src={admin.photoUrl} alt={admin.fullName} className="h-full w-full object-cover" /> : admin.fullName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="min-w-0 truncate font-bold text-foreground">{admin.fullName}</p>
                            <Badge className="bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs">Admin Manager</Badge>
                          </div>
                          <p className="truncate text-xs text-muted-foreground">{admin.email}</p>
                          {admin.phone && <p className="text-xs text-muted-foreground">{admin.phone}</p>}
                        </div>
                      </div>
                    )) : <p className="text-sm text-muted-foreground">No active admin profiles found.</p>}
                  </>
                ) : (
                  <>
                <div className="flex items-center justify-between pb-2 border-b border-border">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Shop Manager</h3>
                    <p className="text-xs text-muted-foreground">Strict Rule: Exactly one active manager per shop.</p>
                  </div>
                  {shop.manager ? (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setManagerModalMode('replace');
                          setManagerModalOpen(true);
                        }}
                        className="h-8 text-xs border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                      >
                        <RefreshCw className="h-3.5 w-3.5 mr-1" />
                        Replace Manager
                      </Button>
                      <Button
                        variant="default"
                        size="sm"
                        onClick={() => {
                          setManagerModalMode('edit');
                          setManagerModalOpen(true);
                        }}
                        className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                      >
                        <Edit className="h-3.5 w-3.5 mr-1" />
                        Edit Profile
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() => {
                        setManagerModalMode('assign');
                        setManagerModalOpen(true);
                      }}
                      className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                    >
                      <UserPlus className="h-3.5 w-3.5 mr-1" />
                      Assign Manager
                    </Button>
                  )}
                </div>

                {shop.manager ? (
                  <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center space-x-4">
                        <div className="h-16 w-16 rounded-full overflow-hidden border-2 border-amber-500/40 bg-muted flex items-center justify-center text-foreground font-bold text-lg shrink-0">
                          {shop.manager.photoUrl ? (
                            <img src={shop.manager.photoUrl} alt={shop.manager.fullName} className="h-full w-full object-cover" />
                          ) : (
                            shop.manager.fullName.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-base font-bold text-foreground">{shop.manager.fullName}</h4>
                            <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs">
                              Shop Manager
                            </Badge>
                            <Badge
                              className={`text-[10px] ${
                                shop.manager.status === 'active'
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                  : 'bg-red-500/20 text-red-400 border-red-500/40'
                              }`}
                            >
                              {shop.manager.status === 'active' ? 'Account Active' : 'Deactivated'}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 font-mono">
                            Username (mobile): <strong className="text-foreground">{formatIndianPhoneInput(shop.manager.phone || shop.manager.userName)}</strong> • Email: <strong className="text-foreground">{shop.manager.email}</strong>
                          </p>
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleResetManagerPassword}
                          className="h-8 text-xs border-border hover:bg-muted text-foreground"
                        >
                          <KeyRound className="h-3.5 w-3.5 mr-1 text-amber-400" />
                          Reset Password
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleToggleManagerActive}
                          className={`h-8 text-xs ${
                            shop.manager.status === 'active'
                              ? 'text-red-400 hover:bg-red-500/10'
                              : 'text-emerald-400 hover:bg-emerald-500/10'
                          }`}
                        >
                          {shop.manager.status === 'active' ? 'Deactivate' : 'Activate'}
                        </Button>
                      </div>
                    </div>

                    {/* Contact & Assignment info */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-muted/30 border border-border text-xs">
                      <div>
                        <span className="text-muted-foreground text-[10px] uppercase font-semibold">Phone</span>
                        <p className="text-foreground font-medium mt-0.5">{shop.manager.phone}</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground text-[10px] uppercase font-semibold">Email</span>
                        <p className="text-foreground font-medium mt-0.5 truncate">{shop.manager.email}</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground text-[10px] uppercase font-semibold">Assigned Date</span>
                        <p className="text-foreground font-medium mt-0.5">
                          {new Date(shop.manager.assignedAt).toLocaleDateString('en-IN', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </p>
                      </div>
                    </div>

                    {/* Identity Verification Documents */}
                    <div className="pt-2 border-t border-border space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                          <Lock className="h-3 w-3 text-amber-400" />
                          Verified Documents
                        </span>
                        <span className="text-[10px] text-emerald-400">Private Restricted Access</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3 rounded-lg bg-muted/30 border border-border flex items-center justify-between">
                          <div className="flex items-center space-x-2.5">
                            <FileText className="h-5 w-5 text-amber-400 shrink-0" />
                            <div>
                              <p className="text-xs font-semibold text-foreground">Aadhaar Card</p>
                              <p className="text-[10px] text-muted-foreground font-mono">
                                {shop.manager.aadhaarDoc?.maskedNumber || 'Not provided'}
                              </p>
                            </div>
                          </div>
                          <Badge variant="outline" className={`text-[10px] ${
                            shop.manager.aadhaarDoc ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20' : 'border-border text-muted-foreground bg-muted/30'
                          }`}>
                            {shop.manager.aadhaarDoc ? 'Document On File' : 'Pending'}
                          </Badge>
                        </div>

                        <div className="p-3 rounded-lg bg-muted/30 border border-border flex items-center justify-between">
                          <div className="flex items-center space-x-2.5">
                            <FileText className="h-5 w-5 text-amber-500 shrink-0" />
                            <div>
                              <p className="text-xs font-semibold text-foreground">PAN Card</p>
                              <p className="text-[10px] text-muted-foreground font-mono">
                                {shop.manager.panDoc?.maskedNumber || 'Not provided'}
                              </p>
                            </div>
                          </div>
                          <Badge variant="outline" className={`text-[10px] ${
                            shop.manager.panDoc ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20' : 'border-border text-muted-foreground bg-muted/30'
                          }`}>
                            {shop.manager.panDoc ? 'Document On File' : 'Pending'}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-border bg-muted/10 p-8 text-center space-y-3">
                    <div className="h-12 w-12 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mx-auto">
                      <UserPlus className="h-6 w-6" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-foreground">No Manager Assigned</h4>
                      <p className="text-xs text-gray-400 max-w-sm mx-auto mt-1">
                        Assign an active manager to handle day-to-day operations, staff scheduling, and authorized reporting for {shop.name}.
                      </p>
                    </div>
                    <Button
                      onClick={() => {
                        setManagerModalMode('assign');
                        setManagerModalOpen(true);
                      }}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
                    >
                      Assign Manager Now
                    </Button>
                  </div>
                )}

                {/* Historical Managers Archive */}
                {shop.managerHistory && shop.managerHistory.length > 0 && (
                  <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5">
                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-gray-500" />
                      Leadership Audit History
                    </h4>
                    <div className="space-y-2">
                      {shop.managerHistory.map(hist => (
                        <div key={hist.id} className="p-2.5 rounded-lg bg-card border border-border flex items-center justify-between text-xs">
                          <div>
                            <span className="font-semibold text-foreground">{hist.fullName}</span>
                            <span className="text-gray-500 text-[10px] ml-2">
                              Replaced by {hist.replacedBy}
                            </span>
                          </div>
                          <span className="text-[10px] text-gray-400">
                            {new Date(hist.startedAt).toLocaleDateString()} - {new Date(hist.endedAt).toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                  </>
                )}
              </div>
            )}

            {/* TAB 3: STAFF MEMBERS */}
            {activeTab === 'staff' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Staff Members ({staffList.length})</h3>
                    <p className="text-xs text-muted-foreground">Create, edit, reassign, or reset staff accounts for {shop.name}.</p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      setSelectedStaff(null);
                      setStaffModalMode('add');
                      setStaffModalOpen(true);
                    }}
                    className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold self-start sm:self-auto"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Add Staff Member
                  </Button>
                </div>

                {/* Filter Toolbar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-card p-3 rounded-xl border border-border shadow-sm">
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <Input
                      placeholder="Search staff by name, role, or specialty..."
                      value={staffSearch}
                      onChange={e => setStaffSearch(e.target.value)}
                      className="h-8 pl-8 text-xs bg-background border-input text-foreground placeholder:text-muted-foreground"
                    />
                  </div>
                  <div className="flex items-center space-x-1.5 shrink-0">
                    {(['all', 'active', 'inactive'] as const).map(st => (
                      <button
                        key={st}
                        onClick={() => setStaffStatusFilter(st)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                          staffStatusFilter === st
                            ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                            : 'bg-muted/50 text-muted-foreground hover:text-foreground border border-border'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Staff Cards Grid */}
                {filteredStaff.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filteredStaff.map(staff => (
                      <div
                        key={staff.id}
                        className="min-w-0 rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-card p-4 space-y-3 hover:border-amber-500/50 transition-all shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-center space-x-3">
                            <div className="h-12 w-12 rounded-full overflow-hidden border-2 border-amber-500/40 bg-muted flex items-center justify-center text-foreground font-bold text-sm shrink-0">
                              {staff.photo ? (
                                <img src={staff.photo} alt={staff.name} className="h-full w-full object-cover" />
                              ) : (
                                staff.name.slice(0, 2).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <h4 className="truncate text-sm font-bold text-foreground" title={staff.name}>{staff.name}</h4>
                              <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">{staff.role}</p>
                              <p className="text-[10px] text-muted-foreground font-mono truncate">
                                {staff.email} • @{staff.userName}
                              </p>
                            </div>
                          </div>
                          <Badge
                            className={`text-[10px] shrink-0 ${
                              staff.status === 'active'
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                : 'bg-red-500/20 text-red-400 border-red-500/40'
                            }`}
                          >
                            {staff.status === 'active' ? 'Active' : 'Inactive'}
                          </Badge>
                        </div>

                        {/* Specialties */}
                        <div className="flex flex-wrap gap-1">
                          {staff.specialties.map(spec => (
                            <span key={spec} className="px-2 py-0.5 rounded-full text-[10px] bg-muted border border-border text-foreground">
                              {spec}
                            </span>
                          ))}
                        </div>

                        {/* Contact & Hours */}
                        <div className="pt-2 border-t border-border grid grid-cols-2 gap-1 text-[11px] text-muted-foreground">
                          <div className="flex items-center gap-1">
                            <Phone className="h-3 w-3 text-amber-400" />
                            <span className="truncate">{staff.phone}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <Clock className="h-3 w-3 text-amber-400" />
                            <span>{staff.workingHours?.start || '09:00'} - {staff.workingHours?.end || '18:00'}</span>
                          </div>
                        </div>

                        {/* Document Badges */}
                        <div className="flex items-center gap-1.5 text-[10px]">
                          <span className={`px-2 py-0.5 rounded border ${
                            staff.aadhaarDoc ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400' : 'bg-muted border-border text-muted-foreground'
                          }`}>
                            Aadhaar {staff.aadhaarDoc ? '✓' : 'Pending'}
                          </span>
                          <span className={`px-2 py-0.5 rounded border ${
                            staff.panDoc ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400' : 'bg-muted border-border text-muted-foreground'
                          }`}>
                            PAN {staff.panDoc ? '✓' : 'Pending'}
                          </span>
                        </div>

                        {/* Action buttons toolbar */}
                        <div className="pt-2 border-t border-border flex items-center justify-between gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedStaff(staff);
                              setStaffModalMode('edit');
                              setStaffModalOpen(true);
                            }}
                            className="h-7 text-xs text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 px-2"
                          >
                            <Edit className="h-3 w-3 mr-1" />
                            Edit
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setStaffToReassign(staff);
                              setReassignModalOpen(true);
                            }}
                            className="h-7 text-xs text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 px-2"
                          >
                            <ArrowRightLeft className="h-3 w-3 mr-1" />
                            Reassign Shop
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleResetStaffPassword(staff)}
                            className="h-7 text-xs text-muted-foreground hover:text-foreground hover:bg-muted px-2"
                          >
                            <KeyRound className="h-3 w-3 mr-1" />
                            Reset
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleToggleStaffStatus(staff)}
                            className={`h-7 text-xs px-2 ${
                              staff.status === 'active'
                                ? 'text-red-400 hover:bg-red-500/10'
                                : 'text-emerald-400 hover:bg-emerald-500/10'
                            }`}
                          >
                            {staff.status === 'active' ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-border bg-muted/10 p-8 text-center space-y-2">
                    <p className="text-sm font-semibold text-foreground">No staff members found</p>
                    <p className="text-xs text-muted-foreground">
                      {staffSearch ? 'Try a different search keyword.' : 'Click Add Staff Member to add staff to this salon.'}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: SHOP INFORMATION */}
            {activeTab === 'info' && (
              <form onSubmit={handleSaveInfo} className="space-y-4">
                <div className="pb-1 border-b border-border">
                  <h3 className="text-sm font-bold text-foreground">Edit Shop Profile</h3>
                  <p className="text-xs text-muted-foreground">Update salon business contact, hours, and location.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">Shop Name</Label>
                    <Input
                      value={infoName}
                      onChange={e => setInfoName(e.target.value)}
                      aria-invalid={infoNameExists}
                      aria-describedby={infoNameExists ? 'shop-info-name-error' : undefined}
                      className={cn(
                        'h-9 text-xs bg-background text-foreground',
                        infoNameExists && 'border-destructive focus-visible:ring-destructive'
                      )}
                      required
                    />
                    {infoNameExists && (
                      <div id="shop-info-name-error" role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>Shop name already exists. Enter a different branch name.</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">Phone Number</Label>
                    <Input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="10-digit phone number"
                      value={infoPhone}
                      onChange={e => setInfoPhone(formatIndianPhoneInput(e.target.value))}
                      className="h-9 text-xs bg-background border-input text-foreground font-mono"
                      required
                    />
                    <span className="text-[10px] text-muted-foreground block mt-0.5">
                      10 digits starting with 6, 7, 8, or 9
                    </span>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">Email Address</Label>
                    <Input
                      type="email"
                      value={infoEmail}
                      onChange={e => setInfoEmail(e.target.value)}
                      className="h-9 text-xs bg-background border-input text-foreground"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Opens At</Label>
                      <Input value="09:00 AM" readOnly aria-readonly="true" className="h-9 text-xs bg-muted border-input text-foreground cursor-not-allowed" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Closes At</Label>
                      <Input value="12:00 AM" readOnly aria-readonly="true" className="h-9 text-xs bg-muted border-input text-foreground cursor-not-allowed" />
                    </div>
                    <p className="col-span-2 text-[10px] text-muted-foreground">
                      Business hours are fixed for every branch: 09:00 AM to 12:00 AM (midnight).
                    </p>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs font-semibold text-foreground">Street Address / City</Label>
                    <Input
                      value={infoAddress}
                      onChange={e => setInfoAddress(e.target.value)}
                      className="h-9 text-xs bg-background border-input text-foreground"
                      required
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-border flex justify-end">
                  <Button
                    type="submit"
                    disabled={isSavingInfo || infoNameExists}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-5 text-xs"
                  >
                    {isSavingInfo ? 'Saving Changes...' : 'Save Shop Information'}
                  </Button>
                </div>
              </form>
            )}

            {/* TAB 5: ACCOUNT MANAGEMENT */}
            {activeTab === 'accounts' && (
              <div className="space-y-4">
                <div className="pb-1 border-b border-border">
                  <h3 className="text-sm font-bold text-foreground">Security & Login Accounts</h3>
                  <p className="text-xs text-muted-foreground">
                    Accounts for {shop.name}. Credentials are created and reset directly through the Admin Panel.
                  </p>
                </div>

                <div className="space-y-2">
                  {/* Manager Account Row */}
                  {shop.id === '1' ? (
                    <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2">
                      <p className="text-xs font-semibold text-foreground">Admin accounts ({shop.adminManagers?.length || 0})</p>
                      {shop.adminManagers?.map(admin => (
                        <p key={admin.id} className="min-w-0 truncate text-xs text-muted-foreground">{admin.fullName} · {admin.email}</p>
                      ))}
                    </div>
                  ) : shop.manager ? (
                    <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center space-x-3">
                        <div className="h-10 w-10 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-700 dark:text-amber-300 font-bold text-xs shrink-0">
                          MGR
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-foreground">{shop.manager.fullName}</span>
                            <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px]">
                              Shop Manager
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground font-mono mt-0.5">
                            Login email: <strong className="text-foreground">{shop.manager.email}</strong> • Username: <strong className="text-foreground">{shop.manager.userName}</strong>
                          </p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleResetManagerPassword}
                        className="h-8 text-xs border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 self-start sm:self-auto"
                      >
                        <KeyRound className="h-3.5 w-3.5 mr-1" />
                        Reset Manager Password
                      </Button>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl border border-dashed border-border bg-muted/20 text-center text-xs text-muted-foreground">
                      No manager account currently created.
                    </div>
                  )}

                  {/* Staff Accounts List */}
                  {staffList.map(staff => (
                    <div
                      key={staff.id}
                      className="p-3.5 rounded-xl border border-border bg-card shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center space-x-3">
                        <div className="h-10 w-10 rounded-full bg-muted border border-border flex items-center justify-center text-foreground font-bold text-xs shrink-0">
                          {staff.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-foreground">{staff.name}</span>
                            <Badge variant="outline" className="border-border text-foreground text-[10px]">
                              {staff.role}
                            </Badge>
                            <Badge
                              className={`text-[10px] ${
                                staff.status === 'active'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                  : 'bg-destructive/10 text-destructive border-destructive/20'
                              }`}
                            >
                              {staff.status === 'active' ? 'Active' : 'Inactive'}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground font-mono mt-0.5">
                            Username (mobile): <strong className="text-foreground">{formatIndianPhoneInput(staff.phone || staff.userName)}</strong> • Email: <strong className="text-foreground">{staff.email}</strong>
                          </p>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleResetStaffPassword(staff)}
                        className="h-8 text-xs border-border text-foreground hover:bg-muted self-start sm:self-auto"
                      >
                        <KeyRound className="h-3.5 w-3.5 mr-1 text-amber-400" />
                        Reset Password
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Sub-modals */}
      <ManagerFormModal
        isOpen={managerModalOpen}
        onClose={() => setManagerModalOpen(false)}
        shop={shop}
        mode={managerModalMode}
        currentManager={shop.manager}
        onSuccess={({ manager, temporaryPassword, isReplace }) => {
          setShop(prev => prev ? { ...prev, manager, managerId: manager.id } : null);
          onShopUpdated();
          if (temporaryPassword) {
            setCredsDialogData({
              fullName: manager.fullName,
              userName: manager.userName,
              email: manager.email,
              role: 'Shop Manager',
              shopName: shop.name,
              temporaryPassword,
              actionType: isReplace ? 'reset' : 'created',
            });
          }
        }}
      />

      <StaffFormModal
        isOpen={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        shop={shop}
        mode={staffModalMode}
        staffMember={selectedStaff || undefined}
        onSuccess={({ staff, temporaryPassword }) => {
          loadData();
          onShopUpdated();
          if (temporaryPassword) {
            setCredsDialogData({
              fullName: staff.name,
              userName: staff.userName,
              email: staff.email,
              role: staff.role,
              shopName: shop.name,
              temporaryPassword,
              actionType: 'created',
            });
          }
        }}
      />

      <ReassignStaffModal
        isOpen={reassignModalOpen}
        onClose={() => setReassignModalOpen(false)}
        staffMember={staffToReassign}
        currentShop={shop}
        allShops={allShops}
        onSuccess={() => {
          loadData();
          onShopUpdated();
        }}
      />

      <ResetPasswordModal
        isOpen={resetPasswordModalOpen}
        onClose={() => setResetPasswordModalOpen(false)}
        targetUser={resetPasswordTargetUser}
        onSuccess={handlePasswordResetSubmit}
      />

      <CredentialsGeneratedDialog
        isOpen={Boolean(credsDialogData)}
        onClose={() => setCredsDialogData(null)}
        data={credsDialogData}
      />
    </>
  );
};
