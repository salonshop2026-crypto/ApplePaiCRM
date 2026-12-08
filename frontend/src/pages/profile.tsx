import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { useSalonLogo } from '@/hooks/useSalonLogo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  User as UserIcon,
  Phone,
  Mail,
  Building2,
  MapPin,
  Lock,
  KeyRound,
  Upload,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Loader2,
  Sparkles,
  Pencil
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { formatIndianPhoneInput, validateIndianPhone, validateEmail } from '@/utils/validation';
import { getActiveShopId, reportPersistenceError } from '@/services/salonDataService';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { isSalonCloudinaryUrl, optimizedSalonImageUrl } from '@/services/cloudinaryUrl';
import { provisionAccount } from '@/services/accountProvisioning';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import { saveOwnProfileSettings, saveShopSettings } from '@/services/settingsPersistence';

function splitShopDisplayName(value: string) {
  const separatorIndex = value.lastIndexOf(' - ');
  if (separatorIndex < 1) return { salonName: value, branchName: '' };
  return {
    salonName: value.slice(0, separatorIndex).trim(),
    branchName: value.slice(separatorIndex + 3).trim(),
  };
}

function composeShopDisplayName(salonName: string, branchName: string) {
  return `${salonName.trim()} - ${branchName.trim()}`;
}

export default function ProfilePage() {
  const { user, isAuthenticated, isLoading, refreshUserProfile, changePassword } = useAuth();
  const { logo, saveLogo } = useSalonLogo();
  const navigate = useNavigate();

  const logoInputRef = useRef<HTMLInputElement>(null);
  const adminPhotoInputRef = useRef<HTMLInputElement>(null);
  const [adminPhoto, setAdminPhoto] = useState('');
  const [uploadingAdminPhoto, setUploadingAdminPhoto] = useState(false);

  // All Admin and Manager settings persist to Supabase (passwords via Supabase Auth).
  const [activeTab, setActiveTab] = useState<'shop' | 'admin' | 'password'>('shop');

  // Shop Form State
  const [shopData, setShopData] = useState({
    shopName: '',
    branchName: '',
    phone: '',
    email: '',
    address: ''
  });

  // Admin Form State
  const [adminData, setAdminData] = useState({
    name: user?.fullName || user?.userName || '',
    email: user?.email || '',
    phone: '',
    role: user?.role || 'ADMIN',
    gender: ''
  });

  // Password Form State
  const [passwordData, setPasswordData] = useState({
    oldPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  const [savingShop, setSavingShop] = useState(false);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [adminAccounts, setAdminAccounts] = useState<Array<{ id: string; full_name: string | null; email: string; phone_number: string | null }>>([]);
  const [newAdmin, setNewAdmin] = useState({ name: '', email: '', phone: '', password: '', gender: '' });
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      navigate('/login', { replace: true });
      return;
    }

    if (user?.role === 'STAFF') {
      navigate('/staff/profile', { replace: true });
      return;
    }

    if (user) {
      if (user.authUserId) {
        void supabase.from('profiles').select('full_name, email, phone_number, gender, photo_url').eq('id', user.authUserId).maybeSingle().then(({ data, error }) => {
          if (error) {
            reportPersistenceError('settings.admin.load', error);
            return;
          }
          if (data) {
            setAdminPhoto(data.photo_url && isSalonCloudinaryUrl(data.photo_url) ? data.photo_url : '');
            setAdminData(prev => ({
              ...prev,
              name: data.full_name || user.fullName || user.userName || '',
              email: data.email || user.email || '',
              phone: formatIndianPhoneInput(data.phone_number || ''),
              gender: data.gender || '',
            }));
          }
        });
      }
      setAdminData(prev => ({
        ...prev,
        name: user.fullName || user.userName || prev.name,
        email: user.email || prev.email,
        role: user.role || prev.role
      }));

      void (async () => {
        try {
          const shopId = await getActiveShopId();
          const { data, error } = await supabase
            .from('shops')
            .select('shop_name, phone_number, email, address')
            .eq('id', shopId)
            .single();
          if (error) throw error;
          if (data) {
            const names = splitShopDisplayName(data.shop_name || '');
            setShopData({
              shopName: names.salonName,
              branchName: names.branchName,
              phone: formatIndianPhoneInput(data.phone_number || ''),
              email: data.email || '',
              address: data.address || '',
            });
          }
        } catch (error) {
          reportPersistenceError('settings.load', error);
        }
      })();
    }
  }, [isAuthenticated, isLoading, navigate, user]);

  const loadAdminAccounts = async () => {
    const { data, error } = await supabase.from('profiles')
      .select('id, full_name, email, phone_number').eq('role', 'ADMIN').eq('is_active', true).order('full_name');
    if (error) throw error;
    setAdminAccounts(data || []);
  };

  useEffect(() => {
    if (user?.role === 'ADMIN') void loadAdminAccounts().catch(error => reportPersistenceError('settings.admin.list', error));
  }, [user?.role]);

  const handleAddAdmin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (adminAccounts.length >= 3) { toast.error('Maximum three active admins allowed.'); return; }
    setAddingAdmin(true);
    try {
      await provisionAccount({ type: 'ADMIN', name: newAdmin.name.trim(), email: newAdmin.email.trim(),
        phone: newAdmin.phone, password: newAdmin.password, gender: newAdmin.gender });
      await loadAdminAccounts();
      setNewAdmin({ name: '', email: '', phone: '', password: '', gender: '' });
      toast.success('Admin account created.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Admin account could not be created.');
    } finally { setAddingAdmin(false); }
  };

  // Handle Logo Change
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        toast.error('Logo file size must be less than 2MB.');
        return;
      }
      void saveLogo(file).then(ok => {
        if (ok) toast.success('Salon logo updated successfully!');
        else toast.error('Could not save logo.');
      });
    }
  };

  const handleAdminPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.authUserId) return;
    setUploadingAdminPhoto(true);
    try {
      const photoUrl = await uploadImageToCloudinary(file, 'saloniq/profiles', 'profile', 'profile');
      const { data, error } = await supabase.rpc('save_own_profile_photo', { p_photo_url: photoUrl });
      if (error || data !== photoUrl) throw error || new Error('Profile photo save was not confirmed.');
      setAdminPhoto(photoUrl);
      await refreshUserProfile();
      toast.success('Profile photo saved.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Profile photo could not be saved.');
    } finally {
      setUploadingAdminPhoto(false);
    }
  };

  // Handle Shop Details Save
  const handleSaveShopDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneVal = validateIndianPhone(shopData.phone);
    if (!phoneVal.isValid) {
      toast.error(`Shop ${phoneVal.error}`);
      return;
    }
    if (shopData.email) {
      const emailVal = validateEmail(shopData.email);
      if (!emailVal.isValid) {
        toast.error(emailVal.error);
        return;
      }
    }
    setSavingShop(true);
    try {
      const shopId = await getActiveShopId();
      if (!isSupabaseConfigured) throw new Error('Database connection is required.');
      if (!shopData.shopName.trim() || !shopData.branchName.trim()) throw new Error('Salon and branch names are required.');
      const persistedShopName = composeShopDisplayName(shopData.shopName, shopData.branchName);
      const data = await saveShopSettings({
        shopId,
        shopName: persistedShopName,
        phoneNumber: shopData.phone,
        email: shopData.email,
        address: shopData.address,
      });
      const names = splitShopDisplayName(data.shop_name);
      setShopData({
        shopName: names.salonName,
        branchName: names.branchName,
        phone: formatIndianPhoneInput(data.phone_number || ''),
        email: data.email || '',
        address: data.address || '',
      });
      window.dispatchEvent(new CustomEvent('saloniq_shop_updated', {
        detail: { id: Number(data.shop_id), name: data.shop_name },
      }));
      toast.success('Shop details saved to Supabase.');
    } catch (error) {
      reportPersistenceError('settings.shop.save', error);
      toast.error(error instanceof Error ? error.message : 'Shop details could not be saved.');
    } finally {
      setSavingShop(false);
    }
  };

  // Handle Admin Details Save
  const handleSaveAdminDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneVal = validateIndianPhone(adminData.phone);
    if (!phoneVal.isValid) {
      toast.error(`Admin ${phoneVal.error}`);
      return;
    }
    const emailVal = validateEmail(adminData.email, true);
    if (!emailVal.isValid) {
      toast.error(emailVal.error);
      return;
    }
    setSavingAdmin(true);
    try {
      if (!isSupabaseConfigured) throw new Error('Database connection is required.');
      if (!user?.authUserId || !['ADMIN', 'MANAGER'].includes(user.role)) throw new Error('An active Admin or Manager account is required.');
      if (!adminData.name.trim()) throw new Error('Account name is required.');
      const data = await saveOwnProfileSettings({
        fullName: adminData.name,
        phoneNumber: adminData.phone,
        gender: adminData.gender,
      });
      setAdminData(prev => ({
        ...prev,
        name: data.full_name || prev.name,
        phone: formatIndianPhoneInput(data.phone_number || ''),
        gender: data.gender || '',
      }));
      const refreshed = await refreshUserProfile();
      if (!refreshed) throw new Error('Account was saved, but the active session could not be refreshed.');
      if (user.role === 'ADMIN') await loadAdminAccounts();
      toast.success('Account details saved to Supabase.');
    } catch (error) {
      reportPersistenceError('settings.admin.save', error);
      toast.error(error instanceof Error ? error.message : 'Account details could not be saved.');
    } finally {
      setSavingAdmin(false);
    }
  };

  // Handle Change Password
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordData.oldPassword) {
      toast.error('Please enter your current password.');
      return;
    }
    if (passwordData.newPassword.length < 6) {
      toast.error('New password must be at least 6 characters long.');
      return;
    }
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast.error('New password and confirm password do not match.');
      return;
    }
    if (passwordData.oldPassword === passwordData.newPassword) {
      toast.error('New password must be different from your current password.');
      return;
    }

    setSavingPassword(true);
    try {
      const result = await changePassword({
        userId: user?.adminId || 0,
        oldPassword: passwordData.oldPassword,
        newPassword: passwordData.newPassword,
        confirmPassword: passwordData.confirmPassword,
      });
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      setPasswordData({ oldPassword: '', newPassword: '', confirmPassword: '' });
      toast.success(result.message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Password could not be updated.');
    } finally {
      setSavingPassword(false);
    }
  };

  if (user?.role === 'STAFF') {
    return <Navigate to="/staff/profile" replace />;
  }

  return (
    <div className="min-w-0 max-w-5xl mx-auto space-y-6 pb-12">
      {/* Page Title */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Salon Settings & Profile</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Manage your shop profile, admin credentials, and security settings.
        </p>
      </div>

      {/* Settings Navigation Tabs */}
      <Tabs value={activeTab} onValueChange={(val: typeof activeTab) => setActiveTab(val)} className="w-full space-y-6">
        <TabsList className="grid grid-cols-3 w-full h-12 bg-muted/40 p-1 rounded-2xl border border-border/50">
          <TabsTrigger value="shop" className="rounded-xl text-xs font-bold flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-500" />
            Shop Details
          </TabsTrigger>
          <TabsTrigger value="admin" className="rounded-xl text-xs font-bold flex items-center gap-2">
            <UserIcon className="h-4 w-4 text-emerald-500" />
            Account Details
          </TabsTrigger>
          <TabsTrigger value="password" className="rounded-xl text-xs font-bold flex items-center gap-2">
            <Lock className="h-4 w-4 text-rose-500" />
            Change Password
          </TabsTrigger>
        </TabsList>


        {/* TAB 2: SHOP DETAILS */}
        <TabsContent value="shop">
          <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md">
            <CardHeader>
              <CardTitle className="text-xl font-bold flex items-center gap-2">
                <Building2 className="h-5 w-5 text-blue-500" />
                Salon & Outlet Details
              </CardTitle>
              <CardDescription className="text-xs">
                Update salon name, contact details, address, and logo for admin & customer invoices.
              </CardDescription>
            </CardHeader>

            <form onSubmit={handleSaveShopDetails}>
              <CardContent className="space-y-6">
                {/* Logo Upload Section */}
                <div className="flex items-center space-x-6 p-4 rounded-2xl bg-muted/30 border border-border/50">
                  <div className="relative h-20 w-20 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center overflow-hidden bg-background">
                    {logo ? (
                      <img src={logo} alt="Salon Logo" className="h-full w-full object-contain" />
                    ) : (
                      <Sparkles className="h-8 w-8 text-amber-500 opacity-60" />
                    )}
                  </div>

                  <div>
                    <h4 className="text-sm font-bold">Salon Brand Logo</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">PNG, JPG or WebP (max 2MB)</p>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleLogoUpload}
                    />
                    <ImageUploadHint kind="logo" />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => logoInputRef.current?.click()}
                      className="mt-2 text-xs font-semibold"
                    >
                      <Upload className="h-3.5 w-3.5 mr-1.5" /> Change Salon Logo
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="shopName">Salon Name</Label>
                    <Input
                      id="shopName"
                      value={shopData.shopName}
                      onChange={(e) => setShopData({ ...shopData, shopName: e.target.value })}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="branchName">Branch / Outlet Name</Label>
                    <Input
                      id="branchName"
                      value={shopData.branchName}
                      onChange={(e) => setShopData({ ...shopData, branchName: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="shopPhone">Phone Number</Label>
                    <Input
                      id="shopPhone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="10-digit phone number"
                      value={shopData.phone}
                      onChange={(e) => setShopData({ ...shopData, phone: formatIndianPhoneInput(e.target.value) })}
                      className="font-mono"
                      required
                    />
                    <span className="text-[10px] text-muted-foreground block mt-0.5">
                      10 digits starting with 6, 7, 8, or 9
                    </span>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="shopEmail">Contact Email</Label>
                    <Input
                      id="shopEmail"
                      type="email"
                      value={shopData.email}
                      onChange={(e) => setShopData({ ...shopData, email: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="shopAddress">Full Salon Address</Label>
                  <Input
                    id="shopAddress"
                    value={shopData.address}
                    onChange={(e) => setShopData({ ...shopData, address: e.target.value })}
                    required
                  />
                </div>
              </CardContent>

              <CardFooter className="flex justify-end pt-4 border-t">
                <Button type="submit" disabled={savingShop} className="font-bold text-xs">
                  {savingShop ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Save Shop Details
                </Button>
              </CardFooter>
            </form>
          </Card>
        </TabsContent>

        {/* TAB 3: ADMIN DETAILS */}
        <TabsContent value="admin">
          <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md">
            <CardHeader>
              <CardTitle className="text-xl font-bold flex items-center gap-2">
                <UserIcon className="h-5 w-5 text-emerald-500" />
                Account Profile & Credentials
              </CardTitle>
              <CardDescription className="text-xs">
                Manage the signed-in Admin or Manager account information.
              </CardDescription>
            </CardHeader>

            <form onSubmit={handleSaveAdminDetails}>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 rounded-full bg-muted grid place-items-center overflow-hidden">
                    {adminPhoto ? <img src={optimizedSalonImageUrl(adminPhoto, 160)} alt="Account profile" className="h-full w-full object-cover" /> : <UserIcon className="h-8 w-8 text-muted-foreground" />}
                  </div>
                  <input ref={adminPhotoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={handleAdminPhotoUpload} />
                  <ImageUploadHint kind="profile" />
                  <Button type="button" variant="outline" disabled={uploadingAdminPhoto} onClick={() => adminPhotoInputRef.current?.click()}>
                    {uploadingAdminPhoto ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Upload className="h-4 w-4 mr-2" />} Upload profile photo
                  </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="adminName">Full Name</Label>
                    <Input
                      id="adminName"
                      value={adminData.name}
                      onChange={(e) => setAdminData({ ...adminData, name: e.target.value })}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="adminRole">Account Role</Label>
                    <Input
                      id="adminRole"
                      value={adminData.role}
                      disabled
                      className="bg-muted text-muted-foreground font-bold cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="adminEmail">Email Address</Label>
                    <Input
                      id="adminEmail"
                      type="email"
                      value={adminData.email}
                      readOnly
                      className="bg-muted text-muted-foreground"
                    />
                    <p className="text-xs text-muted-foreground">Login email changes require account verification.</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="adminPhone">Phone Number</Label>
                    <Input
                      id="adminPhone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="10-digit phone number"
                      value={adminData.phone}
                      onChange={(e) => setAdminData({ ...adminData, phone: formatIndianPhoneInput(e.target.value) })}
                      className="font-mono"
                      required
                    />
                    <span className="text-[10px] text-muted-foreground block mt-0.5">
                      10 digits starting with 6, 7, 8, or 9
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Gender</Label>
                  <Select
                    value={adminData.gender}
                    onValueChange={(val) => setAdminData({ ...adminData, gender: val })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select Gender" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Male">Male</SelectItem>
                      <SelectItem value="Female">Female</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>

              <CardFooter className="flex justify-end pt-4 border-t">
                <Button type="submit" disabled={savingAdmin} className="font-bold text-xs">
                  {savingAdmin ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Save Account Details
                </Button>
              </CardFooter>
            </form>
          </Card>
          {user?.role === 'ADMIN' && <Card className="mt-5 border-2 border-slate-300 dark:border-slate-700">
            <CardHeader>
              <CardTitle>Admin Accounts ({adminAccounts.length}/3)</CardTitle>
              <CardDescription>Each active admin can manage the main shop and the other branches.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                {adminAccounts.map(account => (
                  <div key={account.id} className="rounded-lg border border-border p-3 text-sm">
                    <strong>{account.full_name || account.email}</strong>
                    <p className="text-xs text-muted-foreground">{account.email}{account.phone_number ? ` · ${account.phone_number}` : ''}</p>
                  </div>
                ))}
              </div>
              {adminAccounts.length < 3 && <form onSubmit={handleAddAdmin} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input aria-label="New admin name" placeholder="Full name" value={newAdmin.name} onChange={e => setNewAdmin({ ...newAdmin, name: e.target.value })} required />
                <Input aria-label="New admin email" type="email" placeholder="Login email" value={newAdmin.email} onChange={e => setNewAdmin({ ...newAdmin, email: e.target.value })} required />
                <Input aria-label="New admin mobile" type="tel" placeholder="Mobile number" value={newAdmin.phone} onChange={e => setNewAdmin({ ...newAdmin, phone: e.target.value })} required />
                <Input aria-label="New admin password" type="password" placeholder="Initial password (8+ characters)" minLength={8} value={newAdmin.password} onChange={e => setNewAdmin({ ...newAdmin, password: e.target.value })} required />
                <Select value={newAdmin.gender} onValueChange={gender => setNewAdmin({ ...newAdmin, gender })}>
                  <SelectTrigger aria-label="New admin gender"><SelectValue placeholder="Gender (optional)" /></SelectTrigger>
                  <SelectContent><SelectItem value="Male">Male</SelectItem><SelectItem value="Female">Female</SelectItem><SelectItem value="Other">Other</SelectItem></SelectContent>
                </Select>
                <Button type="submit" disabled={addingAdmin}>{addingAdmin ? 'Creating…' : 'Add Admin'}</Button>
              </form>}
            </CardContent>
          </Card>}
        </TabsContent>

        {/* TAB 4: CHANGE PASSWORD */}
        <TabsContent value="password">
          <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md">
            <CardHeader>
              <CardTitle className="text-xl font-bold flex items-center gap-2">
                <Lock className="h-5 w-5 text-rose-500" />
                Change Account Password
              </CardTitle>
              <CardDescription className="text-xs">
                Update the signed-in account password securely in Supabase Auth.
              </CardDescription>
            </CardHeader>

            <form onSubmit={handleChangePassword}>
              <CardContent className="space-y-4 max-w-md">
                <div className="space-y-2">
                  <Label htmlFor="oldPassword">Current Password</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="oldPassword"
                      type="password"
                      placeholder="••••••••"
                      value={passwordData.oldPassword}
                      onChange={(e) => setPasswordData({ ...passwordData, oldPassword: e.target.value })}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="newPassword">New Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="newPassword"
                      type="password"
                      placeholder="At least 6 characters"
                      value={passwordData.newPassword}
                      onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm New Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="confirmPassword"
                      type="password"
                      placeholder="Re-enter new password"
                      value={passwordData.confirmPassword}
                      onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>
              </CardContent>

              <CardFooter className="flex justify-start pt-4 border-t">
                <Button type="submit" disabled={savingPassword} variant="destructive" className="font-bold text-xs">
                  {savingPassword ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Update Password
                </Button>
              </CardFooter>
            </form>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
