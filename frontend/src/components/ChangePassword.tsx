import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Eye, EyeOff, Loader2, Lock, KeyRound, ShieldAlert, CheckCircle2, ArrowLeft, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

// Schema for recovery mode (new password only)
const recoverySchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Za-z]/, 'Password must contain at least one letter')
      .regex(/[0-9]/, 'Password must contain at least one number'),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

// Schema for authenticated in-session change (requires current password)
const inSessionSchema = z
  .object({
    oldPassword: z.string().min(6, 'Password must be at least 6 characters'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

type RecoveryFormValues = z.infer<typeof recoverySchema>;
type InSessionFormValues = z.infer<typeof inSessionSchema>;

export const ChangePassword = () => {
  const { user, changePassword, logout } = useAuth();
  const navigate = useNavigate();

  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Recovery form hook
  const recoveryForm = useForm<RecoveryFormValues>({
    resolver: zodResolver(recoverySchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  // In-session form hook
  const inSessionForm = useForm<InSessionFormValues>({
    resolver: zodResolver(inSessionSchema),
    defaultValues: { oldPassword: '', newPassword: '', confirmPassword: '' },
  });

  // Detect recovery session or URL hash parameters on mount
  useEffect(() => {
    let isMounted = true;
    let unsubscribeAuthListener: (() => void) | undefined;

    async function checkRecoveryContext() {
      // 1. Check URL hash or query for errors from Supabase
      const hash = typeof window !== 'undefined' ? window.location.hash : '';
      const search = typeof window !== 'undefined' ? window.location.search : '';
      const fullUrlParams = hash ? new URLSearchParams(hash.replace(/^#/, '')) : new URLSearchParams(search);

      const errorDescription = fullUrlParams.get('error_description') || fullUrlParams.get('error');
      const errorType = fullUrlParams.get('error_code');

      if (errorDescription || errorType === 'otp_expired') {
        if (isMounted) {
          setTokenError(errorDescription ? decodeURIComponent(errorDescription.replace(/\+/g, ' ')) : 'Recovery link has expired or is invalid.');
          setIsLoadingSession(false);
        }
        return;
      }

      const isRecoveryFlag = hash.includes('type=recovery') || search.includes('type=recovery');

      if (isSupabaseConfigured && supabase) {
        // Listen to Supabase auth state change for PASSWORD_RECOVERY event
        const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
          if (!isMounted) return;
          if (event === 'PASSWORD_RECOVERY') {
            setIsRecoveryMode(true);
            setRecoveryEmail(session?.user?.email || null);
            setIsLoadingSession(false);
          } else if (session?.user && isRecoveryFlag) {
            setIsRecoveryMode(true);
            setRecoveryEmail(session.user.email || null);
            setIsLoadingSession(false);
          }
        });
        unsubscribeAuthListener = () => authListener.subscription.unsubscribe();

        // Also check existing session directly
        try {
          const { data, error } = await supabase.auth.getSession();
          if (!isMounted) return;

          if (error) {
            console.warn('[ChangePassword] getSession notice:', error.message);
          }

          if (data?.session?.user) {
            if (isRecoveryFlag || !user) {
              setIsRecoveryMode(true);
              setRecoveryEmail(data.session.user.email || null);
            }
          }
        } catch (err) {
          console.error('[ChangePassword] session check error:', err);
        }

      }

      if (isMounted) {
        setIsLoadingSession(false);
      }
    }

    checkRecoveryContext().finally(() => {
      if (isMounted) setIsLoadingSession(false);
    });

    return () => {
      isMounted = false;
      unsubscribeAuthListener?.();
    };
  }, [user]);

  // Handle Recovery Submit (New Password Only)
  const onRecoverySubmit = async (data: RecoveryFormValues) => {
    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      if (!isSupabaseConfigured || !supabase) {
        toast.error('Supabase connection is not available.');
        setIsSubmitting(false);
        return;
      }

      // Verify that an active session exists before attempting update
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData?.session) {
        setTokenError('Your recovery session has expired. Please request a new password reset link.');
        setIsSubmitting(false);
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: data.newPassword,
      });

      if (updateError) {
        toast.error(updateError.message || 'Failed to update password');
        setIsSubmitting(false);
        return;
      }

      toast.success('Password updated successfully! Please sign in with your new password.');

      // Sign out from the temporary recovery session to enforce a clean login
      await supabase.auth.signOut();
      logout();

      // Clear any hash fragments from URL and navigate to login
      navigate('/admin', { replace: true });
    } catch (err: unknown) {
      console.error('[ChangePassword] Recovery update error:', err);
      toast.error('An unexpected error occurred while resetting password.');
      setIsSubmitting(false);
    }
  };

  // Handle In-Session Submit (Requires Current Password)
  const onInSessionSubmit = async (data: InSessionFormValues) => {
    if (isSubmitting) return;
    if (!user) {
      toast.error('Session expired. Please log in again.');
      logout();
      navigate('/admin');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await changePassword({
        userId: user.adminId,
        oldPassword: data.oldPassword,
        newPassword: data.newPassword,
        confirmPassword: data.confirmPassword,
      });

      if (response.success) {
        toast.success(response.message || 'Password changed successfully');
        inSessionForm.reset();
        logout();
        navigate('/admin');
      } else {
        toast.error(response.error || 'Failed to change password');
      }
    } catch (err: unknown) {
      console.error('[ChangePassword] In-session error:', err);
      toast.error('An unexpected error occurred while changing password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Loading state while verifying token/session
  if (isLoadingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
          <p className="text-xs text-gray-400">Verifying secure recovery session...</p>
        </div>
      </div>
    );
  }

  // Error state: Expired or Invalid Recovery Link
  if (tokenError || (!user && !isRecoveryMode)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-white p-4">
        <Card className="w-full max-w-md bg-gray-900/80 border-gray-800 shadow-2xl backdrop-blur-xl">
          <CardHeader className="text-center pb-4">
            <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 mx-auto mb-2">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <CardTitle className="text-lg font-bold text-white">
              Recovery Link Expired or Invalid
            </CardTitle>
            <CardDescription className="text-xs text-gray-400">
              {tokenError || 'No active recovery session was found. Password reset links are single-use and expire after 1 hour.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-2">
            <Button
              type="button"
              onClick={() => navigate('/forgot-password')}
              className="w-full h-10 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20"
            >
              Request a New Recovery Link
            </Button>
            <Button
              type="button"
              onClick={() => navigate('/admin')}
              variant="outline"
              className="w-full h-10 border-gray-700 bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs"
            >
              <ArrowLeft className="w-4 h-4 mr-1.5" /> Return to Admin Sign In
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // View 1: Recovery Mode (New Password & Confirm Password Only)
  if (isRecoveryMode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-white p-4">
        <div className="w-full max-w-md space-y-6">
          {/* Header */}
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-300 flex items-center justify-center text-slate-950 shadow-lg shadow-amber-500/20">
              <Sparkles className="w-6 h-6 fill-slate-950" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white font-serif">ApplePai</h1>
              <p className="text-xs uppercase tracking-widest text-amber-400 font-semibold mt-0.5">
                Central Administration Portal
              </p>
            </div>
          </div>

          <Card className="bg-gray-900/80 border-gray-800 shadow-2xl backdrop-blur-xl">
            <CardHeader className="text-center pb-4">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] font-medium mx-auto mb-2">
                <KeyRound className="w-3.5 h-3.5" /> Set New Password
              </div>
              <CardTitle className="text-lg font-bold text-white">
                Reset Admin Password
              </CardTitle>
              <CardDescription className="text-xs text-gray-400">
                {recoveryEmail ? (
                  <>Setting new password for <span className="text-amber-300 font-mono">{recoveryEmail}</span></>
                ) : (
                  'Choose a strong new password for your administrator account.'
                )}
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={recoveryForm.handleSubmit(onRecoverySubmit)} className="space-y-4">
                {/* New Password */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="newPassword" className="text-xs font-semibold text-gray-200">
                      New Password
                    </Label>
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                    >
                      {showPassword ? <><EyeOff className="w-3 h-3" /> Hide</> : <><Eye className="w-3 h-3" /> Show</>}
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      id="newPassword"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="At least 8 characters, letters & numbers"
                      disabled={isSubmitting}
                      {...recoveryForm.register('newPassword')}
                      className="h-10 text-xs bg-gray-900/90 border-gray-700 text-white placeholder:text-gray-500 focus-visible:ring-amber-500 font-mono pr-10"
                      autoFocus
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-500">
                      <Lock className="w-4 h-4" />
                    </div>
                  </div>
                  {recoveryForm.formState.errors.newPassword && (
                    <p className="text-[11px] text-red-400 font-medium">
                      {recoveryForm.formState.errors.newPassword.message}
                    </p>
                  )}
                </div>

                {/* Confirm Password */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="confirmPassword" className="text-xs font-semibold text-gray-200">
                      Confirm New Password
                    </Label>
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                    >
                      {showConfirmPassword ? <><EyeOff className="w-3 h-3" /> Hide</> : <><Eye className="w-3 h-3" /> Show</>}
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Re-enter your new password"
                      disabled={isSubmitting}
                      {...recoveryForm.register('confirmPassword')}
                      className="h-10 text-xs bg-gray-900/90 border-gray-700 text-white placeholder:text-gray-500 focus-visible:ring-amber-500 font-mono pr-10"
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-500">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                  </div>
                  {recoveryForm.formState.errors.confirmPassword && (
                    <p className="text-[11px] text-red-400 font-medium">
                      {recoveryForm.formState.errors.confirmPassword.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-10 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 cursor-pointer"
                >
                  {isSubmitting ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Updating Password...
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <Lock className="w-4 h-4" /> Save New Password & Sign In
                    </span>
                  )}
                </Button>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => navigate('/admin')}
                    className="text-xs text-gray-400 hover:text-amber-300 transition-colors inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Cancel & Return to Sign In
                  </button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // View 2: Authenticated In-Session Password Change (Requires Current Password)
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-white p-4">
      <Card className="w-full max-w-md bg-gray-900/80 border-gray-800 shadow-2xl backdrop-blur-xl">
        <CardHeader className="text-center pb-4">
          <CardTitle className="text-lg font-bold text-white">
            Change Password
          </CardTitle>
          <CardDescription className="text-xs text-gray-400">
            {user?.firstLogin
              ? 'This is your first login. Please choose a new password.'
              : 'Enter your current password and choose a new password.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={inSessionForm.handleSubmit(onInSessionSubmit)} className="space-y-4">
            {/* Current Password */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-gray-200">Current Password</Label>
                <button
                  type="button"
                  onClick={() => setShowOldPassword(!showOldPassword)}
                  className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                >
                  {showOldPassword ? <><EyeOff className="w-3 h-3" /> Hide</> : <><Eye className="w-3 h-3" /> Show</>}
                </button>
              </div>
              <Input
                type={showOldPassword ? 'text' : 'password'}
                placeholder="Enter current password"
                disabled={isSubmitting}
                {...inSessionForm.register('oldPassword')}
                className="h-10 text-xs bg-gray-900/90 border-gray-700 text-white placeholder:text-gray-500 font-mono"
              />
              {inSessionForm.formState.errors.oldPassword && (
                <p className="text-[11px] text-red-400 font-medium">
                  {inSessionForm.formState.errors.oldPassword.message}
                </p>
              )}
            </div>

            {/* New Password */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-gray-200">New Password</Label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                >
                  {showPassword ? <><EyeOff className="w-3 h-3" /> Hide</> : <><Eye className="w-3 h-3" /> Show</>}
                </button>
              </div>
              <Input
                type={showPassword ? 'text' : 'password'}
                placeholder="At least 8 characters"
                disabled={isSubmitting}
                {...inSessionForm.register('newPassword')}
                className="h-10 text-xs bg-gray-900/90 border-gray-700 text-white placeholder:text-gray-500 font-mono"
              />
              {inSessionForm.formState.errors.newPassword && (
                <p className="text-[11px] text-red-400 font-medium">
                  {inSessionForm.formState.errors.newPassword.message}
                </p>
              )}
            </div>

            {/* Confirm New Password */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-gray-200">Confirm New Password</Label>
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                >
                  {showConfirmPassword ? <><EyeOff className="w-3 h-3" /> Hide</> : <><Eye className="w-3 h-3" /> Show</>}
                </button>
              </div>
              <Input
                type={showConfirmPassword ? 'text' : 'password'}
                placeholder="Confirm new password"
                disabled={isSubmitting}
                {...inSessionForm.register('confirmPassword')}
                className="h-10 text-xs bg-gray-900/90 border-gray-700 text-white placeholder:text-gray-500 font-mono"
              />
              {inSessionForm.formState.errors.confirmPassword && (
                <p className="text-[11px] text-red-400 font-medium">
                  {inSessionForm.formState.errors.confirmPassword.message}
                </p>
              )}
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20"
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Updating Password...
                </span>
              ) : (
                'Update Password'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default ChangePassword;
