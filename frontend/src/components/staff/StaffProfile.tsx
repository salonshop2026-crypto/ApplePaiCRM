import React, { useState, useMemo, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { useStaff } from '@/contexts/StaffContext';
import { getShopNameById } from '@/contexts/AttendanceContext';
import {
  User,
  Mail,
  Phone,
  Building2,
  MapPin,
  Clock,
  ShieldCheck,
  KeyRound,
  Lock,
  Sparkles,
  Scissors,
  Wallet,
  LogOut,
  BadgeCheck,
  Store,
  Eye,
  EyeOff,
  Camera,
  Loader2
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { PwaInstallButton } from '@/components/PwaInstallButton';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { isSalonCloudinaryUrl, optimizedSalonImageUrl } from '@/services/cloudinaryUrl';
import { supabase } from '@/lib/supabase';

export default function StaffProfile() {
  const { user, changePassword, logout, refreshUserProfile } = useAuth();
  const { employees } = useStaff();
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [savedPhoto, setSavedPhoto] = useState('');

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Authoritative staff member lookup
  const matchedEmployee = useMemo(() => {
    if (!user) return null;
    if (user.staffId) {
      const match = employees.find(e => String(e.id) === String(user.staffId));
      if (match) return match;
    }
    if (user.staffName || user.userName) {
      const searchTarget = (user.staffName || user.userName || '').toLowerCase();
      const match = employees.find(e =>
        (e.name && e.name.toLowerCase() === searchTarget) ||
        (e.userName && e.userName.toLowerCase() === searchTarget) ||
        (e.email && e.email.toLowerCase() === searchTarget)
      );
      if (match) return match;
    }
    return null;
  }, [user, employees]);

  const staffName = matchedEmployee?.name || user?.staffName || user?.userName || 'Salon Stylist';
  const staffRole = matchedEmployee?.role || 'Senior Barber & Stylist';
  const staffShopId = Number(matchedEmployee?.shopId || user?.shopId || 1);
  const staffShopName = getShopNameById(staffShopId);
  const staffEmail = matchedEmployee?.email || (user?.userName && user.userName.includes('@') ? user.userName : user?.email || `${(user?.userName || 'stylist').toLowerCase()}@saloniq.com`);
  const staffPhone = matchedEmployee?.phone || '+91 98765 43210';
  const staffSpecialties = matchedEmployee?.specialties || ['Haircut & Styling', 'Beard Grooming', 'Hair Spa'];
  const workingHours = matchedEmployee?.workingHours
    ? `${matchedEmployee.workingHours.start} - ${matchedEmployee.workingHours.end}`
    : '09:00 AM - 08:00 PM';
  const credits = matchedEmployee?.credits ?? 0;
  const profilePhoto = savedPhoto || user?.photoUrl || matchedEmployee?.photo || '';

  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !user?.authUserId || isUploadingPhoto) return;
    setIsUploadingPhoto(true);
    try {
      const photoUrl = await uploadImageToCloudinary(file, 'saloniq/profiles', 'profile', 'profile');
      const { data, error } = await supabase.rpc('save_own_profile_photo', { p_photo_url: photoUrl });
      if (error || data !== photoUrl) throw error || new Error('Profile photo save was not confirmed.');
      setSavedPhoto(photoUrl);
      await refreshUserProfile();
      toast.success('Profile photo saved.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Profile photo could not be saved.');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentPassword) {
      toast.error('Please enter your current password.');
      return;
    }

    if (newPassword.length < 6) {
      toast.error('New password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error('New password and confirm password do not match.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await changePassword({
        userId: user?.adminId || 1,
        oldPassword: currentPassword,
        newPassword,
        confirmPassword,
      });

      if (res && !res.success) {
        toast.error(res.message || 'Failed to update password');
        return;
      }


      toast.success('Password changed successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'An error occurred while changing password.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="min-w-0 space-y-6 max-w-6xl mx-auto p-4 sm:p-6 text-foreground animate-in fade-in duration-200 pb-20 md:pb-8">
      {/* Header Banner - Matches StaffExpenses and StaffAttendance theme */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 bg-gradient-to-r from-amber-500/10 via-amber-400/5 to-transparent p-5 rounded-2xl border-2 border-amber-500/30 dark:border-amber-500/20 shadow-xs">
        <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
          <div className="relative shrink-0">
            <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-300 p-0.5 shadow-md shadow-amber-500/20">
              <div className="h-full w-full rounded-[14px] bg-background flex items-center justify-center overflow-hidden text-amber-600 dark:text-amber-400 font-bold text-xl sm:text-2xl">
                {isSalonCloudinaryUrl(profilePhoto) ? <img src={optimizedSalonImageUrl(profilePhoto, 160)} alt={`${staffName} profile`} className="h-full w-full object-cover" /> : staffName.charAt(0).toUpperCase()}
              </div>
            </div>
            <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose profile photo" onChange={handlePhotoUpload} />
            <button type="button" aria-label="Change profile photo" title="Change profile photo" disabled={isUploadingPhoto} onClick={() => photoInputRef.current?.click()} className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-amber-500 bg-background text-amber-600 shadow-sm disabled:opacity-60">
              {isUploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            </button>
          </div>
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-[11px] font-semibold">
              <User className="w-3 h-3 text-amber-500" />
              Stylist & Staff Profile
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
              <span className="min-w-0 break-words">{staffName}</span>
              <BadgeCheck className="h-5 w-5 shrink-0 text-amber-500" />
            </h1>
            <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
              <span>{staffRole}</span>
              <span>•</span>
              <span className="text-amber-600 dark:text-amber-400 font-medium">{staffShopName}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-stretch xl:self-auto">
          <div className="inline-flex max-w-full items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-semibold">
            <Store className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span className="min-w-0 break-words">{staffShopName}</span>
          </div>

          <Badge variant="outline" className="bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs gap-1 py-1 px-2.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Active Stylist
          </Badge>

          <Button
            variant="outline"
            size="sm"
            onClick={logout}
            className="border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs cursor-pointer h-8"
          >
            <LogOut className="h-3.5 w-3.5 mr-1.5" />
            Sign Out
          </Button>
        </div>
      </div>

      {/* PWA Installation Card for Stylist & Staff App */}
      <Card className="bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-950 border-2 border-emerald-500/40 shadow-lg rounded-2xl overflow-hidden p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Scissors className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white flex flex-wrap items-center gap-1.5">
                ApplePai Staff App
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-mono border border-emerald-500/30">
                  PWA
                </span>
              </h3>
              <p className="text-xs text-slate-300">
                Install the Staff App for quick access to appointments, attendance, expenses, and your profile.
              </p>
            </div>
          </div>
          <div className="w-full lg:w-auto shrink-0">
            <PwaInstallButton
              kind="staff"
              className="w-full lg:w-auto h-10 px-5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/25 cursor-pointer"
            />
          </div>
        </div>
      </Card>

      <div className="grid min-w-0 grid-cols-1 gap-5">
        {/* Stylist Info Card */}
        <Card className="min-w-0 bg-card border border-border/80 shadow-md rounded-2xl overflow-hidden">
          <CardHeader className="pb-3 border-b border-border/70">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                  <User className="h-4 w-4 text-amber-500" />
                  Stylist Information
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground mt-0.5">
                  Your profile details, assigned branch, and work schedule
                </CardDescription>
              </div>
              <div className="h-8 w-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
                <Scissors className="h-4 w-4" />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-6 space-y-4 sm:space-y-6">
            <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
              <div className="min-w-0 p-3.5 rounded-xl bg-muted/40 hover:bg-muted/60 border border-border/60 transition-colors space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">Username</span>
                <div className="flex min-w-0 items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="min-w-0 text-sm font-semibold text-foreground break-all">
                    {user?.userName || 'stylist'}
                  </span>
                </div>
              </div>

              <div className="min-w-0 p-3.5 rounded-xl bg-muted/40 hover:bg-muted/60 border border-border/60 transition-colors space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">Assigned Branch</span>
                <div className="flex min-w-0 items-start gap-2">
                  <Building2 className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="min-w-0 text-sm font-semibold text-foreground break-words">
                    {staffShopName}
                  </span>
                </div>
              </div>

              <div className="min-w-0 p-3.5 rounded-xl bg-muted/40 hover:bg-muted/60 border border-border/60 transition-colors space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">Contact Phone</span>
                <div className="flex min-w-0 items-start gap-2">
                  <Phone className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="min-w-0 text-sm font-semibold text-foreground break-all">
                    {staffPhone}
                  </span>
                </div>
              </div>

              <div className="min-w-0 p-3.5 rounded-xl bg-muted/40 hover:bg-muted/60 border border-border/60 transition-colors space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">Email Address</span>
                <div className="flex min-w-0 items-start gap-2">
                  <Mail className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="min-w-0 text-sm font-semibold text-foreground break-all">
                    {staffEmail}
                  </span>
                </div>
              </div>

              <div className="min-w-0 p-3.5 rounded-xl bg-muted/40 hover:bg-muted/60 border border-border/60 transition-colors space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">Working Hours</span>
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="text-sm font-semibold text-foreground">
                    {workingHours}
                  </span>
                </div>
              </div>

              <div className="min-w-0 p-3.5 rounded-xl bg-muted/40 hover:bg-muted/60 border border-border/60 transition-colors space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">Stylist Credits / Balance</span>
                <div className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    ₹{credits.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            {/* Specialties */}
            <div className="pt-2">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-2.5">
                Specialties & Skills
              </span>
              <div className="flex flex-wrap gap-2">
                {staffSpecialties.map((spec, idx) => (
                  <Badge
                    key={idx}
                    variant="outline"
                    className="bg-muted/50 hover:bg-muted text-foreground text-xs px-3 py-1 border-border/80 flex items-center gap-1.5 font-medium"
                  >
                    <Sparkles className="h-3 w-3 text-amber-500" />
                    {spec}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Change Password Card */}
        <Card className="min-w-0 bg-card border border-border/80 shadow-md rounded-2xl overflow-hidden">
          <CardHeader className="pb-3 border-b border-border/70">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-foreground">
                  Change Password
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Update your staff login credentials
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            <form onSubmit={handleChangePassword} className="grid max-w-3xl grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">
                  Current Password
                </Label>
                <div className="relative">
                  <Input
                    type={showCurrentPassword ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className="bg-background border-input text-xs text-foreground placeholder:text-muted-foreground h-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                    className="absolute right-0 top-0 flex h-10 w-10 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">
                  New Password
                </Label>
                <div className="relative">
                  <Input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="bg-background border-input text-xs text-foreground placeholder:text-muted-foreground h-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-0 top-0 flex h-10 w-10 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">
                  Confirm New Password
                </Label>
                <div className="relative">
                  <Input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="bg-background border-input text-xs text-foreground placeholder:text-muted-foreground h-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-0 top-0 flex h-10 w-10 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={isChangingPassword}
                className="w-full h-10 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold shadow-xs cursor-pointer text-xs sm:text-sm mt-2 md:mt-0 md:self-end"
              >
                <Lock className="h-4 w-4 mr-1.5" />
                {isChangingPassword ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
