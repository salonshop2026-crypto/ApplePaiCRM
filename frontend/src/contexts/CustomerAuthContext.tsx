import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getPublicAuthRedirectUrl as getPublicAuthRedirect } from '@/config/passwordRecovery';
import { parseIsoDate, isValidCalendarDate, isDateInPast, formatIsoDate } from '@/lib/dateUtils';

export type CustomerGender = 'male' | 'female' | 'other';

export interface CustomerProfile {
  id: string;
  authUserId: string;
  name: string;
  email: string;
  phone: string;
  gender: CustomerGender;
  dob: string | null;
  shopId: string;
}
export interface CustomerSignupDetails {
  name: string;
  email: string;
  phone: string;
  gender: CustomerGender;
  dob: string;
  password: string;
}

export interface AuthResult {
  success: boolean;
  message: string;
}

interface CustomerAuthContextValue {
  session: Session | null;
  user: User | null;
  profile: CustomerProfile | null;
  isLoading: boolean;
  isCustomer: boolean;
  otpLength: number;
  signUp: (details: CustomerSignupDetails) => Promise<AuthResult>;
  verifySignupOtp: (email: string, token: string) => Promise<AuthResult>;
  resendSignupOtp: (email: string) => Promise<AuthResult>;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<CustomerProfile | null>;
}

interface CustomerProfileRow {
  id: string;
  auth_user_id: string;
  name: string;
  email: string | null;
  phone: string;
  gender: CustomerGender | null;
  dob: string | null;
  shop_id: string | number;
}

const configuredOtpLength = Number(import.meta.env.VITE_SUPABASE_EMAIL_OTP_LENGTH || 8);
const EMAIL_OTP_LENGTH = Number.isInteger(configuredOtpLength) && configuredOtpLength >= 6 && configuredOtpLength <= 10
  ? configuredOtpLength
  : 8;

const CustomerAuthContext = createContext<CustomerAuthContextValue | undefined>(undefined);

function normalizeProfile(row: CustomerProfileRow): CustomerProfile {
  return {
    id: row.id,
    authUserId: row.auth_user_id,
    name: row.name,
    email: row.email || '',
    phone: row.phone,
    gender: row.gender || 'other',
    dob: row.dob,
    shopId: String(row.shop_id),
  };
}

function friendlyAuthMessage(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes('invalid login credentials')) return 'The email or password is incorrect.';
  if (normalized.includes('email not confirmed')) return 'Please verify your email before signing in.';
  if (normalized.includes('expired')) return 'This verification code has expired. Request a new code.';
  if (normalized.includes('token') || normalized.includes('otp')) return 'The verification code is invalid or has expired.';
  if (normalized.includes('rate') || normalized.includes('too many') || normalized.includes('over_email_send_rate_limit')) {
    return 'Too many verification requests. Please wait a minute before requesting another code.';
  }
  if (normalized.includes('already registered') || normalized.includes('already been registered') || normalized.includes('email address already exists')) return 'This email address is already registered. Please use a different email address to create a new account.';
  return message;
}

function normalizePastDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const { year, month, day } = parseIsoDate(value);
  if (!year || !month || !day) return null;
  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  const d = parseInt(day, 10);
  if (!isValidCalendarDate(y, m, d) || !isDateInPast(y, m, d)) return null;
  return formatIsoDate(y, m, d);
}

export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadCustomerProfile = useCallback(async (activeSession?: Session | null): Promise<CustomerProfile | null> => {
    const currentSession = activeSession ?? (await supabase.auth.getSession()).data.session;
    if (!currentSession?.user) {
      setProfile(null);
      return null;
    }

    const { data: internalProfile } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', currentSession.user.id)
      .maybeSingle();
    if (internalProfile) {
      setProfile(null);
      return null;
    }

    const { data, error } = await supabase.rpc('get_current_customer_profile');
    if (error) {
      setProfile(null);
      return null;
    }
    const row = (Array.isArray(data) ? data[0] : data) as CustomerProfileRow | null;
    const nextProfile = row ? normalizeProfile(row) : null;
    setProfile(nextProfile);
    if (nextProfile) {
      localStorage.setItem('enrich_customer_phone', nextProfile.phone.replace(/\D/g, '').slice(-10));
      window.dispatchEvent(new CustomEvent('saloniq_customer_auth', { detail: { phone: nextProfile.phone } }));
    }
    return nextProfile;
  }, []);

  const ensureProfile = useCallback(async (user: User): Promise<CustomerProfile | null> => {
    const metadata = (user.user_metadata || {}) as Record<string, unknown>;
    const name = typeof metadata.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : (user.email ? user.email.split('@')[0] : 'Customer');
    const phone = typeof metadata.phone === 'string' ? metadata.phone : '';
    const normalizedPhone = phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(normalizedPhone)) {
      console.warn('[CustomerAuth] Customer profile requires a valid 10-digit Indian mobile number.');
      return null;
    }
    const gender = typeof metadata.gender === 'string' && ['male', 'female', 'other'].includes(metadata.gender)
      ? metadata.gender
      : 'female';
    const dob = normalizePastDate(metadata.dob);

    try {
      const { error } = await supabase.rpc('upsert_current_customer_profile', {
        p_name: name,
        p_phone: normalizedPhone,
        p_gender: gender,
        p_dob: dob,
      });
      if (error) {
        console.warn('[CustomerAuth] upsert_current_customer_profile notice:', error.message);
        return null;
      }
    } catch (err) {
      console.warn('[CustomerAuth] Error invoking upsert_current_customer_profile:', err);
      return null;
    }
    return loadCustomerProfile();
  }, [loadCustomerProfile]);

  const syncCustomerSession = useCallback(async (activeSession: Session | null) => {
    if (!activeSession?.user) {
      setProfile(null);
      return null;
    }
    const existing = await loadCustomerProfile(activeSession);
    if (existing) return existing;
    if (activeSession.user.user_metadata?.account_type === 'customer') {
      try {
        return await ensureProfile(activeSession.user);
      } catch {
        console.error('[CustomerAuth] Customer profile synchronization failed.');
        return null;
      }
    }
    return null;
  }, [ensureProfile, loadCustomerProfile]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }
    let mounted = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session) await syncCustomerSession(data.session);
      if (mounted) setIsLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setIsLoading(false);
      void syncCustomerSession(nextSession);
    });
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, [syncCustomerSession]);

  const signUp = useCallback(async (details: CustomerSignupDetails): Promise<AuthResult> => {
    if (!isSupabaseConfigured) return { success: false, message: 'Customer authentication is not configured.' };
    const email = details.email.trim().toLowerCase();
    const cleanPhone = details.phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      return { success: false, message: 'Enter a valid 10-digit Indian mobile number.' };
    }
    const cleanDob = normalizePastDate(details.dob);
    const { data: emailAvailable, error: availabilityError } = await supabase.rpc('customer_signup_email_available', {
      p_email: email,
    });
    if (availabilityError) {
      return { success: false, message: 'Unable to verify this email address right now. Please try again.' };
    }
    if (emailAvailable !== true) {
      return { success: false, message: 'This email address is already registered. Please use a different email address to create a new account.' };
    }

    const { data: signUpData, error } = await supabase.auth.signUp({
      email,
      password: details.password,
      options: {
        emailRedirectTo: getPublicAuthRedirect('/account?auth=verified'),
        data: {
          account_type: 'customer',
          full_name: details.name.trim(),
          phone: `+91${cleanPhone}`,
          gender: details.gender,
          dob: cleanDob,
        },
      },
    });
    if (error) return { success: false, message: friendlyAuthMessage(error.message) };

    if (signUpData?.session) {
      void syncCustomerSession(signUpData.session);
    }

    return { success: true, message: 'Verification email sent. Enter the numeric code from your email.' };
  }, [syncCustomerSession]);

  const verifySignupOtp = useCallback(async (email: string, token: string): Promise<AuthResult> => {
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: 'signup' });
    if (error || !data.user) return { success: false, message: friendlyAuthMessage(error?.message || 'Verification failed.') };
    try {
      const customerProfile = await ensureProfile(data.user);
      if (!customerProfile) {
        return { success: false, message: 'Email verified, but the customer profile could not be prepared. Please contact support before continuing.' };
      }
      window.dispatchEvent(new CustomEvent('saloniq_customer_registered', { detail: customerProfile }));
      return { success: true, message: 'Your email is verified and your customer account is ready.' };
    } catch {
      console.error('[CustomerAuth] Customer profile creation failed after OTP verification.');
      return { success: false, message: 'Email verified, but the customer profile could not be prepared. Please contact support before continuing.' };
    }
  }, [ensureProfile]);

  const resendSignupOtp = useCallback(async (email: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: getPublicAuthRedirect('/account?auth=verified') },
    });
    return error
      ? { success: false, message: friendlyAuthMessage(error.message) }
      : { success: true, message: 'A new verification email has been sent.' };
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error || !data.user) return { success: false, message: friendlyAuthMessage(error?.message || 'Sign in failed.') };
    const { data: internalProfile } = await supabase.from('profiles').select('id').eq('id', data.user.id).maybeSingle();
    if (internalProfile) {
      await supabase.auth.signOut();
      return { success: false, message: 'Team accounts must sign in through the staff or admin portal.' };
    }
    try {
      const customerProfile = await ensureProfile(data.user);
      if (!customerProfile) {
        await supabase.auth.signOut();
        return { success: false, message: 'No customer profile is linked to this account. Please complete signup first.' };
      }
      return { success: true, message: 'Welcome back.' };
    } catch {
      await supabase.auth.signOut();
      return { success: false, message: 'Unable to load your customer profile.' };
    }
  }, [ensureProfile]);

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: getPublicAuthRedirect('/account/reset-password'),
    });
    if (error && (error.message.toLowerCase().includes('rate') || error.status === 429)) {
      return { success: false, message: 'Too many requests. Please wait before trying again.' };
    }
    return { success: true, message: 'If an account exists, password recovery instructions have been sent.' };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('[CustomerAuth] signOut notice:', err);
    }
    localStorage.removeItem('enrich_customer_phone');
    window.dispatchEvent(new CustomEvent('saloniq_customer_auth', { detail: { phone: '' } }));
    window.dispatchEvent(new CustomEvent('saloniq_customer_signed_out'));
    setProfile(null);
    setSession(null);
  }, []);

  const value = useMemo<CustomerAuthContextValue>(() => ({
    session,
    user: session?.user || null,
    profile,
    isLoading,
    isCustomer: Boolean(session?.user && profile),
    otpLength: EMAIL_OTP_LENGTH,
    signUp,
    verifySignupOtp,
    resendSignupOtp,
    signIn,
    requestPasswordReset,
    signOut,
    refreshProfile: loadCustomerProfile,
  }), [isLoading, loadCustomerProfile, profile, requestPasswordReset, resendSignupOtp, session, signIn, signOut, signUp, verifySignupOtp]);

  return <CustomerAuthContext.Provider value={value}>{children}</CustomerAuthContext.Provider>;
}

export function useCustomerAuth(): CustomerAuthContextValue {
  const context = useContext(CustomerAuthContext);
  if (!context) throw new Error('useCustomerAuth must be used within CustomerAuthProvider');
  return context;
}
