import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { normalizeIndianPhone } from '@/utils/phoneLogin';
import { setActiveShopId, setTrustedUserShop } from '@/services/salonDataService';
import { resolveCrmSession, type CrmUser } from '@/services/crmSession';
import { portalCompatibilityKey } from '@/lib/portalAuthStorage';

type UserState = CrmUser;
export type UserStateType = UserState | null;

interface AuthContextType {
  user: UserStateType;
  token: string | null;
  tokenExpiry: Date | null;
  checkAndRefreshToken: () => Promise<boolean>;
  refreshUserProfile: () => Promise<boolean>;
  login: (userName: string, password: string) => Promise<{
    success: boolean;
    message: string;
    statusCode: number;
    data?: {
      userName: string;
      role: 'ADMIN' | 'MANAGER' | 'STAFF';
      adminId: number;
      firstLogin: boolean;
      token: string;
    };
    timestamp: string;
    error?: string;
  }>;
  changePassword: (data: {
    userId: number;
    oldPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<{
    success: boolean;
    message: string;
    statusCode: number;
    timestamp: string;
    error?: string;
  }>;
  logout: () => void;
  isAuthenticated: boolean;
  isLoading: boolean;
}


const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [authState, setAuthState] = useState<{ user: UserStateType; token: string | null; tokenExpiry: Date | null }>({ user: null, token: null, tokenExpiry: null });
  const [isLoading, setIsLoading] = useState(true);
  const revision = useRef(0);
  const loginInProgress = useRef(false);

  const updateAuthState = useCallback((resolved: Awaited<ReturnType<typeof resolveCrmSession>>) => {
    setAuthState(resolved || { user: null, token: null, tokenExpiry: null });
    // Compatibility cache for existing consumers; never used to grant access.
    if (resolved) {
      localStorage.setItem(portalCompatibilityKey('authToken'), resolved.token);
      localStorage.setItem(portalCompatibilityKey('user'), JSON.stringify(resolved.user));
      localStorage.setItem(portalCompatibilityKey('tokenExpiry'), resolved.tokenExpiry.toISOString());
    } else {
      for (const key of ['authToken', 'user', 'tokenExpiry'] as const) {
        localStorage.removeItem(portalCompatibilityKey(key));
      }
    }
    setTrustedUserShop(resolved?.user || null);
  }, []);

  const checkAndRefreshToken = useCallback(async (): Promise<boolean> => {
    const request = ++revision.current;
    try {
      const resolved = await resolveCrmSession();
      if (request !== revision.current) return false;
      updateAuthState(resolved);
      return Boolean(resolved);
    } catch (error) {
      // A temporary network failure must not replace a verified dashboard with
      // the sign-in screen. SIGNED_OUT and a confirmed missing session still
      // clear the account through their normal paths.
      console.warn('[CRM auth] Session check could not complete:', error);
      return false;
    }
  }, [updateAuthState]);

  useEffect(() => {
    let active = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    // An unreachable auth service must not hold the entire PWA on a spinner.
    const startupDeadline = setTimeout(() => { if (active) setIsLoading(false); }, 12000);
    const sync = async () => {
      if (loginInProgress.current) return;
      await checkAndRefreshToken();
      if (active) setIsLoading(false);
    };
    void sync();
    const subscription = isSupabaseConfigured ? supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') {
        ++revision.current;
        updateAuthState(null);
        setIsLoading(false);
      } else if (!loginInProgress.current) {
        // Leave the SDK callback before making further Auth API calls.
        const timer = setTimeout(() => { timers.delete(timer); if (active) void sync(); }, 0);
        timers.add(timer);
      }
    }).data.subscription : null;
    const onFocus = () => { void sync(); };
    window.addEventListener('focus', onFocus);
    const interval = setInterval(() => { if (document.visibilityState === 'visible') void sync(); }, 60_000);
    return () => {
      active = false;
      clearTimeout(startupDeadline);
      ++revision.current;
      subscription?.unsubscribe();
      timers.forEach(clearTimeout);
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [checkAndRefreshToken, updateAuthState]);

  const login = async (userName: string, password: string) => {
    if (loginInProgress.current) return { success: false, message: 'Sign-in is already in progress.', statusCode: 409,
      timestamp: new Date().toISOString(), error: 'Sign-in Pending' };
    loginInProgress.current = true;
    const loginRequest = ++revision.current;
    try {
      if (!isSupabaseConfigured) throw new Error('Database connection is not configured.');
      const loginId = userName.trim();
      const phone = normalizeIndianPhone(loginId);
      if (!loginId.includes('@') && !phone) throw new Error('Enter a registered email or 10-digit mobile number.');
      if (phone) {
        const mobileLoginRequest = { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone, password }) };
        let response = await fetch('/api/auth/mobile-login', mobileLoginRequest);
        if (response.status === 404) response = await fetch('/api/health?crm-mobile-login=1', mobileLoginRequest);
        const result = await response.json().catch(() => null) as { data?: { access_token?: string; refresh_token?: string }; error?: string } | null;
        if (!response.ok || !result?.data?.access_token || !result.data.refresh_token) {
          throw new Error(result?.error || 'Unable to sign in. Please try again.');
        }
        const { error } = await supabase.auth.setSession({ access_token: result.data.access_token, refresh_token: result.data.refresh_token });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: loginId, password });
        if (error) throw error;
      }
      if (loginRequest !== revision.current) throw new Error('Sign-in was cancelled. Please try again.');
      const resolved = await resolveCrmSession();
      if (loginRequest !== revision.current) throw new Error('Sign-in was cancelled. Please try again.');
      if (!resolved) {
        await supabase.auth.signOut();
        throw new Error('No active CRM profile with a valid branch assignment is available for this account.');
      }
      if (resolved.user.role === 'ADMIN' && resolved.user.shopId) {
        setActiveShopId(Number(resolved.user.shopId), true);
      }
      updateAuthState(resolved);
      return { success: true, message: 'Login successful', data: resolved.user, statusCode: 200, timestamp: new Date().toISOString() };
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'Unable to sign in.', statusCode: 401,
        timestamp: new Date().toISOString(), error: 'Authentication Error' };
    } finally { loginInProgress.current = false; }
  };

  const changePassword = async (data: { userId: number; oldPassword: string; newPassword: string; confirmPassword: string }) => {
    try {
      if (!data.oldPassword) throw new Error('Enter your current password.');
      if (data.newPassword.length < 6) throw new Error('New password must be at least 6 characters long.');
      if (data.newPassword !== data.confirmPassword) throw new Error('Passwords do not match.');
      if (data.oldPassword === data.newPassword) throw new Error('New password must be different from your current password.');
      const resolved = await resolveCrmSession();
      if (!resolved?.user.email) throw new Error('Please sign in again.');
      const { error: passwordError } = await supabase.auth.signInWithPassword({ email: resolved.user.email, password: data.oldPassword });
      if (passwordError) throw new Error('Your current password is incorrect.');
      const { data: updatedIdentity, error } = await supabase.auth.updateUser({ password: data.newPassword });
      if (error || !updatedIdentity.user) throw error || new Error('Password update was not confirmed.');
      const { data: verifiedIdentity, error: verificationError } = await supabase.auth.getUser();
      if (verificationError || verifiedIdentity.user?.id !== updatedIdentity.user.id) {
        throw verificationError || new Error('Password was updated, but the Supabase Auth session could not be verified.');
      }
      return { success: true, message: 'Password saved securely in Supabase Auth.', statusCode: 200, timestamp: new Date().toISOString() };
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'Unable to update password.',
        statusCode: 400, timestamp: new Date().toISOString(), error: 'Password Change Error' };
    }
  };

  const logout = useCallback(() => {
    ++revision.current;
    updateAuthState(null);
    if (isSupabaseConfigured) void supabase.auth.signOut().catch(console.error);
  }, [updateAuthState]);

  return <AuthContext.Provider value={{ user: authState.user, token: authState.token, tokenExpiry: authState.tokenExpiry,
    login, logout, changePassword, checkAndRefreshToken, refreshUserProfile: checkAndRefreshToken, isLoading,
    isAuthenticated: Boolean(authState.user && authState.token && authState.tokenExpiry && authState.tokenExpiry.getTime() > Date.now()),
  }}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
